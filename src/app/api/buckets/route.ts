import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { z } from "zod";
import { boardTicketsWhere } from "@/lib/ticket-permissions";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ticketFilter = boardTicketsWhere(session);

  const buckets = await prisma.ticketBucket.findMany({
    orderBy: { order: "asc" },
    include: {
      tickets: {
        where: ticketFilter,
        include: {
          createdBy: { select: { id: true, name: true } },
          assignedTo: { select: { id: true, name: true } },
        },
        orderBy: { position: "asc" },
      },
    },
  });

  return NextResponse.json(buckets);
}

const createSchema = z.object({
  name: z.string().min(1),
  color: z.string().optional(),
  isDone: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "CLIENT") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const data = createSchema.parse(body);

    const maxOrder = await prisma.ticketBucket.aggregate({ _max: { order: true } });
    const order = (maxOrder._max.order ?? -1) + 1;

    const bucket = await prisma.ticketBucket.create({
      data: {
        name: data.name,
        color: data.color || "#6366f1",
        isDone: data.isDone ?? false,
        order,
      },
    });

    return NextResponse.json(bucket, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create bucket" }, { status: 500 });
  }
}
