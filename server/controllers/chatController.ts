import { Server as SocketIOServer, Socket } from "socket.io";
import { prisma } from "../../src/lib/prisma";
import { notifyMany } from "../../src/lib/notifications-server";
import { SocketUser, onlineUsers } from "../socket/state";
import { logActivity } from "../../src/lib/audit-logger";

export async function handleJoinConversation(socket: Socket, conversationId: string) {
  socket.join(`conversation:${conversationId}`);
}

export async function handleLeaveConversation(socket: Socket, conversationId: string) {
  socket.leave(`conversation:${conversationId}`);
}

export async function handleSendMessage(
  io: SocketIOServer,
  socket: Socket,
  data: {
    conversationId: string;
    topicId?: string | null;
    content: string;
    replyToId?: string;
    fileUrl?: string;
    fileName?: string;
    fileType?: string;
    fileIds?: string[];
  }
) {
  const user = socket.data.user as SocketUser;
  try {
    let fileConnect: any = undefined;
    if (data.fileIds && data.fileIds.length > 0) {
      fileConnect = {
        connect: data.fileIds.map((id: string) => ({ id }))
      };
    } else if (data.fileUrl) {
      const uploadedFile = await prisma.uploadedFile.findUnique({
        where: { url: data.fileUrl }
      });
      if (uploadedFile) {
        fileConnect = {
          connect: { id: uploadedFile.id }
        };
      }
    }

    const message = await prisma.message.create({
      data: {
        conversationId: data.conversationId,
        topicId: data.topicId || null,
        senderId: user.id,
        content:
          data.content ||
          (data.fileType?.startsWith("audio/")
            ? "🎤 Voice message"
            : data.fileName
              ? `📎 ${data.fileName}`
              : ""),
        replyToId: data.replyToId || null,
        fileUrl: data.fileUrl || null,
        fileName: data.fileName || null,
        fileType: data.fileType || null,
        files: fileConnect,
      },
      include: {
        sender: { select: { id: true, name: true, role: true } },
        replyTo: {
          include: { sender: { select: { id: true, name: true } } },
        },
      },
    });

    // Logging Activity
    await logActivity({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: "MESSAGE_SENT",
      moduleName: "MESSAGE",
      description: `Sent message in conversation ${data.conversationId}`,
    });

    if (data.fileUrl || (data.fileIds && data.fileIds.length > 0)) {
      await logActivity({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        actionType: "FILE_SHARED",
        moduleName: "FILE",
        description: `Shared file "${data.fileName || "unnamed file"}" in conversation ${data.conversationId}`,
      });
    }

    const members = await prisma.conversationMember.findMany({
      where: {
        conversationId: data.conversationId,
        userId: { not: user.id },
      },
    });

    const now = new Date();
    const receiptRecords = members.map((m) => {
      const isOnline = onlineUsers.has(m.userId);
      return {
        messageId: message.id,
        userId: m.userId,
        deliveredAt: isOnline ? now : null,
      };
    });

    if (receiptRecords.length > 0) {
      await prisma.messageReceipt.createMany({
        data: receiptRecords,
      });
    }

    await prisma.conversation.update({
      where: { id: data.conversationId },
      data: { updatedAt: now },
    });

    io.to(`conversation:${data.conversationId}`).emit("message:new", {
      ...message,
      conversationId: data.conversationId,
      topicId: message.topicId ?? null,
      receipts: receiptRecords.map((r) => ({
        userId: r.userId,
        deliveredAt: r.deliveredAt ? r.deliveredAt.toISOString() : null,
        readAt: null,
      })),
    });

    await notifyMany(
      prisma,
      io,
      members.map((m) => m.userId),
      {
        type: "MESSAGE",
        title: `Message from ${user.name}`,
        body: (data.content || data.fileName || "New message").slice(0, 100),
        link: `/dashboard/chat?c=${data.conversationId}${
          data.topicId ? `&topic=${data.topicId}` : ""
        }`,
      }
    );
  } catch (err) {
    console.error("message:send error", err);
  }
}

export function handleTypingStart(socket: Socket, conversationId: string) {
  const user = socket.data.user as SocketUser;
  socket.to(`conversation:${conversationId}`).emit("typing:start", {
    userId: user.id,
    name: user.name,
    conversationId,
  });
}

export function handleTypingStop(socket: Socket, conversationId: string) {
  const user = socket.data.user as SocketUser;
  socket.to(`conversation:${conversationId}`).emit("typing:stop", {
    userId: user.id,
    conversationId,
  });
}
