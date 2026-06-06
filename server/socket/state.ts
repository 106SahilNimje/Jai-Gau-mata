export interface SocketUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export const onlineUsers = new Map<string, string>(); // userId -> socketId
export const callRooms = new Map<string, Set<string>>(); // roomId -> Set of userIds
export const callRoomMeta = new Map<
  string,
  {
    conversationId?: string;
    isGroup?: boolean;
    hostId?: string;
    presenterId?: string | null;
    presenterName?: string | null;
    screenStreamId?: string | null;
    screenSharingAllowed?: boolean; // default true
  }
>();

