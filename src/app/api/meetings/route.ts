import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { z } from "zod";
import { notifyUsers } from "@/lib/notify-api";
import { getSocketIO } from "@/lib/io";
import { logActivity } from "@/lib/audit-logger";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const start = searchParams.get("start");
  const end = searchParams.get("end");

  const where: {
    startTime?: { gte: Date; lte: Date };
    OR?: Array<{ organizerId: string } | { participants: { some: { userId: string } } }>;
  } = {};

  if (start && end) {
    where.startTime = { gte: new Date(start), lte: new Date(end) };
  }

  if (session.role !== "ADMIN") {
    where.OR = [
      { organizerId: session.id },
      { participants: { some: { userId: session.id } } },
    ];
  }

  const meetings = await prisma.meeting.findMany({
    where,
    include: {
      organizer: { select: { id: true, name: true } },
      participants: {
        include: { user: { select: { id: true, name: true, role: true } } },
      },
      recordings: {
        select: {
          id: true,
          title: true,
          duration: true,
          size: true,
          createdAt: true,
        },
      },
    },
    orderBy: { startTime: "asc" },
  });

  return NextResponse.json(meetings);
}

const meetingSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  startTime: z.string(),
  endTime: z.string(),
  participantIds: z.array(z.string()),
});

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await request.json();
    const data = meetingSchema.parse(body);

    const meeting = await prisma.meeting.create({
      data: {
        title: data.title,
        description: data.description,
        startTime: new Date(data.startTime),
        endTime: new Date(data.endTime),
        organizerId: session.id,
        meetingLink: "",
        participants: {
          create: [...new Set([session.id, ...data.participantIds])].map((userId) => ({
            userId,
          })),
        },
      },
      include: {
        organizer: { select: { id: true, name: true } },
        participants: {
          include: { user: { select: { id: true, name: true, role: true } } },
        },
      },
    });

    await logActivity({
      userId: session.id,
      userName: session.name,
      userRole: session.role,
      actionType: "MEETING_CREATED",
      moduleName: "MEETING",
      description: `Scheduled meeting "${meeting.title}" from ${new Date(meeting.startTime).toLocaleString()} to ${new Date(meeting.endTime).toLocaleString()}`,
      req: request,
    });

    const roomId = `meeting-${meeting.id}`;
    await prisma.meeting.update({
      where: { id: meeting.id },
      data: { meetingLink: roomId },
    });

    const participantIds = meeting.participants
      .map((p) => p.user.id)
      .filter((id) => id !== session.id);

    await notifyUsers(participantIds, {
      type: "MEETING",
      title: "Meeting scheduled",
      body: `${session.name} invited you to "${meeting.title}"`,
      link: "/dashboard/calendar",
    });

    const io = getSocketIO();
    if (io) {
      io.emit("meeting:scheduled", { ...meeting, meetingLink: roomId });
    }

    return NextResponse.json(
      { ...meeting, meetingLink: roomId },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create meeting" }, { status: 500 });
  }
}
