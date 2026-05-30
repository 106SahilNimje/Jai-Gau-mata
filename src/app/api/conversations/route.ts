import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

import { getSession } from "@/lib/auth";

import { getSocketIO } from "@/lib/io";

import { listConversationsForUser } from "@/lib/conversations-list";

import { z } from "zod";



export async function GET() {

  const session = await getSession();

  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });



  const conversations = await listConversationsForUser(session);

  return NextResponse.json(conversations);

}



const createSchema = z.object({

  type: z.enum(["DIRECT", "GROUP"]),

  name: z.string().optional(),

  memberIds: z.array(z.string()).min(1),

});



export async function POST(request: NextRequest) {

  const session = await getSession();

  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });



  try {

    const body = await request.json();

    const data = createSchema.parse(body);



    const allMemberIds = [...new Set([session.id, ...data.memberIds])];



    if (data.type === "DIRECT" && allMemberIds.length === 2) {

      const existing = await prisma.conversation.findFirst({

        where: {

          type: "DIRECT",

          AND: allMemberIds.map((uid) => ({

            members: { some: { userId: uid } },

          })),

          members: { every: { userId: { in: allMemberIds } } },

        },

        include: {

          members: {

            include: { user: { select: { id: true, name: true, role: true } } },

          },

        },

      });



      if (existing) return NextResponse.json(existing);

    }



    const conversation = await prisma.conversation.create({

      data: {

        type: data.type,

        name: data.name,

        members: {

          create: allMemberIds.map((userId) => ({

            userId,

            lastReadAt: userId === session.id ? new Date() : null,

          })),

        },

      },

      include: {

        members: {

          include: { user: { select: { id: true, name: true, role: true } } },

        },

      },

    });



    const io = getSocketIO();

    if (io) {

      const sockets = await io.fetchSockets();

      for (const s of sockets) {

        const u = s.data.user as { id?: string } | undefined;

        if (u?.id && allMemberIds.includes(u.id)) {

          s.join(`conversation:${conversation.id}`);

        }

      }

    }



    return NextResponse.json(conversation, { status: 201 });

  } catch (err) {

    if (err instanceof z.ZodError) {

      return NextResponse.json({ error: "Invalid input" }, { status: 400 });

    }

    return NextResponse.json({ error: "Failed to create conversation" }, { status: 500 });

  }

}

