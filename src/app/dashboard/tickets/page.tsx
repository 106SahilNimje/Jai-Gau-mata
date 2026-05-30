"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import {
  statusColors,
  priorityColors,
  ticketStatusLabels,
  ticketPriorityLabels,
} from "@/lib/utils";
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
      }),
    });
    setForm({ title: "", description: "", priority: "MEDIUM", assignedToId: "", deadline: "" });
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
