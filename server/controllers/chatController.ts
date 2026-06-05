import { Server as SocketIOServer, Socket } from "socket.io";
import { prisma } from "../../src/lib/prisma";
import { notifyMany } from "../../src/lib/notifications-server";
import { SocketUser } from "../socket/state";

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

    await prisma.conversation.update({
      where: { id: data.conversationId },
      data: { updatedAt: new Date() },
    });

    io.to(`conversation:${data.conversationId}`).emit("message:new", {
      ...message,
      conversationId: data.conversationId,
      topicId: message.topicId ?? null,
    });

    const members = await prisma.conversationMember.findMany({
      where: {
        conversationId: data.conversationId,
        userId: { not: user.id },
      },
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
