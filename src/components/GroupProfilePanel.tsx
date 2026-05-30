"use client";

import { useEffect, useState } from "react";
import {
  FileText,
  Image as ImageIcon,
  Link2,
  Settings,
  UserMinus,
  UserPlus,
  Users,
  X,
  ExternalLink,
  Download,
} from "lucide-react";
import { getRoleTheme } from "@/lib/role-theme";
import { getInitials } from "@/lib/utils";
import type { SharedLinkItem, SharedMediaItem } from "@/lib/chat-media";

type Tab = "media" | "docs" | "links" | "members";

interface Member {
  userId: string;
  user: { id: string; name: string; role: string };
}

interface Contact {
  id: string;
  name: string;
  role: string;
}

interface GroupProfilePanelProps {
  conversationId: string;
  conversationType: "DIRECT" | "GROUP";
  name: string | null;
  members: Member[];
  currentUserId: string;
  contacts: Contact[];
  onUpdated: () => void;
  onClose: () => void;
  mediaVersion?: number;
  variant?: "sidebar" | "overlay";
}

export function GroupProfilePanel({
  conversationId,
  conversationType,
  name,
  members,
  currentUserId,
  contacts,
  onUpdated,
  onClose,
  mediaVersion = 0,
  variant = "sidebar",
}: GroupProfilePanelProps) {
  const [tab, setTab] = useState<Tab>("media");
  const [photos, setPhotos] = useState<SharedMediaItem[]>([]);
  const [docs, setDocs] = useState<SharedMediaItem[]>([]);
  const [links, setLinks] = useState<SharedLinkItem[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [groupName, setGroupName] = useState(name || "");
  const [addUserId, setAddUserId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const isGroup = conversationType === "GROUP";
  const peer = members.find((m) => m.user.id !== currentUserId)?.user;
  const peerTheme = peer ? getRoleTheme(peer.role) : null;
  const displayTitle = isGroup ? name || "Group" : peer?.name || name || "Chat";

  const memberIds = new Set(members.map((m) => m.user.id));
  const availableContacts = contacts.filter((c) => !memberIds.has(c.id));

  useEffect(() => {
    setGroupName(name || "");
  }, [name]);

  useEffect(() => {
    setLoadingMedia(true);
    fetch(`/api/conversations/${conversationId}/media`)
      .then((r) => r.json())
      .then((data) => {
        setPhotos(data.photos ?? []);
        setDocs(data.docs ?? []);
        setLinks(data.links ?? []);
      })
      .catch(() => {})
      .finally(() => setLoadingMedia(false));
  }, [conversationId, mediaVersion]);

  async function saveName() {
    if (!groupName.trim()) return;
    setSaving(true);
    setError("");
    const res = await fetch(`/api/conversations/${conversationId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: groupName.trim() }),
    });
    setSaving(false);
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Failed to rename");
      return;
    }
    onUpdated();
  }

  async function addMember() {
    if (!addUserId) return;
    setSaving(true);
    setError("");
    const res = await fetch(`/api/conversations/${conversationId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: addUserId }),
    });
    setSaving(false);
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Failed to add member");
      return;
    }
    setAddUserId("");
    onUpdated();
  }

  async function removeMember(userId: string) {
    if (!confirm("Remove this member from the group?")) return;
    setSaving(true);
    setError("");
    const res = await fetch(
      `/api/conversations/${conversationId}/members?userId=${userId}`,
      { method: "DELETE" }
    );
    setSaving(false);
    if (!res.ok) {
      const d = await res.json();
      setError(d.error || "Failed to remove member");
      return;
    }
    if (userId === currentUserId) onClose();
    onUpdated();
  }

  const tabs: { id: Tab; label: string; icon: React.ReactNode; count: number }[] = [
    { id: "media", label: "Media", icon: <ImageIcon size={16} />, count: photos.length },
    { id: "docs", label: "Docs", icon: <FileText size={16} />, count: docs.length },
    { id: "links", label: "Links", icon: <Link2 size={16} />, count: links.length },
    ...(isGroup
      ? [{ id: "members" as Tab, label: "Members", icon: <Users size={16} />, count: members.length }]
      : []),
  ];

  const panelClassName =
    variant === "sidebar"
      ? "h-full min-h-0 w-[min(100%,19rem)] shrink-0 bg-white border-l border-slate-200 flex flex-col overflow-hidden relative z-40"
      : "fixed top-14 right-4 bottom-4 w-[min(calc(100vw-2rem),19rem)] bg-white border border-slate-200 shadow-2xl rounded-xl z-50 flex flex-col overflow-hidden";

  return (
    <>
      <div className={panelClassName}>
        <div className="shrink-0 border-b border-slate-100 bg-gradient-to-b from-indigo-50/80 to-white px-4 pt-4 pb-3">
          <div className="flex items-start gap-2 mb-3">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 shrink-0"
              aria-label="Close chat info"
            >
              <X size={18} />
            </button>
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-12 h-12 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold shrink-0">
                {getInitials(displayTitle)}
              </div>
              <div className="min-w-0">
                <h2 className="font-semibold text-slate-900 truncate">{displayTitle}</h2>
                {isGroup ? (
                  <p className="text-xs text-slate-500">{members.length} members</p>
                ) : peerTheme ? (
                  <p className="text-xs text-slate-500">
                    {peerTheme.emoji} {peerTheme.label}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          {isGroup && (
          <div>
            <label className="text-xs font-medium text-slate-500 flex items-center gap-1 mb-1.5">
              <Settings size={12} />
              Group name
            </label>
            <div className="flex gap-2">
              <input
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                placeholder="Group name"
              />
              <button
                type="button"
                onClick={() => void saveName()}
                disabled={saving || !groupName.trim()}
                className="px-3 py-2 bg-indigo-600 text-white text-sm rounded-lg disabled:opacity-50 shrink-0"
              >
                Save
              </button>
            </div>
          </div>
          )}

          <div className={`flex gap-1 overflow-x-auto pb-1 scrollbar-thin ${isGroup ? "mt-3" : "mt-1"}`}>
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  tab === t.id
                    ? "bg-indigo-600 text-white"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                {t.icon}
                {t.label}
                {t.count > 0 && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                      tab === t.id ? "bg-white/20" : "bg-slate-100"
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-8">
          {error && (
            <p className="mx-4 mt-3 text-xs text-red-600 bg-red-50 p-2 rounded">{error}</p>
          )}

          {tab === "media" && (
            <MediaTab loading={loadingMedia} photos={photos} onPreview={setPreviewImage} />
          )}

          {tab === "docs" && <FilesTab loading={loadingMedia} files={docs} />}

          {tab === "links" && <LinksTab loading={loadingMedia} links={links} />}

          {tab === "members" && isGroup && (
            <MembersTab
              saving={saving}
              members={members}
              currentUserId={currentUserId}
              availableContacts={availableContacts}
              addUserId={addUserId}
              setAddUserId={setAddUserId}
              addMember={addMember}
              removeMember={removeMember}
            />
          )}
        </div>
      </div>

      {previewImage && (
        <div
          className="fixed inset-0 z-[70] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            className="absolute top-4 right-4 p-2 text-white/80 hover:text-white"
            onClick={() => setPreviewImage(null)}
          >
            <X size={24} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewImage}
            alt="Preview"
            className="max-w-full max-h-full object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}

function MediaTab({
  loading,
  photos,
  onPreview,
}: {
  loading: boolean;
  photos: SharedMediaItem[];
  onPreview: (url: string) => void;
}) {
  if (loading) {
    return <p className="p-6 text-sm text-slate-400 text-center">Loading media…</p>;
  }
  if (photos.length === 0) {
    return (
      <EmptyState
        icon={<ImageIcon size={32} className="text-slate-300" />}
        text="No photos or videos shared yet"
      />
    );
  }
  return (
    <div className="p-3">
      <div className="grid grid-cols-3 gap-1.5">
        {photos.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPreview(p.fileUrl)}
            className="aspect-square rounded-lg overflow-hidden bg-slate-100 hover:opacity-90 focus:ring-2 focus:ring-indigo-500"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.fileUrl} alt={p.fileName} className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}

function FilesTab({ loading, files }: { loading: boolean; files: SharedMediaItem[] }) {
  if (loading) {
    return <p className="p-6 text-sm text-slate-400 text-center">Loading documents…</p>;
  }
  if (files.length === 0) {
    return (
      <EmptyState
        icon={<FileText size={32} className="text-slate-300" />}
        text="No documents shared yet"
      />
    );
  }
  return (
    <ul className="p-2 space-y-1">
      {files.map((f) => (
        <li key={f.id}>
          <a
            href={f.fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 p-3 rounded-lg hover:bg-slate-50 group"
          >
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <FileText size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900 truncate">{f.fileName}</p>
              <p className="text-xs text-slate-500">
                {f.sender.name} · {formatWhen(f.createdAt)}
              </p>
            </div>
            <Download size={16} className="text-slate-400 group-hover:text-indigo-600 shrink-0" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function LinksTab({ loading, links }: { loading: boolean; links: SharedLinkItem[] }) {
  if (loading) {
    return <p className="p-6 text-sm text-slate-400 text-center">Loading links…</p>;
  }
  if (links.length === 0) {
    return (
      <EmptyState
        icon={<Link2 size={32} className="text-slate-300" />}
        text="No links shared yet"
      />
    );
  }
  return (
    <ul className="p-2 space-y-1">
      {links.map((l) => (
        <li key={l.id}>
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start gap-3 p-3 rounded-lg hover:bg-slate-50 group"
          >
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Link2 size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-indigo-600 truncate group-hover:underline">
                {l.url}
              </p>
              {l.preview && l.preview !== l.url && (
                <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{l.preview}</p>
              )}
              <p className="text-[10px] text-slate-400 mt-1">
                {l.sender.name} · {formatWhen(l.createdAt)}
              </p>
            </div>
            <ExternalLink size={14} className="text-slate-400 shrink-0 mt-1" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function MembersTab({
  saving,
  members,
  currentUserId,
  availableContacts,
  addUserId,
  setAddUserId,
  addMember,
  removeMember,
}: {
  saving: boolean;
  members: Member[];
  currentUserId: string;
  availableContacts: Contact[];
  addUserId: string;
  setAddUserId: (v: string) => void;
  addMember: () => void;
  removeMember: (id: string) => void;
}) {
  return (
    <div className="p-4 space-y-5">
      <div>
        <label className="text-xs font-medium text-slate-500 block mb-2">
          Members ({members.length})
        </label>
        <ul className="space-y-2">
          {members.map((m) => {
            const theme = getRoleTheme(m.user.role);
            return (
              <li
                key={m.user.id}
                className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {theme.emoji} {m.user.name}
                    {m.user.id === currentUserId && (
                      <span className="text-slate-400 font-normal"> (you)</span>
                    )}
                  </p>
                  <p className="text-xs text-slate-400">{theme.label}</p>
                </div>
                {members.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeMember(m.user.id)}
                    disabled={saving}
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded shrink-0"
                  >
                    <UserMinus size={16} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <label className="text-xs font-medium text-slate-500 block mb-1">Add member</label>
        <div className="flex gap-2">
          <select
            value={addUserId}
            onChange={(e) => setAddUserId(e.target.value)}
            className="flex-1 min-w-0 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
          >
            <option value="">Select person…</option>
            {availableContacts.map((c) => (
              <option key={c.id} value={c.id}>
                {getRoleTheme(c.role).emoji} {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addMember}
            disabled={saving || !addUserId}
            className="p-2 bg-indigo-600 text-white rounded-lg disabled:opacity-50 shrink-0"
          >
            <UserPlus size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      {icon}
      <p className="text-sm text-slate-400 mt-3">{text}</p>
    </div>
  );
}

function formatWhen(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}
