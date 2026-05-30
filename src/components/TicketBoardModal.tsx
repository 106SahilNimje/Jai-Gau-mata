"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  statusColors,
  priorityColors,
  ticketStatusLabels,
  ticketPriorityLabels,
} from "@/lib/utils";
import { TicketDeadlinePanel } from "@/components/TicketDeadlinePanel";
import { canUpdateTicket } from "@/lib/ticket-permissions";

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
  }[];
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

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    await fetch(`/api/tickets/${ticketId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: comment }),
    });
    setComment("");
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
                  <p className="text-xs font-medium">{c.author.name}</p>
                  <p className="text-sm text-slate-600">{c.content}</p>
                </div>
              ))}
            </div>
            <form onSubmit={addComment} className="flex gap-2">
              <input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm"
              >
                Post
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
