import { PrismaClient } from "@prisma/client";

export async function getUnreadCount(
  prisma: PrismaClient,
  conversationId: string,
  userId: string,
  lastReadAt: Date | null
) {
  const since = lastReadAt ?? new Date(0);
  return prisma.message.count({
    where: {
      conversationId,
      createdAt: { gt: since },
      senderId: { not: userId },
    },
  });
}

export async function getUnreadCountsBatch(
  prisma: PrismaClient,
  userId: string
): Promise<Map<string, number>> {
  const rows = await prisma.$queryRaw<Array<{ conversationId: string; count: bigint | number }>>`
    SELECT m.conversationId as conversationId, COUNT(*) as count
    FROM Message m
    INNER JOIN ConversationMember cm
      ON cm.conversationId = m.conversationId AND cm.userId = ${userId}
    WHERE m.senderId != ${userId}
      AND m.createdAt > COALESCE(cm.lastReadAt, '1970-01-01')
    GROUP BY m.conversationId
  `;

  return new Map(rows.map((row) => [row.conversationId, Number(row.count)]));
}

export async function enrichConversationWithUnread<
  T extends {
    id: string;
    members: { userId: string; lastReadAt: Date | null }[];
  },
>(prisma: PrismaClient, conversation: T, userId: string) {
  const membership = conversation.members.find((m) => m.userId === userId);
  const lastReadAt = membership?.lastReadAt ?? null;
  const unreadCount = membership
    ? await getUnreadCount(prisma, conversation.id, userId, lastReadAt)
    : 0;

  return {
    ...conversation,
    unreadCount,
    myLastReadAt: lastReadAt,
  };
}

export async function enrichConversationsWithUnreadBatch<
  T extends {
    id: string;
    members: { userId: string; lastReadAt: Date | null }[];
  },
>(prisma: PrismaClient, conversations: T[], userId: string, isAdmin = false) {
  if (conversations.length === 0) return [];

  const unreadMap = await getUnreadCountsBatch(prisma, userId);

  return conversations.map((conv) => {
    const membership = conv.members.find((m) => m.userId === userId);
    if (!membership && isAdmin) {
      return { ...conv, unreadCount: 0, myLastReadAt: null };
    }
    return {
      ...conv,
      unreadCount: unreadMap.get(conv.id) ?? 0,
      myLastReadAt: membership?.lastReadAt ?? null,
    };
  });
}
