"use client";

import { useState } from "react";
import { cn, getInitials } from "@/lib/utils";
import { getRoleTheme } from "@/lib/role-theme";
import { getFileCategory, getFileSizeString } from "@/lib/file-validation";
import { X, Download } from "lucide-react";

export interface MessageReceiptData {
  userId: string;
  deliveredAt: string | null;
  readAt: string | null;
  user?: { id: string; name: string; role: string } | null;
}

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
  isEdited?: boolean;
  editedAt?: string | null;
  editHistory?: string | null;
  isDeleted?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  receipts?: MessageReceiptData[];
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
  onEdit?: (message: ChatMessageData) => void;
  onDelete?: (message: ChatMessageData) => void;
  currentUserRole?: string;
  isGroup?: boolean;
}

export function ChatMessage({
  message,
  isOwn,
  isUnread = false,
  showSenderName,
  onReply,
  onEdit,
  onDelete,
  currentUserRole,
  isGroup = false,
}: ChatMessageProps) {
  const theme = getRoleTheme(message.sender.role);
  const time = formatTime(message.createdAt);
  
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);

  const renderStatusTicks = () => {
    if (!isOwn) return null;
    const receipts = message.receipts || [];
    if (receipts.length === 0) {
      return <MessageStatusTicks status="sent" />;
    }
    const readCount = receipts.filter((r) => r.readAt).length;
    const deliveredCount = receipts.filter((r) => r.deliveredAt).length;
    
    let status: "sent" | "delivered" | "read" = "sent";
    if (readCount === receipts.length) {
      status = "read";
    } else if (deliveredCount > 0 || readCount > 0) {
      status = "delivered";
    }
    
    return (
      <div 
        className="flex items-center gap-0.5 cursor-pointer hover:opacity-85 select-none"
        onClick={() => setShowInfoModal(true)}
        title={isGroup ? `Read by ${readCount} of ${receipts.length} users. Click for details.` : `Click for status details.`}
      >
        {isGroup && readCount > 0 && (
          <span className="text-[8px] font-bold mr-0.5 opacity-80">{readCount}</span>
        )}
        <MessageStatusTicks status={status} />
      </div>
    );
  };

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

  // 1. Soft delete layout
  if (message.isDeleted) {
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
                "relative text-sm leading-snug shadow-[0_1px_0.5px_rgba(0,0,0,0.06)] rounded-2xl px-2.5 py-1.5 italic text-slate-400 bg-slate-100",
                isOwn ? "rounded-br-sm" : "rounded-bl-sm"
              )}
            >
              This message was deleted
              <span className="ml-2 inline-block text-[9px] text-slate-400 tabular-nums">
                {time}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const parsedHistory = message.editHistory ? JSON.parse(message.editHistory) : [];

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
              <div className="break-words whitespace-pre-wrap flex flex-col gap-0.5">
                <p>{hasText ? message.content : null}</p>
                <div
                  className={cn(
                    "flex items-center gap-1.5 justify-end text-[9px] leading-none tabular-nums select-none mt-1",
                    isOwn ? "text-white/60" : "text-slate-400"
                  )}
                >
                  {onReply && (
                    <button
                      type="button"
                      onClick={() => onReply(message)}
                      className={cn(
                        "font-medium opacity-0 transition-opacity group-hover:opacity-100",
                        isOwn ? "text-white/80 hover:text-white" : "text-slate-500 hover:text-slate-700"
                      )}
                    >
                      Reply
                    </button>
                  )}
                  {onEdit && (
                    <button
                      type="button"
                      onClick={() => onEdit(message)}
                      className={cn(
                        "font-medium opacity-0 transition-opacity group-hover:opacity-100",
                        isOwn ? "text-white/80 hover:text-white" : "text-slate-500 hover:text-slate-700"
                      )}
                    >
                      Edit
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => onDelete(message)}
                      className={cn(
                        "font-medium opacity-0 transition-opacity group-hover:opacity-100 text-red-400 hover:text-red-500"
                      )}
                    >
                      Delete
                    </button>
                  )}
                  {parsedHistory.length > 0 && (currentUserRole === "ADMIN" || currentUserRole === "SUPER_ADMIN" || currentUserRole === "MANAGER") && (
                    <button
                      type="button"
                      onClick={() => setShowHistoryModal(true)}
                      className={cn(
                        "font-medium opacity-0 transition-opacity group-hover:opacity-100",
                        isOwn ? "text-white/80 hover:text-white" : "text-slate-500 hover:text-slate-700"
                      )}
                    >
                      History
                    </button>
                  )}
                  {message.isEdited && (
                    <span className="italic text-[8px] font-semibold opacity-70" title={`Edited at ${new Date(message.editedAt || "").toLocaleString()}`}>
                      (Edited)
                    </span>
                  )}
                  <span>{time}</span>
                  {renderStatusTicks()}
                </div>
              </div>
            )}

            {!hasText && hasAttachments && (
              <div
                className={cn(
                  "mt-1 flex items-center gap-1.5 justify-end text-[9px] tabular-nums select-none",
                  isOwn ? "text-white/60" : "text-slate-400"
                )}
              >
                {onReply && (
                  <button
                    type="button"
                    onClick={() => onReply(message)}
                    className={cn(
                      "font-medium opacity-0 transition-opacity group-hover:opacity-100",
                      isOwn ? "text-white/80 hover:text-white" : "text-slate-500 hover:text-slate-700"
                    )}
                  >
                    Reply
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(message)}
                    className={cn(
                      "font-medium opacity-0 transition-opacity group-hover:opacity-100 text-red-400 hover:text-red-500"
                    )}
                  >
                    Delete
                  </button>
                )}
                {message.isEdited && (
                  <span className="italic text-[8px] font-semibold opacity-70" title={`Edited at ${new Date(message.editedAt || "").toLocaleString()}`}>
                    (Edited)
                  </span>
                )}
                <span>{time}</span>
                {renderStatusTicks()}
              </div>
            )}
          </div>
        </div>
      </div>

      {showHistoryModal && (
        <div
          className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 text-slate-800"
          onClick={() => setShowHistoryModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">
                Message Edit History
              </h3>
              <button
                type="button"
                className="p-1 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600"
                onClick={() => setShowHistoryModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              <div className="p-3 bg-slate-50 border border-slate-100 rounded-xl">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Current Version</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{message.content}</p>
              </div>

              {parsedHistory.slice().reverse().map((h: any, idx: number) => (
                <div key={idx} className="p-3 bg-white border border-slate-200/80 rounded-xl relative">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                    Version {parsedHistory.length - idx} (Edited {formatTime(h.editedAt)})
                  </p>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap">{h.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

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

      {showInfoModal && (
        <div
          className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 text-slate-800"
          onClick={() => setShowInfoModal(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">
                Message Status Details
              </h3>
              <button
                type="button"
                className="p-1 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600"
                onClick={() => setShowInfoModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Sent At</p>
                <p className="text-sm text-slate-700">{new Date(message.createdAt).toLocaleString()}</p>
              </div>

              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Recipients Status</p>
                {message.receipts && message.receipts.length > 0 ? (
                  <div className="space-y-3">
                    {message.receipts.map((r: any) => (
                      <div key={r.userId} className="flex items-start justify-between border-b border-slate-50 pb-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-800">{r.user?.name || "Recipient"}</p>
                          <p className="text-xs text-slate-400">{r.user?.role || "CLIENT"}</p>
                        </div>
                        <div className="text-right text-[11px]">
                          <p className="text-slate-500">
                            Delivered: {r.deliveredAt ? new Date(r.deliveredAt).toLocaleString() : "Pending"}
                          </p>
                          <p className="text-slate-500">
                            Read: {r.readAt ? new Date(r.readAt).toLocaleString() : "Unread"}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400 italic">No receipt records available</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MessageStatusTicks({
  status,
}: {
  status: "sent" | "delivered" | "read";
}) {
  if (status === "read") {
    return (
      <svg className="w-3.5 h-3.5 text-blue-400 shrink-0 select-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12l5.25 5 2.625-3" />
        <path d="M8 12l5.25 5L22 7" />
      </svg>
    );
  }
  if (status === "delivered") {
    return (
      <svg className="w-3.5 h-3.5 text-slate-300 shrink-0 select-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12l5.25 5 2.625-3" />
        <path d="M8 12l5.25 5L22 7" />
      </svg>
    );
  }
  return (
    <svg className="w-3.5 h-3.5 text-slate-300/80 shrink-0 select-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}
