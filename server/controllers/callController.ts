import { Server as SocketIOServer, Socket } from "socket.io";
import { prisma } from "../../src/lib/prisma";
import { createNotification } from "../../src/lib/notifications-server";
import { SocketUser, onlineUsers, callRooms, callRoomMeta } from "../socket/state";
import { logActivity as logAuditActivity } from "../../src/lib/audit-logger";

// --- Database Logging Helper Functions ---

async function ensureCallSession(
  roomId: string,
  startedById: string,
  conversationId?: string | null,
  isGroup?: boolean
) {
  try {
    let session = await prisma.callSession.findUnique({ where: { id: roomId } });
    if (!session) {
      session = await prisma.callSession.create({
        data: {
          id: roomId,
          conversationId: conversationId || null,
          isGroup: isGroup || false,
          startedById,
          startedAt: new Date(),
        },
      });
      // Log call start
      await prisma.callActivityLog.create({
        data: {
          callSessionId: roomId,
          userId: startedById,
          userName: "System",
          activityType: "CALL_STARTED",
          details: JSON.stringify({ isGroup, conversationId }),
        },
      });
    }
    return session;
  } catch (err) {
    console.error("Error in ensureCallSession:", err);
  }
}

async function addCallParticipant(roomId: string, userId: string, userName: string) {
  try {
    await prisma.callParticipant.upsert({
      where: {
        callSessionId_userId: {
          callSessionId: roomId,
          userId,
        },
      },
      create: {
        callSessionId: roomId,
        userId,
        joinedAt: new Date(),
      },
      update: {
        leftAt: null, // rejoined
      },
    });
    // Log participant join
    await prisma.callActivityLog.create({
      data: {
        callSessionId: roomId,
        userId,
        userName,
        activityType: "PARTICIPANT_JOINED",
      },
    });

    await logAuditActivity({
      userId,
      userName,
      actionType: "USER_JOINED_MEETING",
      moduleName: "MEETING",
      description: `Joined meeting / call session: ${roomId}`,
    });
  } catch (err) {
    console.error("Error in addCallParticipant:", err);
  }
}

async function removeCallParticipant(roomId: string, userId: string, userName: string) {
  try {
    await prisma.callParticipant.update({
      where: {
        callSessionId_userId: {
          callSessionId: roomId,
          userId,
        },
      },
      data: {
        leftAt: new Date(),
      },
    });
    // Log participant leave
    await prisma.callActivityLog.create({
      data: {
        callSessionId: roomId,
        userId,
        userName,
        activityType: "PARTICIPANT_LEFT",
      },
    });

    await logAuditActivity({
      userId,
      userName,
      actionType: "USER_LEFT_MEETING",
      moduleName: "MEETING",
      description: `Left meeting / call session: ${roomId}`,
    });
  } catch (err) {
    console.error("Error in removeCallParticipant:", err);
  }
}

async function endCallSession(roomId: string, endedById?: string) {
  try {
    await prisma.callSession.updateMany({
      where: { id: roomId, endedAt: null },
      data: { endedAt: new Date() },
    });
    if (endedById) {
      await prisma.callActivityLog.create({
        data: {
          callSessionId: roomId,
          userId: endedById,
          userName: "System",
          activityType: "CALL_ENDED",
        },
      });
    }
  } catch (err) {
    console.error("Error in endCallSession:", err);
  }
}

async function logActivity(
  roomId: string,
  userId: string,
  userName: string,
  activityType: string,
  details?: string
) {
  try {
    await prisma.callActivityLog.create({
      data: {
        callSessionId: roomId,
        userId,
        userName,
        activityType,
        details,
      },
    });
  } catch (err) {
    console.error("Error in logActivity:", err);
  }
}

// --- Call Controller Route Handlers ---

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
      void endCallSession(roomId, "system");
    }
  } else if (participants.length === 0) {
    callRooms.delete(roomId);
    callRoomMeta.delete(roomId);
    void endCallSession(roomId, "system");
  }
}

