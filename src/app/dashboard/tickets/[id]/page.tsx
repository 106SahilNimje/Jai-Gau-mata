"use client";

import { useEffect, useState, useRef } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Paperclip, X, Download, Edit3, Trash2, Video } from "lucide-react";
import { useActiveCall } from "@/contexts/ActiveCallContext";
import {
  statusColors,
  priorityColors,
  ticketStatusLabels,
  ticketPriorityLabels,
} from "@/lib/utils";
import { TicketDeadlinePanel } from "@/components/TicketDeadlinePanel";
import { canUpdateTicket } from "@/lib/ticket-permissions";
import { getFileSizeString, getFileCategory } from "@/lib/file-validation";

interface Comment {
  id: string;
  content: string;
  createdAt: string;
  author: { name: string; role: string };
  readAt?: string | null;
  readBy?: { id: string; name: string; role: string } | null;
  files?: { id: string; url: string; name: string; type: string; size: number }[];
}

interface Ticket {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  createdById: string;
  createdBy: { name: string; role: string };
  assignedTo: { id: string; name: string } | null;
  deadline: string | null;
  deadlineHistory: {
    id: string;
    deadline: string;
    missedReason: string | null;
    createdAt: string;
    assignee: { id: string; name: string };
  }[];
  comments: Comment[];
  files?: { id: string; url: string; name: string; type: string; size: number; uploadedById: string }[];
}

