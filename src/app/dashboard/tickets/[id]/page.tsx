"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  statusColors,
  priorityColors,
  ticketStatusLabels,
  ticketPriorityLabels,
} from "@/lib/utils";
import { TicketDeadlinePanel } from "@/components/TicketDeadlinePanel";
import { canUpdateTicket } from "@/lib/ticket-permissions";

interface Comment {
  id: string;
  content: string;
  createdAt: string;
  author: { name: string; role: string };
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
}

export default function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comment, setComment] = useState("");
  const [user, setUser] = useState<{ id: string; role: string } | null>(null);
  const [contacts, setContacts] = useState<{ id: string; name: string }[]>([]);

  function loadTicket() {
    fetch(`/api/tickets/${id}`)
      .then((r) => r.json())
      .then(setTicket);
  }

  useEffect(() => {
    loadTicket();
    fetch("/api/auth/me").then((r) => r.json()).then((d) => setUser(d.user));
    fetch("/api/contacts").then((r) => r.json()).then(setContacts);
  }, [id]);

  async function updateField(field: string, value: string) {
    await fetch(`/api/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: value || null }),
    });
    loadTicket();
  }

  async function addComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    await fetch(`/api/tickets/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: comment }),
    });
    setComment("");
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
        <h1 className="text-xl font-bold text-slate-900 mb-2">{ticket.title}</h1>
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
              </div>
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
          <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700">
            Post
          </button>
        </form>
      </div>
    </div>
  );
}
