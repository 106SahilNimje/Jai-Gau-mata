"use client";

import { useEffect, useState, useRef } from "react";
import { X, Paperclip, Download, Edit3, Trash2 } from "lucide-react";
import {
  statusColors,
  priorityColors,
  ticketStatusLabels,
  ticketPriorityLabels,
} from "@/lib/utils";
import { TicketDeadlinePanel } from "@/components/TicketDeadlinePanel";
import { canUpdateTicket } from "@/lib/ticket-permissions";
import { getFileSizeString, getFileCategory } from "@/lib/file-validation";

interface TicketDetail {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  createdById: string;
  assignedTo: { id: string; name: string } | null;
  deadline: string | null;
  createdBy: { name: string };
  deadlineHistory: {
    id: string;
    deadline: string;
    missedReason: string | null;
    createdAt: string;
    assignee: { id: string; name: string };
  }[];
  comments: {
    id: string;
    content: string;
    createdAt: string;
    author: { name: string };
    readAt?: string | null;
    readBy?: { name: string } | null;
    files?: { id: string; url: string; name: string; type: string; size: number }[];
  }[];
  files?: { id: string; url: string; name: string; type: string; size: number; uploadedById: string }[];
}

interface Contact {
  id: string;
  name: string;
}

export function TicketBoardModal({
  ticketId,
  onClose,
  onUpdated,
}: {
  ticketId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [comment, setComment] = useState("");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [currentUser, setCurrentUser] = useState<{ id: string; role: string } | null>(null);

  // Comment upload state
  const [commentFiles, setCommentFiles] = useState<{ id: string; name: string; url: string; size: number; type: string }[]>([]);
  const [commentUploadQueue, setCommentUploadQueue] = useState<{ id: string; name: string; progress: number }[]>([]);
  const commentFileInputRef = useRef<HTMLInputElement>(null);

  // Lightbox preview state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  function load() {
    fetch(`/api/tickets/${ticketId}`)
      .then((r) => r.json())
      .then(setTicket);
  }

  useEffect(() => {
    load();
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setCurrentUser(d.user));
    fetch("/api/contacts").then((r) => r.json()).then(setContacts);
  }, [ticketId]);

  async function updateField(field: string, value: string) {
    await fetch(`/api/tickets/${ticketId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: value || null }),
    });
    load();
    onUpdated();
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
      load();
      onUpdated();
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
      load();
      onUpdated();
    } else {
      const err = await res.json();
      alert(err.error || "Rename failed");
    }
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim() && commentFiles.length === 0) return;
    await fetch(`/api/tickets/${ticketId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: comment || "Attached files",
        fileIds: commentFiles.map((f) => f.id),
      }),
    });
    setComment("");
    setCommentFiles([]);
    load();
  }

  if (!ticket || !currentUser) {
    return (
      <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center">
        <div className="bg-white rounded-xl p-8">Loading...</div>
      </div>
    );
  }

  const canManage = canUpdateTicket(currentUser, {
    createdById: ticket.createdById,
    assignedToId: ticket.assignedTo?.id ?? null,
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">{ticket.title}</h2>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <p className="text-slate-600 whitespace-pre-wrap">{ticket.description}</p>
          <div className="flex flex-wrap gap-2">
            <span className={`px-2 py-0.5 rounded text-xs ${statusColors[ticket.status]}`}>
              {ticketStatusLabels[ticket.status]}
            </span>
            <span className={`px-2 py-0.5 rounded text-xs ${priorityColors[ticket.priority]}`}>
              {ticketPriorityLabels[ticket.priority]}
            </span>
          </div>
          <p className="text-sm text-slate-500">Created by {ticket.createdBy.name}</p>

          {/* Ticket Attachments list */}
          {ticket.files && ticket.files.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100">
              <h4 className="font-semibold text-xs text-slate-500 mb-2 uppercase tracking-wider">Attachments ({ticket.files.length})</h4>
              <div className="flex flex-wrap gap-2">
                {ticket.files.map((file) => {
                  const cat = getFileCategory(file.type, file.name);
                  const isOwner = currentUser && file.uploadedById === currentUser.id;
                  const isAdmin = currentUser && currentUser.role === "ADMIN";
                  const isStaff = currentUser && (currentUser.role === "ADMIN" || currentUser.role === "TEAMMATE");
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

          {canManage && (
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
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
            currentUserId={currentUser.id}
            canManage={canManage}
            contacts={contacts}
            onUpdated={() => {
              load();
              onUpdated();
            }}
          />

          <div className="border-t border-slate-100 pt-4">
            <h3 className="font-semibold text-sm mb-3">
              Comments ({ticket.comments.length})
            </h3>
            <div className="space-y-3 mb-4 max-h-48 overflow-y-auto">
              {ticket.comments.map((c) => (
                <div key={c.id} className="border-l-2 border-indigo-200 pl-3">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-xs font-medium">{c.author.name}</p>
                    <span className="text-[10px] text-slate-400">
                      {new Date(c.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {c.readAt && (
                      <span
                        className="text-[10px] text-slate-400 cursor-help"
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
            <form onSubmit={addComment} className="space-y-2">
              {commentUploadQueue.length > 0 && (
                <div className="space-y-1">
                  {commentUploadQueue.map((item) => (
                    <div key={item.id} className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="truncate max-w-[100px]">Uploading {item.name}...</span>
                      <div className="w-16 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${item.progress}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {commentFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {commentFiles.map((file) => (
                    <div key={file.id} className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded py-0.5 px-1.5 text-[10px] font-semibold text-slate-700">
                      <span>📎</span>
                      <span className="truncate max-w-[100px]">{file.name}</span>
                      <button
                        type="button"
                        onClick={() => setCommentFiles((prev) => prev.filter((f) => f.id !== file.id))}
                        className="p-0.5 text-slate-400 hover:text-red-500"
                      >
                        <X size={10} />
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
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm"
                >
                  Post
                </button>
              </div>
            </form>
          </div>
        </div>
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
            <video
              src={previewUrl}
              controls
              autoPlay
              className="max-w-full max-h-[75vh] rounded-lg shadow-2xl"
              onError={(e) => {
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
