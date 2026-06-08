import { NextRequest, NextResponse } from "next/server";
import { existsSync } from "fs";
import { unlink } from "fs/promises";
import path from "path";
import { SignJWT } from "jose";
import { prisma } from "@/lib/prisma";
import { getSession, SessionUser } from "@/lib/auth";
import { canViewTicket } from "@/lib/ticket-permissions";
import { logActivity } from "@/lib/audit-logger";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "dev-secret-change-in-production"
);

interface RecordingParams {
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

  const isParticipant = await prisma.recordingParticipant.findUnique({
    where: {
      recordingId_userId: {
        recordingId: recording.id,
        userId: sessionUser.id,
      },
    },
  });
  if (isParticipant) return true;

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

export async function GET(request: NextRequest, { params }: RecordingParams) {
  const sessionUser = await getSession();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const recording = await prisma.meetingRecording.findUnique({
      where: { id },
      include: {
        host: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
        participants: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                avatar: true,
              },
            },
          },
        },
      },
    });

    if (!recording) {
      return NextResponse.json({ error: "Recording not found" }, { status: 404 });
    }

    const isAllowed = await checkAccess(sessionUser, recording);
    if (!isAllowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Generate a short-lived download/streaming URL (expires in 5 minutes)
    const downloadToken = await new SignJWT({ ...sessionUser })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(JWT_SECRET);

    const downloadUrl = `/api/recordings/${recording.id}/download?token=${downloadToken}`;

    return NextResponse.json({
      ...recording,
      downloadUrl,
    });
  } catch (err) {
    console.error("Failed to fetch recording metadata:", err);
    return NextResponse.json({ error: "Failed to fetch recording" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RecordingParams) {
  const sessionUser = await getSession();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const recording = await prisma.meetingRecording.findUnique({
      where: { id },
    });

    if (!recording) {
      return NextResponse.json({ error: "Recording not found" }, { status: 404 });
    }

    // Only owner, admin, or super admin can edit/rename
    const isOwnerOrAdmin =
      recording.hostId === sessionUser.id ||
      sessionUser.role === "ADMIN" ||
      sessionUser.role === "SUPER_ADMIN";

    if (!isOwnerOrAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { title } = await request.json();
    if (!title || typeof title !== "string" || !title.trim()) {
      return NextResponse.json({ error: "Invalid title" }, { status: 400 });
    }

    const updated = await prisma.meetingRecording.update({
      where: { id },
      data: { title: title.trim() },
    });

    await logActivity({
      userId: sessionUser.id,
      userName: sessionUser.name,
      userRole: sessionUser.role,
      actionType: "MEETING_RECORDING_RENAME",
      moduleName: "MEETING",
      description: `Renamed recording from "${recording.title}" to "${title.trim()}"`,
      req: request,
    });

    return NextResponse.json(updated);
  } catch (err) {
    console.error("Failed to rename recording:", err);
    return NextResponse.json({ error: "Failed to rename recording" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RecordingParams) {
  const sessionUser = await getSession();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const recording = await prisma.meetingRecording.findUnique({
      where: { id },
    });

    if (!recording) {
      return NextResponse.json({ error: "Recording not found" }, { status: 404 });
    }

    // Only owner, admin, or super admin can delete
    const isOwnerOrAdmin =
      recording.hostId === sessionUser.id ||
      sessionUser.role === "ADMIN" ||
      sessionUser.role === "SUPER_ADMIN";

    if (!isOwnerOrAdmin) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // 1. Delete from disk
    const diskPath = path.join(process.cwd(), "uploads", "recordings", recording.filePath);
    if (existsSync(diskPath)) {
      await unlink(diskPath);
    }

    // 2. Delete DB record
    await prisma.meetingRecording.delete({
      where: { id },
    });

    await logActivity({
      userId: sessionUser.id,
      userName: sessionUser.name,
      userRole: sessionUser.role,
      actionType: "MEETING_RECORDING_DELETE",
      moduleName: "MEETING",
      description: `Deleted recording "${recording.title}"`,
      req: request,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Failed to delete recording:", err);
    return NextResponse.json({ error: "Failed to delete recording" }, { status: 500 });
  }
}
