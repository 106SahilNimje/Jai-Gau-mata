"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, Paperclip, Plus, Settings, Smile, Users, Video, X } from "lucide-react";
import { useActiveChat } from "@/contexts/ActiveChatContext";
import { GroupProfilePanel } from "@/components/GroupProfilePanel";
import { GroupTopicsSidebar, type ChatTopic } from "@/components/GroupTopicsSidebar";
import { EmojiPicker } from "@/components/EmojiPicker";
import { VoiceMessageButton } from "@/components/VoiceMessageButton";
import { getSocket } from "@/lib/socket";
import { useSocketToken } from "@/hooks/useSocketToken";
import { getInitials } from "@/lib/utils";
import { ActiveCallBanner } from "@/components/ActiveCallBanner";
import { useActiveCall } from "@/contexts/ActiveCallContext";
import {
  ChatMessage,
  normalizeMessage,
  isOwnMessage,
  type ChatMessageData,
} from "@/components/ChatMessage";
import type { Socket } from "socket.io-client";
import {
  messageCacheKey,
  readConversationsCache,
  writeConversationsCache,
} from "@/lib/chat-cache";

interface User {
  id: string;
  name: string;
  role: string;
}

interface Conversation {
  id: string;
  type: string;
  name: string | null;
  unreadCount?: number;
  myLastReadAt?: string | null;
  members: { userId: string; user: User }[];
  messages: ChatMessageData[];
}

function isMessageUnread(
  msg: ChatMessageData,
  currentUserId: string,
  lastReadAt: string | null | undefined
): boolean {
  if (isOwnMessage(msg, currentUserId)) return false;
  if (!lastReadAt) return true;
  return new Date(msg.createdAt) > new Date(lastReadAt);
}

