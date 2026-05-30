import { prisma } from "@/lib/prisma";
import { enrichConversationsWithUnreadBatch } from "@/lib/conversation-unread";
import type { SessionUser } from "@/lib/auth";

const memberInclude = {
  members: {
    include: {
      user: { select: { id: true, name: true, role: true } },
    },
  },
  messages: {
    take: 1,
    orderBy: { createdAt: "desc" as const },
    include: { sender: { select: { id: true, name: true } } },
  },
};

export async function listConversationsForUser(session: SessionUser) {
  const where =
    session.role === "ADMIN"
      ? {}
      : { members: { some: { userId: session.id } } };

  const conversations = await prisma.conversation.findMany({
    where,
    include: memberInclude,
    orderBy: { updatedAt: "desc" },
  });

  return enrichConversationsWithUnreadBatch(
    prisma,
    conversations,
    session.id,
    session.role === "ADMIN"
  );
}
