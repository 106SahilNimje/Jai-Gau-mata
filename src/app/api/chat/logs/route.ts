import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAuthorized =
    session.role === "SUPER_ADMIN" ||
    session.role === "ADMIN" ||
    session.role === "MANAGER";

  if (!isAuthorized) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const logs = await prisma.messageActivityLog.findMany({
      orderBy: {
        timestamp: "desc",
      },
      take: 100, // retrieve the latest 100 entries for compliance/audit
    });

    return NextResponse.json(logs);
  } catch (err) {
    console.error("Error fetching message audit logs:", err);
    return NextResponse.json({ error: "Failed to load audit logs" }, { status: 500 });
  }
}
