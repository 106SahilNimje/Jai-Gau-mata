"use client";

import { useState } from "react";
import { Plus } from "lucide-react";

export interface ChatTopic {
  id: string;
  name: string;
  icon: string;
  messageCount?: number;
}

interface GroupTopicsSidebarProps {
  activeTopicId: string | null;
  generalCount: number;
  topics: ChatTopic[];
  onSelectTopic: (topicId: string | null) => void;
  onCreateTopic: (name: string) => Promise<void>;
}

export function GroupTopicsSidebar({
  activeTopicId,
  generalCount,
  topics,
  onSelectTopic,
  onCreateTopic,
}: GroupTopicsSidebarProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await onCreateTopic(newName.trim());
      setNewName("");
      setShowCreate(false);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="w-44 shrink-0 border-r border-slate-200 bg-white flex flex-col">
      <div className="px-3 py-3 border-b border-slate-200">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Topics</p>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        <TopicButton
          active={activeTopicId === null}
          icon="📢"
          name="General"
          count={generalCount}
          onClick={() => onSelectTopic(null)}
        />
        {topics.map((t) => (
          <TopicButton
            key={t.id}
            active={activeTopicId === t.id}
            icon={t.icon}
            name={t.name}
            count={t.messageCount ?? 0}
            onClick={() => onSelectTopic(t.id)}
          />
        ))}
      </div>

      <div className="p-2 border-t border-slate-200">
        {showCreate ? (
          <form onSubmit={handleCreate} className="space-y-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Topic name"
              className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded-lg"
              autoFocus
              maxLength={80}
            />
            <div className="flex gap-1">
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="flex-1 py-1.5 text-xs bg-indigo-600 text-white rounded-lg disabled:opacity-50"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreate(false);
                  setNewName("");
                }}
                className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="w-full flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-indigo-600 hover:bg-indigo-50 rounded-lg"
          >
            <Plus size={14} />
            New topic
          </button>
        )}
      </div>
    </div>
  );
}

function TopicButton({
  active,
  icon,
  name,
  count,
  onClick,
}: {
  active: boolean;
  icon: string;
  name: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-sm transition-colors ${
        active ? "bg-indigo-100 text-indigo-900 font-medium" : "hover:bg-slate-50 text-slate-700"
      }`}
    >
      <span className="text-base shrink-0">{icon}</span>
      <span className="truncate flex-1">{name}</span>
      {count > 0 && (
        <span className="text-[10px] text-slate-400 shrink-0">{count}</span>
      )}
    </button>
  );
}
