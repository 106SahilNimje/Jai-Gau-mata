import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const sessionUser = await getSession();
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const isStaff = sessionUser.role === "ADMIN" || sessionUser.role === "TEAMMATE";

    const files = await prisma.uploadedFile.findMany({
      where: {
        OR: [
          // 1. Files uploaded by the user
          { uploadedById: sessionUser.id },
          // 2. Files shared in conversations the user is a member of
          {
            message: {
              conversation: {
                members: {
                  some: { userId: sessionUser.id }
                }
              }
            }
          },
          // 3. Files attached directly to tickets the user can view
          isStaff
            ? { ticketId: { not: null } }
            : {
                ticket: {
                  OR: [
                    { createdById: sessionUser.id },
                    { assignedToId: sessionUser.id }
                  ]
                }
              },
          // 4. Files attached to ticket comments the user can view
          isStaff
            ? { commentId: { not: null } }
            : {
                comment: {
                  ticket: {
                    OR: [
                      { createdById: sessionUser.id },
                      { assignedToId: sessionUser.id }
                    ]
                  }
                }
              },
          // 5. Files attached to meetings the user is involved in
          {
            meeting: {
              OR: [
                { organizerId: sessionUser.id },
                { participants: { some: { userId: sessionUser.id } } }
              ]
            }
          }
        ]
      },
      include: {
        uploadedBy: { select: { id: true, name: true, role: true } },
        message: { select: { id: true, conversationId: true } },
        ticket: { select: { id: true, title: true } },
        comment: {
          select: {
            id: true,
            ticketId: true,
            ticket: { select: { title: true } }
          }
        }
      },
      orderBy: { createdAt: "desc" }
    });

    return NextResponse.json(files);
  } catch (err) {
    console.error("Failed to list files", err);
    return NextResponse.json({ error: "Failed to load files" }, { status: 500 });
  }
}
