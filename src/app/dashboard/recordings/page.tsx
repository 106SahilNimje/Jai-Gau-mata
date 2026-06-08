"use client";

import { useEffect, useState } from "react";
import {
  Video,
  Download,
  Trash2,
  Edit3,
  Search,
  Calendar,
  X,
  Play,
  Clock,
  HardDrive,
  User,
  Filter,
  RefreshCw,
} from "lucide-react";

interface UserInfo {
  id: string;
  name: string;
  email: string;
  avatar?: string | null;
}

interface MeetingRecording {
  id: string;
  roomId: string;
  meetingId?: string | null;
  conversationId?: string | null;
  ticketId?: string | null;
  title: string;
  fileUrl: string;
  filePath: string;
  size: number;
  duration: number;
  hostId: string;
  createdAt: string;
  host: UserInfo;
  meeting?: { id: string; title: string } | null;
  conversation?: { id: string; name: string } | null;
  ticket?: { id: string; title: string } | null;
  participants: { user: UserInfo }[];
}

export default function RecordingsDashboard() {
  const [recordings, setRecordings] = useState<MeetingRecording[]>([]);
  const [currentUser, setCurrentUser] = useState<{ id: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);

  // Search & Filter state
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all"); // 'all' | 'calendar' | 'chat' | 'ticket'
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Rename modal state
  const [renamingRecord, setRenamingRecord] = useState<MeetingRecording | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [renameLoading, setRenameLoading] = useState(false);

  // Video playback player modal state
  const [playingRecord, setPlayingRecord] = useState<MeetingRecording | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [playbackLoading, setPlaybackLoading] = useState(false);

  function loadRecordings() {
    setLoading(true);
    fetch("/api/recordings")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setRecordings(data);
        }
      })
      .catch((err) => console.error("Error loading recordings", err))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadRecordings();
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setCurrentUser(d.user))
      .catch((err) => console.error("Error loading user", err));
  }, []);

  const handlePlay = async (record: MeetingRecording) => {
    setPlayingRecord(record);
    setPlaybackLoading(true);
    try {
      const res = await fetch(`/api/recordings/${record.id}`);
      if (res.ok) {
        const data = await res.json();
        setPlaybackUrl(data.downloadUrl);
      } else {
        alert("Failed to acquire secure playback URL");
        setPlayingRecord(null);
      }
    } catch (err) {
      console.error(err);
      alert("Network error");
      setPlayingRecord(null);
    } finally {
      setPlaybackLoading(false);
    }
  };

  const handleDownload = async (record: MeetingRecording) => {
    try {
      const res = await fetch(`/api/recordings/${record.id}`);
      if (res.ok) {
        const data = await res.json();
        // Redirect to download with download parameter
        window.open(`${data.downloadUrl}&download=true`, "_blank");
      } else {
        alert("Failed to acquire secure download link");
      }
    } catch (err) {
      console.error(err);
      alert("Network error");
    }
  };

  const handleDelete = async (recordId: string) => {
    if (!confirm("Are you sure you want to permanently delete this meeting recording?")) return;
    try {
      const res = await fetch(`/api/recordings/${recordId}`, { method: "DELETE" });
      if (res.ok) {
        setRecordings(recordings.filter((r) => r.id !== recordId));
      } else {
        const data = await res.json();
        alert(data.error || "Delete failed");
      }
    } catch {
      alert("Network error");
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingRecord || !newTitle.trim()) return;
    setRenameLoading(true);
    try {
      const res = await fetch(`/api/recordings/${renamingRecord.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle.trim() }),
      });
      if (res.ok) {
        setRecordings(
          recordings.map((r) =>
            r.id === renamingRecord.id ? { ...r, title: newTitle.trim() } : r
          )
        );
        setRenamingRecord(null);
        setNewTitle("");
      } else {
        const data = await res.json();
        alert(data.error || "Rename failed");
      }
    } catch {
      alert("Network error");
    } finally {
      setRenameLoading(false);
    }
  };

  const openRenameModal = (record: MeetingRecording) => {
    setRenamingRecord(record);
    setNewTitle(record.title);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const formatSize = (bytes: number) => {
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
  };

  // Scoped searches
  const filteredRecordings = recordings.filter((r) => {
    const matchesSearch =
      r.title.toLowerCase().includes(search.toLowerCase()) ||
      r.host.name.toLowerCase().includes(search.toLowerCase());

    let matchesSource = true;
    if (sourceFilter === "calendar") matchesSource = Boolean(r.meetingId);
    else if (sourceFilter === "chat") matchesSource = Boolean(r.conversationId);
    else if (sourceFilter === "ticket") matchesSource = Boolean(r.ticketId);

    let matchesDate = true;
    if (startDate) {
      matchesDate = matchesDate && new Date(r.createdAt) >= new Date(startDate);
    }
    if (endDate) {
      // Offset by 24h to capture whole end day
      const endLimit = new Date(endDate);
      endLimit.setDate(endLimit.getDate() + 1);
      matchesDate = matchesDate && new Date(r.createdAt) < endLimit;
    }

    return matchesSearch && matchesSource && matchesDate;
  });

  return (
    <div className="p-8 max-w-7xl mx-auto flex-1 flex flex-col min-h-0 font-sans text-slate-800">
      {/* Premium Gradient Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-800 bg-clip-text text-transparent">
            Meeting Recordings
          </h1>
          <p className="text-slate-500 mt-1.5 text-sm">
            Access, stream, and manage secure WebRTC video and call recordings.
          </p>
        </div>
        <button
          type="button"
          onClick={loadRecordings}
          className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold hover:bg-slate-50 hover:border-slate-300 transition-all text-slate-600 shadow-sm active:scale-95"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      {/* Glassmorphic Filters bar */}
      <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-slate-200/80 p-5 mb-8 flex flex-wrap gap-4 items-center shadow-sm">
        <div className="relative flex-1 min-w-[280px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Search by recording title or host..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Filter size={15} className="text-slate-400" />
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all"
            >
              <option value="all">All Sources</option>
              <option value="calendar">Calendar Meetings</option>
              <option value="chat">Chat Channels</option>
              <option value="ticket">Ticket Calls</option>
            </select>
          </div>

          <div className="flex items-center gap-2 text-sm text-slate-500 border border-slate-200 rounded-xl p-1 bg-white">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2 py-1 bg-transparent border-0 focus:outline-none text-xs focus:ring-0 text-slate-600"
              title="Start date"
            />
            <span className="text-slate-300">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2 py-1 bg-transparent border-0 focus:outline-none text-xs focus:ring-0 text-slate-600"
              title="End date"
            />
          </div>

          {(search || sourceFilter !== "all" || startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setSourceFilter("all");
                setStartDate("");
                setEndDate("");
              }}
              className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Grid of Recordings */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center text-slate-400 shadow-sm flex flex-col items-center justify-center gap-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
          <span className="text-sm font-semibold">Loading recordings...</span>
        </div>
      ) : filteredRecordings.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center flex flex-col items-center justify-center shadow-sm">
          <div className="h-14 w-14 bg-indigo-50 text-indigo-500 rounded-2xl flex items-center justify-center mb-4">
            <Video size={28} />
          </div>
          <p className="text-slate-800 text-base font-semibold">No recordings found</p>
          <p className="text-slate-500 text-sm mt-1 max-w-sm">
            There are no call or meeting recordings that match your filters, or you haven&apos;t hosted or participated in any recordings yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 overflow-y-auto pr-1">
          {filteredRecordings.map((rec) => {
            const isOwner = currentUser && rec.hostId === currentUser.id;
            const isAdmin = currentUser && (currentUser.role === "ADMIN" || currentUser.role === "SUPER_ADMIN");
            const canManage = isOwner || isAdmin;

            // Source Label
            let sourceBadge = "Direct";
            let badgeStyle = "bg-slate-100 text-slate-700 border-slate-200";
            let parentTitle = "";

            if (rec.meetingId && rec.meeting) {
              sourceBadge = "Calendar";
              badgeStyle = "bg-indigo-50 text-indigo-700 border-indigo-200/50";
              parentTitle = rec.meeting.title;
            } else if (rec.conversationId && rec.conversation) {
              sourceBadge = "Chat";
              badgeStyle = "bg-emerald-50 text-emerald-700 border-emerald-200/50";
              parentTitle = rec.conversation.name || "Group Chat";
            } else if (rec.ticketId && rec.ticket) {
              sourceBadge = "Ticket";
              badgeStyle = "bg-purple-50 text-purple-700 border-purple-200/50";
              parentTitle = rec.ticket.title;
            }

            return (
              <div
                key={rec.id}
                className="group relative bg-white border border-slate-200 rounded-2xl overflow-hidden hover:border-slate-300 hover:shadow-lg transition-all duration-300 flex flex-col"
              >
                {/* Custom Thumbnail Placeholder with Play Overlay */}
                <div className="aspect-video w-full bg-slate-950 relative flex items-center justify-center overflow-hidden">
                  {/* Subtle Grid Pattern Overlay */}
                  <div className="absolute inset-0 bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] bg-[size:14px_24px]" />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent z-10" />

                  {/* Visual Indicator of recording layout */}
                  <div className="flex flex-col items-center gap-1 text-slate-400 group-hover:scale-105 transition-transform duration-300">
                    <Video size={36} className="text-indigo-400/80" />
                    <span className="text-[10px] uppercase tracking-widest font-bold">WebRTC Stream</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePlay(rec)}
                    className="absolute inset-0 flex items-center justify-center z-20"
                  >
                    <div className="h-12 w-12 rounded-full bg-white/10 backdrop-blur-md text-white border border-white/20 flex items-center justify-center shadow-xl opacity-0 group-hover:opacity-100 group-hover:scale-110 active:scale-95 transition-all duration-300">
                      <Play size={20} fill="currentColor" className="ml-1" />
                    </div>
                  </button>

                  {/* Metadata Floating Badges */}
                  <div className="absolute bottom-3 left-3 z-20 flex gap-2">
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 border rounded-md ${badgeStyle}`}>
                      {sourceBadge}
                    </span>
                  </div>
                  <div className="absolute bottom-3 right-3 z-20 bg-slate-950/80 border border-slate-800 rounded-md px-2 py-0.5 text-[10px] font-bold text-white flex items-center gap-1">
                    <Clock size={11} />
                    {formatTime(rec.duration)}
                  </div>
                </div>

                {/* Content Panel */}
                <div className="p-5 flex-1 flex flex-col">
                  <h3 className="font-bold text-slate-900 text-sm tracking-tight line-clamp-1 group-hover:text-indigo-600 transition-colors">
                    {rec.title}
                  </h3>

                  {parentTitle && (
                    <p className="text-slate-500 text-xs mt-1 line-clamp-1">
                      Link: <span className="font-semibold text-slate-700">{parentTitle}</span>
                    </p>
                  )}

                  {/* Host User Info */}
                  <div className="flex items-center gap-2 mt-4 pt-3.5 border-t border-slate-100">
                    <div className="h-7 w-7 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold shrink-0">
                      {rec.host.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">{rec.host.name}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {new Date(rec.createdAt).toLocaleDateString()} · {formatSize(rec.size)}
                      </p>
                    </div>
                  </div>

                  {/* Actions Row */}
                  <div className="flex items-center justify-end gap-1.5 mt-5">
                    <button
                      type="button"
                      onClick={() => handleDownload(rec)}
                      className="p-2 hover:bg-slate-100 rounded-xl text-slate-600 hover:text-slate-900 transition-all"
                      title="Download Recording"
                    >
                      <Download size={15} />
                    </button>

                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openRenameModal(rec)}
                        className="p-2 hover:bg-slate-100 rounded-xl text-slate-600 hover:text-slate-900 transition-all"
                        title="Rename Recording"
                      >
                        <Edit3 size={15} />
                      </button>
                    )}

                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDelete(rec.id)}
                        className="p-2 hover:bg-red-50 rounded-xl text-red-500 hover:text-red-700 transition-all ml-auto"
                        title="Delete Recording"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rename Modal */}
      {renamingRecord && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
            <h3 className="font-bold text-slate-900 text-base mb-4 flex items-center gap-2">
              <Edit3 size={18} className="text-indigo-500" />
              Rename Recording
            </h3>
            <form onSubmit={handleRenameSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-500 block mb-1">New Title</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setRenamingRecord(null)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renameLoading || !newTitle.trim()}
                  className="px-4 py-2 bg-indigo-650 hover:bg-indigo-750 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                >
                  {renameLoading ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Media Lightbox Video Player Modal */}
      {playingRecord && (
        <div
          className="fixed inset-0 z-[70] bg-black/95 flex flex-col justify-between p-4"
          onClick={() => {
            setPlayingRecord(null);
            setPlaybackUrl(null);
          }}
        >
          {/* Header Actions */}
          <div className="flex items-center justify-between text-white z-10 p-2">
            <div>
              <p className="font-bold text-base truncate max-w-md">{playingRecord.title}</p>
              <p className="text-xs text-white/60">
                Recorded by {playingRecord.host.name} · {formatTime(playingRecord.duration)} · {formatSize(playingRecord.size)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownload(playingRecord);
                }}
                className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white"
                title="Download file"
              >
                <Download size={20} />
              </button>
              <button
                type="button"
                className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white"
                onClick={() => {
                  setPlayingRecord(null);
                  setPlaybackUrl(null);
                }}
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Main Video View Box */}
          <div className="flex-1 flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
            {playbackLoading ? (
              <div className="text-white text-sm flex flex-col items-center gap-3">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white" />
                <span>Acquiring secure connection...</span>
              </div>
            ) : playbackUrl ? (
              <video
                src={playbackUrl}
                controls
                autoPlay
                className="max-w-full max-h-[80vh] rounded-2xl shadow-2xl border border-white/5 bg-black"
                controlsList="nodownload"
              />
            ) : (
              <div className="text-red-400 text-sm">Failed to stream file.</div>
            )}
          </div>

          <div className="text-center text-white/50 text-xs py-2">
            Click outside the video to return to dashboard
          </div>
        </div>
      )}
    </div>
  );
}
