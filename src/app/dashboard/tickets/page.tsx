"use client";

import { useEffect, useState, Suspense, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plus, Paperclip, X } from "lucide-react";
import {
  statusColors,
  priorityColors,
  ticketStatusLabels,
  ticketPriorityLabels,
} from "@/lib/utils";
import { getFileSizeString } from "@/lib/file-validation";
import { deadlineStatus, formatDeadline, fromDatetimeLocalValue } from "@/lib/ticket-deadline";

interface Ticket {
  id: string;
  title: string;
  status: string;
  priority: string;
  deadline: string | null;
  createdAt: string;
  createdBy: { name: string; role: string };
  assignedTo: { name: string } | null;
  _count: { comments: number };
}

function TicketsContent() {
  const searchParams = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [showForm, setShowForm] = useState(searchParams.get("new") === "1");
  const [contacts, setContacts] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState({
    title: "",
    description: "",
    priority: "MEDIUM",
    assignedToId: "",
    deadline: "",
  });
  const [loading, setLoading] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<{ id: string; name: string; url: string; size: number; type: string }[]>([]);
  const [uploadQueue, setUploadQueue] = useState<{ id: string; name: string; progress: number }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function loadTickets() {
    fetch("/api/tickets")
      .then((r) => r.json())
      .then(setTickets);
  }

  useEffect(() => {
    loadTickets();
    fetch("/api/contacts")
      .then((r) => r.json())
      .then(setContacts);
  }, []);

  async function uploadFiles(files: FileList) {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const queueId = crypto.randomUUID();
      setUploadQueue((prev) => [...prev, { id: queueId, name: file.name, progress: 0 }]);

      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append("file", file);

      const p = new Promise<{ id: string; fileUrl: string; fileName: string; size: number; fileType: string }>((resolve, reject) => {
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
        setAttachedFiles((prev) => [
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
        setUploadQueue((prev) => prev.filter((item) => item.id !== queueId));
      }
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) {
      await uploadFiles(e.target.files);
    }
    e.target.value = "";
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    await fetch("/api/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        assignedToId: form.assignedToId || undefined,
        deadline: form.deadline ? fromDatetimeLocalValue(form.deadline) : undefined,
        fileIds: attachedFiles.map((f) => f.id),
      }),
    });
    setForm({ title: "", description: "", priority: "MEDIUM", assignedToId: "", deadline: "" });
    setAttachedFiles([]);
    setShowForm(false);
    setLoading(false);
    loadTickets();
  }

  return (
    <div className="p-8">
      <TicketsHeader showForm={showForm} setShowForm={setShowForm} />

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-6 mb-6 space-y-4">
          <input
            placeholder="Ticket title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            required
          />
          <textarea
            placeholder="Describe the issue or request..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg h-24 resize-none"
            required
          />
          
          {/* File Attachments Area */}
          <div className="space-y-3">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              multiple
              className="hidden"
            />
            
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadQueue.length > 0}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Paperclip size={14} /> Attach Files
            </button>

            {/* Uploading Progress */}
            {uploadQueue.length > 0 && (
              <div className="space-y-1">
                {uploadQueue.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 text-xs text-slate-500">
                    <span className="truncate max-w-[200px]">Uploading {item.name}...</span>
                    <div className="w-32 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                      <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${item.progress}%` }} />
                    </div>
                    <span>{item.progress}%</span>
                  </div>
                ))}
              </div>
            )}

            {/* Attached Files List */}
            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachedFiles.map((file) => (
                  <div key={file.id} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg py-1 px-2.5 text-xs text-slate-700 font-medium">
                    <span>📎</span>
                    <span className="truncate max-w-[150px]">{file.name}</span>
                    <span className="text-slate-400">({getFileSizeString(file.size)})</span>
                    <button
                      type="button"
                      onClick={() => setAttachedFiles((prev) => prev.filter((f) => f.id !== file.id))}
                      className="p-0.5 hover:bg-slate-200 rounded text-slate-400 hover:text-red-500"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <TicketFormRow form={form} setForm={setForm} contacts={contacts} />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? "Creating..." : "Create Ticket"}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 border border-slate-200 rounded-lg text-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Title</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Status</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Priority</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Created By</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Assigned To</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Deadline</th>
              <th className="text-left px-4 py-3 font-medium text-slate-600">Comments</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((ticket) => (
              <tr key={ticket.id} className="border-b border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link href={`/dashboard/tickets/${ticket.id}`} className="font-medium text-indigo-600 hover:underline">
                    {ticket.title}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs ${statusColors[ticket.status]}`}>
                    {ticketStatusLabels[ticket.status]}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs ${priorityColors[ticket.priority]}`}>
                    {ticketPriorityLabels[ticket.priority]}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-500">{ticket.createdBy.name}</td>
                <td className="px-4 py-3 text-slate-500">{ticket.assignedTo?.name || "—"}</td>
                <td className="px-4 py-3 text-slate-500">
                  {ticket.deadline ? (
                    <span
                      className={
                        deadlineStatus(ticket.deadline) === "overdue"
                          ? "text-red-600 font-medium"
                          : ""
                      }
                    >
                      {formatDeadline(ticket.deadline)}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3 text-slate-500">{ticket._count.comments}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {tickets.length === 0 && (
          <p className="p-8 text-center text-slate-400">No tickets yet. Create one to get started.</p>
        )}
      </div>
    </div>
  );
}

function TicketsHeader({
  showForm,
  setShowForm,
}: {
  showForm: boolean;
  setShowForm: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between mb-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Tickets</h1>
        <p className="text-slate-500 mt-1">Track and manage support requests</p>
      </div>
      <button
        onClick={() => setShowForm(!showForm)}
        className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 text-sm"
      >
        <Plus size={16} />
        New Ticket
      </button>
    </div>
  );
}

function TicketFormRow({
  form,
  setForm,
  contacts,
}: {
  form: { priority: string; assignedToId: string; deadline: string };
  setForm: (f: typeof form & { title: string; description: string }) => void;
  contacts: { id: string; name: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-4">
      <select
        value={form.priority}
        onChange={(e) => setForm({ ...form, priority: e.target.value } as never)}
        className="px-3 py-2 border border-slate-200 rounded-lg"
      >
        <option value="LOW">Low</option>
        <option value="MEDIUM">Medium</option>
        <option value="HIGH">High</option>
        <option value="URGENT">Urgent</option>
      </select>
      <select
        value={form.assignedToId}
        onChange={(e) => setForm({ ...form, assignedToId: e.target.value } as never)}
        className="flex-1 min-w-[160px] px-3 py-2 border border-slate-200 rounded-lg"
      >
        <option value="">Assign to (optional)</option>
        {contacts.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <input
        type="datetime-local"
        value={form.deadline}
        onChange={(e) => setForm({ ...form, deadline: e.target.value } as never)}
        className="px-3 py-2 border border-slate-200 rounded-lg"
        title="Deadline for assignee"
      />
    </div>
  );
}

export default function TicketsPage() {
  return (
    <Suspense>
      <TicketsContent />
    </Suspense>
  );
}
