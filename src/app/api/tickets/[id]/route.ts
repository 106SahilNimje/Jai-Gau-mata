import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { z } from "zod";
import { canUpdateTicket } from "@/lib/ticket-permissions";
import { needsMissReason } from "@/lib/ticket-deadline";
import { notifyUser } from "@/lib/notify-api";
import { getSocketIO } from "@/lib/io";
import { logActivity } from "@/lib/audit-logger";

async function archiveCurrentDeadline(
  ticketId: string,
  assigneeId: string,
  deadline: Date,
  missedReason?: string | null
) {
  const existing = await prisma.ticketDeadlineHistory.findFirst({
    where: { ticketId, assigneeId, deadline },
  });
  if (existing) {
    if (missedReason && !existing.missedReason) {
      await prisma.ticketDeadlineHistory.update({
        where: { id: existing.id },
        data: { missedReason },
      });
    }
    return;
  }
  await prisma.ticketDeadlineHistory.create({
    data: {
      ticketId,
      assigneeId,
      deadline,
      missedReason: missedReason ?? null,
    },
  });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, name: true, role: true, email: true } },
      assignedTo: { select: { id: true, name: true, role: true, email: true } },
      files: true,
      comments: {
        include: {
          author: { select: { id: true, name: true, role: true } },
          readBy: { select: { id: true, name: true, role: true } },
          files: true,
        },
        orderBy: { createdAt: "asc" },
      },
      deadlineHistory: {
        include: { assignee: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { canViewTicket } = await import("@/lib/ticket-permissions");
  if (!canViewTicket(session, ticket)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Mark comments not written by the current user as read
  const now = new Date();
  await prisma.ticketComment.updateMany({
    where: {
      ticketId: id,
      authorId: { not: session.id },
      readAt: null,
    },
    data: {
      readAt: now,
      readById: session.id,
    },
  });

  // Update in-memory ticket comments with read receipt details for response
  ticket.comments = ticket.comments.map((comment) => {
    if (comment.authorId !== session.id && !comment.readAt) {
      return {
        ...comment,
        readAt: now,
        readById: session.id,
        readBy: {
          id: session.id,
          name: session.name,
          role: session.role,
        },
      } as any;
    }
    return comment;
  });

  return NextResponse.json(ticket);
}

const updateSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  assignedToId: z.string().nullable().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  deadline: z.string().datetime().nullable().optional(),
  missedReason: z.string().min(1).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const ticket = await prisma.ticket.findUnique({
    where: { id },
    include: {
      deadlineHistory: true,
    },
  });
  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!canUpdateTicket(session, ticket)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const data = updateSchema.parse(body);

    const nextAssigneeId =
      data.assignedToId !== undefined ? data.assignedToId : ticket.assignedToId;
    const isReassigning =
      data.assignedToId !== undefined &&
      data.assignedToId !== ticket.assignedToId;

    if (isReassigning && ticket.assignedToId && ticket.deadline) {
      const pendingMiss = needsMissReason(ticket, ticket.deadlineHistory);
      if (pendingMiss && !data.missedReason) {
        return NextResponse.json(
          { error: "Please provide a reason for missing the deadline before reassigning." },
          { status: 400 }
        );
      }
      await archiveCurrentDeadline(
        ticket.id,
        ticket.assignedToId,
        ticket.deadline,
        data.missedReason
      );
    }

    const updateData: Prisma.TicketUpdateInput = {};

    if (data.status !== undefined) updateData.status = data.status;
    if (data.priority !== undefined) updateData.priority = data.priority;
    if (data.title !== undefined) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description;

    if (isReassigning) {
      if (data.assignedToId) {
        updateData.assignedTo = { connect: { id: data.assignedToId } };
      } else {
        updateData.assignedTo = { disconnect: true };
      }
      if (data.deadline !== undefined) {
        updateData.deadline = data.deadline ? new Date(data.deadline) : null;
      } else if (data.assignedToId) {
        return NextResponse.json(
          { error: "Set a deadline for the new assignee when reassigning." },
          { status: 400 }
        );
      } else {
        updateData.deadline = null;
      }
    } else {
      if (data.assignedToId !== undefined) {
        updateData.assignedTo = data.assignedToId
          ? { connect: { id: data.assignedToId } }
          : { disconnect: true };
      }
      if (data.deadline !== undefined) {
        updateData.deadline = data.deadline ? new Date(data.deadline) : null;
      }
    }

    const updated = await prisma.ticket.update({
      where: { id },
      data: updateData,
      include: {
        createdBy: { select: { id: true, name: true, role: true } },
        assignedTo: { select: { id: true, name: true, role: true } },
        deadlineHistory: {
          include: { assignee: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    // Logging Activity
    if (data.status !== undefined && ticket.status !== updated.status) {
      await logActivity({
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: updated.status === "CLOSED"
          ? "TICKET_CLOSED"
          : (ticket.status === "CLOSED" ? "TICKET_REOPENED" : "TICKET_STATUS_CHANGE"),
        moduleName: "TICKET",
        description: `Changed ticket "${updated.title}" status from ${ticket.status} to ${updated.status}`,
        req: request,
      });
    }

    if (data.priority !== undefined && ticket.priority !== updated.priority) {
      await logActivity({
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: "TICKET_PRIORITY_CHANGE",
        moduleName: "TICKET",
        description: `Changed ticket "${updated.title}" priority from ${ticket.priority} to ${updated.priority}`,
        req: request,
      });
    }

    if (isReassigning) {
      const assigneeName = updated.assignedTo?.name || "Unassigned";
      await logActivity({
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: "TICKET_ASSIGNMENT",
        moduleName: "TICKET",
        description: `Assigned ticket "${updated.title}" to ${assigneeName}`,
        req: request,
      });
    }

    if (isReassigning && updated.assignedToId && updated.assignedToId !== session.id) {
      await notifyUser(updated.assignedToId, {
        type: "TICKET",
        title: "Ticket reassigned to you",
        body: `"${updated.title}"${updated.deadline ? ` — deadline ${updated.deadline.toLocaleString()}` : ""}`,
        link: `/dashboard/tickets/${updated.id}`,
      });
    }

    const io = getSocketIO();
    if (io) {
      io.emit("ticket:updated", updated);
    }

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Update failed" }, { status: 400 });
  }
}

const commentSchema = z.object({
  content: z.string().min(1),
  fileIds: z.array(z.string()).optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const ticket = await prisma.ticket.findUnique({ where: { id } });
  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    const body = await request.json();
    const { content, fileIds } = commentSchema.parse(body);

    const comment = await prisma.ticketComment.create({
      data: {
        content,
        ticketId: id,
        authorId: session.id,
        files: fileIds ? {
          connect: fileIds.map((fid) => ({ id: fid }))
        } : undefined,
      },
      include: {
        author: { select: { id: true, name: true, role: true } },
        files: true,
      },
    });

    await prisma.ticket.update({ where: { id }, data: { updatedAt: new Date() } });

    await logActivity({
      userId: session.id,
      userName: session.name,
      userRole: session.role,
      actionType: "TICKET_COMMENT_ADDED",
      moduleName: "TICKET",
      description: `Added comment to ticket "${ticket.title}"`,
      req: request,
    });

    if (fileIds && fileIds.length > 0) {
      await logActivity({
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: "FILE_SHARED",
        moduleName: "FILE",
        description: `Attached ${fileIds.length} files to comment on ticket "${ticket.title}"`,
        req: request,
      });
    }

    return NextResponse.json(comment, { status: 201 });
  } catch (err) {
    console.error("Failed to add comment", err);
    return NextResponse.json({ error: "Failed to add comment" }, { status: 400 });
  }
}
