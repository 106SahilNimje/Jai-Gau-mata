import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const startDateStr = searchParams.get("startDate");
  const endDateStr = searchParams.get("endDate");

  const startDate = startDateStr ? new Date(startDateStr) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const endDate = endDateStr ? new Date(endDateStr) : new Date();

  // Role Scoping for CSV data access
  let ticketWhereClause: any = {
    createdAt: { gte: startDate, lte: endDate }
  };

  if (session.role === "CLIENT" || session.role === "DEVELOPER" || session.role === "MANAGER") {
    ticketWhereClause.OR = [
      { createdById: session.id },
      { assignedToId: session.id }
    ];
  }

  try {
    const tickets = await prisma.ticket.findMany({
      where: ticketWhereClause,
      include: {
        createdBy: { select: { name: true } },
        assignedTo: { select: { name: true } }
      },
      orderBy: { createdAt: "desc" }
    });

    const csvRows = [
      [
        "Ticket ID",
        "Title",
        "Status",
        "Priority",
        "Created By",
        "Assigned To",
        "Created At",
        "Updated At",
        "Resolution Hours"
      ].join(",")
    ];

    tickets.forEach(t => {
      let resolutionHours = "";
      if (t.status === "RESOLVED" || t.status === "CLOSED") {
        const diffMs = t.updatedAt.getTime() - t.createdAt.getTime();
        resolutionHours = (diffMs / (1000 * 60 * 60)).toFixed(1);
      }

      const row = [
        `"${t.id}"`,
        `"${t.title.replace(/"/g, '""')}"`,
        `"${t.status}"`,
        `"${t.priority}"`,
        `"${t.createdBy.name.replace(/"/g, '""')}"`,
        `"${t.assignedTo?.name.replace(/"/g, '""') || "Unassigned"}"`,
        `"${t.createdAt.toISOString()}"`,
        `"${t.updatedAt.toISOString()}"`,
        `"${resolutionHours}"`
      ];
      csvRows.push(row.join(","));
    });

    const csvString = csvRows.join("\n");

    return new NextResponse(csvString, {
      status: 200,
      headers: {
        "Content-Type": "text/csv",
        "Content-Disposition": `attachment; filename="dashboard_analytics_${new Date().toISOString().split("T")[0]}.csv"`
      }
    });
  } catch (err) {
    console.error("CSV export failed", err);
    return NextResponse.json({ error: "CSV export failed" }, { status: 500 });
  }
}
