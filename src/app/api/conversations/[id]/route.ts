import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getSocketIO } from "@/lib/io";
import { z } from "zod";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const topicId = searchParams.get("topicId");

  const conversation = await prisma.conversation.findUnique({
    where: { id },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, role: true, email: true } } },
      },
    },
  });

  if (!conversation) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const isMember = conversation.members.some((m) => m.userId === session.id);
  if (!isMember && session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const messageWhere: any = {
    conversationId: id,
  };
  if (topicId === "general") {
    messageWhere.topicId = null;
  } else if (topicId) {
    messageWhere.topicId = topicId;
  }

  // Filter out messages that the user deleted for themselves
  messageWhere.OR = [
    { deletedForUsers: null },
    { NOT: { deletedForUsers: { contains: `,${session.id},` } } },
  ];

  const messages = await prisma.message.findMany({
    where: messageWhere,
    include: {
      sender: { select: { id: true, name: true, role: true } },
      replyTo: {
        include: { sender: { select: { id: true, name: true } } },
      },
      files: true,
      receipts: {
        include: {
          user: {
            select: { id: true, name: true, role: true },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: 200,
  });

  const canViewEditHistory =
    session.role === "SUPER_ADMIN" ||
    session.role === "ADMIN" ||
    session.role === "MANAGER";

  const mappedMessages = messages.map((m) => {
    const processed = { ...m };
    if (processed.isDeleted) {
      processed.content = "This message was deleted";
      processed.fileUrl = null;
      processed.fileName = null;
      processed.fileType = null;
      processed.files = [];
    }
    if (!canViewEditHistory) {
      delete (processed as any).editHistory;
    }
    return processed;
  });

  if (isMember) {
    await prisma.conversationMember.updateMany({
      where: { conversationId: id, userId: session.id },
      data: { lastReadAt: new Date() },
    });
    // Mark messages as read
    await markConversationMessagesAsRead(id, session.id);
    // Mark matching notifications as read
    await prisma.notification.updateMany({
      where: {
        userId: session.id,
        type: "MESSAGE",
        read: false,
        link: { contains: `c=${id}` },
      },
      data: { read: true },
    });
  }

  return NextResponse.json({ ...conversation, messages: mappedMessages });
}

const patchSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  markRead: z.boolean().optional(),
});

function broadcastConversation(
  conversation: { id: string; members: { userId: string }[] } | null
) {
  if (!conversation) return;
  const io = getSocketIO();
  if (!io) return;
  io.to(`conversation:${conversation.id}`).emit("conversation:updated", conversation);
  conversation.members.forEach((m) => {
    io.to(`user:${m.userId}`).emit("conversation:updated", conversation);
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const conversation = await prisma.conversation.findUnique({
    where: { id },
    include: { members: true },
  });

  if (!conversation) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const isMember = conversation.members.some((m) => m.userId === session.id);
  const isUserAdmin = session.role === "ADMIN" || session.role === "SUPER_ADMIN";
  if (!isMember && !isUserAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const data = patchSchema.parse(body);

    if (data.name !== undefined) {
      if (conversation.type !== "GROUP") {
        return NextResponse.json(
          { error: "Only group chats can be renamed" },
          { status: 400 }
        );
      }
      await prisma.conversation.update({
        where: { id },
        data: { name: data.name, updatedAt: new Date() },
      });
    }

    if (data.markRead) {
      await prisma.conversationMember.updateMany({
        where: { conversationId: id, userId: session.id },
        data: { lastReadAt: new Date() },
      });
      // Mark messages as read
      await markConversationMessagesAsRead(id, session.id);
      // Mark matching notifications as read
      await prisma.notification.updateMany({
        where: {
          userId: session.id,
          type: "MESSAGE",
          read: false,
          link: { contains: `c=${id}` },
        },
        data: { read: true },
      });
    }

    const updated = await prisma.conversation.findUnique({
      where: { id },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, role: true } } },
        },
      },
    });

    broadcastConversation(updated);
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: "Update failed" }, { status: 400 });
  }
}

async function markConversationMessagesAsRead(conversationId: string, userId: string) {
  const now = new Date();
  const unreadMessages = await prisma.message.findMany({
    where: {
      conversationId,
      senderId: { not: userId },
      isDeleted: false,
      OR: [
        {
          receipts: {
            none: { userId },
          },
        },
        {
          receipts: {
            some: {
              userId,
              readAt: null,
            },
          },
        },
      ],
    },
    select: { id: true },
  });

  if (unreadMessages.length > 0) {
    await prisma.$transaction(
      unreadMessages.map((msg) =>
        prisma.messageReceipt.upsert({
          where: {
            messageId_userId: {
              messageId: msg.id,
              userId,
            },
          },
          create: {
            messageId: msg.id,
            userId,
            deliveredAt: now,
            readAt: now,
          },
          update: {
            deliveredAt: now,
            readAt: now,
          },
        })
      )
    );

    const io = getSocketIO();
    if (io) {
      io.to(`conversation:${conversationId}`).emit("message:read", {
        conversationId,
        userId,
        readAt: now.toISOString(),
      });
    }
  }
}
