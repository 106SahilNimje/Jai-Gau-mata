"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, Paperclip, Plus, Settings, Smile, Users, Video, X } from "lucide-react";
import { useActiveChat } from "@/contexts/ActiveChatContext";
import { GroupProfilePanel } from "@/components/GroupProfilePanel";
import { GroupTopicsSidebar, type ChatTopic } from "@/components/GroupTopicsSidebar";
import { EmojiPicker } from "@/components/EmojiPicker";
import { VoiceMessageButton } from "@/components/VoiceMessageButton";
import { getFileSizeString } from "@/lib/file-validation";
import { getSocket } from "@/lib/socket";
import { useSocketToken } from "@/hooks/useSocketToken";
import { cn, getInitials } from "@/lib/utils";
import { ActiveCallBanner } from "@/components/ActiveCallBanner";
import { useActiveCall } from "@/contexts/ActiveCallContext";
import { useNotifications } from "@/components/NotificationProvider";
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
  const { refresh: refreshNotifications } = useNotifications();
  const [conversations, setConversations] = useState<Conversation[]>([]);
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
  const [editingMessage, setEditingMessage] = useState<ChatMessageData | null>(null);
  const [deletingMessage, setDeletingMessage] = useState<ChatMessageData | null>(null);
  const [deleteOption, setDeleteOption] = useState<"me" | "everyone">("me");
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<{
    id: string;
    fileUrl: string;
    fileName: string;
    fileType: string;
    size: number;
  }[]>([]);
  const [uploadQueue, setUploadQueue] = useState<{
    id: string;
    fileName: string;
    progress: number;
  }[]>([]);
  const [dragging, setDragging] = useState(false);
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
  const conversationsRef = useRef<Conversation[]>([]);

  activeIdRef.current = activeId;
  activeTopicIdRef.current = activeTopicId;
  conversationsRef.current = conversations;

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
    const cached = readConversationsCache<Conversation>();
    if (cached && cached.length > 0) {
      setConversations(cached);
    }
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
        }).then(() => {
          refreshNotifications();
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

    const onMessageUpdated = (updatedMsg: ChatMessageData) => {
      const active = activeIdRef.current;
      const convId = updatedMsg.conversationId;
      const currentTopic = activeTopicIdRef.current;
      const msgTopic = updatedMsg.topicId ?? null;

      if (active && convId === active && msgTopic === currentTopic) {
        setMessages((prev) =>
          prev.map((m) => (m.id === updatedMsg.id ? normalizeMessage(updatedMsg) : m))
        );
        const key = messageCacheKey(active, currentTopic);
        const cached = messageCacheRef.current.get(key);
        if (cached) {
          messageCacheRef.current.set(
            key,
            cached.map((m) => (m.id === updatedMsg.id ? normalizeMessage(updatedMsg) : m))
          );
        }
      }
      loadConversations();
    };

    const onMessageDeleted = (deletedInfo: { id: string; conversationId: string; topicId?: string | null }) => {
      const active = activeIdRef.current;
      const convId = deletedInfo.conversationId;
      const currentTopic = activeTopicIdRef.current;
      const msgTopic = deletedInfo.topicId ?? null;

      if (active && convId === active && msgTopic === currentTopic) {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id === deletedInfo.id) {
              return {
                ...m,
                content: "This message was deleted",
                isDeleted: true,
                fileUrl: null,
                fileName: null,
                fileType: null,
                files: [],
              };
            }
            return m;
          })
        );
        const key = messageCacheKey(active, currentTopic);
        const cached = messageCacheRef.current.get(key);
        if (cached) {
          messageCacheRef.current.set(
            key,
            cached.map((m) => {
              if (m.id === deletedInfo.id) {
                return {
                  ...m,
                  content: "This message was deleted",
                  isDeleted: true,
                  fileUrl: null,
                  fileName: null,
                  fileType: null,
                  files: [],
                };
              }
              return m;
            })
          );
        }
      }
      loadConversations();
    };

    const onMessageDelivered = (data: { conversationId: string; userId: string; messageIds: string[]; deliveredAt: string }) => {
      const active = activeIdRef.current;
      if (active && data.conversationId === active) {
        const currentConv = conversationsRef.current.find((c) => c.id === active);
        const member = currentConv?.members.find((m) => m.userId === data.userId);
        const userObj = member ? { id: member.user.id, name: member.user.name, role: member.user.role } : null;

        setMessages((prev) =>
          prev.map((msg) => {
            if (data.messageIds.includes(msg.id)) {
              const existingReceipts = msg.receipts || [];
              const hasReceipt = existingReceipts.some((r) => r.userId === data.userId);
              if (hasReceipt) {
                return {
                  ...msg,
                  receipts: existingReceipts.map((r) =>
                    r.userId === data.userId ? { ...r, deliveredAt: data.deliveredAt } : r
                  ),
                };
              } else {
                return {
                  ...msg,
                  receipts: [
                    ...existingReceipts,
                    {
                      userId: data.userId,
                      deliveredAt: data.deliveredAt,
                      readAt: null,
                      user: userObj,
                    },
                  ],
                };
              }
            }
            return msg;
          })
        );
      }
    };

    const onMessageRead = (data: { conversationId: string; userId: string; readAt: string }) => {
      const active = activeIdRef.current;
      if (active && data.conversationId === active) {
        const currentConv = conversationsRef.current.find((c) => c.id === active);
        const member = currentConv?.members.find((m) => m.userId === data.userId);
        const userObj = member ? { id: member.user.id, name: member.user.name, role: member.user.role } : null;

        setMessages((prev) =>
          prev.map((msg) => {
            if (new Date(msg.createdAt) <= new Date(data.readAt)) {
              const existingReceipts = msg.receipts || [];
              const hasReceipt = existingReceipts.some((r) => r.userId === data.userId);
              if (hasReceipt) {
                return {
                  ...msg,
                  receipts: existingReceipts.map((r) =>
                    r.userId === data.userId
                      ? { ...r, readAt: data.readAt, deliveredAt: r.deliveredAt || data.readAt }
                      : r
                  ),
                };
              } else {
                return {
                  ...msg,
                  receipts: [
                    ...existingReceipts,
                    {
                      userId: data.userId,
                      deliveredAt: data.readAt,
                      readAt: data.readAt,
                      user: userObj,
                    },
                  ],
                };
              }
            }
            return msg;
          })
        );
      }
    };

    socket.on("message:new", onMessageNew);
    socket.on("message:updated", onMessageUpdated);
    socket.on("message:deleted", onMessageDeleted);
    socket.on("message:delivered", onMessageDelivered);
    socket.on("message:read", onMessageRead);
    socket.on("conversation:updated", onConversationUpdated);
    socket.on("conversation:left", onConversationLeft);
    socket.on("typing:start", onTypingStart);
    socket.on("typing:stop", onTypingStop);
    socket.on("topic:created", onTopicCreated);

    return () => {
      socket.off("message:new", onMessageNew);
      socket.off("message:updated", onMessageUpdated);
      socket.off("message:deleted", onMessageDeleted);
      socket.off("message:delivered", onMessageDelivered);
      socket.off("message:read", onMessageRead);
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
      refreshNotifications();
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

  async function uploadFilesAction(filesToUpload: File[]) {
    for (const file of filesToUpload) {
      const queueId = crypto.randomUUID();
      setUploadQueue((prev) => [...prev, { id: queueId, fileName: file.name, progress: 0 }]);

      const xhr = new XMLHttpRequest();
      const form = new FormData();
      form.append("file", file);

      const uploadPromise = new Promise<{ id: string; fileUrl: string; fileName: string; fileType: string; size: number }>((resolve, reject) => {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 100);
            setUploadQueue((prev) =>
              prev.map((item) => (item.id === queueId ? { ...item, progress: percent } : item))
            );
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              resolve(JSON.parse(xhr.responseText));
            } catch {
              reject(new Error("Invalid response"));
            }
          } else {
            try {
              const err = JSON.parse(xhr.responseText);
              reject(new Error(err.error || "Upload failed"));
            } catch {
              reject(new Error("Upload failed"));
            }
          }
        };

        xhr.onerror = () => reject(new Error("Network error"));
        xhr.open("POST", "/api/upload");
        xhr.send(form);
      });

      try {
        const data = await uploadPromise;
        setPendingFiles((prev) => [
          ...prev,
          {
            id: data.id,
            fileUrl: data.fileUrl,
            fileName: data.fileName,
            fileType: data.fileType,
            size: data.size,
          },
        ]);
      } catch (err: any) {
        alert(err.message || "Upload failed");
      } finally {
        setUploadQueue((prev) => prev.filter((item) => item.id !== queueId));
      }
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const filesList = e.target.files;
    if (!filesList || filesList.length === 0) return;
    await uploadFilesAction(Array.from(filesList));
    e.target.value = "";
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const filesList = e.dataTransfer.files;
    if (filesList && filesList.length > 0) {
      await uploadFilesAction(Array.from(filesList));
    }
  };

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
    files: { id: string; fileUrl: string; fileName: string; fileType: string; size: number }[] = [],
    reply?: ChatMessageData | null
  ) {
    if ((!content.trim() && files.length === 0) || !activeId || !currentUser) return;

    const firstFile = files[0];
    const fileIds = files.map((f) => f.id);

    const payload = {
      conversationId: activeId,
      topicId: activeTopicId,
      content: content.trim(),
      replyToId: reply?.id,
      fileIds,
      fileUrl: firstFile?.fileUrl || null,
      fileName: firstFile?.fileName || null,
      fileType: firstFile?.fileType || null,
    };

    const isVoice = firstFile?.fileType?.startsWith("audio/") ?? false;
    const optimistic: ChatMessageData = {
      id: `temp-${Date.now()}`,
      conversationId: activeId,
      topicId: activeTopicId,
      content: content.trim() || (isVoice ? "🎤 Voice message" : firstFile ? `📎 ${firstFile.fileName}` : ""),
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
      fileUrl: firstFile?.fileUrl || null,
      fileName: firstFile?.fileName || null,
      fileType: firstFile?.fileType || null,
    };
    setMessages((prev) => {
      const next = [...prev, optimistic];
      if (activeId) cacheMessages(activeId, activeTopicId, next);
      return next;
    });
    socketRef.current?.emit("message:send", payload);
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !currentUser) return;

    if (editingMessage) {
      if (!input.trim()) return;
      try {
        const res = await fetch(`/api/messages/${editingMessage.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: input.trim() }),
        });
        if (res.ok) {
          setInput("");
          setEditingMessage(null);
        } else {
          const data = await res.json();
          alert(data.error || "Failed to edit message");
        }
      } catch (err) {
        console.error("Edit failed", err);
      }
      return;
    }

    if (!input.trim() && pendingFiles.length === 0) return;

    sendMessagePayload(input, pendingFiles, replyTo);
    setInput("");
    setReplyTo(null);
    setPendingFiles([]);
    setShowEmojiPicker(false);
    socketRef.current?.emit("typing:stop", activeId);
  }

  async function handleDeleteMessage() {
    if (!deletingMessage) return;
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/messages/${deletingMessage.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deleteOption,
          deleteFiles: deleteFiles,
        }),
      });

      if (res.ok) {
        if (deleteOption === "me") {
          setMessages((prev) => prev.filter((m) => m.id !== deletingMessage.id));
          const key = messageCacheKey(activeId!, activeTopicId);
          const cached = messageCacheRef.current.get(key);
          if (cached) {
            messageCacheRef.current.set(
              key,
              cached.filter((m) => m.id !== deletingMessage.id)
            );
          }
        }
        setDeletingMessage(null);
        setDeleteOption("me");
        setDeleteFiles(false);
      } else {
        const data = await res.json();
        alert(data.error || "Failed to delete message");
      }
    } catch (err) {
      console.error("Delete failed", err);
    } finally {
      setDeleteLoading(false);
    }
  }

  function handleVoiceRecorded(file: { id: string; fileUrl: string; fileName: string; fileType: string; size: number }) {
    sendMessagePayload("", [file], replyTo);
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
    <div 
      className="flex h-full min-h-0 overflow-hidden relative"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {dragging && (
        <div className="absolute inset-0 z-[100] bg-indigo-950/60 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="border-4 border-dashed border-white rounded-2xl p-8 max-w-sm text-center text-white">
            <p className="text-xl font-bold mb-2">Drop files here to upload</p>
            <p className="text-sm opacity-80">Images, Videos, Documents, and Archives are supported</p>
          </div>
        </div>
      )}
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
                      isGroup={activeConv.type === "GROUP"}
                      onReply={setReplyTo}
                      onEdit={isOwnMessage(msg, currentUser.id) && !msg.isDeleted ? (m) => {
                        setEditingMessage(m);
                        setInput(m.content);
                      } : undefined}
                      onDelete={(!msg.isDeleted && (isOwnMessage(msg, currentUser.id) || currentUser.role === "ADMIN" || currentUser.role === "SUPER_ADMIN")) ? (m) => {
                        setDeletingMessage(m);
                        setDeleteOption(isOwnMessage(msg, currentUser.id) ? "me" : "everyone");
                      } : undefined}
                      currentUserRole={currentUser.role}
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
              {editingMessage && (
                <div className="px-4 pt-3 flex items-center justify-between bg-slate-50 border-b border-slate-100">
                  <div className="text-xs text-slate-600">
                    Editing message: <strong>{editingMessage.content.slice(0, 60)}</strong>
                  </div>
                  <button type="button" onClick={() => { setEditingMessage(null); setInput(""); }}>
                    <X size={14} />
                  </button>
                </div>
              )}
              {/* Upload Queue progress */}
              {uploadQueue.length > 0 && (
                <div className="px-4 pt-2 space-y-1">
                  {uploadQueue.map((item) => (
                    <div key={item.id} className="flex items-center justify-between text-xs text-slate-500 gap-4">
                      <span className="truncate max-w-[200px]">Uploading {item.fileName}...</span>
                      <div className="flex-1 bg-slate-200 h-1.5 rounded-full overflow-hidden max-w-xs">
                        <div 
                          className="bg-indigo-600 h-full rounded-full transition-all duration-200" 
                          style={{ width: `${item.progress}%` }} 
                        />
                      </div>
                      <span className="tabular-nums">{item.progress}%</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Pending attachments strip */}
              {pendingFiles.length > 0 && (
                <div className="px-4 pt-2 flex flex-wrap gap-2">
                  {pendingFiles.map((file) => {
                    const isImg = file.fileType.startsWith("image/");
                    return (
                      <div key={file.id} className="relative group bg-slate-50 border border-slate-200 rounded-lg p-1.5 pr-8 flex items-center gap-2 max-w-[240px]">
                        {isImg ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img 
                            src={file.fileUrl} 
                            alt={file.fileName} 
                            className="w-8 h-8 rounded object-cover" 
                          />
                        ) : (
                          <div className="w-8 h-8 bg-indigo-50 text-indigo-600 rounded flex items-center justify-center text-[10px] font-bold shrink-0">
                            📎
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-700 truncate">{file.fileName}</p>
                          <p className="text-[10px] text-slate-400">{getFileSizeString(file.size)}</p>
                        </div>
                        <button 
                          type="button" 
                          onClick={() => setPendingFiles(prev => prev.filter(f => f.id !== file.id))}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-red-500 rounded"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <form onSubmit={sendMessage} className="relative flex items-center gap-1.5 p-2 sm:p-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={handleFileSelect}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadQueue.length > 0}
                  className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
                  title="Attach files"
                >
                  <Paperclip size={18} />
                </button>
                <VoiceMessageButton
                  disabled={uploadQueue.length > 0}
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
                  disabled={uploadQueue.length > 0}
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

      {deletingMessage && currentUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-100">
            <h3 className="text-lg font-bold text-slate-900 mb-2">Delete Message</h3>
            <p className="text-sm text-slate-500 mb-4">
              Are you sure you want to delete this message?
            </p>

            <div className="space-y-3 mb-5">
              <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-100 hover:bg-slate-50 cursor-pointer select-none">
                <input
                  type="radio"
                  name="deleteOption"
                  checked={deleteOption === "me"}
                  onChange={() => setDeleteOption("me")}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <div className="text-left">
                  <p className="text-xs font-semibold text-slate-800">Delete for me</p>
                  <p className="text-[10px] text-slate-400">Remove this message from your screen</p>
                </div>
              </label>

              {(() => {
                const isAuthor = deletingMessage.senderId === currentUser.id;
                const isUserAdmin = currentUser.role === "ADMIN" || currentUser.role === "SUPER_ADMIN";
                const isWithinWindow = Date.now() - new Date(deletingMessage.createdAt).getTime() <= 15 * 60 * 1000;
                const canDeleteEveryone = isUserAdmin || (isAuthor && isWithinWindow);
                
                return (
                  <div>
                    <label className={cn(
                      "flex items-center gap-2.5 p-3 rounded-xl border border-slate-100 select-none",
                      canDeleteEveryone ? "hover:bg-slate-50 cursor-pointer" : "opacity-55 cursor-not-allowed"
                    )}>
                      <input
                        type="radio"
                        name="deleteOption"
                        disabled={!canDeleteEveryone}
                        checked={deleteOption === "everyone"}
                        onChange={() => setDeleteOption("everyone")}
                        className="text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                      />
                      <div className="text-left">
                        <p className="text-xs font-semibold text-slate-800">Delete for everyone</p>
                        <p className="text-[10px] text-slate-400">
                          {isUserAdmin ? "Moderator/Admin forced deletion" : "Soft delete for all participants"}
                        </p>
                      </div>
                    </label>
                    {!canDeleteEveryone && (
                      <p className="text-[9px] text-amber-600 mt-1 pl-2 font-medium">
                        The 15-minute deletion window has expired.
                      </p>
                    )}
                  </div>
                );
              })()}

              {deleteOption === "everyone" && (deletingMessage.fileUrl || (deletingMessage.files && deletingMessage.files.length > 0)) && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-red-50/50 border border-red-100 hover:bg-red-50 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={deleteFiles}
                    onChange={(e) => setDeleteFiles(e.target.checked)}
                    className="rounded text-red-600 focus:ring-red-500"
                  />
                  <div className="text-left">
                    <p className="text-xs font-semibold text-red-800">Delete files from storage</p>
                    <p className="text-[10px] text-red-400">Permanently delete attached files from disk</p>
                  </div>
                </label>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleDeleteMessage}
                disabled={deleteLoading}
                className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {deleteLoading ? "Deleting..." : "Delete"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeletingMessage(null);
                  setDeleteOption("me");
                  setDeleteFiles(false);
                }}
                disabled={deleteLoading}
                className="flex-1 py-2 border border-slate-200 rounded-lg text-sm font-semibold hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
