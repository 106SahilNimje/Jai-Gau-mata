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
      OR: [
        { fileUrl: { not: null } },
        { files: { some: {} } },
        { content: { contains: "http" } }
      ],
    },
    include: {
      sender: { select: { id: true, name: true } },
      files: true,
    },
    orderBy: { createdAt: "asc" },
  });

  const flattenedMessages: any[] = [];
  for (const msg of messages) {
    if (msg.files && msg.files.length > 0) {
      for (const f of msg.files) {
        flattenedMessages.push({
          id: f.id,
          content: msg.content,
          fileUrl: f.url,
          fileName: f.name,
          fileType: f.type,
          createdAt: msg.createdAt,
          sender: msg.sender,
        });
      }
    } else if (msg.fileUrl) {
      flattenedMessages.push({
        id: msg.id,
        content: msg.content,
        fileUrl: msg.fileUrl,
        fileName: msg.fileName,
        fileType: msg.fileType,
        createdAt: msg.createdAt,
        sender: msg.sender,
      });
    } else {
      flattenedMessages.push({
        id: msg.id,
        content: msg.content,
        fileUrl: null,
        fileName: null,
        fileType: null,
        createdAt: msg.createdAt,
        sender: msg.sender,
      });
    }
  }

  const categorized = categorizeMessages(flattenedMessages);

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
