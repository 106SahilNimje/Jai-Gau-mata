import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.id },
      select: { isTwoFactorEnabled: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ isTwoFactorEnabled: user.isTwoFactorEnabled });
  } catch (err) {
    console.error("2FA status route error:", err);
    return NextResponse.json({ error: "Failed to get 2FA status" }, { status: 500 });
  }
}
