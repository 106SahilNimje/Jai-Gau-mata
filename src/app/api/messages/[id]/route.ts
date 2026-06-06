import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getSocketIO } from "@/lib/io";
import { z } from "zod";
import fs from "fs/promises";
import path from "path";
import { logActivity } from "@/lib/audit-logger";

const patchSchema = z.object({
  content: z.string().min(1),
});

const deleteSchema = z.object({
  deleteOption: z.enum(["me", "everyone"]),
  deleteFiles: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  try {
    const body = await request.json();
    const { content: newContent } = patchSchema.parse(body);

    const message = await prisma.message.findUnique({
      where: { id },
      include: { files: true },
    });

    if (!message) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    if (message.isDeleted) {
      return NextResponse.json({ error: "Cannot edit a deleted message" }, { status: 400 });
    }

    // Only edit own messages
    if (message.senderId !== session.id) {
      return NextResponse.json({ error: "Forbidden: Cannot edit others' messages" }, { status: 403 });
    }

    // Deletion/Editing time window constraint (Configurable via DELETE_TIME_WINDOW_MINS env or default to 15)
    const isUserAdmin = session.role === "ADMIN" || session.role === "SUPER_ADMIN";
    const WINDOW_MINUTES = process.env.DELETE_TIME_WINDOW_MINS ? parseInt(process.env.DELETE_TIME_WINDOW_MINS, 10) : 15;
    const isExpired = Date.now() - new Date(message.createdAt).getTime() > WINDOW_MINUTES * 60 * 1000;

    if (!isUserAdmin && isExpired) {
      return NextResponse.json({ error: `Editing window has expired (${WINDOW_MINUTES} minutes limit)` }, { status: 400 });
    }

    // Save previous version in edit history
    const history = message.editHistory ? JSON.parse(message.editHistory) : [];
    history.push({
      content: message.content,
      editedBy: session.id,
      editedAt: new Date().toISOString(),
    });

    const updatedMessage = await prisma.message.update({
      where: { id },
      data: {
        content: newContent,
        isEdited: true,
        editedAt: new Date(),
        editHistory: JSON.stringify(history),
      },
      include: {
        sender: { select: { id: true, name: true, role: true } },
        replyTo: {
          include: { sender: { select: { id: true, name: true } } },
        },
        files: true,
      },
    });

    // Create activity audit log
    await prisma.messageActivityLog.create({
      data: {
        messageId: id,
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: "EDIT",
        oldContent: message.content,
        newContent: newContent,
      },
    });

    await logActivity({
      userId: session.id,
      userName: session.name,
      userRole: session.role,
      actionType: "MESSAGE_EDITED",
      moduleName: "MESSAGE",
      description: `User ${session.name} edited a message in conversation ${message.conversationId}`,
      req: request,
    });

    // Realtime notification sync
    const io = getSocketIO();
    if (io) {
      io.to(`conversation:${message.conversationId}`).emit("message:updated", updatedMessage);
    }

    return NextResponse.json(updatedMessage);
  } catch (err) {
    console.error("Message PATCH error:", err);
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid content" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to edit message" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;

  try {
    const body = await request.json();
    const { deleteOption, deleteFiles } = deleteSchema.parse(body);

    const message = await prisma.message.findUnique({
      where: { id },
      include: { files: true },
    });

    if (!message) {
      return NextResponse.json({ error: "Message not found" }, { status: 404 });
    }

    const isUserAdmin = session.role === "ADMIN" || session.role === "SUPER_ADMIN";

    if (deleteOption === "me") {
      // Deleting only for this user
      // Verify conversation membership
      const isMember = await prisma.conversationMember.findUnique({
        where: { conversationId_userId: { conversationId: message.conversationId, userId: session.id } }
      });
      if (!isMember && !isUserAdmin) {
        return NextResponse.json({ error: "Forbidden: Not conversation member" }, { status: 403 });
      }

      let updatedDeletedForUsers = message.deletedForUsers || ",";
      if (!updatedDeletedForUsers.includes(`,${session.id},`)) {
        updatedDeletedForUsers += `${session.id},`;
      }

      await prisma.message.update({
        where: { id },
        data: { deletedForUsers: updatedDeletedForUsers }
      });

      // Audit Log
      await prisma.messageActivityLog.create({
        data: {
          messageId: id,
          userId: session.id,
          userName: session.name,
          userRole: session.role,
          actionType: "DELETE_FOR_ME",
          oldContent: message.content,
        },
      });

      await logActivity({
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: "MESSAGE_DELETED",
        moduleName: "MESSAGE",
        description: `User ${session.name} deleted a message for themselves in conversation ${message.conversationId}`,
        req: request,
      });

      return NextResponse.json({ success: true });
    } else {
      // Delete for Everyone
      // Authorization Check:
      // Author can delete own message (subject to time window, unless Admin/Super Admin)
      // Admins/Super Admins can delete anyone's messages (no time limit)
      const isAuthor = message.senderId === session.id;

      if (!isAuthor && !isUserAdmin) {
        return NextResponse.json({ error: "Forbidden: Cannot delete others' messages" }, { status: 403 });
      }

      const WINDOW_MINUTES = process.env.DELETE_TIME_WINDOW_MINS ? parseInt(process.env.DELETE_TIME_WINDOW_MINS, 10) : 15;
      const isExpired = Date.now() - new Date(message.createdAt).getTime() > WINDOW_MINUTES * 60 * 1000;

      if (!isUserAdmin && isExpired) {
        return NextResponse.json({ error: `Deletion window has expired (${WINDOW_MINUTES} minutes limit)` }, { status: 400 });
      }

      // Handle attachment deletion
      if (deleteFiles && message.files && message.files.length > 0) {
        for (const file of message.files) {
          const filePath = path.join(process.cwd(), "uploads", file.filePath);
          try {
            await fs.unlink(filePath);
          } catch (err) {
            console.error("Failed to delete file from disk:", filePath, err);
          }
          // Remove relation from database
          await prisma.uploadedFile.delete({
            where: { id: file.id }
          });
        }
      }

      // Perform soft delete
      const updatedMessage = await prisma.message.update({
        where: { id },
        data: {
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: session.id,
        },
        include: {
          sender: { select: { id: true, name: true, role: true } },
          replyTo: {
            include: { sender: { select: { id: true, name: true } } },
          },
          files: true,
        },
      });

      // Audit Log
      const isModeratorDelete = !isAuthor && isUserAdmin;
      await prisma.messageActivityLog.create({
        data: {
          messageId: id,
          userId: session.id,
          userName: session.name,
          userRole: session.role,
          actionType: isModeratorDelete ? "MODERATOR_DELETE" : "DELETE_FOR_EVERYONE",
          oldContent: message.content,
        },
      });

      await logActivity({
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: "MESSAGE_DELETED",
        moduleName: "MESSAGE",
        description: isModeratorDelete
          ? `Moderator ${session.name} deleted a message for everyone in conversation ${message.conversationId}`
          : `User ${session.name} deleted a message for everyone in conversation ${message.conversationId}`,
        req: request,
      });

      // Realtime notification sync
      const io = getSocketIO();
      if (io) {
        io.to(`conversation:${message.conversationId}`).emit("message:deleted", {
          id: message.id,
          conversationId: message.conversationId,
          isDeleted: true,
          deletedAt: updatedMessage.deletedAt,
          deletedBy: updatedMessage.deletedBy,
          content: "This message was deleted",
          files: [],
          fileUrl: null,
          fileName: null,
          fileType: null,
        });
      }

      return NextResponse.json(updatedMessage);
    }
  } catch (err) {
    console.error("Message DELETE error:", err);
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to delete message" }, { status: 500 });
  }
}
