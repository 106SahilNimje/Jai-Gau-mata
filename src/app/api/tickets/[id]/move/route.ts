import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { z } from "zod";
import { notifyUser } from "@/lib/notify-api";
import { canMoveTicket } from "@/lib/ticket-permissions";

const moveSchema = z.object({
  bucketId: z.string(),
  position: z.number().int().min(0),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!canMoveTicket(session, ticket)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { bucketId, position } = moveSchema.parse(body);

    const bucket = await prisma.ticketBucket.findUnique({ where: { id: bucketId } });
    if (!bucket) return NextResponse.json({ error: "Bucket not found" }, { status: 404 });

    const status = bucket.isDone
      ? "CLOSED"
      : bucket.name.toLowerCase().includes("progress")
        ? "IN_PROGRESS"
        : ticket.status === "CLOSED"
          ? "OPEN"
          : ticket.status;

    const updated = await prisma.ticket.update({
      where: { id },
      data: {
        bucketId,
        position,
        status,
        updatedAt: new Date(),
      },
      include: {
        createdBy: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
        bucket: true,
      },
    });

    const notifyIds = new Set<string>();
    if (ticket.createdById !== session.id) notifyIds.add(ticket.createdById);
    if (ticket.assignedToId && ticket.assignedToId !== session.id) {
      notifyIds.add(ticket.assignedToId);
    }
    for (const userId of notifyIds) {
      await notifyUser(userId, {
        type: "TICKET",
        title: "Ticket updated",
        body: `"${updated.title}" moved to ${bucket.name}`,
        link: `/dashboard/board`,
      });
    }

    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: "Invalid move" }, { status: 400 });
  }
}
