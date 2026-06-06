"use client";

import { useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

interface VoiceMessageButtonProps {
  disabled?: boolean;
  onRecorded: (file: { id: string; fileUrl: string; fileName: string; fileType: string; size: number }) => void;
}

export function VoiceMessageButton({ disabled, onRecorded }: VoiceMessageButtonProps) {
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 100) return;
        setUploading(true);
        const ext = mimeType.includes("webm") ? "webm" : "m4a";
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType });
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/upload", { method: "POST", body: form });
        const data = await res.json();
        setUploading(false);
        if (res.ok) {
          onRecorded({
            id: data.id,
            fileUrl: data.fileUrl,
            fileName: data.fileName,
            fileType: data.fileType || mimeType,
            size: data.size || blob.size,
          });
        } else {
          alert(`Voice upload failed: ${data.error || "Unknown error"}`);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      alert("Microphone access is required for voice messages.");
    }
  }

  function stopRecording() {
    mediaRecorderRef.current?.stop();
    mediaRecorderRef.current = null;
    setRecording(false);
  }

  function handleClick() {
    if (disabled || uploading) return;
    if (recording) stopRecording();
    else void startRecording();
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || uploading}
      className={`p-2.5 rounded-full transition-colors ${
        recording
          ? "bg-red-500 text-white animate-pulse"
          : "text-slate-500 hover:bg-slate-100"
      } disabled:opacity-50`}
      title={recording ? "Stop & send voice message" : "Record voice message"}
    >
      {recording ? <Square size={16} fill="currentColor" /> : <Mic size={18} />}
    </button>
  );
}
