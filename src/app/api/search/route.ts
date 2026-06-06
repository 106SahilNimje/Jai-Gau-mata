import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getSearchPermissions } from "@/lib/search-permissions";
import { Prisma } from "@prisma/client";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.max(1, Math.min(100, parseInt(searchParams.get("limit") || "20", 10)));
  const skip = (page - 1) * limit;

  // Advanced Filters
  const filterUser = searchParams.get("user"); // Specific user ID to search for
  const filterRole = searchParams.get("role"); // User role (CLIENT, TEAMMATE, ADMIN, etc.)
  const filterConvType = searchParams.get("type"); // Conversation type: DIRECT or GROUP
  const filterTicketId = searchParams.get("ticketId"); // Ticket number / ID
  const filterStartDate = searchParams.get("startDate"); // Start date string (ISO)
  const filterEndDate = searchParams.get("endDate"); // End date string (ISO)
  const filterFileType = searchParams.get("fileType"); // image, video, audio, pdf, document, archive
  const filterMessageType = searchParams.get("messageType"); // text, file, voice
  const filterSender = searchParams.get("sender"); // Sender user ID

  try {
    const permissions = getSearchPermissions(session.id, session.role);

    // 1. Message query builder
    const messageWhere: Prisma.MessageWhereInput[] = [
      permissions.messagesFilter,
      q ? { content: { contains: q } } : {},
      {
        OR: [
          { deletedForUsers: null },
          { NOT: { deletedForUsers: { contains: `,${session.id},` } } }
        ]
      },
    ];

    const isUserAdmin = session.role === "ADMIN" || session.role === "SUPER_ADMIN";
    if (!isUserAdmin) {
      messageWhere.push({ isDeleted: false });
    }

    if (filterSender) {
      messageWhere.push({ senderId: filterSender });
    }
    if (filterConvType) {
      messageWhere.push({ conversation: { type: filterConvType as any } });
    }
    if (filterStartDate || filterEndDate) {
      messageWhere.push({
        createdAt: {
          ...(filterStartDate ? { gte: new Date(filterStartDate) } : {}),
          ...(filterEndDate ? { lte: new Date(filterEndDate) } : {}),
        },
      });
    }
    if (filterMessageType) {
      if (filterMessageType === "voice") {
        messageWhere.push({
          OR: [
            { fileType: { startsWith: "audio/" } },
            { fileName: { startsWith: "voice-" } }
          ]
        });
      } else if (filterMessageType === "file") {
        messageWhere.push({ fileUrl: { not: null } });
      } else if (filterMessageType === "text") {
        messageWhere.push({ fileUrl: null });
      }
    }

    // 2. File query builder
    const fileWhere: Prisma.UploadedFileWhereInput[] = [
      permissions.filesFilter,
      q ? { name: { contains: q } } : {},
    ];

    if (filterUser) {
      fileWhere.push({ uploadedById: filterUser });
    }
    if (filterTicketId) {
      fileWhere.push({ ticketId: filterTicketId });
    }
    if (filterStartDate || filterEndDate) {
      fileWhere.push({
        createdAt: {
          ...(filterStartDate ? { gte: new Date(filterStartDate) } : {}),
          ...(filterEndDate ? { lte: new Date(filterEndDate) } : {}),
        },
      });
    }
    if (filterFileType) {
      if (filterFileType === "image") {
        fileWhere.push({ type: { startsWith: "image/" } });
      } else if (filterFileType === "video") {
        fileWhere.push({ type: { startsWith: "video/" } });
      } else if (filterFileType === "audio") {
        fileWhere.push({ type: { startsWith: "audio/" } });
      } else if (filterFileType === "pdf") {
        fileWhere.push({ type: { contains: "pdf" } });
      } else if (filterFileType === "document") {
        fileWhere.push({
          OR: [
            { type: { contains: "pdf" } },
            { type: { contains: "document" } },
            { type: { contains: "text" } },
            { type: { contains: "sheet" } },
            { type: { contains: "msword" } },
            { name: { endsWith: ".txt" } },
            { name: { endsWith: ".pdf" } },
            { name: { endsWith: ".docx" } },
            { name: { endsWith: ".xlsx" } }
          ]
        });
      } else if (filterFileType === "archive") {
        fileWhere.push({
          OR: [
            { type: { contains: "zip" } },
            { type: { contains: "x-zip" } },
            { type: { contains: "compressed" } },
            { name: { endsWith: ".zip" } },
            { name: { endsWith: ".rar" } },
            { name: { endsWith: ".tar" } }
          ]
        });
      }
    }

    // 3. Ticket query builder
    const ticketWhere: Prisma.TicketWhereInput[] = [
      permissions.ticketsFilter,
      q ? {
        OR: [
          { title: { contains: q } },
          { description: { contains: q } },
        ]
      } : {},
    ];

    if (filterTicketId) {
      ticketWhere.push({ id: filterTicketId });
    }
    if (filterUser) {
      ticketWhere.push({ createdById: filterUser });
    }
    if (filterStartDate || filterEndDate) {
      ticketWhere.push({
        createdAt: {
          ...(filterStartDate ? { gte: new Date(filterStartDate) } : {}),
          ...(filterEndDate ? { lte: new Date(filterEndDate) } : {}),
        },
      });
    }

    // 4. User query builder
    const userWhere: Prisma.UserWhereInput[] = [
      permissions.usersFilter,
      q ? {
        OR: [
          { name: { contains: q } },
          { email: { contains: q } },
        ]
      } : {},
    ];

    if (filterRole) {
      userWhere.push({ role: filterRole as any });
    }

    // Execute paginated queries in parallel for high speed
    const [messages, files, tickets, users, totalMessages, totalFiles, totalTickets, totalUsers] = await Promise.all([
      prisma.message.findMany({
        where: { AND: messageWhere },
        include: {
          sender: { select: { id: true, name: true, role: true } },
          conversation: { select: { id: true, name: true, type: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.uploadedFile.findMany({
        where: { AND: fileWhere },
        include: {
          uploadedBy: { select: { id: true, name: true, role: true } },
          message: { select: { id: true, conversationId: true } },
          ticket: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.ticket.findMany({
        where: { AND: ticketWhere },
        include: {
          createdBy: { select: { id: true, name: true, role: true } },
          assignedTo: { select: { id: true, name: true, role: true } },
        },
        orderBy: { updatedAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.user.findMany({
        where: { AND: userWhere },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          avatar: true,
          isActive: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.message.count({ where: { AND: messageWhere } }),
      prisma.uploadedFile.count({ where: { AND: fileWhere } }),
      prisma.ticket.count({ where: { AND: ticketWhere } }),
      prisma.user.count({ where: { AND: userWhere } }),
    ]);

    const totalResultsCount = totalMessages + totalFiles + totalTickets + totalUsers;

    // Log the search query to database SearchLog
    await prisma.searchLog.create({
      data: {
        userId: session.id,
        query: q,
        filters: JSON.stringify({
          user: filterUser,
          role: filterRole,
          type: filterConvType,
          ticketId: filterTicketId,
          startDate: filterStartDate,
          endDate: filterEndDate,
          fileType: filterFileType,
          messageType: filterMessageType,
          sender: filterSender,
        }),
        resultsCount: totalResultsCount,
        status: "SUCCESS",
      },
    }).catch((err) => console.error("Search logging error:", err));

    return NextResponse.json({
      messages,
      files,
      tickets,
      users,
      pagination: {
        page,
        limit,
        totalMessages,
        totalFiles,
        totalTickets,
        totalUsers,
        totalResults: totalResultsCount,
      },
    });

  } catch (error) {
    console.error("Global search error:", error);

    // Log the failed search query
    await prisma.searchLog.create({
      data: {
        userId: session.id,
        query: q,
        filters: JSON.stringify({ error: String(error) }),
        resultsCount: 0,
        status: "ERROR",
      },
    }).catch((err) => console.error("Search error-logging error:", err));

    return NextResponse.json({ error: "Failed to fetch search results" }, { status: 500 });
  }
}
