"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Mic, MicOff, PhoneOff, UserPlus, Video, VideoOff } from "lucide-react";
import { getSocket } from "@/lib/socket";
import { mediaErrorMessage, requestCallMedia } from "@/lib/media";
import type { Socket } from "socket.io-client";

interface User {
  id: string;
  name: string;
}

interface CallOverlayProps {
  roomId: string;
  token: string;
  currentUser: User;
  participants: User[];
  isGroup: boolean;
  isInitiator?: boolean;
  inviteCandidates?: User[];
  onInviteUser?: (userId: string) => void;
  onLeave: () => void;
  onEndForEveryone: () => void;
}

const rtcConfig: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export function CallOverlay({
  roomId,
  token,
  currentUser,
  participants: initialParticipants,
  isGroup,
  isInitiator = true,
  inviteCandidates = [],
  onInviteUser,
  onLeave,
  onEndForEveryone,
}: CallOverlayProps) {
  const [showInvite, setShowInvite] = useState(false);
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaReady, setMediaReady] = useState(false);
  const [remoteParticipants, setRemoteParticipants] = useState<User[]>(initialParticipants);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideosRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidates = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOffer = useRef<Set<string>>(new Set());
  const localStreamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const isInitiatorRef = useRef(isInitiator);
  const inviteMenuRef = useRef<HTMLDivElement>(null);
  const startPeerRef = useRef<((peerId: string, asInitiator: boolean) => Promise<void>) | null>(
    null
  );

  useEffect(() => {
    setRemoteParticipants(initialParticipants);
  }, [initialParticipants]);

  useEffect(() => {
    isInitiatorRef.current = isInitiator;
  }, [isInitiator]);

  useEffect(() => {
    if (!showInvite) return;
    const close = (e: MouseEvent) => {
      if (inviteMenuRef.current && !inviteMenuRef.current.contains(e.target as Node)) {
        setShowInvite(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [showInvite]);

  const notYetInCall = useMemo(() => {
    const inCall = new Set<string>([currentUser.id, ...remoteParticipants.map((p) => p.id)]);
    return inviteCandidates.filter((c) => !inCall.has(c.id));
  }, [inviteCandidates, currentUser.id, remoteParticipants]);

  const removePeer = useCallback((peerId: string) => {
    const pc = peerConnections.current.get(peerId);
    if (pc) {
      pc.close();
      peerConnections.current.delete(peerId);
    }
    pendingCandidates.current.delete(peerId);
    makingOffer.current.delete(peerId);
    remoteVideosRef.current.delete(peerId);
    setRemoteParticipants((prev) => prev.filter((p) => p.id !== peerId));
  }, []);

  const syncLocalTracksToPeers = useCallback(
    async (stream: MediaStream) => {
      for (const [peerId, pc] of peerConnections.current.entries()) {
        const senders = pc.getSenders();
        let needsOffer = false;

        for (const track of stream.getTracks()) {
          const existing = senders.find((s) => s.track?.kind === track.kind);
          if (!existing) {
            pc.addTrack(track, stream);
            needsOffer = true;
          } else if (existing.track?.id !== track.id) {
            await existing.replaceTrack(track);
          }
        }

        if (needsOffer && pc.signalingState === "stable") {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socketRef.current?.emit("call:signal", {
            roomId,
            targetUserId: peerId,
            signal: { type: "offer", sdp: offer },
          });
        }
      }
    },
    [roomId]
  );

  const attachLocalStream = useCallback((stream: MediaStream) => {
    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }
    setVideoOff(stream.getVideoTracks().length === 0);
    setMuted(false);
    setMediaReady(true);
    setMediaError(null);
    void syncLocalTracksToPeers(stream);
  }, [syncLocalTracksToPeers]);

  const startMedia = useCallback(async () => {
    setMediaError(null);
    try {
      const stream = await requestCallMedia();
      if (!stream) {
        setMediaError(
          "Could not start camera or microphone. You can still join the call, but others may not hear or see you."
        );
        setMediaReady(false);
        return;
      }
      attachLocalStream(stream);

      if (!isGroup && remoteParticipants[0] && isInitiatorRef.current) {
        await startPeerRef.current?.(remoteParticipants[0].id, true);
      }
    } catch (err) {
      setMediaError(mediaErrorMessage(err));
      setMediaReady(false);
    }
  }, [attachLocalStream, isGroup, remoteParticipants]);

  useEffect(() => {
    void startMedia();
  }, [startMedia]);

  useEffect(() => {
    const socket = getSocket(token);
    socketRef.current = socket;
    socket.emit("call:join-room", roomId);

    async function addPendingCandidates(peerId: string, pc: RTCPeerConnection) {
      const queued = pendingCandidates.current.get(peerId) ?? [];
      for (const c of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          // ignore
        }
      }
      pendingCandidates.current.delete(peerId);
    }

    async function getOrCreatePC(peerId: string, asInitiator: boolean) {
      let pc = peerConnections.current.get(peerId);
      if (pc) return pc;

      pc = new RTCPeerConnection(rtcConfig);
      peerConnections.current.set(peerId, pc);

      localStreamRef.current?.getTracks().forEach((track) => {
        pc!.addTrack(track, localStreamRef.current!);
      });

      pc.ontrack = (event) => {
        const el = remoteVideosRef.current.get(peerId);
        if (el) el.srcObject = event.streams[0];
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("call:signal", {
            roomId,
            targetUserId: peerId,
            signal: { type: "candidate", candidate: event.candidate.toJSON() },
          });
        }
      };

      if (asInitiator && !makingOffer.current.has(peerId)) {
        makingOffer.current.add(peerId);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit("call:signal", {
            roomId,
            targetUserId: peerId,
            signal: { type: "offer", sdp: offer },
          });
        } finally {
          makingOffer.current.delete(peerId);
        }
      }

      return pc;
    }

    startPeerRef.current = async (peerId: string, asInitiator: boolean) => {
      await getOrCreatePC(peerId, asInitiator);
    };

    async function handleOffer(peerId: string, sdp: RTCSessionDescriptionInit) {
      const pc = await getOrCreatePC(peerId, false);
      if (pc.signalingState !== "stable" && pc.signalingState !== "have-local-offer") {
        return;
      }
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit("call:signal", {
        roomId,
        targetUserId: peerId,
        signal: { type: "answer", sdp: answer },
      });
      await addPendingCandidates(peerId, pc);
    }

    async function handleAnswer(peerId: string, sdp: RTCSessionDescriptionInit) {
      const pc = peerConnections.current.get(peerId);
      if (!pc || pc.signalingState !== "have-local-offer") return;
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await addPendingCandidates(peerId, pc);
    }

    async function handleCandidate(peerId: string, candidate: RTCIceCandidateInit) {
      const pc = peerConnections.current.get(peerId);
      if (!pc || !pc.remoteDescription) {
        const q = pendingCandidates.current.get(peerId) ?? [];
        q.push(candidate);
        pendingCandidates.current.set(peerId, q);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore
      }
    }

    const onSignal = async (data: {
      from: string;
      signal: {
        type: string;
        sdp?: RTCSessionDescriptionInit;
        candidate?: RTCIceCandidateInit;
      };
    }) => {
      if (data.from === currentUser.id) return;

      if (data.signal.type === "offer" && data.signal.sdp) {
        await handleOffer(data.from, data.signal.sdp);
      } else if (data.signal.type === "answer" && data.signal.sdp) {
        await handleAnswer(data.from, data.signal.sdp);
      } else if (data.signal.type === "candidate" && data.signal.candidate) {
        await handleCandidate(data.from, data.signal.candidate);
      }
    };

    const onRoomState = (data: {
      roomId: string;
      participants: { id: string; name: string }[];
    }) => {
      if (data.roomId !== roomId) return;
      const others = data.participants.filter((p) => p.id !== currentUser.id);
      setRemoteParticipants(others);

      const otherIds = new Set(others.map((p) => p.id));
      for (const peerId of [...peerConnections.current.keys()]) {
        if (!otherIds.has(peerId)) removePeer(peerId);
      }

      for (const p of others) {
        if (!peerConnections.current.has(p.id)) {
          const shouldInitiate = isInitiatorRef.current || currentUser.id < p.id;
          void getOrCreatePC(p.id, shouldInitiate);
        }
      }
    };

    socket.on("call:signal", onSignal);
    socket.on("call:room-state", onRoomState);

    return () => {
      socket.emit("call:leave-room", roomId);
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      peerConnections.current.forEach((pc) => pc.close());
      peerConnections.current.clear();
      pendingCandidates.current.clear();
      socket.off("call:signal", onSignal);
      socket.off("call:room-state", onRoomState);
    };
  }, [roomId, token, currentUser.id, isGroup, removePeer]);

  function toggleMute() {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  }

  function toggleVideo() {
    const next = !videoOff;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setVideoOff(next);
  }

  function handleLeave() {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    peerConnections.current.forEach((pc) => pc.close());
    peerConnections.current.clear();
    onLeave();
  }

  function handleEndForEveryone() {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    peerConnections.current.forEach((pc) => pc.close());
    peerConnections.current.clear();
    onEndForEveryone();
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <button
          type="button"
          onClick={handleLeave}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/90 hover:bg-white/10"
          title="Leave call (you can rejoin from chat)"
        >
          <ChevronDown size={18} />
          Leave call
        </button>

        <div className="flex items-center gap-2">
          <span className="text-sm text-white/70">{remoteParticipants.length + 1} in call</span>
          {onInviteUser && notYetInCall.length > 0 && (
            <div className="relative" ref={inviteMenuRef}>
              <button
                type="button"
                onClick={() => setShowInvite((v) => !v)}
                className="rounded-lg border border-white/20 px-3 py-2 text-xs text-white hover:bg-white/10"
              >
                <span className="inline-flex items-center gap-1.5">
                  <UserPlus size={14} /> Add people
                </span>
              </button>
              {showInvite && (
                <div className="absolute right-0 top-11 z-10 w-60 rounded-lg border border-slate-700 bg-slate-800 p-2 shadow-xl">
                  <p className="px-2 py-1 text-[11px] uppercase tracking-wide text-slate-400">
                    Invite to this call
                  </p>
                  <div className="max-h-44 overflow-y-auto">
                    {notYetInCall.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          onInviteUser(u.id);
                          setShowInvite(false);
                        }}
                        className="flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm text-slate-100 hover:bg-slate-700"
                      >
                        <span className="truncate">{u.name}</span>
                        <span className="text-xs text-slate-400">Invite</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {mediaError && (
        <MediaErrorBanner
          message={mediaError}
          onRetry={() => void startMedia()}
          onEnd={handleLeave}
        />
      )}

      <div className="grid flex-1 grid-cols-1 gap-2 p-4 md:grid-cols-2">
        <div className="relative flex min-h-[160px] items-center justify-center overflow-hidden rounded-xl bg-slate-800">
          {!mediaReady && !mediaError && (
            <p className="text-sm text-slate-400">Starting camera...</p>
          )}
          {mediaError && !mediaReady && (
            <p className="px-4 text-center text-sm text-slate-400">No local video</p>
          )}
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`h-full w-full object-cover ${mediaReady ? "" : "hidden"}`}
          />
          <span className="absolute bottom-2 left-2 rounded bg-black/50 px-2 py-1 text-sm text-white">
            You
          </span>
        </div>
        {remoteParticipants.map((p) => (
          <div
            key={p.id}
            className="relative min-h-[160px] overflow-hidden rounded-xl bg-slate-800"
          >
            <video
              ref={(el) => {
                if (el) remoteVideosRef.current.set(p.id, el);
                else remoteVideosRef.current.delete(p.id);
              }}
              autoPlay
              playsInline
              className="h-full w-full object-cover"
            />
            <span className="absolute bottom-2 left-2 rounded bg-black/50 px-2 py-1 text-sm text-white">
              {p.name}
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-center gap-4 p-6">
        <button
          type="button"
          onClick={toggleMute}
          disabled={!mediaReady}
          className={`rounded-full p-4 ${muted ? "bg-red-500" : "bg-slate-700"} text-white disabled:opacity-40`}
        >
          {muted ? <MicOff size={22} /> : <Mic size={22} />}
        </button>
        <button
          type="button"
          onClick={toggleVideo}
          disabled={!mediaReady}
          className={`rounded-full p-4 ${videoOff ? "bg-red-500" : "bg-slate-700"} text-white disabled:opacity-40`}
        >
          {videoOff ? <VideoOff size={22} /> : <Video size={22} />}
        </button>
        <button
          type="button"
          onClick={handleEndForEveryone}
          className="rounded-full bg-red-600 p-4 text-white"
          title="End call for everyone"
        >
          <PhoneOff size={22} />
        </button>
      </div>
    </div>
  );
}

function MediaErrorBanner({
  message,
  onRetry,
  onEnd,
}: {
  message: string;
  onRetry: () => void;
  onEnd: () => void;
}) {
  return (
    <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/15 p-4 text-sm text-amber-100">
      <span>{message}</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-medium text-slate-900"
        >
          Try again
        </button>
        <button
          type="button"
          onClick={onEnd}
          className="rounded-lg border border-amber-300/50 px-3 py-1.5 text-xs"
        >
          Leave call
        </button>
      </div>
    </div>
  );
}
