"use client";

import { useState } from "react";
import { cn, getInitials } from "@/lib/utils";
import { getRoleTheme } from "@/lib/role-theme";
import { getFileCategory, getFileSizeString } from "@/lib/file-validation";
import { X, Download } from "lucide-react";

export interface ChatMessageData {
  id: string;
  conversationId?: string;
  topicId?: string | null;
  content: string;
  createdAt: string;
  senderId?: string;
  sender: { id: string; name: string; role: string };
  replyToId?: string | null;
  replyTo?: {
    id: string;
    content: string;
    sender: { name: string };
  } | null;
  fileUrl?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  files?: { id: string; url: string; name: string; type: string; size: number }[];
}

export function normalizeMessage(raw: ChatMessageData): ChatMessageData {
  const senderId = raw.sender?.id ?? raw.senderId;
  if (!senderId) return raw;

  return {
    ...raw,
    conversationId: raw.conversationId,
    senderId,
    sender: {
      id: senderId,
      name: raw.sender?.name ?? "Unknown",
      role: raw.sender?.role ?? "CLIENT",
    },
  };
}

export function isOwnMessage(
  msg: ChatMessageData,
  currentUserId: string | undefined
): boolean {
  if (!currentUserId) return false;
  const senderId = msg.sender?.id ?? msg.senderId;
  return senderId != null && String(senderId) === String(currentUserId);
}

