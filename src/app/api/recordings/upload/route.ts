import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSocketIO } from "@/lib/io";
import { logActivity } from "@/lib/audit-logger";

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const roomId = formData.get("roomId") as string | null;
    const durationStr = formData.get("duration") as string | null;
    const title = formData.get("title") as string | null;
    const hostId = formData.get("hostId") as string | null;
    const participantIdsStr = formData.get("participantIds") as string | null;

    if (!file || !roomId || !hostId) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const duration = durationStr ? parseInt(durationStr, 10) : 0;
    const participantIds: string[] = participantIdsStr ? JSON.parse(participantIdsStr) : [];

    // Save to private uploads/recordings directory
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const recordingId = crypto.randomUUID();
    const safeName = `${recordingId}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const uploadDir = path.join(process.cwd(), "uploads", "recordings");

    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, safeName), buffer);

    const fileUrl = `/api/recordings/download/${recordingId}`;

    // Parse associations from roomId
    let meetingId: string | null = null;
    let conversationId: string | null = null;
    let ticketId: string | null = null;

    if (roomId.startsWith("meeting-")) {
      meetingId = roomId.substring("meeting-".length);
      const exists = await prisma.meeting.findUnique({ where: { id: meetingId } });
      if (!exists) meetingId = null;
    } else if (roomId.startsWith("call-")) {
      const parts = roomId.split("-");
      if (parts.length >= 2) {
        conversationId = parts[1];
        const exists = await prisma.conversation.findUnique({ where: { id: conversationId } });
        if (!exists) conversationId = null;
      }
    } else if (roomId.startsWith("ticket-")) {
      const parts = roomId.split("-");
      if (parts.length >= 2) {
        ticketId = parts[1];
        const exists = await prisma.ticket.findUnique({ where: { id: ticketId } });
        if (!exists) ticketId = null;
      }
    }

    // Create recording database record
    const recording = await prisma.meetingRecording.create({
      data: {
        id: recordingId,
        roomId,
        meetingId,
        conversationId,
        ticketId,
        title: title || `Call Recording - ${new Date().toLocaleString()}`,
        fileUrl,
        filePath: safeName,
        size: file.size,
        duration,
        hostId,
      },
    });

    // Create RecordingParticipant records
    if (participantIds.length > 0) {
      const uniqueParticipants = Array.from(new Set(participantIds));
      const users = await prisma.user.findMany({
        where: { id: { in: uniqueParticipants } },
        select: { id: true },
      });
      const validUserIds = users.map((u) => u.id);

      await prisma.recordingParticipant.createMany({
        data: validUserIds.map((userId) => ({
          recordingId,
          userId,
        })),
        skipDuplicates: true,
      });
    }

    // Log recording upload
    await logActivity({
      userId: session.id,
      userName: session.name,
      userRole: session.role,
      actionType: "MEETING_RECORDING_UPLOAD",
      moduleName: "MEETING",
      description: `Uploaded meeting recording "${recording.title}" (${(recording.size / (1024 * 1024)).toFixed(2)} MB)`,
      req: request,
    });

    // Post system message to conversation if chat ongoing
    if (conversationId) {
      const formatDuration = (sec: number) => {
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return `${m}:${s < 10 ? "0" : ""}${s}`;
      };
      
      const hostUser = await prisma.user.findUnique({
        where: { id: hostId },
        select: { name: true },
      });

      const hostName = hostUser?.name || "User";
      const systemMessageContent = `🎬 Meeting Recording Available: "${recording.title}" (Duration: ${formatDuration(duration)}) - Recorded by ${hostName}`;

      const systemMessage = await prisma.message.create({
        data: {
          conversationId,
          senderId: hostId,
          content: systemMessageContent,
          fileUrl,
          fileName: `${recording.title}.webm`,
          fileType: "video/webm",
        },
        include: {
          sender: { select: { id: true, name: true, role: true } },
          replyTo: {
            include: { sender: { select: { id: true, name: true } } },
          },
        },
      });

      const io = getSocketIO();
      if (io) {
        io.to(`conversation:${conversationId}`).emit("message:new", {
          ...systemMessage,
          conversationId,
          topicId: null,
          receipts: [],
        });
      }
    }

    // Emit realtime Socket.io notice to room that recording is completed/available
    const io = getSocketIO();
    if (io) {
      io.to(`call:${roomId}`).emit("call:recording-completed", {
        recordingId: recording.id,
        roomId,
        title: recording.title,
        fileUrl,
      });
    }

    return NextResponse.json({
      success: true,
      recordingId: recording.id,
      fileUrl,
    });

  } catch (err) {
    console.error("Recording upload failed", err);
    return NextResponse.json({ error: "Recording upload failed" }, { status: 500 });
  }
}
