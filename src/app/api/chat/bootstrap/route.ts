import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { listConversationsForUser } from "@/lib/conversations-list";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [contacts, conversations] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true, id: { not: session.id } },
      select: { id: true, name: true, email: true, role: true },
      orderBy: { name: "asc" },
    }),
    listConversationsForUser(session),
  ]);

  return NextResponse.json({
    user: session,
    contacts,
    conversations,
  });
}
