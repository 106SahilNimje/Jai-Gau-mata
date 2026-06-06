import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdminOrManager =
    session.role === "SUPER_ADMIN" ||
    session.role === "ADMIN" ||
    session.role === "MANAGER";

  try {
    // 1. Fetch Call Sessions based on role permissions
    const callSessions = await prisma.callSession.findMany({
      where: isAdminOrManager
        ? undefined
        : {
            participants: {
              some: { userId: session.id },
            },
          },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        },
      },
      orderBy: {
        startedAt: "desc",
      },
      take: 50, // limit to last 50 call sessions
    });

    const sessionIds = callSessions.map((s) => s.id);

    // 2. Fetch Activity Logs for these sessions
    const activityLogs = await prisma.callActivityLog.findMany({
      where: {
        callSessionId: { in: sessionIds },
      },
      orderBy: {
        timestamp: "asc",
      },
    });

    // 3. Map logs to their respective sessions
    const mappedSessions = callSessions.map((s) => {
      const logs = activityLogs.filter((log) => log.callSessionId === s.id);
      return {
        ...s,
        activityLogs: logs,
      };
    });

    return NextResponse.json(mappedSessions);
  } catch (err) {
    console.error("Error fetching call logs:", err);
    return NextResponse.json({ error: "Failed to load call logs" }, { status: 500 });
  }
}
