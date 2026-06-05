import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { startOfDay, subDays } from "date-fns";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Only Admin or Super Admin can view analytics
  if (session.role !== "ADMIN" && session.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const totalSearches = await prisma.searchLog.count();

    // 1. Failed attempts count (unauthorized, errors, or zero results)
    const failedSearches = await prisma.searchLog.count({
      where: {
        OR: [
          { status: "ERROR" },
          { status: "UNAUTHORIZED" },
          { resultsCount: 0 }
        ]
      }
    });

    // 2. Search activity log (recent 50 searches)
    const activityLogs = await prisma.searchLog.findMany({
      take: 50,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { name: true, role: true, email: true } }
      }
    });

    // 3. Top searched keywords (Group and count queries in memory for DB-agnostic stability)
    const allLogs = await prisma.searchLog.findMany({
      where: {
        query: { not: "" }
      },
      select: {
        query: true
      }
    });

    const queryCounts: Record<string, number> = {};
    allLogs.forEach(log => {
      const q = log.query.trim().toLowerCase();
      if (q) {
        queryCounts[q] = (queryCounts[q] || 0) + 1;
      }
    });

    const topKeywords = Object.entries(queryCounts)
      .map(([word, count]) => ({ word, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // 4. Search volume by day (past 7 days)
    const sevenDaysAgo = startOfDay(subDays(new Date(), 7));
    const recentLogs = await prisma.searchLog.findMany({
      where: {
        createdAt: { gte: sevenDaysAgo }
      },
      select: {
        createdAt: true
      }
    });

    const dailyCounts: Record<string, number> = {};
    for (let i = 0; i < 8; i++) {
      const d = startOfDay(subDays(new Date(), i)).toISOString().split("T")[0];
      dailyCounts[d] = 0;
    }

    recentLogs.forEach(log => {
      const d = log.createdAt.toISOString().split("T")[0];
      if (dailyCounts[d] !== undefined) {
        dailyCounts[d]++;
      }
    });

    const chartData = Object.entries(dailyCounts)
      .map(([date, count]) => ({ date, count }))
      .reverse();

    return NextResponse.json({
      totalSearches,
      failedSearches,
      topKeywords,
      activityLogs,
      chartData
    });
  } catch (error) {
    console.error("Search analytics error:", error);
    return NextResponse.json({ error: "Failed to load search analytics" }, { status: 500 });
  }
}