function isAudioMessage(message: ChatMessageData): boolean {
  if (message.fileType?.startsWith("audio/")) return true;
  const name = message.fileName?.toLowerCase() ?? "";
  return name.startsWith("voice-") && (name.endsWith(".webm") || name.endsWith(".m4a"));
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface ChatMessageProps {
  message: ChatMessageData;
  isOwn: boolean;
  isUnread?: boolean;
  showSenderName?: boolean;
  onReply?: (message: ChatMessageData) => void;
}

export function ChatMessage({
  message,
  isOwn,
  isUnread = false,
  showSenderName,
  onReply,
}: ChatMessageProps) {
  const theme = getRoleTheme(message.sender.role);
  const time = formatTime(message.createdAt);
  
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Fallback for single legacy attachments or new database relational attachments
  const attachments = message.files || (message.fileUrl ? [{
    id: message.id,
    url: message.fileUrl,
    name: message.fileName || "File",
    type: message.fileType || "application/octet-stream",
    size: 0
  }] : []);

  const hasAttachments = attachments.length > 0;
  const hasText = message.content && !(!message.content.trim() && hasAttachments);

  return (
    <div
      className={cn(
        "group flex w-full",
        isOwn ? "justify-end pl-10" : "justify-start pr-10"
      )}
    >
      <div
        className={cn(
          "flex max-w-[min(72%,22rem)] items-end gap-1.5",
          isOwn ? "flex-row-reverse" : "flex-row"
        )}
      >
        {!isOwn && (
          <div
            className={cn(
              "mb-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
              theme.avatarBg
            )}
            title={theme.label}
          >
            {getInitials(message.sender.name)}
          </div>
        )}

        <div className="min-w-0">
          {!isOwn && showSenderName && (
            <p className={cn("mb-0.5 px-1 text-[11px] font-semibold leading-none", theme.accent)}>
              {message.sender.name}
            </p>
          )}

          <div
            className={cn(
              "relative text-sm leading-snug shadow-[0_1px_0.5px_rgba(0,0,0,0.06)]",
              isOwn
                ? cn(theme.bubbleOwn, "rounded-2xl rounded-br-sm px-2.5 py-1.5")
                : cn(
                    theme.bubbleOther,
                    "rounded-2xl rounded-bl-sm px-2.5 py-1.5",
                    isUnread && "ring-1 ring-[#3390ec]/40"
                  )
            )}
          >
            {message.replyTo && (
              <div
                className={cn(
                  "mb-1.5 rounded-md px-2 py-1 text-[11px] leading-tight",
                  isOwn ? theme.replyBgOwn : theme.replyBg
                )}
              >
                <span className="block font-semibold opacity-90">
                  {message.replyTo.sender.name}
                </span>
                <span className="line-clamp-2 opacity-75">{message.replyTo.content}</span>
              </div>
            )}

            {/* Attachments rendering */}
            {hasAttachments && (
              <div className="flex flex-col gap-1.5 mb-1 mt-0.5">
                {attachments.map((item) => {
                  const cat = getFileCategory(item.type, item.name);
                  if (cat === "image") {
                    return (
                      <div key={item.id} className="relative rounded-lg overflow-hidden border border-black/5 max-w-full">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.url}
                          alt={item.name}
                          className="max-h-56 max-w-full object-cover cursor-pointer hover:opacity-95"
                          onClick={() => setLightboxUrl(item.url)}
                        />
                      </div>
                    );
                  }
                  if (cat === "video") {
                    return (
                      <div key={item.id} className="relative rounded-lg overflow-hidden max-w-full">
                        <video
                          src={item.url}
                          controls
                          preload="metadata"
                          className="max-h-56 max-w-full rounded-lg object-contain bg-black"
                        />
                      </div>
                    );
                  }
                  if (cat === "audio") {
                    return (
                      <div key={item.id} className="mt-1 min-w-[200px]">
                        <audio
                          src={item.url}
                          controls
                          preload="metadata"
                          className="h-8 w-full max-w-full rounded"
                        />
                      </div>
                    );
                  }
                  // Document / Archive / Other
                  return (
                    <div key={item.id} className="min-w-[200px] max-w-xs">
                      <a
                        href={`${item.url}?download=true`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          "flex items-center gap-2.5 rounded-xl border p-2 text-xs font-medium transition-colors hover:no-underline select-none",
                          isOwn
                            ? "border-white/10 bg-white/10 text-white hover:bg-white/15"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        )}
                      >
                        <div className={cn(
                          "flex h-8 w-8 items-center justify-center rounded-lg text-sm shrink-0",
                          isOwn ? "bg-white/15 text-white" : "bg-indigo-50 text-indigo-700"
                        )}>
                          📎
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-left">{item.name}</p>
                          <p className={cn("text-[9px] text-left", isOwn ? "text-white/60" : "text-slate-400")}>
                            {item.size > 0 ? getFileSizeString(item.size) : "Download"}
                          </p>
                        </div>
                      </a>
                    </div>
                  );
                })}
              </div>
            )}

            {(hasText || !message.fileUrl) && (
              <p className="break-words whitespace-pre-wrap">
                {hasText ? message.content : null}
                <span
                  className={cn(
                    "ml-2 inline-flex translate-y-px items-center gap-1.5 align-bottom text-[10px] leading-none tabular-nums select-none",
                    isOwn ? "text-white/55" : "text-slate-400"
                  )}
                >
                  {onReply && (
                    <button
                      type="button"
                      onClick={() => onReply(message)}
                      className={cn(
                        "font-medium opacity-0 transition-opacity group-hover:opacity-100",
                        isOwn ? "text-white/70 hover:text-white" : "text-slate-400 hover:text-slate-600"
                      )}
                    >
                      Reply
                    </button>
                  )}
                  {time}
                </span>
              </p>
            )}

            {!hasText && hasAttachments && (
              <span
                className={cn(
                  "mt-0.5 flex justify-end text-[10px] tabular-nums",
                  isOwn ? "text-white/55" : "text-slate-400"
                )}
              >
                {time}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox Modal */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="absolute top-4 right-4 flex gap-3 z-10">
            <a
              href={`${lightboxUrl}?download=true`}
              onClick={(e) => e.stopPropagation()}
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white"
              title="Download full size"
            >
              <Download size={20} />
            </a>
            <button
              type="button"
              className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white"
              onClick={() => setLightboxUrl(null)}
            >
              <X size={20} />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxUrl}
            alt="Preview"
            className="max-w-full max-h-[85vh] object-contain rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
