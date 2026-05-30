"use client";

import { Phone, PhoneOff, Video, X } from "lucide-react";

interface IncomingCallScreenProps {
  callerName: string;
  subtitle: string;
  kind: "call" | "meeting";
  onAccept: () => void;
  onDecline: () => void;
}

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function IncomingCallScreen({
  callerName,
  subtitle,
  kind,
  onAccept,
  onDecline,
}: IncomingCallScreenProps) {
  const label = kind === "meeting" ? "Meeting" : "Incoming call";

  return (
    <div className="fixed bottom-5 right-5 z-[200] w-[min(100vw-2.5rem,20rem)]">
      <div className="bg-slate-900 rounded-xl border border-slate-700 shadow-2xl overflow-hidden text-white">
        <div className="flex items-start gap-3 p-3">
          <div className="w-10 h-10 rounded-full bg-indigo-500 flex items-center justify-center text-sm font-bold shrink-0">
            {initials(callerName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-300">
                {label}
              </p>
              <button
                type="button"
                onClick={onDecline}
                className="p-0.5 text-slate-400 hover:text-white rounded"
                aria-label="Decline"
              >
                <X size={14} />
              </button>
            </div>
            <p className="text-sm font-semibold truncate">{callerName}</p>
            <p className="text-xs text-slate-400 truncate">{subtitle}</p>
          </div>
        </div>
        <div className="flex border-t border-slate-700">
          <button
            type="button"
            onClick={onDecline}
            className="flex-1 py-2.5 text-xs font-medium text-red-400 hover:bg-slate-800 flex items-center justify-center gap-1"
          >
            <PhoneOff size={14} />
            Decline
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="flex-1 py-2.5 text-xs font-medium text-green-400 hover:bg-slate-800 border-l border-slate-700 flex items-center justify-center gap-1"
          >
            {kind === "meeting" ? <Video size={14} /> : <Phone size={14} />}
            {kind === "meeting" ? "Join" : "Accept"}
          </button>
        </div>
      </div>
    </div>
  );
}
