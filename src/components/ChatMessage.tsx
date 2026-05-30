"use client";

import { cn, getInitials } from "@/lib/utils";
import { getRoleTheme } from "@/lib/role-theme";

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
  const hasText =
    message.content &&
    !(isAudioMessage(message) && message.content === "🎤 Voice message");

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

            {message.fileUrl && isAudioMessage(message) ? (
              <audio
                controls
                preload="metadata"
                src={message.fileUrl}
                className="mb-0.5 h-8 max-w-full"
              />
            ) : message.fileUrl ? (
              <a
                href={message.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "mb-0.5 flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium",
                  isOwn
                    ? "bg-white/15 text-white hover:bg-white/20"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                )}
              >
                <span aria-hidden>📎</span>
                <span className="truncate">{message.fileName || "File"}</span>
              </a>
            ) : null}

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

            {!hasText && message.fileUrl && (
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
    </div>
  );
}
