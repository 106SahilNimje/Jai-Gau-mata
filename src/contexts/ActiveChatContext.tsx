"use client";

import { createContext, useContext, useMemo, useState } from "react";

interface ActiveChatContextValue {
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  groupPanelOpen: boolean;
  setGroupPanelOpen: (open: boolean) => void;
}

const ActiveChatCtx = createContext<ActiveChatContextValue>({
  activeConversationId: null,
  setActiveConversationId: () => {},
  groupPanelOpen: false,
  setGroupPanelOpen: () => {},
});

export function ActiveChatProvider({ children }: { children: React.ReactNode }) {
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [groupPanelOpen, setGroupPanelOpen] = useState(false);
  const value = useMemo(
    () => ({ activeConversationId, setActiveConversationId, groupPanelOpen, setGroupPanelOpen }),
    [activeConversationId, groupPanelOpen]
  );
  return <ActiveChatCtx.Provider value={value}>{children}</ActiveChatCtx.Provider>;
}

export function useActiveChat() {
  return useContext(ActiveChatCtx);
}
