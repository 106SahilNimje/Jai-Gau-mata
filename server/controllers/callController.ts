import { Server as SocketIOServer, Socket } from "socket.io";
import { prisma } from "../../src/lib/prisma";
import { createNotification } from "../../src/lib/notifications-server";
import { SocketUser, onlineUsers, callRooms, callRoomMeta } from "../socket/state";

export function getParticipantsInCallRoom(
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

export function broadcastCallRoomState(io: SocketIOServer, roomId: string) {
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

export function removeUserFromAllCallRooms(
  io: SocketIOServer,
  socket: Socket,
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

export async function handleInitiateCall(
  io: SocketIOServer,
  socket: Socket,
  data: {
    targetUserId: string;
    roomId: string;
    conversationId?: string;
    isGroup?: boolean;
  }
) {
  const user = socket.data.user as SocketUser;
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

export async function handleMeetingRing(
  io: SocketIOServer,
  socket: Socket,
  data: {
    meetingId: string;
    roomId: string;
    title: string;
    participantIds: string[];
  }
) {
  const user = socket.data.user as SocketUser;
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

export function handleJoinCallRoom(io: SocketIOServer, socket: Socket, roomId: string) {
  const user = socket.data.user as SocketUser;
  socket.join(`call:${roomId}`);
  if (!callRooms.has(roomId)) callRooms.set(roomId, new Set());
  callRooms.get(roomId)!.add(user.id);
  broadcastCallRoomState(io, roomId);
}

export function handleLeaveCallRoom(io: SocketIOServer, socket: Socket, roomId: string) {
  const user = socket.data.user as SocketUser;
  socket.leave(`call:${roomId}`);
  callRooms.get(roomId)?.delete(user.id);
  broadcastCallRoomState(io, roomId);
}

export function handleCallSignal(
  socket: Socket,
  data: { roomId: string; targetUserId?: string; signal: unknown }
) {
  const user = socket.data.user as SocketUser;
  if (data.targetUserId) {
    const targetSocketId = onlineUsers.get(data.targetUserId);
    if (targetSocketId) {
      socket.to(targetSocketId).emit("call:signal", {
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

export function handleAcceptCall(socket: Socket, data: { fromUserId: string; roomId: string }) {
  const user = socket.data.user as SocketUser;
  const targetSocketId = onlineUsers.get(data.fromUserId);
  if (targetSocketId) {
    socket.to(targetSocketId).emit("call:accepted", {
      by: user,
      roomId: data.roomId,
    });
  }
}

export async function handleInviteToCall(
  io: SocketIOServer,
  socket: Socket,
  data: { roomId: string; targetUserId: string }
) {
  const user = socket.data.user as SocketUser;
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

export function handleRejectCall(socket: Socket, data: { fromUserId: string }) {
  const user = socket.data.user as SocketUser;
  const targetSocketId = onlineUsers.get(data.fromUserId);
  if (targetSocketId) {
    socket.to(targetSocketId).emit("call:rejected", { by: user.id });
  }
}

export function handleEndCall(io: SocketIOServer, socket: Socket, roomId: string) {
  const user = socket.data.user as SocketUser;
  const meta = callRoomMeta.get(roomId);
  callRooms.delete(roomId);
  callRoomMeta.delete(roomId);
  io.to(`call:${roomId}`).emit("call:ended", { by: user.id, roomId });
  if (meta?.conversationId) {
    io.to(`conversation:${meta.conversationId}`).emit("call:ended", { roomId });
  }
}

export function handleCancelCall(io: SocketIOServer, roomId: string, targetUserIds: string[]) {
  const meta = callRoomMeta.get(roomId);
  callRooms.delete(roomId);
  callRoomMeta.delete(roomId);
  for (const userId of targetUserIds) {
    const targetSocketId = onlineUsers.get(userId);
    if (targetSocketId) {
      io.to(targetSocketId).emit("call:ended", { roomId });
    }
  }
  if (meta?.conversationId) {
    io.to(`conversation:${meta.conversationId}`).emit("call:ended", {
      roomId,
    });
  }
}
