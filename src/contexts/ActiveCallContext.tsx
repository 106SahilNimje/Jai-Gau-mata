"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSocketToken } from "@/hooks/useSocketToken";
import { getSocket } from "@/lib/socket";
import { CallOverlay } from "@/components/CallOverlay";

export interface CallParticipant {
  id: string;
  name: string;
  role?: string;
}

export interface CallSession {
  roomId: string;
  conversationId: string | null;
  isGroup: boolean;
  isInitiator: boolean;
  inOverlay: boolean;
  participants: CallParticipant[];
  inviteCandidates?: CallParticipant[];
}

interface RoomStatePayload {
  roomId: string;
  conversationId?: string | null;
  isGroup?: boolean;
  participants: CallParticipant[];
}

interface ActiveCallContextValue {
  session: CallSession | null;
  currentUser: CallParticipant | null;
  startCall: (opts: {
    roomId: string;
    conversationId: string | null;
    isGroup: boolean;
    participants: CallParticipant[];
    isInitiator?: boolean;
    inviteCandidates?: CallParticipant[];
  }) => void;
  inviteToOngoingCall: (targetUserId: string) => void;
  acceptIncomingCall: (opts: {
    roomId: string;
    conversationId?: string | null;
    isGroup?: boolean;
    from: CallParticipant;
  }) => void;
  openOverlay: () => void;
  leaveCall: () => void;
  endCallForEveryone: () => void;
  rejoinCall: () => void;
  hasOngoingCallInConversation: (conversationId: string) => boolean;
}

const ActiveCallCtx = createContext<ActiveCallContextValue | null>(null);

export function useActiveCall() {
  const ctx = useContext(ActiveCallCtx);
  if (!ctx) throw new Error("useActiveCall must be used within ActiveCallProvider");
  return ctx;
}

