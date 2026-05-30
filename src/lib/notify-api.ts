import { prisma } from "@/lib/prisma";
import { getSocketIO } from "@/lib/io";
import { notifyMany, createNotification } from "@/lib/notifications-server";
import type { NotificationType } from "@prisma/client";

export async function notifyUser(
  userId: string,
  data: {
    type: NotificationType;
    title: string;
    body: string;
    link?: string;
  }
) {
  return createNotification(prisma, getSocketIO(), { ...data, userId });
}

export async function notifyUsers(
  userIds: string[],
  data: {
    type: NotificationType;
    title: string;
    body: string;
    link?: string;
  }
) {
  return notifyMany(prisma, getSocketIO(), userIds, data);
}
