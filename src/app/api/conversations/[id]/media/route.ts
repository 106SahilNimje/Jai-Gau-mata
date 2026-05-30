import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { categorizeMessages } from "@/lib/chat-media";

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

  if (!conversation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const isMember = conversation.members.some((m) => m.userId === session.id);
  if (!isMember && session.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const messages = await prisma.message.findMany({
    where: {
      conversationId: id,
      OR: [{ fileUrl: { not: null } }, { content: { contains: "http" } }],
    },
    select: {
      id: true,
      content: true,
      fileUrl: true,
      fileName: true,
      fileType: true,
      createdAt: true,
      sender: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const categorized = categorizeMessages(messages);

  return NextResponse.json({
    conversationId: id,
    type: conversation.type,
    name: conversation.name,
    ...categorized,
    counts: {
      photos: categorized.photos.length,
      docs: categorized.docs.length,
      links: categorized.links.length,
    },
  });
}
