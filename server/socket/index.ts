import { Server as SocketIOServer } from "socket.io";
import { jwtVerify } from "jose";
import { prisma } from "../../src/lib/prisma";
import { SocketUser, onlineUsers } from "./state";
import {
  handleJoinConversation,
  handleLeaveConversation,
  handleSendMessage,
  handleTypingStart,
  handleTypingStop,
} from "../controllers/chatController";
import {
  handleInitiateCall,
  handleMeetingRing,
  handleJoinCallRoom,
  handleLeaveCallRoom,
  handleCallSignal,
  handleAcceptCall,
  handleInviteToCall,
  handleRejectCall,
  handleEndCall,
  handleCancelCall,
  removeUserFromAllCallRooms,
  handleStartScreenShare,
  handleStopScreenShare,
  handleRequestPresenterControl,
  handleTransferPresenterRights,
  handleSetScreenSharingAllowed,
} from "../controllers/callController";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "dev-secret-change-in-production"
);

export function initSocketServer(io: SocketIOServer) {
  // Authentication middleware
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

    try {
      // Auto join user's conversations
      const memberships = await prisma.conversationMember.findMany({
        where: { userId: user.id },
        select: { conversationId: true },
      });
      for (const m of memberships) {
        socket.join(`conversation:${m.conversationId}`);
      }
    } catch (err) {
      console.error("Error fetching memberships on connection:", err);
    }

    // Broadcast user online status
    io.emit("user:online", { userId: user.id, name: user.name });

    // --- Chat Event Routes ---
    socket.on("conversation:join", (conversationId: string) => {
      handleJoinConversation(socket, conversationId);
    });

    socket.on("conversation:leave", (conversationId: string) => {
      handleLeaveConversation(socket, conversationId);
    });

    socket.on("message:send", (data) => {
      handleSendMessage(io, socket, data);
    });

    socket.on("typing:start", (conversationId: string) => {
      handleTypingStart(socket, conversationId);
    });

    socket.on("typing:stop", (conversationId: string) => {
      handleTypingStop(socket, conversationId);
    });

    // --- Call Event Routes ---
    socket.on("call:initiate", (data) => {
      handleInitiateCall(io, socket, data);
    });

    socket.on("meeting:ring", (data) => {
      handleMeetingRing(io, socket, data);
    });

    socket.on("call:join-room", (roomId: string) => {
      handleJoinCallRoom(io, socket, roomId);
    });

    socket.on("call:leave-room", (roomId: string) => {
      handleLeaveCallRoom(io, socket, roomId);
    });

    socket.on("call:signal", (data) => {
      handleCallSignal(socket, data);
    });

    socket.on("call:accept", (data) => {
      handleAcceptCall(socket, data);
    });

    socket.on("call:invite", (data) => {
      handleInviteToCall(io, socket, data);
    });

    socket.on("call:reject", (data) => {
      handleRejectCall(socket, data);
    });

    socket.on("call:end", (roomId: string) => {
      handleEndCall(io, socket, roomId);
    });

    socket.on("call:cancel", (data) => {
      handleCancelCall(io, data.roomId, data.targetUserIds);
    });

    socket.on("call:start-screen-share", (data) => {
      void handleStartScreenShare(io, socket, data);
    });

    socket.on("call:stop-screen-share", (data) => {
      void handleStopScreenShare(io, socket, data);
    });

    socket.on("call:request-presenter-control", (data) => {
      handleRequestPresenterControl(io, socket, data);
    });

    socket.on("call:transfer-presenter-rights", (data) => {
      void handleTransferPresenterRights(io, socket, data);
    });

    socket.on("call:set-screen-sharing-allowed", (data) => {
      void handleSetScreenSharingAllowed(io, socket, data);
    });

    // --- Disconnect handler ---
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
}
