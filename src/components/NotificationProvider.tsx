"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { useSocketToken } from "@/hooks/useSocketToken";
import { getSocket } from "@/lib/socket";
import { Bell } from "lucide-react";
import {
  ProminentNotificationScreen,
  type ProminentNotificationType,
} from "@/components/ProminentNotificationScreen";
import { useActiveChat } from "@/contexts/ActiveChatContext";

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

interface NotificationCtx {
  notifications: Notification[];
  unreadCount: number;
  refresh: () => void;
}

const Ctx = createContext<NotificationCtx>({
  notifications: [],
  unreadCount: 0,
  refresh: () => {},
});

export function useNotifications() {
  return useContext(Ctx);
}

function conversationIdFromLink(link: string | null) {
  if (!link) return null;
  try {
    const url = new URL(link, "http://local");
    return url.searchParams.get("c") || url.searchParams.get("conversationId");
  } catch {
    return null;
  }
}

function shouldShowProminent(n: Notification, activeConversationId: string | null) {
  if (n.type === "CALL") return false;
  if (n.type === "MEETING" && n.title === "Meeting starting") return false;
  if (n.type === "MESSAGE") {
    const convId = conversationIdFromLink(n.link);
    // Skip toast only when user is actively focused on that exact chat (messages still appear in thread)
    if (
      convId &&
      convId === activeConversationId &&
      typeof document !== "undefined" &&
      document.hasFocus()
    ) {
      return false;
    }
  }
  return true;
}

function toProminentType(type: string): ProminentNotificationType {
  if (type === "MESSAGE" || type === "TICKET" || type === "MEETING" || type === "CALL") {
    return type;
  }
  return "MESSAGE";
}

function showBrowserNotification(title: string, body: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(title, { body, icon: "/favicon.ico", requireInteraction: true });
  } catch {
    /* blocked */
  }
}

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const token = useSocketToken();
  const router = useRouter();
  const { activeConversationId, groupPanelOpen } = useActiveChat();
  const activeConversationIdRef = useRef(activeConversationId);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [alertQueue, setAlertQueue] = useState<Notification[]>([]);
  const [activeAlert, setActiveAlert] = useState<Notification | null>(null);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  const refresh = useCallback(() => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((d) => {
        setNotifications(d.notifications ?? []);
        setUnreadCount(d.unreadCount ?? 0);
      });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const closeActiveAlert = useCallback(() => {
    setActiveAlert(null);
  }, []);

  useEffect(() => {
    if (activeAlert || alertQueue.length === 0) return;
    const next = alertQueue[0];
    setAlertQueue((q) => q.slice(1));
    setActiveAlert(next);
    showBrowserNotification(next.title, next.body);
  }, [activeAlert, alertQueue]);

  useEffect(() => {
    if (!activeAlert) return;
    const timeout = setTimeout(closeActiveAlert, 8_000);
    return () => clearTimeout(timeout);
  }, [activeAlert, closeActiveAlert]);

  async function enableBrowserNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "default") {
      await Notification.requestPermission().catch(() => {});
    }
  }

  useEffect(() => {
    if (!token) return;
    const socket = getSocket(token);

    const onNotificationNew = (n: Notification) => {
      setNotifications((prev) => [n, ...prev].slice(0, 50));
      setUnreadCount((c) => c + 1);
      if (shouldShowProminent(n, activeConversationIdRef.current)) {
        setAlertQueue((q) => [...q, n]);
      } else if (typeof document !== "undefined" && !document.hasFocus()) {
        showBrowserNotification(n.title, n.body);
      }
    };

    const onConnect = () => refresh();

    socket.on("notification:new", onNotificationNew);
    socket.on("connect", onConnect);

    if (!socket.connected) socket.connect();

    return () => {
      socket.off("notification:new", onNotificationNew);
      socket.off("connect", onConnect);
    };
  }, [token, refresh]);

  async function markRead(id: string, link: string | null) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    refresh();
    setOpen(false);
    if (link) router.push(link);
  }

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    refresh();
  }

  function dismissAlert() {
    closeActiveAlert();
  }

  function viewAlert() {
    if (!activeAlert) return;
    const { id, link } = activeAlert;
    closeActiveAlert();
    void markRead(id, link);
  }

  return (
    <Ctx.Provider value={{ notifications, unreadCount, refresh }}>
      <div
        className={`fixed top-3 z-[60] pointer-events-none transition-[right] duration-200 ${
          groupPanelOpen ? "right-[calc(19rem+1rem)]" : "right-4"
        }`}
      >
        <div className="pointer-events-auto">
        <button
          onClick={() => {
            void enableBrowserNotifications();
            setOpen(!open);
          }}
          className="relative p-2.5 bg-white border border-slate-200 rounded-full shadow-md hover:bg-slate-50"
          aria-label="Notifications"
        >
          <Bell size={20} className="text-slate-700" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-xl z-50">
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                <span className="font-semibold text-sm">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllRead}
                    className="text-xs text-indigo-600 hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <p className="p-4 text-sm text-slate-400 text-center">No notifications</p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => markRead(n.id, n.link)}
                    className={`w-full text-left px-4 py-3 border-b border-slate-50 hover:bg-slate-50 ${
                      !n.read ? "bg-indigo-50/50" : ""
                    }`}
                  >
                    <p className="text-sm font-medium text-slate-900">{n.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.body}</p>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </button>
                ))
              )}
            </div>
          </>
        )}
        </div>
      </div>

      {activeAlert && (
        <ProminentNotificationScreen
          type={toProminentType(activeAlert.type)}
          title={activeAlert.title}
          body={activeAlert.body}
          onView={viewAlert}
          onDismiss={dismissAlert}
        />
      )}

      {children}
    </Ctx.Provider>
  );
}
