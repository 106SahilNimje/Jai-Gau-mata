"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSocketToken } from "@/hooks/useSocketToken";
import { useRingtone } from "@/hooks/useRingtone";
import { getSocket } from "@/lib/socket";
import { useActiveCall } from "@/contexts/ActiveCallContext";
import { IncomingCallScreen } from "@/components/IncomingCallScreen";

interface UserLite {
  id: string;
  name: string;
}

type IncomingItem =
  | {
      kind: "call";
      from: UserLite;
      roomId: string;
      conversationId?: string;
      isGroup?: boolean;
    }
  | {
      kind: "meeting";
      from: UserLite;
      meetingId: string;
      roomId: string;
      title: string;
      participants: UserLite[];
    };

interface MeetingRow {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  meetingLink: string | null;
  organizer: UserLite;
  participants: { user: UserLite }[];
}

function showDesktopAlert(title: string, body: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(title, {
      body,
      icon: "/favicon.ico",
      requireInteraction: true,
    });
  } catch {
    /* ignore */
  }
}

export function CallNotificationHandler() {
  const token = useSocketToken();
  const ringtone = useRingtone();
  const { acceptIncomingCall, session } = useActiveCall();
  const [incoming, setIncoming] = useState<IncomingItem | null>(null);
  const [currentUser, setCurrentUser] = useState<UserLite | null>(null);

  const incomingRef = useRef(incoming);
  const sessionRef = useRef(session);
  const ringtoneStartedRef = useRef(false);
  const scheduledMeetingsRef = useRef<Set<string>>(new Set());
  const meetingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    incomingRef.current = incoming;
  }, [incoming]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const dismissIncoming = useCallback(() => {
    ringtone.stop();
    ringtoneStartedRef.current = false;
    setIncoming(null);
  }, [ringtone]);

  const presentIncoming = useCallback(
    (item: IncomingItem) => {
      if (sessionRef.current?.inOverlay) return;
      setIncoming(item);
      if (!ringtoneStartedRef.current) {
        ringtone.start();
        ringtoneStartedRef.current = true;
      }
      if (item.kind === "call") {
        showDesktopAlert("Incoming call", `${item.from.name} is calling you`);
      } else {
        showDesktopAlert("Meeting starting", `${item.from.name} — ${item.title}`);
      }
    },
    [ringtone]
  );

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setCurrentUser(d.user));
  }, []);

  useEffect(() => {
    if (!token || !currentUser) return;

    const scheduleMeetingRing = (meeting: MeetingRow) => {
      if (scheduledMeetingsRef.current.has(meeting.id)) return;

      const startMs = new Date(meeting.startTime).getTime();
      const now = Date.now();
      const msUntilStart = startMs - now;

      const trigger = () => {
        if (sessionRef.current?.inOverlay || incomingRef.current) return;
        scheduledMeetingsRef.current.add(meeting.id);
        const others = meeting.participants
          .map((p) => p.user)
          .filter((u) => u.id !== currentUser.id);
        presentIncoming({
          kind: "meeting",
          from: meeting.organizer,
          meetingId: meeting.id,
          roomId: meeting.meetingLink || `meeting-${meeting.id}`,
          title: meeting.title,
          participants: others,
        });
      };

      if (msUntilStart > 0 && msUntilStart <= 24 * 60 * 60 * 1000) {
        scheduledMeetingsRef.current.add(meeting.id);
        const timer = setTimeout(trigger, msUntilStart);
        meetingTimersRef.current.set(meeting.id, timer);
      } else if (msUntilStart <= 0 && msUntilStart > -5 * 60 * 1000) {
        trigger();
      }
    };

    const loadAndScheduleMeetings = () => {
      const now = new Date();
      const end = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      fetch(`/api/meetings?start=${now.toISOString()}&end=${end.toISOString()}`)
        .then((r) => r.json())
        .then((meetings: MeetingRow[]) => {
          for (const m of meetings) {
            const isParticipant = m.participants.some((p) => p.user.id === currentUser.id);
            if (isParticipant) scheduleMeetingRing(m);
          }
        })
        .catch(() => {});
    };

    loadAndScheduleMeetings();
    const poll = setInterval(loadAndScheduleMeetings, 60_000);

    return () => {
      clearInterval(poll);
      meetingTimersRef.current.forEach((t) => clearTimeout(t));
      meetingTimersRef.current.clear();
    };
  }, [token, currentUser, presentIncoming]);

  useEffect(() => {
    if (!token) return;
    const socket = getSocket(token);

    socket.on(
      "call:incoming",
      (data: {
        from: UserLite;
        roomId: string;
        conversationId?: string;
        isGroup?: boolean;
      }) => {
        presentIncoming({
          kind: "call",
          from: data.from,
          roomId: data.roomId,
          isGroup: data.isGroup,
          conversationId: data.conversationId,
        });
      }
    );

    socket.on(
      "meeting:incoming",
      (data: {
        from: UserLite;
        meetingId: string;
        roomId: string;
        title: string;
        participants?: UserLite[];
      }) => {
        presentIncoming({
          kind: "meeting",
          from: data.from,
          meetingId: data.meetingId,
          roomId: data.roomId,
          title: data.title,
          participants: data.participants ?? [data.from],
        });
      }
    );

    socket.on("call:ended", (data: { roomId?: string }) => {
      if (data.roomId && incomingRef.current?.roomId === data.roomId) {
        dismissIncoming();
      }
    });

    socket.on("call:rejected", () => {
      /* caller-side handled in chat page if needed */
    });

    return () => {
      socket.off("call:incoming");
      socket.off("meeting:incoming");
      socket.off("call:ended");
      socket.off("call:rejected");
    };
  }, [token, presentIncoming, dismissIncoming]);

  useEffect(() => {
    if (!incoming) return;
    const timeout = setTimeout(dismissIncoming, 45_000);
    return () => clearTimeout(timeout);
  }, [incoming, dismissIncoming]);

  function acceptIncoming() {
    if (!incoming) return;
    ringtone.stop();
    ringtoneStartedRef.current = false;

    if (incoming.kind === "call" && token) {
      getSocket(token).emit("call:accept", {
        fromUserId: incoming.from.id,
        roomId: incoming.roomId,
      });
      acceptIncomingCall({
        roomId: incoming.roomId,
        conversationId: incoming.conversationId,
        isGroup: incoming.isGroup,
        from: incoming.from,
      });
    } else if (incoming.kind === "meeting") {
      acceptIncomingCall({
        roomId: incoming.roomId,
        isGroup: true,
        from: incoming.from,
        conversationId: null,
      });
    }

    setIncoming(null);
  }

  function rejectIncoming() {
    if (incoming?.kind === "call" && token) {
      getSocket(token).emit("call:reject", { fromUserId: incoming.from.id });
    }
    dismissIncoming();
  }

  if (!incoming) return null;

  const subtitle =
    incoming.kind === "meeting"
      ? incoming.title
      : incoming.isGroup
        ? "Group video call"
        : "Video call";

  return (
    <IncomingCallScreen
      callerName={incoming.from.name}
      subtitle={subtitle}
      kind={incoming.kind}
      onAccept={acceptIncoming}
      onDecline={rejectIncoming}
    />
  );
}
