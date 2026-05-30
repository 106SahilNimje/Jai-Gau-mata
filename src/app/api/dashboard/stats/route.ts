import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const isClient = session.role === "CLIENT";
  const clientFilter = isClient ? { createdById: session.id } : undefined;

  const [ticketCount, openTickets, conversationCount, upcomingMeetings, userCount] =
    await Promise.all([
      prisma.ticket.count(clientFilter ? { where: clientFilter } : undefined),
      prisma.ticket.count({
        where: {
          status: { in: ["OPEN", "IN_PROGRESS"] },
          ...(clientFilter ?? {}),
        },
      }),
      session.role === "ADMIN"
        ? prisma.conversation.count()
        : prisma.conversation.count({
            where: { members: { some: { userId: session.id } } },
          }),
      prisma.meeting.count({
        where: {
          startTime: { gte: new Date() },
          OR: [
            { organizerId: session.id },
            { participants: { some: { userId: session.id } } },
          ],
        },
      }),
      session.role === "ADMIN" ? prisma.user.count({ where: { isActive: true } }) : 0,
    ]);

  return NextResponse.json({
    ticketCount,
    openTickets,
    conversationCount,
    upcomingMeetings,
    userCount,
  });
}