export function ActiveCallProvider({ children }: { children: React.ReactNode }) {
  const token = useSocketToken();
  const [currentUser, setCurrentUser] = useState<CallParticipant | null>(null);
  const currentUserIdRef = useRef<string | null>(null);
  const [session, setSession] = useState<CallSession | null>(null);
  const sessionRef = useRef<CallSession | null>(null);
  sessionRef.current = session;

  useEffect(() => {
    currentUserIdRef.current = currentUser?.id ?? null;
  }, [currentUser?.id]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.user) setCurrentUser({ id: d.user.id, name: d.user.name, role: d.user.role });
      });
  }, []);

  const applyRoomState = useCallback(
    (data: RoomStatePayload) => {
      setSession((prev) => {
        if (!prev || prev.roomId !== data.roomId) return prev;

        const me = currentUser?.id;
        const others = data.participants.filter((p) => p.id !== me);
        const imInCall = Boolean(me && data.participants.some((p) => p.id === me));

        if (others.length === 0 && !prev.inOverlay && !imInCall) {
          return null;
        }

        return {
          ...prev,
          conversationId: data.conversationId ?? prev.conversationId,
          isGroup: data.isGroup ?? prev.isGroup,
          participants: others,
        };
      });
    },
    [currentUser?.id]
  );

  const clearSession = useCallback((roomId?: string) => {
    setSession((prev) => {
      if (!prev) return null;
      if (roomId && prev.roomId !== roomId) return prev;
      return null;
    });
  }, []);

  useEffect(() => {
    if (!token) return;
    const socket = getSocket(token);

    const onRoomState = (data: RoomStatePayload) => applyRoomState(data);

    const onOngoing = (data: RoomStatePayload) => {
      if (!data.participants?.length) {
        clearSession(data.roomId);
        return;
      }

      const me = currentUser?.id;
      const imInCall = Boolean(me && data.participants.some((p) => p.id === me));
      const others = data.participants.filter((p) => p.id !== me);

      if (others.length === 0 && imInCall) {
        setSession((prev) => {
          if (prev?.roomId === data.roomId) {
            return {
              ...prev,
              participants: [],
              conversationId: data.conversationId ?? prev.conversationId,
              isGroup: data.isGroup ?? prev.isGroup,
            };
          }
          if (prev?.inOverlay) return prev;
          return {
            roomId: data.roomId,
            conversationId: data.conversationId ?? null,
            isGroup: data.isGroup ?? false,
            isInitiator: false,
            inOverlay: false,
            participants: [],
          };
        });
        return;
      }

      if (others.length === 0 && !imInCall) {
        clearSession(data.roomId);
        return;
      }

      setSession((prev) => {
        if (prev?.roomId === data.roomId) {
          return {
            ...prev,
            participants: others,
            conversationId: data.conversationId ?? prev.conversationId,
            isGroup: data.isGroup ?? prev.isGroup,
          };
        }
        if (prev?.inOverlay) return prev;
        return {
          roomId: data.roomId,
          conversationId: data.conversationId ?? null,
          isGroup: data.isGroup ?? false,
          isInitiator: false,
          inOverlay: false,
          participants: others,
        };
      });
    };

    const onEnded = (data: { roomId?: string }) => clearSession(data.roomId);

    socket.on("call:room-state", onRoomState);
    socket.on("call:ongoing", onOngoing);
    socket.on("call:ended", onEnded);

    return () => {
      socket.off("call:room-state", onRoomState);
      socket.off("call:ongoing", onOngoing);
      socket.off("call:ended", onEnded);
    };
  }, [token, currentUser?.id, applyRoomState, clearSession]);

  const startCall = useCallback(
    (opts: {
      roomId: string;
      conversationId: string | null;
      isGroup: boolean;
      participants: CallParticipant[];
      isInitiator?: boolean;
      inviteCandidates?: CallParticipant[];
    }) => {
      setSession({
        roomId: opts.roomId,
        conversationId: opts.conversationId,
        isGroup: opts.isGroup,
        isInitiator: opts.isInitiator ?? true,
        inOverlay: true,
        participants: opts.participants,
        inviteCandidates: opts.inviteCandidates,
      });
    },
    []
  );

  const inviteToOngoingCall = useCallback(
    (targetUserId: string) => {
      const s = sessionRef.current;
      if (!s || !token) return;
      getSocket(token).emit("call:invite", {
        roomId: s.roomId,
        targetUserId,
      });
    },
    [token]
  );

  const acceptIncomingCall = useCallback(
    (opts: {
      roomId: string;
      conversationId?: string | null;
      isGroup?: boolean;
      from: CallParticipant;
    }) => {
      const base: CallSession = {
        roomId: opts.roomId,
        conversationId: opts.conversationId ?? null,
        isGroup: opts.isGroup ?? false,
        isInitiator: false,
        inOverlay: true,
        participants: [opts.from],
        inviteCandidates: undefined,
      };

      if (opts.conversationId) {
        void fetch(`/api/conversations/${opts.conversationId}`)
          .then((r) => r.json())
          .then((conv: { members?: { userId: string; user: { id: string; name: string } }[] }) => {
            const members = conv.members ?? [];
            const me = currentUserIdRef.current;
            setSession((prev) => {
              if (!prev || prev.roomId !== opts.roomId) return prev;
              return {
                ...prev,
                inviteCandidates: members
                  .filter((m) => !me || m.userId !== me)
                  .map((m) => ({ id: m.user.id, name: m.user.name })),
              };
            });
          })
          .catch(() => {});
      }

      setSession(base);
    },
    []
  );

  const openOverlay = useCallback(() => {
    setSession((prev) => (prev ? { ...prev, inOverlay: true } : null));
  }, []);

  const leaveCall = useCallback(() => {
    const s = sessionRef.current;
    if (!s || !token) return;
    getSocket(token).emit("call:leave-room", s.roomId);
    setSession((prev) => (prev ? { ...prev, inOverlay: false } : null));
  }, [token]);

  const endCallForEveryone = useCallback(() => {
    const s = sessionRef.current;
    if (!s || !token) return;
    getSocket(token).emit("call:end", s.roomId);
    clearSession(s.roomId);
  }, [token, clearSession]);

  const rejoinCall = useCallback(() => {
    setSession((prev) => (prev ? { ...prev, inOverlay: true } : null));
  }, []);

  const hasOngoingCallInConversation = useCallback((conversationId: string) => {
    const s = sessionRef.current;
    if (!s || s.inOverlay) return false;
    return s.conversationId === conversationId && s.participants.length > 0;
  }, []);

  const value = useMemo(
    () => ({
      session,
      currentUser,
      startCall,
      inviteToOngoingCall,
      acceptIncomingCall,
      openOverlay,
      leaveCall,
      endCallForEveryone,
      rejoinCall,
      hasOngoingCallInConversation,
    }),
    [
      session,
      currentUser,
      startCall,
      inviteToOngoingCall,
      acceptIncomingCall,
      openOverlay,
      leaveCall,
      endCallForEveryone,
      rejoinCall,
      hasOngoingCallInConversation,
    ]
  );

  return (
    <ActiveCallCtx.Provider value={value}>
      {children}
      {session?.inOverlay && token && currentUser && (
        <CallOverlay
          roomId={session.roomId}
          token={token}
          currentUser={currentUser}
          participants={session.participants}
          isGroup={session.isGroup}
          isInitiator={session.isInitiator}
          inviteCandidates={session.inviteCandidates}
          onInviteUser={inviteToOngoingCall}
          onLeave={leaveCall}
          onEndForEveryone={endCallForEveryone}
        />
      )}
    </ActiveCallCtx.Provider>
  );
}
