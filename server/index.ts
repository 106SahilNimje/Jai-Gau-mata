import { createServer } from "http";
import { parse } from "url";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { jwtVerify } from "jose";
import { PrismaClient } from "@prisma/client";
import { createNotification, notifyMany } from "../src/lib/notifications-server";
import { setSocketIO } from "../src/lib/io";

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

const prisma = new PrismaClient();
const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "dev-secret-change-in-production"
);

interface SocketUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

const onlineUsers = new Map<string, string>();
const callRooms = new Map<string, Set<string>>();
const callRoomMeta = new Map<
  string,
  { conversationId?: string; isGroup?: boolean }
>();

function getParticipantsInCallRoom(
  io: SocketIOServer,
  roomId: string
): { id: string; name: string }[] {
  const memberIds = callRooms.get(roomId);
  if (!memberIds?.size) return [];
  const participants: { id: string; name: string }[] = [];
  for (const socket of io.sockets.sockets.values()) {
    const u = socket.data.user as SocketUser | undefined;
    if (u && memberIds.has(u.id)) {
      participants.push({ id: u.id, name: u.name });
    }
  }
  return participants;
}

function broadcastCallRoomState(io: SocketIOServer, roomId: string) {
  const participants = getParticipantsInCallRoom(io, roomId);
  const meta = callRoomMeta.get(roomId);
  const payload = {
    roomId,
    participants,
    conversationId: meta?.conversationId ?? null,
    isGroup: meta?.isGroup ?? false,
  };

  io.to(`call:${roomId}`).emit("call:room-state", payload);

  if (meta?.conversationId) {
    if (participants.length > 0) {
      io.to(`conversation:${meta.conversationId}`).emit("call:ongoing", payload);
    } else {
      io.to(`conversation:${meta.conversationId}`).emit("call:ended", { roomId });
      callRooms.delete(roomId);
      callRoomMeta.delete(roomId);
    }
  } else if (participants.length === 0) {
    callRooms.delete(roomId);
    callRoomMeta.delete(roomId);
  }
}

