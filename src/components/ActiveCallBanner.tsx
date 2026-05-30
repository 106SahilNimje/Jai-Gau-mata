"use client";

import { Phone, Video } from "lucide-react";
import { useActiveCall } from "@/contexts/ActiveCallContext";

interface ActiveCallBannerProps {
  conversationId: string;
  conversationTitle?: string;
}

export function ActiveCallBanner({ conversationId, conversationTitle }: ActiveCallBannerProps) {
  const { session, rejoinCall } = useActiveCall();

  if (
    !session ||
    session.inOverlay ||
    session.conversationId !== conversationId ||
    session.participants.length === 0
  ) {
    return null;
  }

  const count = session.participants.length + 1;

  return (
    <button
      type="button"
      onClick={rejoinCall}
      className="relative z-20 flex w-full shrink-0 items-center justify-between gap-3 border-b border-[#2d7fd4]/30 bg-[#3390ec] px-4 py-2.5 text-left text-white shadow-md transition-colors hover:bg-[#2d7fd4] animate-call-banner-pulse"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
          <Video size={18} className="animate-pulse" />
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-green-400 ring-2 ring-[#3390ec]" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight">
            {session.isGroup ? "Group call in progress" : "Call in progress"}
          </p>
          <p className="truncate text-xs text-white/85">
            {count} {count === 1 ? "participant" : "participants"}
            {conversationTitle ? ` · ${conversationTitle}` : ""}
          </p>
        </div>
      </div>
      <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-xs font-semibold">
        <Phone size={14} />
        Return to call
      </span>
    </button>
  );
}
