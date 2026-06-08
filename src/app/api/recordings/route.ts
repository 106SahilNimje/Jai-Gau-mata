import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search");
  const hostIdFilter = searchParams.get("hostId");
  const meetingIdFilter = searchParams.get("meetingId");
  const conversationIdFilter = searchParams.get("conversationId");
  const ticketIdFilter = searchParams.get("ticketId");
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");

  const isPrivileged =
    session.role === "SUPER_ADMIN" ||
    session.role === "ADMIN" ||
    session.role === "MANAGER";

  const whereClause: any = {};

  // 1. Role-based access scoping
  if (!isPrivileged) {
    whereClause.OR = [
      { hostId: session.id },
      { participants: { some: { userId: session.id } } },
    ];
  }

  // 2. Apply filters
  if (search) {
    whereClause.title = { contains: search };
  }
  if (hostIdFilter) {
    whereClause.hostId = hostIdFilter;
  }
  if (meetingIdFilter) {
    whereClause.meetingId = meetingIdFilter;
  }
  if (conversationIdFilter) {
    whereClause.conversationId = conversationIdFilter;
  }
  if (ticketIdFilter) {
    whereClause.ticketId = ticketIdFilter;
  }
  if (startDate || endDate) {
    whereClause.createdAt = {};
    if (startDate) {
      whereClause.createdAt.gte = new Date(startDate);
    }
    if (endDate) {
      whereClause.createdAt.lte = new Date(endDate);
    }
  }

  try {
    const recordings = await prisma.meetingRecording.findMany({
      where: whereClause,
      include: {
        host: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
        meeting: {
          select: {
            id: true,
            title: true,
          },
        },
        conversation: {
          select: {
            id: true,
            name: true,
          },
        },
        ticket: {
          select: {
            id: true,
            title: true,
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
      orderBy: {
        createdAt: "desc",
      },
    });

    return NextResponse.json(recordings);
  } catch (err) {
    console.error("Failed to query recordings:", err);
    return NextResponse.json({ error: "Failed to query recordings" }, { status: 500 });
  }
}