function removeUserFromAllCallRooms(
  io: SocketIOServer,
  socket: import("socket.io").Socket,
  userId: string
) {
  for (const [roomId, members] of callRooms.entries()) {
    if (members.has(userId)) {
      members.delete(userId);
      socket.leave(`call:${roomId}`);
      broadcastCallRoomState(io, roomId);
    }
  }
}

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const parsedUrl = parse(req.url!, true);
    handle(req, res, parsedUrl);
  });

  const io = new SocketIOServer(httpServer, {
    cors: { origin: "*", methods: ["GET", "POST"] },
    path: "/socket.io",
  });
  setSocketIO(io);

  io.use(async (socket, next) => {
    const token = socket.handshake.auth.token as string;
    if (!token) return next(new Error("Authentication required"));
    try {
      const { payload } = await jwtVerify(token, JWT_SECRET);
      socket.data.user = payload as unknown as SocketUser;
      next();
    } catch {
      next(new Error("Invalid token"));
    }
  });

  io.on("connection", async (socket) => {
    const user = socket.data.user as SocketUser;
    onlineUsers.set(user.id, socket.id);
    socket.join(`user:${user.id}`);

    const memberships = await prisma.conversationMember.findMany({
      where: { userId: user.id },
      select: { conversationId: true },
    });
    for (const m of memberships) {
      socket.join(`conversation:${m.conversationId}`);
    }

    io.emit("user:online", { userId: user.id, name: user.name });

    socket.on("conversation:join", (conversationId: string) => {
      socket.join(`conversation:${conversationId}`);
    });

    socket.on("conversation:leave", (conversationId: string) => {
      socket.leave(`conversation:${conversationId}`);
    });

    socket.on(
      "message:send",
      async (data: {
        conversationId: string;
        topicId?: string | null;
        content: string;
        replyToId?: string;
        fileUrl?: string;
        fileName?: string;
        fileType?: string;
      }) => {
        try {
          const message = await prisma.message.create({
            data: {
              conversationId: data.conversationId,
              topicId: data.topicId || null,
              senderId: user.id,
              content:
                data.content ||
                (data.fileType?.startsWith("audio/")
                  ? "🎤 Voice message"
                  : data.fileName
                    ? `📎 ${data.fileName}`
                    : ""),
              replyToId: data.replyToId || null,
              fileUrl: data.fileUrl || null,
              fileName: data.fileName || null,
              fileType: data.fileType || null,
            },
            include: {
              sender: { select: { id: true, name: true, role: true } },
              replyTo: {
                include: { sender: { select: { id: true, name: true } } },
              },
            },
          });

          await prisma.conversation.update({
            where: { id: data.conversationId },
            data: { updatedAt: new Date() },
          });

          io.to(`conversation:${data.conversationId}`).emit("message:new", {
            ...message,
            conversationId: data.conversationId,
            topicId: message.topicId ?? null,
          });

          const members = await prisma.conversationMember.findMany({
            where: {
              conversationId: data.conversationId,
              userId: { not: user.id },
            },
          });

          await notifyMany(
            prisma,
            io,
            members.map((m) => m.userId),
            {
              type: "MESSAGE",
              title: `Message from ${user.name}`,
              body: (data.content || data.fileName || "New message").slice(0, 100),
              link: `/dashboard/chat?c=${data.conversationId}${
                data.topicId ? `&topic=${data.topicId}` : ""
              }`,
            }
          );
        } catch (err) {
          console.error("message:send error", err);
        }
      }
    );

    socket.on("typing:start", (conversationId: string) => {
      socket.to(`conversation:${conversationId}`).emit("typing:start", {
        userId: user.id,
        name: user.name,
        conversationId,
      });
    });

    socket.on("typing:stop", (conversationId: string) => {
      socket.to(`conversation:${conversationId}`).emit("typing:stop", {
        userId: user.id,
        conversationId,
      });
    });

    socket.on(
      "call:initiate",
      async (data: {
        targetUserId: string;
        roomId: string;
        conversationId?: string;
        isGroup?: boolean;
      }) => {
        if (!callRoomMeta.has(data.roomId)) {
          callRoomMeta.set(data.roomId, {
            conversationId: data.conversationId,
            isGroup: data.isGroup,
          });
        }
        const targetSocketId = onlineUsers.get(data.targetUserId);
        if (targetSocketId) {
          io.to(targetSocketId).emit("call:incoming", {
            from: user,
            conversationId: data.conversationId,
            isGroup: data.isGroup,
            roomId: data.roomId,
          });
        }
        await createNotification(prisma, io, {
          userId: data.targetUserId,
          type: "CALL",
          title: "Incoming call",
          body: `${user.name} is calling you`,
          link: "/dashboard/chat",
        });
      }
    );

    socket.on(
      "meeting:ring",
      async (data: {
        meetingId: string;
        roomId: string;
        title: string;
        participantIds: string[];
      }) => {
        for (const userId of data.participantIds) {
          if (userId === user.id) continue;
          const targetSocketId = onlineUsers.get(userId);
          if (targetSocketId) {
            io.to(targetSocketId).emit("meeting:incoming", {
              from: user,
              meetingId: data.meetingId,
              roomId: data.roomId,
              title: data.title,
            });
          }
        }
      }
    );

    socket.on("call:join-room", (roomId: string) => {
      socket.join(`call:${roomId}`);
      if (!callRooms.has(roomId)) callRooms.set(roomId, new Set());
      callRooms.get(roomId)!.add(user.id);
      broadcastCallRoomState(io, roomId);
    });

    socket.on("call:leave-room", (roomId: string) => {
      socket.leave(`call:${roomId}`);
      callRooms.get(roomId)?.delete(user.id);
      broadcastCallRoomState(io, roomId);
    });

    socket.on(
      "call:signal",
      (data: { roomId: string; targetUserId?: string; signal: unknown }) => {
        if (data.targetUserId) {
          const targetSocketId = onlineUsers.get(data.targetUserId);
          if (targetSocketId) {
            io.to(targetSocketId).emit("call:signal", {
              from: user.id,
              signal: data.signal,
              roomId: data.roomId,
            });
          }
        } else {
          socket.to(`call:${data.roomId}`).emit("call:signal", {
            from: user.id,
            signal: data.signal,
            roomId: data.roomId,
          });
        }
      }
    );

    socket.on("call:accept", (data: { fromUserId: string; roomId: string }) => {
      const targetSocketId = onlineUsers.get(data.fromUserId);
      if (targetSocketId) {
        io.to(targetSocketId).emit("call:accepted", {
          by: user,
          roomId: data.roomId,
        });
      }
    });

    socket.on(
      "call:invite",
      async (data: { roomId: string; targetUserId: string }) => {
        if (!callRooms.get(data.roomId)?.has(user.id)) return;
        const meta = callRoomMeta.get(data.roomId);
        if (!meta?.conversationId) return;

        const [inviterMember, targetMember] = await Promise.all([
          prisma.conversationMember.findFirst({
            where: { conversationId: meta.conversationId, userId: user.id },
          }),
          prisma.conversationMember.findFirst({
            where: { conversationId: meta.conversationId, userId: data.targetUserId },
          }),
        ]);
        if (!inviterMember || !targetMember) return;
        if (callRooms.get(data.roomId)?.has(data.targetUserId)) return;

        const targetSocketId = onlineUsers.get(data.targetUserId);
        if (targetSocketId) {
          io.to(targetSocketId).emit("call:incoming", {
            from: user,
            conversationId: meta.conversationId,
            isGroup: meta.isGroup,
            roomId: data.roomId,
          });
        }
        await createNotification(prisma, io, {
          userId: data.targetUserId,
          type: "CALL",
          title: "Added to a call",
          body: `${user.name} added you to a call`,
          link: `/dashboard/chat?c=${meta.conversationId}`,
        });
      }
    );

    socket.on("call:reject", (data: { fromUserId: string }) => {
      const targetSocketId = onlineUsers.get(data.fromUserId);
      if (targetSocketId) {
        io.to(targetSocketId).emit("call:rejected", { by: user.id });
      }
    });

    socket.on("call:end", (roomId: string) => {
      const meta = callRoomMeta.get(roomId);
      callRooms.delete(roomId);
      callRoomMeta.delete(roomId);
      io.to(`call:${roomId}`).emit("call:ended", { by: user.id, roomId });
      if (meta?.conversationId) {
        io.to(`conversation:${meta.conversationId}`).emit("call:ended", { roomId });
      }
    });

    socket.on(
      "call:cancel",
      (data: { roomId: string; targetUserIds: string[] }) => {
        const meta = callRoomMeta.get(data.roomId);
        callRooms.delete(data.roomId);
        callRoomMeta.delete(data.roomId);
        for (const userId of data.targetUserIds) {
          const targetSocketId = onlineUsers.get(userId);
          if (targetSocketId) {
            io.to(targetSocketId).emit("call:ended", { roomId: data.roomId });
          }
        }
        if (meta?.conversationId) {
          io.to(`conversation:${meta.conversationId}`).emit("call:ended", {
            roomId: data.roomId,
          });
        }
      }
    );

    socket.on("disconnect", () => {
      removeUserFromAllCallRooms(io, socket, user.id);
      const stillOnline = [...io.sockets.sockets.values()].some(
        (s) => (s.data.user as SocketUser)?.id === user.id
      );
      if (!stillOnline) {
        onlineUsers.delete(user.id);
        io.emit("user:offline", { userId: user.id });
      }
    });
  });

  httpServer.listen(port, () => {
    console.log(`> Teams Hub ready on http://${hostname}:${port}`);
  });
});
