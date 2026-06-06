import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

// Helper to escape CSV fields
function escapeCSV(val: string | null | undefined): string {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);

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
    where.OR = [
      { userId: session.id },
      { NOT: { userRole: { in: ["SUPER_ADMIN", "ADMIN"] } } }
    ];
  } else if (session.role === "SUPPORT_EXECUTIVE") {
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
      console.error("Error setting up support export filters:", err);
      where.userId = session.id;
    }
  } else {
    where.userId = session.id;
  }

  // Apply query filters
  if (userIdFilter) {
    if (where.userId && where.userId !== userIdFilter) {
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

  if (startDateStr || endDateStr) {
    where.timestamp = {};
    if (startDateStr) {
      where.timestamp.gte = new Date(startDateStr);
    }
    if (endDateStr) {
      where.timestamp.lte = new Date(endDateStr);
    }
  }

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
    // Fetch logs (limit to 10000 for safety)
    const logs = await prisma.activityLog.findMany({
      where,
      orderBy: { timestamp: "desc" },
      take: 10000
    });

    // Generate CSV contents
    const headers = [
      "Log ID",
      "Timestamp",
      "User ID",
      "User Name",
      "User Role",
      "Module Name",
      "Action Type",
      "Description",
      "IP Address",
      "Device Info"
    ];

    const csvRows = [headers.join(",")];

    for (const log of logs) {
      const row = [
        escapeCSV(log.id),
        escapeCSV(log.timestamp.toISOString()),
        escapeCSV(log.userId),
        escapeCSV(log.userName),
        escapeCSV(log.userRole),
        escapeCSV(log.moduleName),
        escapeCSV(log.actionType),
        escapeCSV(log.description),
        escapeCSV(log.ipAddress),
        escapeCSV(log.deviceInfo)
      ];
      csvRows.push(row.join(","));
    }

    const csvData = "\ufeff" + csvRows.join("\n"); // Include BOM for proper Excel encoding

    return new Response(csvData, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="activity_logs_${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store, no-cache, must-revalidate"
      }
    });
  } catch (err) {
    console.error("Failed to export logs:", err);
    return NextResponse.json({ error: "Failed to export logs" }, { status: 500 });
  }
}