export default function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comment, setComment] = useState("");
  const [user, setUser] = useState<{ id: string; role: string } | null>(null);
  const [contacts, setContacts] = useState<{ id: string; name: string }[]>([]);
  const [recordings, setRecordings] = useState<any[]>([]);

  const { startCall } = useActiveCall();

  // Comment upload state
  const [commentFiles, setCommentFiles] = useState<{ id: string; name: string; url: string; size: number; type: string }[]>([]);
  const [commentUploadQueue, setCommentUploadQueue] = useState<{ id: string; name: string; progress: number }[]>([]);
  const commentFileInputRef = useRef<HTMLInputElement>(null);

  // Lightbox preview url state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  function loadTicket() {
    fetch(`/api/tickets/${id}`)
      .then((r) => r.json())
      .then(setTicket);
  }

  function loadRecordings() {
    fetch(`/api/recordings?ticketId=${id}`)
      .then((r) => r.json())
      .then(setRecordings);
  }
 
  useEffect(() => {
    loadTicket();
    loadRecordings();
    fetch("/api/auth/me").then((r) => r.json()).then((d) => setUser(d.user));
    fetch("/api/contacts").then((r) => r.json()).then(setContacts);
  }, [id]);

  const startTicketCall = () => {
    if (!ticket) return;
    const roomId = `ticket-${ticket.id}-${Date.now()}`;
    const others = [];
    if (ticket.assignedTo && ticket.assignedTo.id !== user?.id) {
      others.push({ id: ticket.assignedTo.id, name: ticket.assignedTo.name });
    }
    if (ticket.createdById !== user?.id) {
      others.push({ id: ticket.createdById, name: ticket.createdBy.name });
    }

    startCall({
      roomId,
      conversationId: null,
      isGroup: others.length > 1,
      participants: others,
      isInitiator: true,
    });
  };

  const handlePlayRecording = async (rec: any) => {
    try {
      const res = await fetch(`/api/recordings/${rec.id}`);
      if (res.ok) {
        const data = await res.json();
        setPreviewUrl(data.downloadUrl);
      } else {
        alert("Failed to acquire secure playback URL");
      }
    } catch {
      alert("Network error");
    }
  };

  const handleDownloadRecording = async (rec: any) => {
    try {
      const res = await fetch(`/api/recordings/${rec.id}`);
      if (res.ok) {
        const data = await res.json();
        window.open(`${data.downloadUrl}&download=true`, "_blank");
      } else {
        alert("Failed to acquire secure download link");
      }
    } catch {
      alert("Network error");
    }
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

  async function updateField(field: string, value: string) {
    await fetch(`/api/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: value || null }),
    });
    loadTicket();
  }

  async function uploadCommentFiles(files: FileList) {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const queueId = crypto.randomUUID();
      setCommentUploadQueue((prev) => [...prev, { id: queueId, name: file.name, progress: 0 }]);

      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append("file", file);

      const p = new Promise<{ id: string; fileUrl: string; fileName: string; size: number; fileType: string }>((resolve, reject) => {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            const percent = Math.round((event.loaded / event.total) * 100);
            setCommentUploadQueue((prev) =>
              prev.map((item) => (item.id === queueId ? { ...item, progress: percent } : item))
            );
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(JSON.parse(xhr.responseText));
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
        xhr.send(formData);
      });

      try {
        const data = await p;
        setCommentFiles((prev) => [
          ...prev,
          {
            id: data.id,
            name: data.fileName,
            url: data.fileUrl,
            size: data.size,
            type: data.fileType,
          },
        ]);
      } catch (err: any) {
        alert(err.message || "Upload failed");
      } finally {
        setCommentUploadQueue((prev) => prev.filter((item) => item.id !== queueId));
      }
    }
  }

  async function handleCommentFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) {
      await uploadCommentFiles(e.target.files);
    }
    e.target.value = "";
  }

  async function deleteTicketFile(fileId: string) {
    if (!confirm("Are you sure you want to delete this attachment?")) return;
    const res = await fetch(`/api/files/${fileId}`, { method: "DELETE" });
    if (res.ok) {
      loadTicket();
    } else {
      const err = await res.json();
      alert(err.error || "Delete failed");
    }
  }

  async function renameTicketFile(file: any) {
    const dotIdx = file.name.lastIndexOf(".");
    const baseName = dotIdx === -1 ? file.name : file.name.substring(0, dotIdx);
    const newName = prompt("Enter new filename (excluding extension):", baseName);
    if (!newName || !newName.trim()) return;
    const res = await fetch(`/api/files/${file.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newName.trim() }),
    });
    if (res.ok) {
      loadTicket();
    } else {
      const err = await res.json();
      alert(err.error || "Rename failed");
    }
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim() && commentFiles.length === 0) return;
    await fetch(`/api/tickets/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: comment || "Attached files",
        fileIds: commentFiles.map((f) => f.id),
      }),
    });
    setComment("");
    setCommentFiles([]);
    loadTicket();
  }

  if (!ticket || !user) {
    return <div className="p-8 text-slate-400">Loading...</div>;
  }

  const canManage = canUpdateTicket(user, {
    createdById: ticket.createdById,
    assignedToId: ticket.assignedTo?.id ?? null,
  });

  return (
    <div className="p-8 max-w-4xl">
      <Link href="/dashboard/tickets" className="flex items-center gap-1 text-sm text-indigo-600 hover:underline mb-4">
        <ArrowLeft size={16} /> Back to tickets
      </Link>

      <div className="bg-white rounded-xl border border-slate-200 p-6 mb-6">
        <div className="flex justify-between items-start mb-2">
          <h1 className="text-xl font-bold text-slate-900">{ticket.title}</h1>
          <button
            type="button"
            onClick={startTicketCall}
            className="flex items-center gap-2 px-3 py-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 text-xs font-semibold shadow transition-all active:scale-95 shrink-0"
          >
            <Video size={14} /> Start Call
          </button>
        </div>
        <p className="text-slate-600 mb-4 whitespace-pre-wrap">{ticket.description}</p>
        <div className="flex flex-wrap gap-3 text-sm">
          <span className={`px-2 py-0.5 rounded text-xs ${statusColors[ticket.status]}`}>
            {ticketStatusLabels[ticket.status]}
          </span>
          <span className={`px-2 py-0.5 rounded text-xs ${priorityColors[ticket.priority]}`}>
            {ticketPriorityLabels[ticket.priority]}
          </span>
          <span className="text-slate-500">Created by {ticket.createdBy.name}</span>
        </div>

        {/* Ticket Attachments list */}
        {ticket.files && ticket.files.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <h3 className="font-semibold text-xs text-slate-500 mb-2 uppercase tracking-wider">Attachments ({ticket.files.length})</h3>
            <div className="flex flex-wrap gap-2">
              {ticket.files.map((file) => {
                const cat = getFileCategory(file.type, file.name);
                const isOwner = user && file.uploadedById === user.id;
                const isAdmin = user && user.role === "ADMIN";
                const isStaff = user && (user.role === "ADMIN" || user.role === "TEAMMATE");
                const canDelete = isOwner || isAdmin || isStaff;
                const isPreviewable = cat === "image" || cat === "video";

                return (
                  <div key={file.id} className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-2 max-w-xs w-full">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-sm shrink-0">📎</span>
                      <div className="min-w-0 flex-1">
                        {isPreviewable ? (
                          <button
                            type="button"
                            onClick={() => setPreviewUrl(file.url)}
                            className="text-xs font-semibold text-indigo-600 hover:underline truncate block text-left w-full"
                          >
                            {file.name}
                          </button>
                        ) : (
                          <span className="text-xs font-medium text-slate-700 truncate block">{file.name}</span>
                        )}
                        <p className="text-[10px] text-slate-400">{getFileSizeString(file.size)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={`${file.url}?download=true`}
                        className="p-1 hover:bg-slate-200 rounded text-slate-500"
                        title="Download"
                      >
                        <Download size={12} />
                      </a>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => renameTicketFile(file)}
                          className="p-1 hover:bg-slate-200 rounded text-slate-500"
                          title="Rename"
                        >
                          <Edit3 size={12} />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => deleteTicketFile(file.id)}
                          className="p-1 hover:bg-red-50 rounded text-red-500"
                          title="Delete"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Ticket Recordings */}
        {recordings && recordings.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <h3 className="font-semibold text-xs text-slate-500 mb-2 uppercase tracking-wider">Recordings ({recordings.length})</h3>
            <div className="flex flex-wrap gap-2">
              {recordings.map((rec) => (
                <div key={rec.id} className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-2.5 max-w-sm w-full">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-sm shrink-0">🎬</span>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => handlePlayRecording(rec)}
                        className="text-xs font-semibold text-indigo-650 hover:underline truncate block text-left w-full"
                      >
                        {rec.title}
                      </button>
                      <p className="text-[10px] text-slate-400">
                        {formatTime(rec.duration)} · {formatSize(rec.size)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadRecording(rec)}
                      className="p-1.5 hover:bg-slate-200 rounded text-slate-500"
                      title="Download"
                    >
                      <Download size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {canManage && (
          <div className="flex flex-wrap gap-3 mt-4 pt-4 border-t border-slate-100">
            <select
              value={ticket.status}
              onChange={(e) => updateField("status", e.target.value)}
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
            >
              {Object.entries(ticketStatusLabels).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select
              value={ticket.priority}
              onChange={(e) => updateField("priority", e.target.value)}
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
            >
              {Object.entries(ticketPriorityLabels).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
        )}

        <TicketDeadlinePanel
          ticket={ticket}
          currentUserId={user.id}
          canManage={canManage}
          contacts={contacts}
          onUpdated={loadTicket}
        />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <h2 className="font-semibold text-slate-900 mb-4">Comments ({ticket.comments.length})</h2>
        <div className="space-y-4 mb-4">
          {ticket.comments.map((c) => (
            <div key={c.id} className="border-l-2 border-indigo-200 pl-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="font-medium text-sm">{c.author.name}</span>
                <span className="text-xs text-slate-400">
                  {new Date(c.createdAt).toLocaleString()}
                </span>
                {c.readAt && (
                  <span
                    className="text-xs text-slate-400 cursor-help"
                    title={`Seen by ${c.readBy?.name || "User"} at ${new Date(c.readAt).toLocaleString()}`}
                  >
                    • Seen
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-600">{c.content}</p>
              
              {/* Comment Attachments */}
              {c.files && c.files.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {c.files.map((file) => {
                    const cat = getFileCategory(file.type, file.name);
                    const isImg = cat === "image";
                    return (
                      <div key={file.id} className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded p-1 text-[11px] font-medium text-slate-700">
                        <span>📎</span>
                        <a 
                          href={isImg ? file.url : `${file.url}?download=true`} 
                          target={isImg ? "_blank" : undefined}
                          rel="noopener noreferrer"
                          className="font-semibold text-indigo-600 hover:underline truncate max-w-[150px]"
                        >
                          {file.name}
                        </a>
                        <span className="text-slate-400">({getFileSizeString(file.size)})</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
        
        {/* Comment file attachments state */}
        <form onSubmit={addComment} className="space-y-3">
          {commentUploadQueue.length > 0 && (
            <div className="space-y-1">
              {commentUploadQueue.map((item) => (
                <div key={item.id} className="flex items-center gap-3 text-xs text-slate-500">
                  <span className="truncate max-w-[150px]">Uploading {item.name}...</span>
                  <div className="w-24 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${item.progress}%` }} />
                  </div>
                  <span>{item.progress}%</span>
                </div>
              ))}
            </div>
          )}

          {commentFiles.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {commentFiles.map((file) => (
                <div key={file.id} className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded py-0.5 px-2 text-xs font-semibold text-slate-700">
                  <span>📎</span>
                  <span className="truncate max-w-[120px]">{file.name}</span>
                  <button
                    type="button"
                    onClick={() => setCommentFiles((prev) => prev.filter((f) => f.id !== file.id))}
                    className="p-0.5 text-slate-400 hover:text-red-500"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="file"
              ref={commentFileInputRef}
              onChange={handleCommentFileSelect}
              multiple
              className="hidden"
            />
            <button
              type="button"
              onClick={() => commentFileInputRef.current?.click()}
              disabled={commentUploadQueue.length > 0}
              className="p-2 border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-500 shrink-0"
              title="Attach files"
            >
              <Paperclip size={18} />
            </button>
            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Add a comment..."
              className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
            <button 
              type="submit" 
              disabled={commentUploadQueue.length > 0}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              Post
            </button>
          </div>
        </form>
      </div>

      {/* Fullscreen Lightbox Modal */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-[100] bg-black/90 flex flex-col justify-between p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div className="flex justify-end text-white z-10">
            <div className="flex gap-3">
              <a
                href={`${previewUrl}?download=true`}
                onClick={(e) => e.stopPropagation()}
                className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white"
                title="Download"
              >
                <Download size={20} />
              </a>
              <button
                type="button"
                className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white"
                onClick={() => setPreviewUrl(null)}
              >
                <X size={20} />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
            {/* Standard error handling for images vs videos */}
            <video
              src={previewUrl}
              controls
              autoPlay
              className="max-w-full max-h-[75vh] rounded-lg shadow-2xl"
              onError={(e) => {
                // If it's an image, the video player error triggers and we replace it with img
                const parent = e.currentTarget.parentElement;
                if (parent) {
                  parent.innerHTML = `<img src="${previewUrl}" alt="Preview" class="max-w-full max-h-[75vh] object-contain rounded-lg shadow-2xl" />`;
                }
              }}
            />
          </div>
          <div className="text-center text-white/50 text-xs py-2">
            Click outside to dismiss
          </div>
        </div>
      )}
    </div>
  );
}