export async function removeUserFromAllCallRooms(
  io: SocketIOServer,
  socket: Socket,
  userId: string
) {
  const user = socket.data.user as SocketUser;
  for (const [roomId, members] of callRooms.entries()) {
    if (members.has(userId)) {
      members.delete(userId);
      socket.leave(`call:${roomId}`);
      
      void removeCallParticipant(roomId, userId, user?.name || "User");

      // Stop screen sharing if disconnecting user was presenter
      const meta = callRoomMeta.get(roomId);
      if (meta?.presenterId === userId) {
        meta.presenterId = null;
        meta.presenterName = null;
        meta.screenStreamId = null;
        void logActivity(roomId, userId, user?.name || "User", "SCREEN_SHARE_STOPPED", "User disconnected");
        io.to(`call:${roomId}`).emit("call:screen-share-state", {
          roomId,
          presenterId: null,
          presenterName: null,
          streamId: null,
          isAllowed: meta.screenSharingAllowed !== false,
        });
      }

      if (members.size === 0) {
        void endCallSession(roomId, userId);
      }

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
      hostId: user.id, // Set host to initiator
      screenSharingAllowed: true,
    });
  }
  
  // DB log initialization
  await ensureCallSession(data.roomId, user.id, data.conversationId, data.isGroup);
  await addCallParticipant(data.roomId, user.id, user.name);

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

export async function handleJoinCallRoom(io: SocketIOServer, socket: Socket, roomId: string) {
  const user = socket.data.user as SocketUser;
  socket.join(`call:${roomId}`);
  if (!callRooms.has(roomId)) callRooms.set(roomId, new Set());
  callRooms.get(roomId)!.add(user.id);

  if (!callRoomMeta.has(roomId)) {
    callRoomMeta.set(roomId, {
      hostId: user.id, // Fallback host is first person to join
      screenSharingAllowed: true,
    });
  }

  const meta = callRoomMeta.get(roomId);

  // If this is a meeting, fetch the organizer to override hostId
  if (roomId.startsWith("meeting-") && meta) {
    const meetingId = roomId.replace("meeting-", "");
    try {
      const meeting = await prisma.meeting.findUnique({
        where: { id: meetingId },
        select: { organizerId: true },
      });
      if (meeting) {
        meta.hostId = meeting.organizerId;
      }
    } catch (err) {
      console.error("Error setting meeting host in DB join:", err);
    }
  }

  // Ensure database session logs are initialized
  await ensureCallSession(roomId, meta?.hostId || user.id, meta?.conversationId, meta?.isGroup);
  await addCallParticipant(roomId, user.id, user.name);

  broadcastCallRoomState(io, roomId);

  // Sync screen sharing state to newly joined user
  if (meta && meta.presenterId) {
    socket.emit("call:screen-share-state", {
      roomId,
      presenterId: meta.presenterId,
      presenterName: meta.presenterName,
      streamId: meta.screenStreamId,
      isAllowed: meta.screenSharingAllowed !== false,
      hostId: meta.hostId,
    });
  } else if (meta) {
    socket.emit("call:screen-share-state", {
      roomId,
      presenterId: null,
      presenterName: null,
      streamId: null,
      isAllowed: meta.screenSharingAllowed !== false,
      hostId: meta.hostId,
    });
  }
}

