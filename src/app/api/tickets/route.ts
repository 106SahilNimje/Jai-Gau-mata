import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { z } from "zod";
import { notifyUsers } from "@/lib/notify-api";
import { getSocketIO } from "@/lib/io";
import { logActivity } from "@/lib/audit-logger";

const ticketSchema = z.object({
  title: z.string().min(1),
  description: z.string().min(1),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  assignedToId: z.string().optional(),
  deadline: z.string().datetime().optional(),
  fileIds: z.array(z.string()).optional(),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const where =
    session.role === "ADMIN" || session.role === "TEAMMATE"
      ? {}
      : { createdById: session.id };

  const tickets = await prisma.ticket.findMany({
    where,
    include: {
      createdBy: { select: { id: true, name: true, role: true } },
      assignedTo: { select: { id: true, name: true, role: true } },
      _count: { select: { comments: true } },
    },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json(tickets);
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await request.json();
    const data = ticketSchema.parse(body);

    const defaultBucket =
      (await prisma.ticketBucket.findFirst({
        where: { isDone: false },
        orderBy: { order: "asc" },
      })) ??
      (await prisma.ticketBucket.findFirst({ orderBy: { order: "asc" } }));

    const bucketTicketCount = defaultBucket
      ? await prisma.ticket.count({ where: { bucketId: defaultBucket.id } })
      : 0;

    const ticket = await prisma.ticket.create({
      data: {
        title: data.title,
        description: data.description,
        priority: data.priority || "MEDIUM",
        createdById: session.id,
        assignedToId: data.assignedToId,
        deadline: data.deadline ? new Date(data.deadline) : null,
        bucketId: defaultBucket?.id,
        position: bucketTicketCount,
        files: data.fileIds ? {
          connect: data.fileIds.map((id) => ({ id }))
        } : undefined,
      },
      include: {
        createdBy: { select: { id: true, name: true, role: true } },
        assignedTo: { select: { id: true, name: true, role: true } },
        files: true,
      },
    });

    await logActivity({
      userId: session.id,
      userName: session.name,
      userRole: session.role,
      actionType: "TICKET_CREATION",
      moduleName: "TICKET",
      description: `Created ticket "${ticket.title}" (Priority: ${ticket.priority})`,
      req: request,
    });

    if (data.fileIds && data.fileIds.length > 0) {
      await logActivity({
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: "FILE_SHARED",
        moduleName: "FILE",
        description: `Attached ${data.fileIds.length} files to ticket "${ticket.title}"`,
        req: request,
      });
    }

    const notifyIds: string[] = [];
    if (data.assignedToId && data.assignedToId !== session.id) {
      notifyIds.push(data.assignedToId);
    }
    const admins = await prisma.user.findMany({
      where: { role: "ADMIN", isActive: true, id: { not: session.id } },
      select: { id: true },
    });
    notifyIds.push(...admins.map((a) => a.id));

    await notifyUsers([...new Set(notifyIds)], {
      type: "TICKET",
      title: "New ticket",
      body: `${session.name} created: ${ticket.title}`,
      link: `/dashboard/tickets/${ticket.id}`,
    });

    const io = getSocketIO();
    if (io) {
      io.emit("ticket:created", ticket);
    }

    return NextResponse.json(ticket, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create ticket" }, { status: 500 });
  }
}
