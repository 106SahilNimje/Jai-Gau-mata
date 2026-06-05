"use client";

import { useEffect, useState } from "react";
import { 
  FileText, 
  Image as ImageIcon, 
  Video as VideoIcon, 
  Music as AudioIcon, 
  Archive as ArchiveIcon, 
  Download, 
  Trash2, 
  Edit3, 
  Search, 
  Filter, 
  X, 
  ExternalLink 
} from "lucide-react";
import { getFileSizeString, getFileCategory } from "@/lib/file-validation";

interface UploadedFile {
  id: string;
  url: string;
  name: string;
  type: string;
  size: number;
  createdAt: string;
  uploadedById: string;
  uploadedBy: { id: string; name: string; role: string };
  message?: { id: string; conversationId: string };
  ticket?: { id: string; title: string };
  comment?: { id: string; ticketId: string; ticket?: { title: string } };
}

export default function FilesManagerPage() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [currentUser, setCurrentUser] = useState<{ id: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);
  
  // Search & Filter
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [ownershipFilter, setOwnershipFilter] = useState("all"); // 'all' | 'mine' | 'shared'
  
  // Rename state
  const [renamingFile, setRenamingFile] = useState<UploadedFile | null>(null);
  const [newName, setNewName] = useState("");
  const [renamingLoading, setRenamingLoading] = useState(false);

  // Lightbox preview state
  const [previewFile, setPreviewFile] = useState<UploadedFile | null>(null);

  function loadFiles() {
    setLoading(true);
    fetch("/api/files")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setFiles(data);
        }
      })
      .catch((err) => console.error("Error loading files", err))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadFiles();
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setCurrentUser(d.user))
      .catch((err) => console.error("Error fetching user", err));
  }, []);

  async function handleDelete(fileId: string) {
    if (!confirm("Are you sure you want to permanently delete this file? This cannot be undone.")) return;
    try {
      const res = await fetch(`/api/files/${fileId}`, { method: "DELETE" });
      if (res.ok) {
        setFiles(files.filter((f) => f.id !== fileId));
      } else {
        const err = await res.json();
        alert(err.error || "Delete failed");
      }
    } catch {
      alert("Network error");
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renamingFile || !newName.trim()) return;
    setRenamingLoading(true);
    try {
      const res = await fetch(`/api/files/${renamingFile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim() }),
      });
      if (res.ok) {
        const updated = await res.json();
        setFiles(files.map((f) => (f.id === renamingFile.id ? { ...f, name: updated.name } : f)));
        setRenamingFile(null);
        setNewName("");
      } else {
        const err = await res.json();
        alert(err.error || "Rename failed");
      }
    } catch {
      alert("Network error");
    } finally {
      setRenamingLoading(false);
    }
  }

  function openRenameModal(file: UploadedFile) {
    setRenamingFile(file);
    // Strip extension for easy renaming
    const dotIndex = file.name.lastIndexOf(".");
    setNewName(dotIndex === -1 ? file.name : file.name.substring(0, dotIndex));
  }

  // Filter Logic
  const filteredFiles = files.filter((file) => {
    const matchesSearch = file.name.toLowerCase().includes(search.toLowerCase()) ||
                          file.uploadedBy.name.toLowerCase().includes(search.toLowerCase());
    
    const cat = getFileCategory(file.type, file.name);
    const matchesCategory = categoryFilter === "all" || cat === categoryFilter;

    let matchesOwnership = true;
    if (currentUser) {
      if (ownershipFilter === "mine") {
        matchesOwnership = file.uploadedById === currentUser.id;
      } else if (ownershipFilter === "shared") {
        matchesOwnership = file.uploadedById !== currentUser.id;
      }
    }

    return matchesSearch && matchesCategory && matchesOwnership;
  });

  function getCategoryIcon(type: string, name: string) {
    const cat = getFileCategory(type, name);
    switch (cat) {
      case "image":
        return <ImageIcon className="text-emerald-500" size={20} />;
      case "video":
        return <VideoIcon className="text-indigo-500" size={20} />;
      case "audio":
        return <AudioIcon className="text-amber-500" size={20} />;
      case "archive":
        return <ArchiveIcon className="text-red-500" size={20} />;
      default:
        return <FileText className="text-slate-500" size={20} />;
    }
  }

  function getSourceLabel(file: UploadedFile) {
    if (file.message) {
      return (
        <a 
          href={`/dashboard/chat?c=${file.message.conversationId}`} 
          className="text-xs text-indigo-600 hover:underline inline-flex items-center gap-0.5"
        >
          Chat <ExternalLink size={10} />
        </a>
      );
    }
    if (file.ticket) {
      return (
        <a 
          href={`/dashboard/tickets/${file.ticket.id}`} 
          className="text-xs text-indigo-600 hover:underline inline-flex items-center gap-0.5 max-w-[120px] truncate"
          title={`Ticket: ${file.ticket.title}`}
        >
          Ticket: {file.ticket.title} <ExternalLink size={10} />
        </a>
      );
    }
    if (file.comment) {
      return (
        <a 
          href={`/dashboard/tickets/${file.comment.ticketId}`} 
          className="text-xs text-indigo-600 hover:underline inline-flex items-center gap-0.5 max-w-[120px] truncate"
          title={`Ticket Comment: ${file.comment.ticket?.title}`}
        >
          Comment: {file.comment.ticket?.title} <ExternalLink size={10} />
        </a>
      );
    }
    return <span className="text-xs text-slate-400">Direct Upload</span>;
  }

  return (
    <div className="p-8 max-w-7xl mx-auto flex-1 flex flex-col min-h-0">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">File Manager</h1>
          <p className="text-slate-500 mt-1">View, search, and manage files shared in chats and tickets</p>
        </div>
      </div>

      {/* Filters bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 mb-6 flex flex-wrap gap-4 items-center">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text"
            placeholder="Search by filename or uploader..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg text-sm bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter size={16} className="text-slate-400" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="all">All File Types</option>
            <option value="image">Images</option>
            <option value="video">Videos</option>
            <option value="audio">Audios</option>
            <option value="document">Documents</option>
            <option value="archive">Archives</option>
          </select>

          <select
            value={ownershipFilter}
            onChange={(e) => setOwnershipFilter(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="all">All Owners</option>
            <option value="mine">Uploaded By Me</option>
            <option value="shared">Shared With Me</option>
          </select>
        </div>
      </div>

      {/* Files Content */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500">
          Loading file listing...
        </div>
      ) : filteredFiles.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center flex flex-col items-center justify-center">
          <FileText size={48} className="text-slate-300 mb-3" />
          <p className="text-slate-500 text-sm font-medium">No files found matching the filters.</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden flex-1 flex flex-col">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="px-6 py-4">Name</th>
                  <th className="px-6 py-4">Size</th>
                  <th className="px-6 py-4">Uploaded By</th>
                  <th className="px-6 py-4">Source</th>
                  <th className="px-6 py-4">Uploaded At</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredFiles.map((file) => {
                  const isOwner = currentUser && file.uploadedById === currentUser.id;
                  const isAdmin = currentUser && currentUser.role === "ADMIN";
                  const canDelete = isOwner || isAdmin;
                  const cat = getFileCategory(file.type, file.name);
                  const isPreviewable = cat === "image" || cat === "video";

                  return (
                    <tr key={file.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 font-medium max-w-xs md:max-w-md">
                        <div className="flex items-center gap-3">
                          <span className="shrink-0">{getCategoryIcon(file.type, file.name)}</span>
                          {isPreviewable ? (
                            <button
                              type="button"
                              onClick={() => setPreviewFile(file)}
                              className="text-left text-indigo-600 hover:underline font-semibold truncate hover:text-indigo-800"
                            >
                              {file.name}
                            </button>
                          ) : (
                            <span className="truncate">{file.name}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-slate-500 whitespace-nowrap">
                        {getFileSizeString(file.size)}
                      </td>
                      <td className="px-6 py-4 text-slate-500 whitespace-nowrap">
                        {file.uploadedBy.name}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {getSourceLabel(file)}
                      </td>
                      <td className="px-6 py-4 text-slate-500 whitespace-nowrap">
                        {new Date(file.createdAt).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <a
                            href={`${file.url}?download=true`}
                            className="p-1.5 hover:bg-slate-100 rounded text-slate-600 hover:text-slate-900"
                            title="Download file"
                          >
                            <Download size={16} />
                          </a>
                          
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => openRenameModal(file)}
                              className="p-1.5 hover:bg-slate-100 rounded text-slate-600 hover:text-slate-900"
                              title="Rename file"
                            >
                              <Edit3 size={16} />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(file.id)}
                              className="p-1.5 hover:bg-red-50 rounded text-red-500 hover:text-red-700"
                              title="Delete file"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renamingFile && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-xl border border-slate-200">
            <h3 className="font-bold text-slate-900 text-lg mb-4">Rename File</h3>
            <form onSubmit={handleRenameSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-500 block mb-1">New Filename</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  required
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenamingFile(null)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={renamingLoading || !newName.trim()}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {renamingLoading ? "Renaming..." : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Media Lightbox Preview */}
      {previewFile && (
        <div
          className="fixed inset-0 z-[70] bg-black/95 flex flex-col justify-between p-4"
          onClick={() => setPreviewFile(null)}
        >
          <div className="flex items-center justify-between text-white z-10 p-2">
            <div>
              <p className="font-bold text-sm truncate max-w-md">{previewFile.name}</p>
              <p className="text-xs text-white/60">
                Uploaded by {previewFile.uploadedBy.name} · {getFileSizeString(previewFile.size)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <a
                href={`${previewFile.url}?download=true`}
                onClick={(e) => e.stopPropagation()}
                className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white"
                title="Download file"
              >
                <Download size={20} />
              </a>
              <button
                type="button"
                className="p-2 bg-white/10 hover:bg-white/20 rounded-full text-white"
                onClick={() => setPreviewFile(null)}
              >
                <X size={20} />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
            {getFileCategory(previewFile.type, previewFile.name) === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewFile.url}
                alt={previewFile.name}
                className="max-w-full max-h-[75vh] object-contain rounded-lg shadow-2xl"
              />
            ) : (
              <video
                src={previewFile.url}
                controls
                autoPlay
                className="max-w-full max-h-[75vh] rounded-lg shadow-2xl"
              />
            )}
          </div>

          <div className="text-center text-white/50 text-xs py-2">
            Click outside to dismiss
          </div>
        </div>
      )}
    </div>
  );
}
