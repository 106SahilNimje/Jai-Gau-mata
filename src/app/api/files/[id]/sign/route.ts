import { NextRequest, NextResponse } from "next/server";
import { SignJWT } from "jose";
import { prisma } from "@/lib/prisma";
import { getSession, SessionUser } from "@/lib/auth";
import { canViewTicket } from "@/lib/ticket-permissions";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "dev-secret-change-in-production"
);

interface SignParams {
  params: Promise<{ id: string }>;
}

async function checkAccess(sessionUser: SessionUser, file: any): Promise<boolean> {
  if (sessionUser.role === "ADMIN") return true;
  if (file.uploadedById === sessionUser.id) return true;

  if (file.messageId) {
    const message = await prisma.message.findUnique({
      where: { id: file.messageId },
      include: {
        conversation: {
          include: { members: { select: { userId: true } } }
        }
      }
    });
    if (message) {
      const isMember = message.conversation.members.some((m) => m.userId === sessionUser.id);
      if (isMember) return true;
    }
  }

  if (file.ticketId) {
    const ticket = await prisma.ticket.findUnique({
      where: { id: file.ticketId }
    });
    if (ticket && canViewTicket(sessionUser, ticket)) return true;
  }

  if (file.commentId) {
    const comment = await prisma.ticketComment.findUnique({
      where: { id: file.commentId },
      include: { ticket: true }
    });
    if (comment && comment.ticket && canViewTicket(sessionUser, comment.ticket)) return true;
  }

  if (file.meetingId) {
    const meeting = await prisma.meeting.findUnique({
      where: { id: file.meetingId },
      include: { participants: true }
    });
    if (meeting) {
      if (meeting.organizerId === sessionUser.id) return true;
      const isParticipant = meeting.participants.some((p) => p.userId === sessionUser.id);
      if (isParticipant) return true;
    }
  }

  return false;
}

export async function POST(request: NextRequest, { params }: SignParams) {
  const sessionUser = await getSession();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const file = await prisma.uploadedFile.findUnique({
      where: { id }
    });

    if (!file) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const hasAccess = await checkAccess(sessionUser, file);
    if (!hasAccess) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Generate signed token valid for 15 minutes
    const token = await new SignJWT({
      id: sessionUser.id,
      email: sessionUser.email,
      name: sessionUser.name,
      role: sessionUser.role,
      fileId: id
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(JWT_SECRET);

    const signedUrl = `${file.url}?token=${token}`;

    return NextResponse.json({ signedUrl, expiresAt: Date.now() + 15 * 60 * 1000 });
  } catch (err) {
    console.error("Failed to sign URL", err);
    return NextResponse.json({ error: "Failed to generate signed URL" }, { status: 500 });
  }
}
