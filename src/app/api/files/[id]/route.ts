import { NextRequest, NextResponse } from "next/server";
import { existsSync, createReadStream } from "fs";
import { stat, unlink } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { prisma } from "@/lib/prisma";
import { getSession, verifyToken, SessionUser } from "@/lib/auth";
import { canViewTicket } from "@/lib/ticket-permissions";
import { logActivity } from "@/lib/audit-logger";

interface FileParams {
  params: Promise<{ id: string }>;
}

async function checkAccess(sessionUser: SessionUser, file: any): Promise<boolean> {
  if (sessionUser.role === "ADMIN") return true;
  if (file.uploadedById === sessionUser.id) return true;

  // 1. Chat Message Attachment
  if (file.messageId) {
    const message = await prisma.message.findUnique({
      where: { id: file.messageId },
      include: {
        conversation: {
          include: { members: { select: { userId: true } } }
        }
      }
    });
    if (message) {
      const isMember = message.conversation.members.some((m) => m.userId === sessionUser.id);
      if (isMember) return true;
    }
  }

  // 2. Ticket Attachment
  if (file.ticketId) {
    const ticket = await prisma.ticket.findUnique({
      where: { id: file.ticketId }
    });
    if (ticket && canViewTicket(sessionUser, ticket)) return true;
  }

  // 3. Ticket Comment Attachment
  if (file.commentId) {
    const comment = await prisma.ticketComment.findUnique({
      where: { id: file.commentId },
      include: { ticket: true }
    });
    if (comment && comment.ticket && canViewTicket(sessionUser, comment.ticket)) return true;
  }

  // 4. Meeting Attachment
  if (file.meetingId) {
    const meeting = await prisma.meeting.findUnique({
      where: { id: file.meetingId },
      include: { participants: true }
    });
    if (meeting) {
      if (meeting.organizerId === sessionUser.id) return true;
      const isParticipant = meeting.participants.some((p) => p.userId === sessionUser.id);
      if (isParticipant) return true;
    }
  }

  return false;
}

export async function GET(request: NextRequest, { params }: FileParams) {
  const { id } = await params;

  // 1. Get user session (via cookie or token for signed URLs)
  const token = request.nextUrl.searchParams.get("token");
  let sessionUser: SessionUser | null = null;
  
  if (token) {
    sessionUser = await verifyToken(token);
  } else {
    sessionUser = await getSession();
  }

  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // 2. Query file metadata from DB
    const file = await prisma.uploadedFile.findUnique({
      where: { id }
    });

    if (!file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    // 3. Verify user access
    const isAllowed = await checkAccess(sessionUser, file);
    if (!isAllowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await logActivity({
      userId: sessionUser.id,
      userName: sessionUser.name,
      userRole: sessionUser.role,
      actionType: "FILE_DOWNLOAD",
      moduleName: "FILE",
      description: `Downloaded file "${file.name}"`,
      req: request,
    });

    // 4. Verify file exists on disk
    const diskPath = path.join(process.cwd(), "uploads", file.filePath);
    if (!existsSync(diskPath)) {
      return NextResponse.json({ error: "File file not found on disk" }, { status: 404 });
    }

    const fileStat = await stat(diskPath);
    const fileStream = createReadStream(diskPath);
    // @ts-ignore
    const webStream = Readable.toWeb(fileStream);

    const headers = new Headers();
    headers.set("Content-Type", file.type);
    headers.set("Content-Length", fileStat.size.toString());
    
    // Support range requests for seeking in videos/audios if required
    headers.set("Accept-Ranges", "bytes");

    const download = request.nextUrl.searchParams.get("download") === "true";
    if (download) {
      headers.set(
        "Content-Disposition",
        `attachment; filename="${encodeURIComponent(file.name)}"`
      );
    } else {
      headers.set(
        "Content-Disposition",
        `inline; filename="${encodeURIComponent(file.name)}"`
      );
    }

    return new Response(webStream as any, { headers });
  } catch (err) {
    console.error("Error streaming file", err);
    return NextResponse.json({ error: "Failed to download file" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: FileParams) {
  const sessionUser = await getSession();
  if (!sessionUser) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  try {
    const file = await prisma.uploadedFile.findUnique({
      where: { id }
    });

    if (!file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    // Only owner or admin can rename files
    if (file.uploadedById !== sessionUser.id && sessionUser.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { name } = await request.json();
    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Invalid name" }, { status: 400 });
    }

    // Retain original extension if not provided in the new name
    const ext = path.extname(file.name);
    let newName = name.trim();
    if (ext && !newName.toLowerCase().endsWith(ext.toLowerCase())) {
      newName += ext;
    }

    const updated = await prisma.uploadedFile.update({
      where: { id },
      data: { name: newName }
    });

    await logActivity({
      userId: sessionUser.id,
      userName: sessionUser.name,
      userRole: sessionUser.role,
      actionType: "FILE_RENAME",
      moduleName: "FILE",
      description: `Renamed file from "${file.name}" to "${newName}"`,
      req: request,
    });

    // Also update any message's cached fileName
    if (file.messageId) {
      await prisma.message.update({
        where: { id: file.messageId },
        data: { fileName: newName }
      });
    }

    return NextResponse.json(updated);
  } catch (err) {
    console.error("Failed to rename file", err);
    return NextResponse.json({ error: "Failed to rename file" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: FileParams) {
  const sessionUser = await getSession();
  if (!sessionUser) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  try {
    const file = await prisma.uploadedFile.findUnique({
      where: { id }
    });

    if (!file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    // Only owner or admin can delete files
    if (file.uploadedById !== sessionUser.id && sessionUser.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // 1. Delete from disk
    const diskPath = path.join(process.cwd(), "uploads", file.filePath);
    if (existsSync(diskPath)) {
      await unlink(diskPath);
    }

    // 2. Clear caching properties from Message tables for backward compatibility
    if (file.messageId) {
      await prisma.message.update({
        where: { id: file.messageId },
        data: {
          fileUrl: null,
          fileName: null,
          fileType: null,
          content: "[Attachment deleted]"
        }
      });
    }

    // 3. Delete DB record
    await prisma.uploadedFile.delete({
      where: { id }
    });

    await logActivity({
      userId: sessionUser.id,
      userName: sessionUser.name,
      userRole: sessionUser.role,
      actionType: "FILE_DELETE",
      moduleName: "FILE",
      description: `Deleted file "${file.name}"`,
      req: request,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Failed to delete file", err);
    return NextResponse.json({ error: "Failed to delete file" }, { status: 500 });
  }
}
