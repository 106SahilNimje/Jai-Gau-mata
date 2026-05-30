import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { z } from "zod";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "CLIENT") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    const body = await request.json();
    const data = z
      .object({
        name: z.string().min(1).optional(),
        color: z.string().optional(),
        order: z.number().optional(),
        isDone: z.boolean().optional(),
      })
      .parse(body);

    const bucket = await prisma.ticketBucket.update({
      where: { id },
      data,
    });

    return NextResponse.json(bucket);
  } catch {
    return NextResponse.json({ error: "Failed to update bucket" }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role === "CLIENT") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  const firstBucket = await prisma.ticketBucket.findFirst({
    where: { id: { not: id } },
    orderBy: { order: "asc" },
  });

  if (!firstBucket) {
    return NextResponse.json({ error: "Cannot delete the only bucket" }, { status: 400 });
  }

  await prisma.ticket.updateMany({
    where: { bucketId: id },
    data: { bucketId: firstBucket.id },
  });

  await prisma.ticketBucket.delete({ where: { id } });

  return NextResponse.json({ success: true });
}
