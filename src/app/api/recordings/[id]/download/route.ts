import { NextRequest, NextResponse } from "next/server";
import { existsSync, createReadStream } from "fs";
import { stat } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { prisma } from "@/lib/prisma";
import { getSession, verifyToken, SessionUser } from "@/lib/auth";
import { canViewTicket } from "@/lib/ticket-permissions";
import { logActivity } from "@/lib/audit-logger";

interface DownloadParams {
  params: Promise<{ id: string }>;
}

async function checkAccess(sessionUser: SessionUser, recording: any): Promise<boolean> {
  if (
    sessionUser.role === "SUPER_ADMIN" ||
    sessionUser.role === "ADMIN" ||
    sessionUser.role === "MANAGER"
  ) {
    return true;
  }
  if (recording.hostId === sessionUser.id) {
    return true;
  }

  // Check explicit recording participation
  const isParticipant = await prisma.recordingParticipant.findUnique({
    where: {
      recordingId_userId: {
        recordingId: recording.id,
        userId: sessionUser.id,
      },
    },
  });
  if (isParticipant) return true;

  // Check parent resource access
  if (recording.conversationId) {
    const isMember = await prisma.conversationMember.findUnique({
      where: {
        conversationId_userId: {
          conversationId: recording.conversationId,
          userId: sessionUser.id,
        },
      },
    });
    if (isMember) return true;
  }

  if (recording.meetingId) {
    const isParticipantOfMeeting = await prisma.meetingParticipant.findUnique({
      where: {
        meetingId_userId: {
          meetingId: recording.meetingId,
          userId: sessionUser.id,
        },
      },
    });
    if (isParticipantOfMeeting) return true;
  }

  if (recording.ticketId) {
    const ticket = await prisma.ticket.findUnique({
      where: { id: recording.ticketId },
    });
    if (ticket && canViewTicket(sessionUser, ticket)) return true;
  }

  return false;
}

export async function GET(request: NextRequest, { params }: DownloadParams) {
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
    // 2. Query recording metadata from DB
    const recording = await prisma.meetingRecording.findUnique({
      where: { id },
    });

    if (!recording) {
      return NextResponse.json({ error: "Recording not found" }, { status: 404 });
    }

    // 3. Verify user access
    const isAllowed = await checkAccess(sessionUser, recording);
    if (!isAllowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await logActivity({
      userId: sessionUser.id,
      userName: sessionUser.name,
      userRole: sessionUser.role,
      actionType: "MEETING_RECORDING_DOWNLOAD",
      moduleName: "MEETING",
      description: `Downloaded/streamed recording "${recording.title}"`,
      req: request,
    });

    // 4. Verify file exists on disk
    const diskPath = path.join(process.cwd(), "uploads", "recordings", recording.filePath);
    if (!existsSync(diskPath)) {
      return NextResponse.json({ error: "Recording file not found on disk" }, { status: 404 });
    }

    const fileStat = await stat(diskPath);
    const fileSize = fileStat.size;

    // Check for Range header to support seeking
    const range = request.headers.get("range");

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

      if (start >= fileSize || end >= fileSize || start > end) {
        return new Response("Requested Range Not Satisfiable", {
          status: 416,
          headers: { "Content-Range": `bytes */${fileSize}` },
        });
      }

      const chunksize = end - start + 1;
      const fileStream = createReadStream(diskPath, { start, end });
      // @ts-ignore
      const webStream = Readable.toWeb(fileStream);

      const headers = new Headers();
      headers.set("Content-Range", `bytes ${start}-${end}/${fileSize}`);
      headers.set("Accept-Ranges", "bytes");
      headers.set("Content-Length", chunksize.toString());
      headers.set("Content-Type", "video/webm");

      return new Response(webStream as any, {
        status: 206, // Partial Content
        headers,
      });
    } else {
      const fileStream = createReadStream(diskPath);
      // @ts-ignore
      const webStream = Readable.toWeb(fileStream);

      const headers = new Headers();
      headers.set("Accept-Ranges", "bytes");
      headers.set("Content-Length", fileSize.toString());
      headers.set("Content-Type", "video/webm");

      const download = request.nextUrl.searchParams.get("download") === "true";
      if (download) {
        headers.set(
          "Content-Disposition",
          `attachment; filename="${encodeURIComponent(recording.title)}.webm"`
        );
      } else {
        headers.set(
          "Content-Disposition",
          `inline; filename="${encodeURIComponent(recording.title)}.webm"`
        );
      }

      return new Response(webStream as any, { status: 200, headers });
    }
  } catch (err) {
    console.error("Error streaming recording", err);
    return NextResponse.json({ error: "Failed to download recording" }, { status: 500 });
  }
}
