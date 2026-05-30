import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getSocketIO } from "@/lib/io";
import { z } from "zod";

const createSchema = z.object({
  name: z.string().min(1).max(80),
  icon: z.string().max(8).optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const conversation = await prisma.conversation.findUnique({
    where: { id },
    include: { members: { select: { userId: true } } },
  });

  if (!conversation) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (conversation.type !== "GROUP") {
    return NextResponse.json({ error: "Topics are only for group chats" }, { status: 400 });
  }

  const isMember = conversation.members.some((m) => m.userId === session.id);
  if (!isMember && session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const topics = await prisma.conversationTopic.findMany({
    where: { conversationId: id },
    orderBy: { createdAt: "asc" },
    include: {
      _count: { select: { messages: true } },
    },
  });

  const generalCount = await prisma.message.count({
    where: { conversationId: id, topicId: null },
  });

  return NextResponse.json({
    generalCount,
    topics: topics.map((t) => ({
      id: t.id,
      name: t.name,
      icon: t.icon,
      createdAt: t.createdAt,
      messageCount: t._count.messages,
    })),
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  const conversation = await prisma.conversation.findUnique({
    where: { id },
    include: { members: { select: { userId: true } } },
  });

  if (!conversation) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (conversation.type !== "GROUP") {
    return NextResponse.json({ error: "Topics are only for group chats" }, { status: 400 });
  }

  const isMember = conversation.members.some((m) => m.userId === session.id);
  if (!isMember) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  try {
    const body = await request.json();
    const data = createSchema.parse(body);

    const topic = await prisma.conversationTopic.create({
      data: {
        conversationId: id,
        name: data.name.trim(),
        icon: data.icon || "💬",
        createdById: session.id,
      },
    });

    const io = getSocketIO();
    io?.to(`conversation:${id}`).emit("topic:created", topic);

    return NextResponse.json(topic, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
}
