const CONVERSATIONS_CACHE_KEY = "teams-chat-conversations";

export function messageCacheKey(conversationId: string, topicId: string | null) {
  return `${conversationId}:${topicId ?? "general"}`;
}

export function readConversationsCache<T>(): T[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CONVERSATIONS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { conversations: T[] };
    return parsed.conversations ?? null;
  } catch {
    return null;
  }
}

export function writeConversationsCache<T>(conversations: T[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      CONVERSATIONS_CACHE_KEY,
      JSON.stringify({ conversations, savedAt: Date.now() })
    );
  } catch {
    // ignore quota errors
  }
}
