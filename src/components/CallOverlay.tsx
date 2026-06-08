"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Mic,
  MicOff,
  PhoneOff,
  UserPlus,
  Video,
  VideoOff,
  Monitor,
  MonitorOff,
  Shield,
  ShieldAlert,
  AlertCircle
} from "lucide-react";
import { getSocket } from "@/lib/socket";
import { mediaErrorMessage, requestCallMedia } from "@/lib/media";
import type { Socket } from "socket.io-client";

interface User {
  id: string;
  name: string;
  role?: string;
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

interface ScreenShareState {
  presenterId: string | null;
  presenterName: string | null;
  streamId: string | null;
  isAllowed: boolean;
  hostId?: string;
}

interface ScreenNotification {
  type: string;
  message: string;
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

  // Screen Sharing states
  const [screenShareState, setScreenShareState] = useState<ScreenShareState | null>(null);
  const [isSharingScreen, setIsSharingScreen] = useState(false);
  const [remoteScreenStream, setRemoteScreenStream] = useState<MediaStream | null>(null);
  const [screenSharingNotification, setScreenSharingNotification] = useState<ScreenNotification | null>(null);
  const [pendingRequest, setPendingRequest] = useState<{ userId: string; userName: string } | null>(null);
  const [showConfirmRequest, setShowConfirmRequest] = useState(false);
  const [showHostMenu, setShowHostMenu] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideosRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidates = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOffer = useRef<Set<string>>(new Set());
  const localStreamRef = useRef<MediaStream | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const isInitiatorRef = useRef(isInitiator);
  const inviteMenuRef = useRef<HTMLDivElement>(null);
  const hostMenuRef = useRef<HTMLDivElement>(null);
  const startPeerRef = useRef<((peerId: string, asInitiator: boolean) => Promise<void>) | null>(null);

