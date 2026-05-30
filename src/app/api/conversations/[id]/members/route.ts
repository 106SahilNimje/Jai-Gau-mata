import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getSocketIO } from "@/lib/io";
import { z } from "zod";

async function getGroupAsMember(conversationId: string) {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, role: true } } },
      },
    },
  });

  if (!conversation) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  if (conversation.type !== "GROUP") {
    return { error: NextResponse.json({ error: "Not a group chat" }, { status: 400 }) };
  }

  const isMember = conversation.members.some((m) => m.userId === session.id);
  if (!isMember && session.role !== "ADMIN") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { session, conversation };
}

function broadcastConversation(conversation: {
  id: string;
  members: { userId: string }[];
}) {
  const io = getSocketIO();
  if (!io) return;
  io.to(`conversation:${conversation.id}`).emit("conversation:updated", conversation);
  conversation.members.forEach((m) => {
    io.to(`user:${m.userId}`).emit("conversation:updated", conversation);
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const result = await getGroupAsMember(id);
  if ("error" in result && result.error) return result.error;
  const { conversation } = result as NonNullable<typeof result>;

  try {
    const { userId } = z.object({ userId: z.string() }).parse(await request.json());

    if (conversation.members.some((m) => m.userId === userId)) {
      return NextResponse.json({ error: "Already in group" }, { status: 409 });
    }

    await prisma.conversationMember.create({
      data: { conversationId: id, userId, lastReadAt: new Date() },
    });

    const io = getSocketIO();
    if (io) {
      const sockets = await io.fetchSockets();
      for (const s of sockets) {
        const u = s.data.user as { id?: string } | undefined;
        if (u?.id === userId) {
          s.join(`conversation:${id}`);
        }
      }
    }

    const updated = await prisma.conversation.findUnique({
      where: { id },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, role: true } } },
        },
      },
    });

    broadcastConversation(updated!);
    return NextResponse.json(updated);
  } catch {
    return NextResponse.json({ error: "Failed to add member" }, { status: 400 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const result = await getGroupAsMember(id);
  if ("error" in result && result.error) return result.error;
  const { session, conversation } = result as NonNullable<typeof result>;

  const userId =
    new URL(request.url).searchParams.get("userId") ?? session.id;

  const isSelf = userId === session.id;
  if (!isSelf && !conversation.members.some((m) => m.userId === session.id)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (conversation.members.length <= 2) {
    return NextResponse.json(
      { error: "Group must have at least 2 members" },
      { status: 400 }
    );
  }

  await prisma.conversationMember.deleteMany({
    where: { conversationId: id, userId },
  });

  const updated = await prisma.conversation.findUnique({
    where: { id },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, role: true } } },
      },
    },
  });

  broadcastConversation(updated!);
  getSocketIO()?.to(`user:${userId}`).emit("conversation:left", { conversationId: id });

  return NextResponse.json(updated);
}
