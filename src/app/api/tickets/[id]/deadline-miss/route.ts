import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { z } from "zod";
import { needsMissReason } from "@/lib/ticket-deadline";

const missSchema = z.object({
  reason: z.string().min(1).max(2000),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: { deadlineHistory: true },
  });

  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (ticket.assignedToId !== session.id) {
    return NextResponse.json(
      { error: "Only the current assignee can submit a missed-deadline reason." },
      { status: 403 }
    );
  }

  if (!needsMissReason(ticket, ticket.deadlineHistory)) {
    return NextResponse.json(
      { error: "No overdue deadline requires a reason, or one was already submitted." },
      { status: 400 }
    );
  }

  if (!ticket.deadline) {
    return NextResponse.json({ error: "This ticket has no deadline." }, { status: 400 });
  }

  try {
    const { reason } = missSchema.parse(await request.json());

    const existing = await prisma.ticketDeadlineHistory.findFirst({
      where: {
        ticketId: id,
        assigneeId: ticket.assignedToId!,
        deadline: ticket.deadline,
      },
    });

    if (existing) {
      await prisma.ticketDeadlineHistory.update({
        where: { id: existing.id },
        data: { missedReason: reason },
      });
    } else {
      await prisma.ticketDeadlineHistory.create({
        data: {
          ticketId: id,
          assigneeId: ticket.assignedToId!,
          deadline: ticket.deadline,
          missedReason: reason,
        },
      });
    }

    const updated = await prisma.ticket.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, name: true, role: true } },
        assignedTo: { select: { id: true, name: true, role: true } },
        deadlineHistory: {
          include: { assignee: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    const notifyIds = new Set<string>();
    if (ticket.createdById !== session.id) notifyIds.add(ticket.createdById);
    const admins = await prisma.user.findMany({
      where: { role: "ADMIN", isActive: true, id: { not: session.id } },
      select: { id: true },
    });
    admins.forEach((a) => notifyIds.add(a.id));

    for (const userId of notifyIds) {
      const { notifyUser } = await import("@/lib/notify-api");
      await notifyUser(userId, {
        type: "TICKET",
        title: "Deadline missed",
        body: `${session.name} missed deadline on "${ticket.title}": ${reason.slice(0, 80)}`,
        link: `/dashboard/tickets/${ticket.id}`,
      });
    }

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to save reason" }, { status: 400 });
  }
}