  // Screen share references
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenSendersRef = useRef<Map<string, RTCRtpSender>>(new Map()); // peerId -> RTCRtpSender
  const incomingStreamsRef = useRef<Map<string, Set<MediaStream>>>(new Map()); // peerId -> Set of MediaStreams
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map()); // peerId -> Camera MediaStream
  const screenShareStateRef = useRef<ScreenShareState | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);

  // Recording states
  const [isRecording, setIsRecording] = useState(false);
  const [recordingStartTime, setRecordingStartTime] = useState<number | null>(null);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [recordingHostId, setRecordingHostId] = useState<string | null>(null);
  const [recordingHostName, setRecordingHostName] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recordingDurationRef = useRef(0);

  const uploadRecording = async (blob: Blob, type: "audio" | "video") => {
    try {
      const formData = new FormData();
      formData.append("file", blob, type === "video" ? "recording.webm" : "recording.weba");
      formData.append("roomId", roomId);
      formData.append("duration", String(recordingDurationRef.current || 1));
      formData.append("title", `Recording - ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      formData.append("hostId", currentUser.id);
      
      const participantsList = [currentUser.id, ...remoteParticipants.map(p => p.id)];
      formData.append("participantIds", JSON.stringify(participantsList));

      const response = await fetch("/api/recordings/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to upload recording");
      }
    } catch (err) {
      console.error("Failed to upload recording:", err);
    }
  };

  const startRecording = async () => {
    if (isRecording) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioContextRef.current = audioCtx;

      const dest = audioCtx.createMediaStreamDestination();
      let hasAudio = false;

      // 1. Add local audio track
      if (localStreamRef.current && !muted) {
        const audioTracks = localStreamRef.current.getAudioTracks();
        if (audioTracks.length > 0) {
          try {
            const source = audioCtx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
            source.connect(dest);
            hasAudio = true;
          } catch (e) {
            console.error("Error connecting local audio source:", e);
          }
        }
      }

      // 2. Add remote audio tracks
      remoteParticipants.forEach((p) => {
        const stream = remoteStreamsRef.current.get(p.id);
        if (stream) {
          const audioTracks = stream.getAudioTracks();
          if (audioTracks.length > 0) {
            try {
              const source = audioCtx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
              source.connect(dest);
              hasAudio = true;
            } catch (e) {
              console.error(`Error connecting remote audio source for ${p.name}:`, e);
            }
          }
        }
      });

      // 3. Determine video track
      let videoTrack: MediaStreamTrack | null = null;
      if (isSharingScreen && localScreenStreamRef.current) {
        videoTrack = localScreenStreamRef.current.getVideoTracks()[0];
      } else if (remoteScreenStream) {
        videoTrack = remoteScreenStream.getVideoTracks()[0];
      } else if (localStreamRef.current && !videoOff && localStreamRef.current.getVideoTracks().length > 0) {
        videoTrack = localStreamRef.current.getVideoTracks()[0];
      } else {
        // Look for first active remote video track
        for (const p of remoteParticipants) {
          const stream = remoteStreamsRef.current.get(p.id);
          if (stream && stream.getVideoTracks().length > 0) {
            videoTrack = stream.getVideoTracks()[0];
            break;
          }
        }
      }

      // 4. Construct the recording stream
      const tracks: MediaStreamTrack[] = [];
      if (hasAudio) {
        tracks.push(dest.stream.getAudioTracks()[0]);
      }
      if (videoTrack) {
        tracks.push(videoTrack);
      }

      if (tracks.length === 0) {
        alert("No audio or video streams available to record.");
        return;
      }

      const recordStream = new MediaStream(tracks);

      // Determine mimeType
      let mimeType = "";
      if (videoTrack) {
        const types = [
          "video/webm;codecs=vp9,opus",
          "video/webm;codecs=vp8,opus",
          "video/webm",
        ];
        for (const t of types) {
          if (MediaRecorder.isTypeSupported(t)) {
            mimeType = t;
            break;
          }
        }
      } else {
        const types = [
          "audio/webm;codecs=opus",
          "audio/webm",
        ];
        for (const t of types) {
          if (MediaRecorder.isTypeSupported(t)) {
            mimeType = t;
            break;
          }
        }
      }

      const options = mimeType ? { mimeType } : undefined;
      const recorder = new MediaRecorder(recordStream, options);
      mediaRecorderRef.current = recorder;

      const chunks: Blob[] = [];
      recordingChunksRef.current = chunks;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunks.push(e.data);
        }
      };

      recorder.onstop = async () => {
        const finalBlob = new Blob(chunks, { type: mimeType || (videoTrack ? "video/webm" : "audio/webm") });
        await uploadRecording(finalBlob, videoTrack ? "video" : "audio");
        try {
          audioCtx.close();
        } catch (e) {
          console.error("Error closing AudioContext:", e);
        }
      };

      recorder.start(1000); // chunk every 1 second
      
      const now = Date.now();
      setIsRecording(true);
      setRecordingStartTime(now);
      setRecordingDuration(0);
      recordingDurationRef.current = 0;
      setRecordingHostId(currentUser.id);
      setRecordingHostName(currentUser.name);

      recordingTimerRef.current = setInterval(() => {
        const newDuration = Math.floor((Date.now() - now) / 1000);
        recordingDurationRef.current = newDuration;
        setRecordingDuration(newDuration);
      }, 1000);

      // Emit recording status to others
      socketRef.current?.emit("call:signal", {
        roomId,
        signal: {
          type: "recording-status",
          isRecording: true,
          recordingHostId: currentUser.id,
          recordingHostName: currentUser.name,
          startedAt: now,
        },
      });

    } catch (err) {
      console.error("Failed to start recording:", err);
    }
  };

  const stopRecording = () => {
    if (!isRecording) return;
    if (recordingHostId === currentUser.id) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      setIsRecording(false);
      setRecordingStartTime(null);
      setRecordingDuration(0);
      setRecordingHostId(null);
      setRecordingHostName(null);

      // Notify others
      socketRef.current?.emit("call:signal", {
        roomId,
        signal: {
          type: "recording-status",
          isRecording: false,
          recordingHostId: null,
          recordingHostName: null,
          startedAt: null,
        },
      });
    }
  };

  const stopAndLeave = async (action: () => void) => {
    if (isRecording && recordingHostId === currentUser.id && mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      const uploadPromise = new Promise<void>((resolve) => {
        const originalOnStop = mediaRecorderRef.current!.onstop;
        mediaRecorderRef.current!.onstop = async () => {
          if (originalOnStop) {
            await originalOnStop.call(mediaRecorderRef.current!, {} as Event);
          }
          resolve();
        };
      });
      mediaRecorderRef.current.stop();
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      setIsRecording(false);
      socketRef.current?.emit("call:signal", {
        roomId,
        signal: {
          type: "recording-status",
          isRecording: false,
          recordingHostId: null,
          recordingHostName: null,
          startedAt: null,
        },
      });
      await uploadPromise;
    }
    action();
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const activeScreenStream = isSharingScreen ? localScreenStreamRef.current : remoteScreenStream;

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = activeScreenStream;
    }
  }, [activeScreenStream]);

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

  useEffect(() => {
    if (!showHostMenu) return;
    const close = (e: MouseEvent) => {
      if (hostMenuRef.current && !hostMenuRef.current.contains(e.target as Node)) {
        setShowHostMenu(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [showHostMenu]);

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
    screenSendersRef.current.delete(peerId);
    incomingStreamsRef.current.delete(peerId);
    remoteStreamsRef.current.delete(peerId);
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

  // Synchronizes streams (separating camera vs screen shares) based on current screen share state
  const syncStreamsWithLayout = useCallback(() => {
    const state = screenShareStateRef.current;
    
    // Evaluate screen share stream
    let screenStream: MediaStream | null = null;
    if (state?.presenterId) {
      const peerStreams = incomingStreamsRef.current.get(state.presenterId);
      const cameraStream = remoteStreamsRef.current.get(state.presenterId);
      
      if (peerStreams) {
        for (const s of peerStreams) {
          // Fallback matching: if this stream from presenter is NOT their camera stream,
          // or its ID matches state.streamId, then it is the screen share!
          if (s.id === state.streamId || (cameraStream && s !== cameraStream)) {
            screenStream = s;
            break;
          }
        }
      }
    }
    setRemoteScreenStream(screenStream);

    // Evaluate regular camera streams for all peers
    for (const [peerId, streams] of incomingStreamsRef.current.entries()) {
      let cameraStream = remoteStreamsRef.current.get(peerId);
      
      // Fallback: first received stream is camera
      if (!cameraStream && streams.size > 0) {
        cameraStream = Array.from(streams)[0];
        remoteStreamsRef.current.set(peerId, cameraStream);
      }

      if (cameraStream) {
        const el = remoteVideosRef.current.get(peerId);
        if (el) el.srcObject = cameraStream;
      }
    }
  }, []);

  // Screen sharing controls
  const startLocalScreenShare = async () => {
    if (isSharingScreen || localScreenStreamRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 15 },
        },
        audio: false,
      });

      localScreenStreamRef.current = stream;
      setIsSharingScreen(true);

      const screenTrack = stream.getVideoTracks()[0];
      screenTrack.onended = () => {
        stopLocalScreenShare();
      };

      // Add track to all existing RTCPeerConnections
      for (const [peerId, pc] of peerConnections.current.entries()) {
        const sender = pc.addTrack(screenTrack, stream);
        screenSendersRef.current.set(peerId, sender);

        // Renegotiate
        if (pc.signalingState === "stable") {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socketRef.current?.emit("call:signal", {
            roomId,
            targetUserId: peerId,
            signal: { type: "offer", sdp: offer },
          });
        }
      }

      socketRef.current?.emit("call:start-screen-share", {
        roomId,
        streamId: stream.id,
      });

    } catch (err: any) {
      console.error("Failed to share screen:", err);
      // Clean up server side state in case we were prompted to present
      socketRef.current?.emit("call:stop-screen-share", { roomId });
      setIsSharingScreen(false);

      let msg = "Could not start screen sharing.";
      if (err.name === "NotAllowedError") {
        msg = "Screen sharing permission was denied.";
      }
      setScreenSharingNotification({
        type: "error",
        message: msg,
      });
      setTimeout(() => setScreenSharingNotification(null), 5000);
    }
  };

  const stopLocalScreenShare = useCallback(() => {
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
    }
    setIsSharingScreen(false);

    // Remove track from all connections
    for (const [peerId, pc] of peerConnections.current.entries()) {
      const sender = screenSendersRef.current.get(peerId);
      if (sender) {
        try {
          pc.removeTrack(sender);
        } catch (e) {
          console.error("Error removing screen track:", e);
        }
      }

      // Renegotiate
      if (pc.signalingState === "stable") {
        pc.createOffer().then(async (offer) => {
          await pc.setLocalDescription(offer);
          socketRef.current?.emit("call:signal", {
            roomId,
            targetUserId: peerId,
            signal: { type: "offer", sdp: offer },
          });
        }).catch((e) => console.error("Error stopscreen renegotiation:", e));
      }
    }
    screenSendersRef.current.clear();
    socketRef.current?.emit("call:stop-screen-share", { roomId });
  }, [roomId]);

  const handleRequestControl = () => {
    socketRef.current?.emit("call:request-presenter-control", { roomId });
    setScreenSharingNotification({
      type: "info",
      message: "Presenter request sent to active presenter...",
    });
    setTimeout(() => setScreenSharingNotification(null), 4000);
    setShowConfirmRequest(false);
  };

  const handleTransferRights = (targetUserId: string) => {
    socketRef.current?.emit("call:transfer-presenter-rights", {
      roomId,
      targetUserId,
    });
  };

  const toggleScreenSharingAllowed = (allowed: boolean) => {
    socketRef.current?.emit("call:set-screen-sharing-allowed", {
      roomId,
      allowed,
    });
    setShowHostMenu(false);
  };

  useEffect(() => {
    if (screenShareState) {
      syncStreamsWithLayout();
    }
  }, [screenShareState, syncStreamsWithLayout]);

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

      // If screen share is active locally, attach the track to this new PC
      if (localScreenStreamRef.current) {
        const screenTrack = localScreenStreamRef.current.getVideoTracks()[0];
        const sender = pc.addTrack(screenTrack, localScreenStreamRef.current);
        screenSendersRef.current.set(peerId, sender);
      }

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (!incomingStreamsRef.current.has(peerId)) {
          incomingStreamsRef.current.set(peerId, new Set());
        }
        incomingStreamsRef.current.get(peerId)!.add(stream);
        syncStreamsWithLayout();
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
      signal: any;
    }) => {
      if (data.from === currentUser.id) return;

      if (data.signal.type === "offer" && data.signal.sdp) {
        await handleOffer(data.from, data.signal.sdp);
      } else if (data.signal.type === "answer" && data.signal.sdp) {
        await handleAnswer(data.from, data.signal.sdp);
      } else if (data.signal.type === "candidate" && data.signal.candidate) {
        await handleCandidate(data.from, data.signal.candidate);
      } else if (data.signal.type === "recording-status") {
        const sig = data.signal;
        setIsRecording(sig.isRecording);
        setRecordingHostId(sig.recordingHostId);
        setRecordingHostName(sig.recordingHostName);
        setRecordingStartTime(sig.startedAt);
        if (sig.isRecording && sig.startedAt) {
          if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = setInterval(() => {
            setRecordingDuration(Math.floor((Date.now() - sig.startedAt) / 1000));
          }, 1000);
        } else {
          if (recordingTimerRef.current) {
            clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = null;
          }
          setRecordingDuration(0);
        }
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

      // If we are recording and we are the host, sync the recording state to anyone who joined
      if (isRecording && recordingHostId === currentUser.id) {
        socketRef.current?.emit("call:signal", {
          roomId,
          signal: {
            type: "recording-status",
            isRecording: true,
            recordingHostId: currentUser.id,
            recordingHostName: currentUser.name,
            startedAt: recordingStartTime,
          },
        });
      }
    };

    // Screen sharing socket event listeners
    const onScreenShareState = (state: ScreenShareState) => {
      setScreenShareState(state);
      screenShareStateRef.current = state;

      // If we are targeted to share and it is pending, start capturing
      if (state.presenterId === currentUser.id && state.streamId === "pending") {
        void startLocalScreenShare();
      }
    };

    const onScreenSharePrompt = () => {
      void startLocalScreenShare();
    };

    const onScreenShareNotification = (notif: ScreenNotification) => {
      setScreenSharingNotification(notif);
      const timer = setTimeout(() => {
        setScreenSharingNotification(null);
      }, 5000);
      return () => clearTimeout(timer);
    };

    const onScreenShareRequest = (req: { userId: string; userName: string }) => {
      setPendingRequest(req);
    };

    socket.on("call:signal", onSignal);
    socket.on("call:room-state", onRoomState);
    socket.on("call:screen-share-state", onScreenShareState);
    socket.on("call:screen-share-prompt", onScreenSharePrompt);
    socket.on("call:screen-share-notification", onScreenShareNotification);
    socket.on("call:screen-share-request", onScreenShareRequest);

    return () => {
      socket.emit("call:leave-room", roomId);
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
      peerConnections.current.forEach((pc) => pc.close());
      peerConnections.current.clear();
      pendingCandidates.current.clear();
      socket.off("call:signal", onSignal);
      socket.off("call:room-state", onRoomState);
      socket.off("call:screen-share-state", onScreenShareState);
      socket.off("call:screen-share-prompt", onScreenSharePrompt);
      socket.off("call:screen-share-notification", onScreenShareNotification);
      socket.off("call:screen-share-request", onScreenShareRequest);
    };
  }, [roomId, token, currentUser.id, isGroup, removePeer, syncStreamsWithLayout]);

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
    stopLocalScreenShare();
    void stopAndLeave(() => {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      peerConnections.current.forEach((pc) => pc.close());
      peerConnections.current.clear();
      onLeave();
    });
  }

  function handleEndForEveryone() {
    stopLocalScreenShare();
    void stopAndLeave(() => {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      peerConnections.current.forEach((pc) => pc.close());
      peerConnections.current.clear();
      onEndForEveryone();
    });
  }

  const isHost = currentUser.id === screenShareState?.hostId;
  const activePresenterId = screenShareState?.presenterId;
  const activePresenterName = screenShareState?.presenterName;
  const isScreenSharingAllowed = screenShareState?.isAllowed !== false;
  const hasActiveScreenShare = Boolean(activePresenterId);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 font-sans text-slate-100">
      {/* Toast Notification Banner */}
      {screenSharingNotification && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-800/90 border border-slate-700 backdrop-blur-md text-white rounded-xl shadow-2xl px-4 py-3 flex items-center gap-3 animate-slide-in">
          <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${screenSharingNotification.type === "error" ? "bg-red-500" : "bg-green-400 animate-pulse"}`} />
          <span className="text-xs font-semibold">{screenSharingNotification.message}</span>
        </div>
      )}

      {/* Control Request Modal */}
      {pendingRequest && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 border border-indigo-500/30 backdrop-blur-lg text-white rounded-xl shadow-2xl p-4 flex flex-col gap-3 max-w-sm w-full animate-bounce-short">
          <div className="flex gap-2.5 items-start">
            <AlertCircle className="text-indigo-400 shrink-0" size={18} />
            <div>
              <p className="text-sm font-semibold">Presenter Control Request</p>
              <p className="text-xs text-slate-300 mt-1">{pendingRequest.userName} is requesting to share their screen.</p>
            </div>
          </div>
          <div className="flex justify-end gap-2 text-xs mt-1">
            <button
              type="button"
              onClick={() => setPendingRequest(null)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-medium transition-colors"
            >
              Deny
            </button>
            <button
              type="button"
              onClick={() => {
                socketRef.current?.emit("call:transfer-presenter-rights", {
                  roomId,
                  targetUserId: pendingRequest.userId,
                });
                setPendingRequest(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 font-semibold transition-colors"
            >
              Allow Handoff
            </button>
          </div>
        </div>
      )}

      {/* Switch presenter control confirmation */}
      {showConfirmRequest && (
        <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Monitor size={20} className="text-indigo-400" />
              Request Control?
            </h3>
            <p className="text-sm text-slate-300 mb-6">
              {activePresenterName} is currently presenting. Would you like to request presentation rights from them?
            </p>
            <div className="flex justify-end gap-2 text-sm">
              <button
                type="button"
                onClick={() => setShowConfirmRequest(false)}
                className="px-4 py-2 border border-slate-700 rounded-lg hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRequestControl}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg transition-colors"
              >
                Send Request
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 bg-slate-900/40">
        <button
          type="button"
          onClick={handleLeave}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/90 hover:bg-white/10 transition-colors"
          title="Leave call"
        >
          <ChevronDown size={18} />
          Leave Call
        </button>

        {/* Recording Status Center */}
        {isRecording ? (
          <div className="flex items-center gap-2 bg-red-950/30 border border-red-500/20 px-3 py-1.5 rounded-full text-xs font-semibold shadow-md shadow-red-950/20">
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse shrink-0" />
            <span className="text-red-400">Rec {formatDuration(recordingDuration)}</span>
            <span className="text-slate-400 text-[10px]">({recordingHostName || "Host"})</span>
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-3">
          <span className="text-xs text-white/70 bg-white/5 border border-white/10 rounded-full px-3 py-1">
            {remoteParticipants.length + 1} in call
          </span>

          {/* Add People menu */}
          {onInviteUser && notYetInCall.length > 0 && (
            <div className="relative" ref={inviteMenuRef}>
              <button
                type="button"
                onClick={() => setShowInvite((v) => !v)}
                className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/10 transition-colors bg-white/5"
              >
                <span className="inline-flex items-center gap-1.5">
                  <UserPlus size={14} /> Add People
                </span>
              </button>
              {showInvite && (
                <div className="absolute right-0 top-11 z-40 w-60 rounded-xl border border-slate-800 bg-slate-900 p-2 shadow-2xl animate-fade-in">
                  <p className="px-2.5 py-1.5 text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-800/60 mb-1">
                    Invite to Call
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
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm text-slate-100 hover:bg-slate-800 transition-colors"
                      >
                        <span className="truncate pr-2">{u.name}</span>
                        <span className="text-xs text-indigo-400 font-medium shrink-0">Invite</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Host Controls Menu */}
          {isHost && (
            <div className="relative" ref={hostMenuRef}>
              <button
                type="button"
                onClick={() => setShowHostMenu((v) => !v)}
                className="rounded-lg border border-indigo-500/20 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/10 transition-colors bg-indigo-500/5"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Shield size={14} /> Host Panel
                </span>
              </button>
              {showHostMenu && (
                <div className="absolute right-0 top-11 z-40 w-64 rounded-xl border border-slate-800 bg-slate-900 p-3 shadow-2xl animate-fade-in text-xs">
                  <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 border-b border-slate-800/60 pb-1.5 mb-2.5">
                    Meeting Permissions
                  </p>
                  <label className="flex items-center justify-between cursor-pointer py-1">
                    <span className="text-slate-200 font-medium">Guest Screen Share</span>
                    <input
                      type="checkbox"
                      checked={isScreenSharingAllowed}
                      onChange={(e) => toggleScreenSharingAllowed(e.target.checked)}
                      className="rounded bg-slate-800 border-slate-700 text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900 w-4 h-4 cursor-pointer"
                    />
                  </label>
                  {activePresenterId && (
                    <div className="border-t border-slate-800/60 mt-2.5 pt-2.5">
                      <p className="text-slate-400 mb-2">Active: <span className="text-white font-semibold">{activePresenterName}</span></p>
                      <button
                        type="button"
                        onClick={() => {
                          handleTransferRights("revoke");
                          setShowHostMenu(false);
                        }}
                        className="w-full py-1.5 bg-red-950/40 hover:bg-red-900/30 text-red-400 border border-red-900/30 rounded-lg font-semibold transition-colors"
                      >
                        Stop Screen Share
                      </button>
                    </div>
                  )}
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

      {/* Calling Streams View Area */}
      {hasActiveScreenShare ? (
        <div className="flex-1 flex flex-col lg:flex-row gap-4 p-4 min-h-0 overflow-hidden">
          {/* Large main screen share presentation block */}
          <div className="flex-1 relative bg-slate-950 rounded-2xl border border-white/5 flex flex-col justify-center items-center overflow-hidden shadow-inner">
            {activeScreenStream ? (
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-3 text-slate-400">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-500" />
                <p className="text-xs font-medium">Connecting {activePresenterName}&apos;s screen stream...</p>
              </div>
            )}

            {/* Floating Presenter Banner */}
            <div className="absolute top-4 left-4 bg-slate-900/90 border border-white/10 text-white rounded-xl px-3.5 py-2 flex items-center gap-2.5 text-xs shadow-lg backdrop-blur">
              <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
              <p className="font-medium">
                {activePresenterId === currentUser.id
                  ? "You are sharing screen"
                  : `${activePresenterName} is sharing screen`}
              </p>
              {activePresenterId === currentUser.id && (
                <button
                  type="button"
                  onClick={stopLocalScreenShare}
                  className="bg-red-600 hover:bg-red-700 text-white font-bold px-2 py-0.5 rounded-md ml-1.5 transition-colors"
                >
                  Stop
                </button>
              )}
            </div>
          </div>

          {/* Participant feeds sidebar strip */}
          <div className="w-full lg:w-80 shrink-0 flex flex-row lg:flex-col gap-2 overflow-x-auto lg:overflow-y-auto max-h-36 lg:max-h-full pb-2 lg:pb-0 pr-1 border-t lg:border-t-0 lg:border-l border-white/5 pt-3 lg:pt-0 lg:pl-3">
            {/* Local camera feed */}
            <div className="relative min-w-[150px] lg:min-w-0 lg:w-full h-24 lg:h-44 shrink-0 overflow-hidden rounded-xl bg-slate-900 border border-white/5 group shadow-md">
              <video
                ref={(el) => {
                  if (el) {
                    el.srcObject = localStreamRef.current;
                  }
                }}
                autoPlay
                muted
                playsInline
                className={`h-full w-full object-cover ${mediaReady && !videoOff ? "" : "hidden"}`}
              />
              {(!mediaReady || videoOff) && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-900">
                  <p className="text-[11px] text-slate-500">Camera Off</p>
                </div>
              )}
              <span className="absolute bottom-2 left-2 rounded-md bg-slate-950/70 border border-white/5 px-2 py-0.5 text-xs font-semibold text-white backdrop-blur-sm">
                You
              </span>
            </div>

            {/* Remote camera feeds */}
            {remoteParticipants.map((p) => (
              <div
                key={p.id}
                className="relative min-w-[150px] lg:min-w-0 lg:w-full h-24 lg:h-44 shrink-0 overflow-hidden rounded-xl bg-slate-900 border border-white/5 group shadow-md"
              >
                <video
                  ref={(el) => {
                    if (el) {
                      remoteVideosRef.current.set(p.id, el);
                      const stream = remoteStreamsRef.current.get(p.id);
                      if (stream) el.srcObject = stream;
                    } else {
                      remoteVideosRef.current.delete(p.id);
                    }
                  }}
                  autoPlay
                  playsInline
                  className="h-full w-full object-cover"
                />
                <span className="absolute bottom-2 left-2 rounded-md bg-slate-950/70 border border-white/5 px-2 py-0.5 text-xs font-semibold text-white flex items-center gap-1.5 backdrop-blur-sm">
                  {p.name}
                  {activePresenterId === p.id && (
                    <span className="bg-indigo-600 text-[9px] px-1 py-0.5 rounded font-bold uppercase tracking-wider">Presenter</span>
                  )}
                </span>

                {/* Host Control Actions over Participant */}
                {isHost && (
                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => handleTransferRights(p.id)}
                      className="bg-slate-950/80 hover:bg-indigo-650 p-1.5 rounded-lg text-white border border-white/10 hover:border-indigo-400 shadow transition-all"
                      title="Make Presenter"
                    >
                      <UserPlus size={12} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Full Grid Layout (No screen share active) */
        <div className="grid flex-1 grid-cols-1 gap-3 p-4 md:grid-cols-2 lg:grid-cols-3 max-w-7xl mx-auto w-full">
          {/* Local participant feed */}
          <div className="relative min-h-[200px] overflow-hidden rounded-2xl bg-slate-900 border border-white/5 shadow-lg flex items-center justify-center">
            <video
              ref={(el) => {
                if (el) {
                  el.srcObject = localStreamRef.current;
                }
              }}
              autoPlay
              muted
              playsInline
              className={`h-full w-full object-cover ${mediaReady && !videoOff ? "" : "hidden"}`}
            />
            {(!mediaReady || videoOff) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-500 bg-slate-900/80">
                <VideoOff size={32} className="opacity-40" />
                <p className="text-xs">Camera is off</p>
              </div>
            )}
            <span className="absolute bottom-3.5 left-3.5 rounded-xl bg-slate-950/75 border border-white/5 px-3 py-1 text-sm font-semibold text-white backdrop-blur-sm shadow">
              You
            </span>
          </div>

          {/* Remote participant feeds */}
          {remoteParticipants.map((p) => (
            <div
              key={p.id}
              className="relative min-h-[200px] overflow-hidden rounded-2xl bg-slate-900 border border-white/5 shadow-lg group"
            >
              <video
                ref={(el) => {
                  if (el) {
                    remoteVideosRef.current.set(p.id, el);
                    const stream = remoteStreamsRef.current.get(p.id);
                    if (stream) el.srcObject = stream;
                  } else {
                    remoteVideosRef.current.delete(p.id);
                  }
                }}
                autoPlay
                playsInline
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-3.5 left-3.5 rounded-xl bg-slate-950/75 border border-white/5 px-3 py-1 text-sm font-semibold text-white backdrop-blur-sm shadow flex items-center gap-2">
                {p.name}
              </span>

              {/* Host Control Actions over Participant */}
              {isHost && (
                <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => handleTransferRights(p.id)}
                    className="bg-slate-950/80 hover:bg-indigo-650 p-2 rounded-xl text-white border border-white/10 hover:border-indigo-400 shadow transition-all"
                    title="Make Presenter"
                  >
                    <UserPlus size={14} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Call Toolbar Action Controls */}
      <div className="flex items-center justify-center gap-4 py-6 border-t border-white/5 bg-slate-900/50 backdrop-blur">
        {/* Toggle Mute */}
        <button
          type="button"
          onClick={toggleMute}
          disabled={!mediaReady}
          className={`rounded-full p-4 transition-all hover:scale-105 ${
            muted ? "bg-red-500 hover:bg-red-600" : "bg-slate-800 hover:bg-slate-700"
          } text-white disabled:opacity-40 disabled:hover:scale-100`}
        >
          {muted ? <MicOff size={22} /> : <Mic size={22} />}
        </button>

        {/* Toggle Video */}
        <button
          type="button"
          onClick={toggleVideo}
          disabled={!mediaReady}
          className={`rounded-full p-4 transition-all hover:scale-105 ${
            videoOff ? "bg-red-500 hover:bg-red-600" : "bg-slate-800 hover:bg-slate-700"
          } text-white disabled:opacity-40 disabled:hover:scale-100`}
        >
          {videoOff ? <VideoOff size={22} /> : <Video size={22} />}
        </button>

        {/* Toggle Screen Share */}
        {isSharingScreen ? (
          <button
            type="button"
            onClick={stopLocalScreenShare}
            className="rounded-full p-4 bg-indigo-600 hover:bg-indigo-700 text-white transition-all hover:scale-105"
            title="Stop screen sharing"
          >
            <MonitorOff size={22} />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (hasActiveScreenShare) {
                setShowConfirmRequest(true);
              } else if (!isScreenSharingAllowed && !isHost && currentUser.role !== "ADMIN") {
                setScreenSharingNotification({
                  type: "error",
                  message: "Host has disabled participant screen sharing.",
                });
                setTimeout(() => setScreenSharingNotification(null), 4000);
              } else {
                void startLocalScreenShare();
              }
            }}
            className={`rounded-full p-4 transition-all hover:scale-105 ${
              !isScreenSharingAllowed && !isHost && currentUser.role !== "ADMIN"
                ? "bg-slate-800 opacity-40 cursor-not-allowed"
                : "bg-slate-800 hover:bg-slate-700"
            } text-white`}
            title="Share screen"
          >
            <Monitor size={22} />
          </button>
        )}

        {/* Record Call Button */}
        {isRecording ? (
          recordingHostId === currentUser.id ? (
            <button
              type="button"
              onClick={stopRecording}
              className="rounded-full p-4 bg-red-650 hover:bg-red-700 text-white transition-all hover:scale-105"
              title="Stop recording"
            >
              <span className="relative flex h-5.5 w-5.5 items-center justify-center">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-white"></span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="rounded-full p-4 bg-red-950/40 border border-red-900/20 text-red-400 transition-all cursor-not-allowed opacity-65"
              title={`Recording started by ${recordingHostName || "Host"}`}
            >
              <span className="relative flex h-5.5 w-5.5 items-center justify-center">
                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
              </span>
            </button>
          )
        ) : (
          <button
            type="button"
            onClick={startRecording}
            className="rounded-full p-4 bg-slate-800 hover:bg-slate-700 text-white transition-all hover:scale-105"
            title="Start recording"
          >
            <span className="relative flex h-5.5 w-5.5 items-center justify-center">
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-red-600"></span>
            </span>
          </button>
        )}

        {/* End Call for Everyone */}
        <button
          type="button"
          onClick={handleEndForEveryone}
          className="rounded-full bg-red-650 hover:bg-red-700 p-4 text-white transition-all hover:scale-105 shadow-lg shadow-red-950/20"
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
    <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-200">
      <span>{message}</span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
        >
          Try Again
        </button>
        <button
          type="button"
          onClick={onEnd}
          className="rounded-xl border border-amber-300/30 hover:bg-white/5 px-4 py-2 text-xs transition-colors"
        >
          Leave Call
        </button>
      </div>
    </div>
  );
}