export async function handleLeaveCallRoom(io: SocketIOServer, socket: Socket, roomId: string) {
  const user = socket.data.user as SocketUser;
  socket.leave(`call:${roomId}`);
  const room = callRooms.get(roomId);
  if (room) {
    room.delete(user.id);
  }

  await removeCallParticipant(roomId, user.id, user.name);

  // Clean up screen sharing if leaving user was the presenter
  const meta = callRoomMeta.get(roomId);
  if (meta?.presenterId === user.id) {
    meta.presenterId = null;
    meta.presenterName = null;
    meta.screenStreamId = null;
    await logActivity(roomId, user.id, user.name, "SCREEN_SHARE_STOPPED", "User left the call");
    io.to(`call:${roomId}`).emit("call:screen-share-state", {
      roomId,
      presenterId: null,
      presenterName: null,
      streamId: null,
      isAllowed: meta.screenSharingAllowed !== false,
    });
  }

  const remaining = room?.size || 0;
  if (remaining === 0) {
    await endCallSession(roomId, user.id);
  }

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

export async function handleEndCall(io: SocketIOServer, socket: Socket, roomId: string) {
  const user = socket.data.user as SocketUser;
  const meta = callRoomMeta.get(roomId);

  await endCallSession(roomId, user.id);

  callRooms.delete(roomId);
  callRoomMeta.delete(roomId);
  io.to(`call:${roomId}`).emit("call:ended", { by: user.id, roomId });
  if (meta?.conversationId) {
    io.to(`conversation:${meta.conversationId}`).emit("call:ended", { roomId });
  }
}

export async function handleCancelCall(io: SocketIOServer, roomId: string, targetUserIds: string[]) {
  const meta = callRoomMeta.get(roomId);

  await endCallSession(roomId, "system");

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

// --- Screen Sharing Socket Handlers ---

export async function handleStartScreenShare(
  io: SocketIOServer,
  socket: Socket,
  data: { roomId: string; streamId: string }
) {
  const user = socket.data.user as SocketUser;
  const meta = callRoomMeta.get(data.roomId);
  if (!meta) return;

  // Validate permission
  if (
    meta.screenSharingAllowed === false &&
    meta.hostId !== user.id &&
    user.role !== "ADMIN" &&
    user.role !== "SUPER_ADMIN"
  ) {
    socket.emit("call:screen-share-notification", {
      type: "error",
      message: "Screen sharing is currently disabled by the host.",
    });
    return;
  }

  const prevPresenter = meta.presenterId;
  meta.presenterId = user.id;
  meta.presenterName = user.name;
  meta.screenStreamId = data.streamId;

  // DB Logs
  await logActivity(
    data.roomId,
    user.id,
    user.name,
    "SCREEN_SHARE_STARTED",
    JSON.stringify({ streamId: data.streamId })
  );
  if (prevPresenter && prevPresenter !== user.id) {
    await logActivity(
      data.roomId,
      user.id,
      user.name,
      "PRESENTER_CHANGED",
      JSON.stringify({ from: prevPresenter, to: user.id })
    );
  }

  // Broadcast state
  io.to(`call:${data.roomId}`).emit("call:screen-share-state", {
    roomId: data.roomId,
    presenterId: user.id,
    presenterName: user.name,
    streamId: data.streamId,
    isAllowed: meta.screenSharingAllowed !== false,
    hostId: meta.hostId,
  });

  // Broadcast notification
  io.to(`call:${data.roomId}`).emit("call:screen-share-notification", {
    type: "started",
    message: `${user.name} started screen sharing`,
    userId: user.id,
    userName: user.name,
  });
}

export async function handleStopScreenShare(
  io: SocketIOServer,
  socket: Socket,
  data: { roomId: string }
) {
  const user = socket.data.user as SocketUser;
  const meta = callRoomMeta.get(data.roomId);
  if (!meta) return;

  // Allow host/admin or current presenter to stop the sharing
  if (
    meta.presenterId !== user.id &&
    meta.hostId !== user.id &&
    user.role !== "ADMIN" &&
    user.role !== "SUPER_ADMIN"
  ) {
    return;
  }

  const originalPresenterId = meta.presenterId;
  const originalPresenterName = meta.presenterName || "User";

  meta.presenterId = null;
  meta.presenterName = null;
  meta.screenStreamId = null;

  // DB Log
  if (originalPresenterId) {
    await logActivity(data.roomId, originalPresenterId, originalPresenterName, "SCREEN_SHARE_STOPPED");
  }

  // Broadcast state
  io.to(`call:${data.roomId}`).emit("call:screen-share-state", {
    roomId: data.roomId,
    presenterId: null,
    presenterName: null,
    streamId: null,
    isAllowed: meta.screenSharingAllowed !== false,
    hostId: meta.hostId,
  });

  // Broadcast notification
  io.to(`call:${data.roomId}`).emit("call:screen-share-notification", {
    type: "stopped",
    message: `${originalPresenterName} stopped screen sharing`,
    userId: originalPresenterId || user.id,
    userName: originalPresenterName,
  });
}

export function handleRequestPresenterControl(
  io: SocketIOServer,
  socket: Socket,
  data: { roomId: string }
) {
  const user = socket.data.user as SocketUser;
  const meta = callRoomMeta.get(data.roomId);
  if (!meta) return;

  const targetId = meta.presenterId || meta.hostId;
  if (targetId && targetId !== user.id) {
    const targetSocketId = onlineUsers.get(targetId);
    if (targetSocketId) {
      io.to(targetSocketId).emit("call:screen-share-request", {
        roomId: data.roomId,
        userId: user.id,
        userName: user.name,
      });
    }
  }
}

export async function handleTransferPresenterRights(
  io: SocketIOServer,
  socket: Socket,
  data: { roomId: string; targetUserId: string }
) {
  const user = socket.data.user as SocketUser;
  const meta = callRoomMeta.get(data.roomId);
  if (!meta) return;

  // Only host or current presenter or admin can transfer/revoke rights
  if (
    meta.hostId !== user.id &&
    meta.presenterId !== user.id &&
    user.role !== "ADMIN" &&
    user.role !== "SUPER_ADMIN"
  ) {
    return;
  }

  const prevPresenter = meta.presenterId;

  // Handoff to revoke sharing
  if (data.targetUserId === "revoke") {
    meta.presenterId = null;
    meta.presenterName = null;
    meta.screenStreamId = null;

    if (prevPresenter) {
      await logActivity(data.roomId, prevPresenter, meta.presenterName || "User", "SCREEN_SHARE_STOPPED", "Revoked by host");
    }

    io.to(`call:${data.roomId}`).emit("call:screen-share-state", {
      roomId: data.roomId,
      presenterId: null,
      presenterName: null,
      streamId: null,
      isAllowed: meta.screenSharingAllowed !== false,
      hostId: meta.hostId,
    });

    // Notify all that presenter changed
    io.to(`call:${data.roomId}`).emit("call:screen-share-notification", {
      type: "revoked",
      message: `Screen sharing stopped by the host`,
      userId: user.id,
      userName: user.name,
    });
    return;
  }

  // Find target user's name
  let targetUserName = "User";
  for (const s of io.sockets.sockets.values()) {
    const u = s.data.user as SocketUser;
    if (u && u.id === data.targetUserId) {
      targetUserName = u.name;
      break;
    }
  }

  meta.presenterId = data.targetUserId;
  meta.presenterName = targetUserName;
  meta.screenStreamId = "pending"; // instructs the client to trigger getDisplayMedia

  await logActivity(
    data.roomId,
    data.targetUserId,
    targetUserName,
    "PRESENTER_CHANGED",
    JSON.stringify({ from: prevPresenter, to: data.targetUserId })
  );

  // Broadcast state change
  io.to(`call:${data.roomId}`).emit("call:screen-share-state", {
    roomId: data.roomId,
    presenterId: data.targetUserId,
    presenterName: targetUserName,
    streamId: "pending",
    isAllowed: meta.screenSharingAllowed !== false,
    hostId: meta.hostId,
  });

  // Prompt the target user specifically to prompt their browser display prompt
  const targetSocketId = onlineUsers.get(data.targetUserId);
  if (targetSocketId) {
    io.to(targetSocketId).emit("call:screen-share-prompt", {
      roomId: data.roomId,
    });
  }

  // Broadcast notification
  io.to(`call:${data.roomId}`).emit("call:screen-share-notification", {
    type: "transferred",
    message: `Presenter control transferred to ${targetUserName}`,
    userId: data.targetUserId,
    userName: targetUserName,
  });
}

export async function handleSetScreenSharingAllowed(
  io: SocketIOServer,
  socket: Socket,
  data: { roomId: string; allowed: boolean }
) {
  const user = socket.data.user as SocketUser;
  const meta = callRoomMeta.get(data.roomId);
  if (!meta) return;

  // Only host or admin can toggle permissions
  if (meta.hostId !== user.id && user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
    return;
  }

  meta.screenSharingAllowed = data.allowed;

  let stoppedPresenterId = null;
  let stoppedPresenterName = "";

  // Stop active screen share if guest sharing is now disabled
  if (!data.allowed && meta.presenterId && meta.presenterId !== meta.hostId) {
    stoppedPresenterId = meta.presenterId;
    stoppedPresenterName = meta.presenterName || "User";
    meta.presenterId = null;
    meta.presenterName = null;
    meta.screenStreamId = null;

    await logActivity(
      data.roomId,
      stoppedPresenterId,
      stoppedPresenterName,
      "SCREEN_SHARE_STOPPED",
      "Sharing disabled by host"
    );
  }

  await logActivity(
    data.roomId,
    user.id,
    user.name,
    "PERMISSION_CHANGED",
    JSON.stringify({ allowed: data.allowed })
  );

  io.to(`call:${data.roomId}`).emit("call:screen-share-state", {
    roomId: data.roomId,
    presenterId: meta.presenterId,
    presenterName: meta.presenterName,
    streamId: meta.screenStreamId,
    isAllowed: data.allowed,
    hostId: meta.hostId,
  });

  // Notify clients
  io.to(`call:${data.roomId}`).emit("call:screen-share-notification", {
    type: "permission-changed",
    message: `Screen sharing for participants has been ${data.allowed ? "enabled" : "disabled"}`,
    allowed: data.allowed,
  });
}
