"use client";

import { io, Socket } from "socket.io-client";

let socket: Socket | null = null;
let currentToken: string | null = null;

export function getSocket(token: string): Socket {
  if (socket && currentToken !== token) {
    socket.disconnect();
    socket.removeAllListeners();
    socket = null;
    currentToken = null;
  }

  if (!socket) {
    currentToken = token;
    socket = io({
      path: "/socket.io",
      auth: { token },
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }

  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket.removeAllListeners();
    socket = null;
    currentToken = null;
  }
}