export default function ChatPage() {
  const token = useSocketToken();
  const { setActiveConversationId, setGroupPanelOpen } = useActiveChat();
  const [conversations, setConversations] = useState<Conversation[]>(
    () => readConversationsCache<Conversation>() ?? []
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageData[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [input, setInput] = useState("");
  const [contacts, setContacts] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showGroup, setShowGroup] = useState(false);
  const [selectedContacts, setSelectedContacts] = useState<string[]>([]);
  const [groupName, setGroupName] = useState("");
  const [typing, setTyping] = useState<string | null>(null);
  const { startCall: beginCall } = useActiveCall();
  const [replyTo, setReplyTo] = useState<ChatMessageData | null>(null);
  const [pendingFile, setPendingFile] = useState<{
    fileUrl: string;
    fileName: string;
    fileType: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [topics, setTopics] = useState<ChatTopic[]>([]);
  const [generalCount, setGeneralCount] = useState(0);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [sessionReadStart, setSessionReadStart] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const activeTopicIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageCacheRef = useRef<Map<string, ChatMessageData[]>>(new Map());
  const prefetchInFlightRef = useRef(new Set<string>());

  activeIdRef.current = activeId;
  activeTopicIdRef.current = activeTopicId;

  const activeConv = conversations.find((c) => c.id === activeId);

  const loadConversations = useCallback(() => {
    return fetch("/api/conversations")
      .then((r) => r.json())
      .then((data: Conversation[]) => {
        setConversations(data);
        writeConversationsCache(data);
        return data;
      });
  }, []);

  const cacheMessages = useCallback(
    (conversationId: string, topicId: string | null, msgs: ChatMessageData[]) => {
      messageCacheRef.current.set(messageCacheKey(conversationId, topicId), msgs);
    },
    []
  );

  const loadActiveMessages = useCallback(
    (conversationId: string, topicId: string | null = null) => {
      const query = topicId ? `?topicId=${topicId}` : "?topicId=general";
      return fetch(`/api/conversations/${conversationId}${query}`)
        .then((r) => r.json())
        .then((data) => {
          const normalized = (data.messages || []).map(normalizeMessage);
          cacheMessages(conversationId, topicId, normalized);
          if (
            activeIdRef.current === conversationId &&
            activeTopicIdRef.current === topicId
          ) {
            setMessages(normalized);
          }
          return data;
        });
    },
    [cacheMessages]
  );

  const prefetchMessages = useCallback(
    (conversationId: string, topicId: string | null = null) => {
      const key = messageCacheKey(conversationId, topicId);
      if (messageCacheRef.current.has(key) || prefetchInFlightRef.current.has(key)) return;
      prefetchInFlightRef.current.add(key);
      const query = topicId ? `?topicId=${topicId}` : "?topicId=general";
      fetch(`/api/conversations/${conversationId}${query}`)
        .then((r) => r.json())
        .then((data) => {
          const normalized = (data.messages || []).map(normalizeMessage);
          messageCacheRef.current.set(key, normalized);
        })
        .catch(() => {})
        .finally(() => prefetchInFlightRef.current.delete(key));
    },
    []
  );

  const loadTopics = useCallback((conversationId: string) => {
    return fetch(`/api/conversations/${conversationId}/topics`)
      .then((r) => r.json())
      .then((data) => {
        if (data.topics) {
          setTopics(data.topics);
          setGeneralCount(data.generalCount ?? 0);
        }
        return data;
      });
  }, []);

  useEffect(() => {
    fetch("/api/chat/bootstrap")
      .then((r) => r.json())
      .then((data) => {
        if (data.user) setCurrentUser(data.user);
        if (data.contacts) setContacts(data.contacts);
        if (data.conversations) {
          setConversations(data.conversations);
          writeConversationsCache(data.conversations);
        }
      })
      .catch(() => {
        fetch("/api/auth/me")
          .then((r) => r.json())
          .then((d) => setCurrentUser(d.user));
        fetch("/api/contacts")
          .then((r) => r.json())
          .then(setContacts);
        void loadConversations();
      });
  }, [loadConversations]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("c");
    const topicFromUrl = params.get("topic");
    if (fromUrl) setActiveId(fromUrl);
    if (topicFromUrl) setActiveTopicId(topicFromUrl);
    else if (fromUrl) setActiveTopicId(null);
  }, []);

  useEffect(() => {
    setActiveConversationId(activeId);
    return () => setActiveConversationId(null);
  }, [activeId, setActiveConversationId]);

  useEffect(() => {
    setGroupPanelOpen(showGroupSettings);
    return () => setGroupPanelOpen(false);
  }, [showGroupSettings, setGroupPanelOpen]);

  useEffect(() => {
    if (!token) return;
    const socket = getSocket(token);
    socketRef.current = socket;

    const onMessageNew = (raw: ChatMessageData & { conversationId?: string; topicId?: string | null }) => {
      const msg = normalizeMessage({
        ...raw,
        conversationId: raw.conversationId,
        topicId: raw.topicId,
      });
      const active = activeIdRef.current;
      const convId = msg.conversationId ?? raw.conversationId;
      const currentTopic = activeTopicIdRef.current;
      const msgTopic = msg.topicId ?? null;

      if (active && convId === active) {
        if (msgTopic !== currentTopic) {
          loadConversations();
          return;
        }
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          const withoutOptimistic = prev.filter(
            (m) =>
              !(
                m.id.startsWith("temp-") &&
                m.senderId === msg.senderId &&
                (m.content === msg.content || (!!m.fileUrl && m.fileUrl === msg.fileUrl))
              )
          );
          const next = [...withoutOptimistic, { ...msg, conversationId: convId }];
          if (active && convId === active) {
            cacheMessages(active, currentTopic, next);
          }
          return next;
        });
        fetch(`/api/conversations/${convId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markRead: true }),
        }).catch(() => {});
      } else if (active && !msg.conversationId && !raw.conversationId) {
        void loadActiveMessages(active, currentTopic);
      }

      loadConversations();
    };

    const onConversationUpdated = () => loadConversations();

    const onConversationLeft = (data: { conversationId: string }) => {
      if (activeIdRef.current === data.conversationId) {
        setActiveId(null);
        setShowGroupSettings(false);
      }
      loadConversations();
    };

    const onTypingStart = (data: { name: string; conversationId: string }) => {
      if (data.conversationId === activeIdRef.current) setTyping(data.name);
    };

    const onTypingStop = () => setTyping(null);

    const onTopicCreated = (topic: ChatTopic) => {
      setTopics((prev) => {
        if (prev.some((t) => t.id === topic.id)) return prev;
        return [...prev, { ...topic, messageCount: 0 }];
      });
    };

    socket.on("message:new", onMessageNew);
    socket.on("conversation:updated", onConversationUpdated);
    socket.on("conversation:left", onConversationLeft);
    socket.on("typing:start", onTypingStart);
    socket.on("typing:stop", onTypingStop);
    socket.on("topic:created", onTopicCreated);

    return () => {
      socket.off("message:new", onMessageNew);
      socket.off("conversation:updated", onConversationUpdated);
      socket.off("conversation:left", onConversationLeft);
      socket.off("typing:start", onTypingStart);
      socket.off("typing:stop", onTypingStop);
      socket.off("topic:created", onTopicCreated);
    };
  }, [token, loadConversations, loadActiveMessages, cacheMessages]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      setTopics([]);
      setGeneralCount(0);
      setMessagesLoading(false);
      return;
    }
    setShowGroupSettings(false);

    const cached = messageCacheRef.current.get(messageCacheKey(activeId, activeTopicId));
    if (cached) {
      setMessages(cached);
      setMessagesLoading(false);
    } else {
      setMessages([]);
      setMessagesLoading(true);
    }

    void loadActiveMessages(activeId, activeTopicId).finally(() => {
      setMessagesLoading(false);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? { ...c, unreadCount: 0, myLastReadAt: new Date().toISOString() }
            : c
        )
      );
    });

    const url = new URL(window.location.href);
    url.searchParams.set("c", activeId);
    if (activeTopicId) url.searchParams.set("topic", activeTopicId);
    else url.searchParams.delete("topic");
    window.history.replaceState({}, "", url.toString());
  }, [activeId, activeTopicId, loadActiveMessages]);

  useEffect(() => {
    if (!activeId) return;
    if (activeConv?.type === "GROUP") {
      void loadTopics(activeId);
    } else {
      setTopics([]);
      setActiveTopicId(null);
    }
  }, [activeId, activeConv?.type, loadTopics]);

  useEffect(() => {
    if (!token || !activeId) return;

    const socket = getSocket(token);
    socketRef.current = socket;

    const joinRoom = () => {
      socket.emit("conversation:join", activeId);
    };

    const onReconnect = () => {
      joinRoom();
    };

    if (socket.connected) {
      joinRoom();
    } else {
      socket.connect();
    }

    socket.on("connect", joinRoom);
    socket.io.on("reconnect", onReconnect);

    return () => {
      socket.off("connect", joinRoom);
      socket.io.off("reconnect", onReconnect);
    };
  }, [token, activeId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function getConvTitle(conv: Conversation) {
    if (conv.type === "GROUP" && conv.name) return conv.name;
    const others = conv.members
      .map((m) => m.user)
      .filter((u) => u.id !== currentUser?.id);
    return others.map((u) => u.name).join(", ") || "Chat";
  }

  async function startDirectChat(userId: string) {
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "DIRECT", memberIds: [userId] }),
    });
    const conv = await res.json();
    setShowNewChat(false);
    loadConversations();
    setActiveId(conv.id);
  }

  async function createGroup() {
    if (selectedContacts.length < 1) return;
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "GROUP",
        name: groupName || "Group Chat",
        memberIds: selectedContacts,
      }),
    });
    const conv = await res.json();
    setShowGroup(false);
    setGroupName("");
    setSelectedContacts([]);
    loadConversations();
    setActiveId(conv.id);
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: form });
    const data = await res.json();
    setUploading(false);
    if (res.ok) {
      setPendingFile({
        fileUrl: data.fileUrl,
        fileName: data.fileName,
        fileType: data.fileType,
      });
    }
    e.target.value = "";
  }

  async function createTopic(name: string) {
    if (!activeId) return;
    const res = await fetch(`/api/conversations/${activeId}/topics`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const topic = await res.json();
      setTopics((prev) => {
        if (prev.some((t) => t.id === topic.id)) return prev;
        return [...prev, { ...topic, messageCount: 0 }];
      });
      setActiveTopicId(topic.id);
    }
  }

  function selectTopic(topicId: string | null) {
    setActiveTopicId(topicId);
  }

  function sendMessagePayload(
    content: string,
    file?: { fileUrl: string; fileName: string; fileType: string } | null,
    reply?: ChatMessageData | null
  ) {
    if ((!content.trim() && !file) || !activeId || !currentUser) return;

    const payload = {
      conversationId: activeId,
      topicId: activeTopicId,
      content: content.trim(),
      replyToId: reply?.id,
      ...file,
    };

    const isVoice = file?.fileType?.startsWith("audio/") ?? false;
    const optimistic: ChatMessageData = {
      id: `temp-${Date.now()}`,
      conversationId: activeId,
      topicId: activeTopicId,
      content: content.trim() || (isVoice ? "🎤 Voice message" : file ? `📎 ${file.fileName}` : ""),
      createdAt: new Date().toISOString(),
      senderId: currentUser.id,
      sender: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
      },
      replyToId: reply?.id,
      replyTo: reply
        ? { id: reply.id, content: reply.content, sender: { name: reply.sender.name } }
        : null,
      ...file,
    };
    setMessages((prev) => {
      const next = [...prev, optimistic];
      if (activeId) cacheMessages(activeId, activeTopicId, next);
      return next;
    });
    socketRef.current?.emit("message:send", payload);
  }

  function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if ((!input.trim() && !pendingFile) || !activeId || !currentUser) return;

    sendMessagePayload(input, pendingFile, replyTo);
    setInput("");
    setReplyTo(null);
    setPendingFile(null);
    setShowEmojiPicker(false);
    socketRef.current?.emit("typing:stop", activeId);
  }

  function handleVoiceRecorded(file: { fileUrl: string; fileName: string; fileType: string }) {
    sendMessagePayload("", file, replyTo);
    setReplyTo(null);
  }

  function handleTyping(value: string) {
    setInput(value);
    if (activeId) {
      socketRef.current?.emit("typing:start", activeId);
    }
  }

  function startCall() {
    if (!activeConv || !currentUser) return;
    const others = activeConv.members
      .map((m) => m.user)
      .filter((u) => u.id !== currentUser.id);
    const roomId = `call-${activeId}-${Date.now()}`;
    others.forEach((p) => {
      socketRef.current?.emit("call:initiate", {
        targetUserId: p.id,
        roomId,
        conversationId: activeId,
        isGroup: activeConv.type === "GROUP",
      });
    });
    beginCall({
      roomId,
      conversationId: activeId,
      isGroup: activeConv.type === "GROUP",
      participants: others.map((p) => ({ id: p.id, name: p.name })),
      isInitiator: true,
      inviteCandidates: activeConv.members
        .filter((m) => m.userId !== currentUser.id)
        .map((m) => ({ id: m.user.id, name: m.user.name })),
    });
  }

  return (
    <div className="flex h-full min-h-0 overflow-hidden">
      <div className="w-80 shrink-0 border-r border-slate-200 bg-white flex flex-col min-h-0">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h1 className="font-bold text-slate-900">Chat</h1>
          <div className="flex gap-1">
            <button
              onClick={() => { setShowNewChat(!showNewChat); setShowGroup(false); }}
              className="p-2 hover:bg-slate-100 rounded-lg"
              title="New chat"
            >
              <Plus size={18} />
            </button>
            <button
              onClick={() => { setShowGroup(!showGroup); setShowNewChat(false); }}
              className="p-2 hover:bg-slate-100 rounded-lg"
              title="New group"
            >
              <Users size={18} />
            </button>
          </div>
        </div>

        {showNewChat && (
          <div className="p-3 border-b border-slate-100 max-h-40 overflow-y-auto">
            <p className="text-xs text-slate-500 mb-2">Start a direct chat</p>
            {contacts.map((c) => (
              <button
                key={c.id}
                onClick={() => startDirectChat(c.id)}
                className="w-full text-left px-2 py-1.5 text-sm hover:bg-slate-50 rounded"
              >
                {c.name}
              </button>
            ))}
          </div>
        )}

        {showGroup && (
          <div className="p-3 border-b border-slate-100">
            <input
              placeholder="Group name"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="w-full px-2 py-1 border border-slate-200 rounded text-sm mb-2"
            />
            <div className="max-h-24 overflow-y-auto mb-2">
              {contacts.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm py-0.5">
                  <input
                    type="checkbox"
                    checked={selectedContacts.includes(c.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedContacts([...selectedContacts, c.id]);
                      } else {
                        setSelectedContacts(selectedContacts.filter((id) => id !== c.id));
                      }
                    }}
                  />
                  {c.name}
                </label>
              ))}
            </div>
            <button
              onClick={createGroup}
              className="w-full py-1.5 bg-indigo-600 text-white text-sm rounded-lg"
            >
              Create Group
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {conversations.map((conv) => {
            const unread = conv.unreadCount ?? 0;
            const hasUnread = unread > 0 && activeId !== conv.id;
            return (
              <button
                key={conv.id}
                onMouseEnter={() => prefetchMessages(conv.id)}
                onFocus={() => prefetchMessages(conv.id)}
                onClick={() => {
                  setSessionReadStart(conv.myLastReadAt ?? null);
                  setActiveTopicId(null);
                  setActiveId(conv.id);
                }}
                className={`w-full text-left px-4 py-3 border-b border-slate-50 hover:bg-slate-50 ${
                  activeId === conv.id ? "bg-indigo-50" : hasUnread ? "bg-indigo-50/40" : ""
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-medium shrink-0 ${
                      hasUnread ? "bg-indigo-600 text-white" : "bg-indigo-100 text-indigo-700"
                    }`}
                  >
                    {conv.type === "GROUP" ? (
                      <Users size={16} />
                    ) : (
                      getInitials(getConvTitle(conv))
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm truncate ${
                        hasUnread ? "font-bold text-slate-900" : "font-medium text-slate-700"
                      }`}
                    >
                      {getConvTitle(conv)}
                    </p>
                    {conv.messages[0] && (
                      <p
                        className={`text-xs truncate ${
                          hasUnread ? "text-indigo-600 font-medium" : "text-slate-400"
                        }`}
                      >
                        {conv.messages[0].content}
                      </p>
                    )}
                  </div>
                  {hasUnread && (
                    <span className="min-w-[20px] h-5 px-1.5 bg-indigo-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center shrink-0">
                      {unread > 99 ? "99+" : unread}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
          {conversations.length === 0 && (
            <p className="p-4 text-sm text-slate-400 text-center">No conversations yet</p>
          )}
        </div>
      </div>

      <div className="flex-1 flex min-w-0 min-h-0 bg-[#dfe6ed] overflow-hidden">
        {activeConv?.type === "GROUP" && (
          <GroupTopicsSidebar
            activeTopicId={activeTopicId}
            generalCount={generalCount}
            topics={topics}
            onSelectTopic={selectTopic}
            onCreateTopic={createTopic}
          />
        )}

        <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {activeConv ? (
          <div className="flex flex-1 min-h-0 flex-col">
            {activeId && (
              <ActiveCallBanner
                conversationId={activeId}
                conversationTitle={getConvTitle(activeConv)}
              />
            )}
          <div className="flex flex-1 min-h-0">
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
            <div className="sticky top-0 z-30 shrink-0 flex items-center justify-between gap-2 border-b border-slate-200/70 bg-white px-3 py-2 pr-16 sm:pr-20 sm:px-4">
              <button
                type="button"
                onClick={() => setShowGroupSettings((open) => !open)}
                className="min-w-0 flex-1 text-left rounded-lg -ml-1 px-1 py-0.5 hover:bg-slate-50 cursor-pointer"
                title="Chat info & shared media"
              >
                <h2 className="truncate text-[15px] font-semibold text-slate-900">{getConvTitle(activeConv)}</h2>
                {activeConv.type === "GROUP" ? (
                  <p className="text-[11px] text-slate-500">
                    {activeConv.members.length} members
                    {activeTopicId
                      ? ` · ${topics.find((t) => t.id === activeTopicId)?.name ?? "Topic"}`
                      : " · General"}
                    {" · "}Tap for media & files
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">Tap for shared media & files</p>
                )}
                {currentUser?.role === "ADMIN" && (
                  <p className="text-xs text-amber-600">Admin view — all messages visible</p>
                )}
              </button>
              <div className="flex gap-1 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowGroupSettings(!showGroupSettings)}
                    className={`p-2 rounded-lg ${
                      showGroupSettings
                        ? "bg-[#3390ec]/10 text-[#3390ec]"
                        : "hover:bg-slate-100 text-slate-600"
                    }`}
                  title="Shared media, docs, links & info"
                >
                  <Settings size={18} />
                </button>
                <button
                  type="button"
                  onClick={startCall}
                  className="rounded-lg border border-slate-200/80 bg-white p-2 text-slate-600 hover:bg-slate-50"
                  title="Start video call"
                >
                  <Video size={18} />
                </button>
              </div>
            </div>

            <div className="chat-canvas flex-1 overflow-y-auto px-3 py-3 sm:px-4">
              <div className="chat-canvas-content flex min-h-full flex-col gap-1">
                {currentUser &&
                  messages.map((msg) => (
                    <ChatMessage
                      key={msg.id}
                      message={msg}
                      isOwn={isOwnMessage(msg, currentUser.id)}
                      isUnread={isMessageUnread(msg, currentUser.id, sessionReadStart)}
                      showSenderName={activeConv.type === "GROUP"}
                      onReply={setReplyTo}
                    />
                  ))}
                {currentUser && messagesLoading && messages.length === 0 && (
                  <p className="text-center text-slate-400 text-sm">Loading messages…</p>
                )}
                {!currentUser && (
                  <p className="text-center text-slate-400 text-sm">Loading chat...</p>
                )}
                {typing && (
                  <p className="text-xs text-slate-400 pl-10">{typing} is typing...</p>
                )}
                <div ref={messagesEndRef} />
              </div>
            </div>

            <div className="relative z-20 shrink-0 border-t border-slate-200/80 bg-white">
              {replyTo && (
                <div className="px-4 pt-3 flex items-center justify-between bg-slate-50 border-b border-slate-100">
                  <div className="text-xs text-slate-600">
                    Replying to <strong>{replyTo.sender.name}</strong>:{" "}
                    {replyTo.content.slice(0, 60)}
                  </div>
                  <button type="button" onClick={() => setReplyTo(null)}>
                    <X size={14} />
                  </button>
                </div>
              )}
              {pendingFile && (
                <div className="px-4 pt-2 flex items-center gap-2 text-xs text-slate-600">
                  📎 {pendingFile.fileName}
                  <button type="button" onClick={() => setPendingFile(null)}>
                    <X size={14} />
                  </button>
                </div>
              )}
              <form onSubmit={sendMessage} className="relative flex items-center gap-1.5 p-2 sm:p-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={handleFileSelect}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
                  title="Attach file"
                >
                  <Paperclip size={18} />
                </button>
                <VoiceMessageButton
                  disabled={uploading}
                  onRecorded={handleVoiceRecorded}
                />
                <div className="relative flex-1">
                  {showEmojiPicker && (
                    <EmojiPicker
                      onSelect={(emoji) => setInput((prev) => prev + emoji)}
                      onClose={() => setShowEmojiPicker(false)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((v) => !v)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 z-10"
                    title="Add emoji"
                  >
                    <Smile size={18} />
                  </button>
                  <input
                    value={input}
                    onChange={(e) => handleTyping(e.target.value)}
                    placeholder="Type a message..."
                    className="w-full rounded-full border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#3390ec]/30 focus:border-[#3390ec]/50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={uploading}
                  className="rounded-full bg-[#3390ec] px-4 py-2 text-sm font-medium text-white hover:bg-[#2d7fd4] disabled:opacity-50"
                >
                  Send
                </button>
              </form>
            </div>

            </div>

            {showGroupSettings && currentUser && (
              <GroupProfilePanel
                conversationId={activeConv.id}
                conversationType={activeConv.type === "GROUP" ? "GROUP" : "DIRECT"}
                name={activeConv.name}
                members={activeConv.members.map((m) => ({
                  userId: m.userId,
                  user: m.user,
                }))}
                currentUserId={currentUser.id}
                contacts={contacts}
                variant="sidebar"
                onUpdated={() => {
                  loadConversations();
                  void loadActiveMessages(activeConv.id, activeTopicId);
                  if (activeConv.type === "GROUP") void loadTopics(activeConv.id);
                }}
                onClose={() => setShowGroupSettings(false)}
                mediaVersion={messages.length}
              />
            )}
          </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-slate-400">
            <div className="text-center">
              <MessageSquare size={48} className="mx-auto mb-3 opacity-30" />
              <p>Select a conversation or start a new chat</p>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
