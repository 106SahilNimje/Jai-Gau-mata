import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  
  // Pagination
  const page = parseInt(searchParams.get("page") || "1", 10);
  const limit = parseInt(searchParams.get("limit") || "50", 10);
  const skip = (page - 1) * limit;

  // Filters
  const userIdFilter = searchParams.get("userId");
  const moduleNameFilter = searchParams.get("moduleName");
  const actionTypeFilter = searchParams.get("actionType");
  const startDateStr = searchParams.get("startDate");
  const endDateStr = searchParams.get("endDate");
  const searchQuery = searchParams.get("search");

  // Construct Prisma where clause
  const where: any = {};

  // 1. Role-Based Access Scoping
  if (session.role === "SUPER_ADMIN" || session.role === "ADMIN") {
    // Access all logs
  } else if (session.role === "MANAGER") {
    // Access team-related logs (teammate / manager / developer / client actions)
    where.OR = [
      { userId: session.id },
      { NOT: { userRole: { in: ["SUPER_ADMIN", "ADMIN"] } } }
    ];
  } else if (session.role === "SUPPORT_EXECUTIVE") {
    // Access personal activity plus logs related to their assigned work (tickets)
    try {
      const assignedTickets = await prisma.ticket.findMany({
        where: { assignedToId: session.id },
        select: { title: true }
      });
      const ticketTitles = assignedTickets.map((t) => t.title).filter(Boolean);

      const orConditions: any[] = [{ userId: session.id }];
      if (ticketTitles.length > 0) {
        orConditions.push({
          moduleName: "TICKET",
          OR: ticketTitles.map((title) => ({
            description: { contains: title }
          }))
        });
      }
      where.OR = orConditions;
    } catch (err) {
      console.error("Error setting up support executive filters:", err);
      where.userId = session.id;
    }
  } else {
    // DEVELOPER / TEAMMATE / CLIENT: Access personal logs only
    where.userId = session.id;
  }

  // 2. Apply query filters
  if (userIdFilter) {
    // If the role-based scoping already restricts userId, ensure we don't violate it
    if (where.userId && where.userId !== userIdFilter) {
      // Trying to access another user's logs when restricted to personal
      return NextResponse.json({ error: "Forbidden: Scoped to personal logs only" }, { status: 403 });
    }
    where.userId = userIdFilter;
  }

  if (moduleNameFilter) {
    where.moduleName = moduleNameFilter;
  }

  if (actionTypeFilter) {
    where.actionType = actionTypeFilter;
  }

  // Date Filters
  if (startDateStr || endDateStr) {
    where.timestamp = {};
    if (startDateStr) {
      where.timestamp.gte = new Date(startDateStr);
    }
    if (endDateStr) {
      where.timestamp.lte = new Date(endDateStr);
    }
  }

  // Text Search
  if (searchQuery) {
    const searchLower = searchQuery.toLowerCase();
    where.AND = [
      ...(where.AND || []),
      {
        OR: [
          { description: { contains: searchLower } },
          { userName: { contains: searchLower } },
          { userRole: { contains: searchLower } },
          { actionType: { contains: searchLower } },
          { moduleName: { contains: searchLower } }
        ]
      }
    ];
  }

  try {
    const [logs, totalCount] = await prisma.$transaction([
      prisma.activityLog.findMany({
        where,
        orderBy: { timestamp: "desc" },
        skip,
        take: limit
      }),
      prisma.activityLog.count({ where })
    ]);

    // Summary Statistics for dashboard header
    // Total log count, security warning count, active actors
    const securityAlertCount = await prisma.activityLog.count({
      where: {
        ...where,
        moduleName: "SECURITY"
      }
    });

    return NextResponse.json({
      logs,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit)
      },
      stats: {
        totalCount,
        securityAlertCount
      }
    });
  } catch (err) {
    console.error("Failed to fetch activity logs:", err);
    return NextResponse.json({ error: "Failed to load audit logs" }, { status: 500 });
  }
}
