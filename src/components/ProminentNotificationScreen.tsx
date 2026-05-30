"use client";

import { X, MessageSquare, Ticket, Video, ExternalLink } from "lucide-react";

export type ProminentNotificationType = "MESSAGE" | "TICKET" | "MEETING" | "CALL";

interface ProminentNotificationScreenProps {
  type: ProminentNotificationType;
  title: string;
  body: string;
  onView: () => void;
  onDismiss: () => void;
}

const TYPE_META: Record<
  ProminentNotificationType,
  { label: string; acceptLabel: string; iconBg: string }
> = {
  MESSAGE: {
    label: "New message",
    acceptLabel: "Open",
    iconBg: "bg-indigo-600",
  },
  TICKET: {
    label: "Ticket",
    acceptLabel: "View",
    iconBg: "bg-amber-600",
  },
  MEETING: {
    label: "Meeting",
    acceptLabel: "Open",
    iconBg: "bg-violet-600",
  },
  CALL: {
    label: "Call",
    acceptLabel: "Open",
    iconBg: "bg-green-600",
  },
};

function displayName(title: string, body: string) {
  const fromTitle = title.replace(/^Message from\s+/i, "").trim();
  if (fromTitle && fromTitle !== title) return fromTitle;
  const quoted = body.match(/"([^"]+)"/);
  if (quoted?.[1]) return quoted[1];
  return title.length > 32 ? `${title.slice(0, 32)}…` : title;
}

function TypeIcon({ type }: { type: ProminentNotificationType }) {
  const cls = "text-white";
  const size = 18;
  if (type === "MESSAGE") return <MessageSquare size={size} className={cls} />;
  if (type === "TICKET") return <Ticket size={size} className={cls} />;
  if (type === "MEETING") return <Video size={size} className={cls} />;
  return <MessageSquare size={size} className={cls} />;
}

export function ProminentNotificationScreen({
  type,
  title,
  body,
  onView,
  onDismiss,
}: ProminentNotificationScreenProps) {
  const meta = TYPE_META[type];
  const name = displayName(title, body);

  return (
    <div className="fixed bottom-5 right-5 z-[55] w-[min(100vw-2.5rem,20rem)]">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-start gap-3 p-3">
          <div
            className={`w-10 h-10 rounded-full ${meta.iconBg} flex items-center justify-center shrink-0`}
          >
            <TypeIcon type={type} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                {meta.label}
              </p>
              <button
                type="button"
                onClick={onDismiss}
                className="p-0.5 text-slate-400 hover:text-slate-600 rounded"
                aria-label="Dismiss"
              >
                <X size={14} />
              </button>
            </div>
            <p className="text-sm font-semibold text-slate-900 truncate">{name}</p>
            <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{body}</p>
          </div>
        </div>
        <div className="flex border-t border-slate-100">
          <button
            type="button"
            onClick={onDismiss}
            className="flex-1 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={onView}
            className="flex-1 py-2 text-xs font-medium text-indigo-600 hover:bg-indigo-50 border-l border-slate-100 flex items-center justify-center gap-1"
          >
            {meta.acceptLabel}
            <ExternalLink size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
