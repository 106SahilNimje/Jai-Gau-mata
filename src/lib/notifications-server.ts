import { PrismaClient, NotificationType } from "@prisma/client";
import type { Server as SocketIOServer } from "socket.io";

export async function createNotification(
  prisma: PrismaClient,
  io: SocketIOServer | null,
  data: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    link?: string;
  }
) {
  const notification = await prisma.notification.create({ data });

  if (io) {
    io.to(`user:${data.userId}`).emit("notification:new", notification);
  }

  return notification;
}

export async function notifyMany(
  prisma: PrismaClient,
  io: SocketIOServer | null,
  userIds: string[],
  data: Omit<Parameters<typeof createNotification>[2], "userId">
) {
  const unique = [...new Set(userIds)];
  await Promise.all(
    unique.map((userId) =>
      createNotification(prisma, io, { ...data, userId })
    )
  );
}
