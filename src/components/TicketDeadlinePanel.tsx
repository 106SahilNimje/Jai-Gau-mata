"use client";

import { useState } from "react";
import { AlertTriangle, Calendar, Clock, History } from "lucide-react";
import {
  deadlineStatus,
  formatDeadline,
  fromDatetimeLocalValue,
  needsMissReason,
  toDatetimeLocalValue,
} from "@/lib/ticket-deadline";

interface Contact {
  id: string;
  name: string;
}

interface DeadlineHistoryItem {
  id: string;
  deadline: string;
  missedReason: string | null;
  createdAt: string;
  assignee: { id: string; name: string };
}

export interface TicketDeadlineTicket {
  id: string;
  assignedTo: { id: string; name: string } | null;
  deadline: string | null;
  deadlineHistory: DeadlineHistoryItem[];
}

interface TicketDeadlinePanelProps {
  ticket: TicketDeadlineTicket;
  currentUserId: string;
  canManage: boolean;
  contacts: Contact[];
  onUpdated: () => void;
}

export function TicketDeadlinePanel({
  ticket,
  currentUserId,
  canManage,
  contacts,
  onUpdated,
}: TicketDeadlinePanelProps) {
  const [deadlineInput, setDeadlineInput] = useState(toDatetimeLocalValue(ticket.deadline));
  const [missReason, setMissReason] = useState("");
  const [submittingMiss, setSubmittingMiss] = useState(false);
  const [reassignTo, setReassignTo] = useState("");
  const [reassignDeadline, setReassignDeadline] = useState("");
  const [reassignMissReason, setReassignMissReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [showReassign, setShowReassign] = useState(false);

  const isAssignee = ticket.assignedTo?.id === currentUserId;
  const status = deadlineStatus(ticket.deadline);
  const mustExplainMiss = needsMissReason(
    {
      assignedToId: ticket.assignedTo?.id ?? null,
      deadline: ticket.deadline,
    },
    ticket.deadlineHistory
  );
  const canEditDeadline = canManage && !!ticket.assignedTo;

  async function saveDeadline() {
    setSaving(true);
    const iso = fromDatetimeLocalValue(deadlineInput);
    await fetch(`/api/tickets/${ticket.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deadline: iso }),
    });
    setSaving(false);
    onUpdated();
  }

  async function submitMissReason(e: React.FormEvent) {
    e.preventDefault();
    if (!missReason.trim()) return;
    setSubmittingMiss(true);
    const res = await fetch(`/api/tickets/${ticket.id}/deadline-miss`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: missReason.trim() }),
    });
    setSubmittingMiss(false);
    if (res.ok) {
      setMissReason("");
      onUpdated();
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Could not save reason");
    }
  }

  async function handleReassign(e: React.FormEvent) {
    e.preventDefault();
    if (!reassignTo) return;
    const deadlineIso = fromDatetimeLocalValue(reassignDeadline);
    if (!deadlineIso) {
      alert("Set a deadline for the new assignee.");
      return;
    }
    if (mustExplainMiss && !reassignMissReason.trim()) {
      alert("Please explain why the current deadline was missed before reassigning.");
      return;
    }

    setSaving(true);
    const body: Record<string, string | null> = {
      assignedToId: reassignTo,
      deadline: deadlineIso,
    };
    if (mustExplainMiss) body.missedReason = reassignMissReason.trim();

    const res = await fetch(`/api/tickets/${ticket.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);

    if (res.ok) {
      setShowReassign(false);
      setReassignTo("");
      setReassignDeadline("");
      setReassignMissReason("");
      onUpdated();
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Reassign failed");
    }
  }

  return (
    <div className="border-t border-slate-100 pt-4">
      <div className="flex items-center gap-2 mb-3">
        <Calendar size={16} className="text-slate-500" />
        <h3 className="font-semibold text-sm text-slate-900">Deadline & assignment</h3>
      </div>

      <p className="text-sm text-slate-600 mb-2">
        Assigned to:{" "}
        <span className="font-medium text-slate-800">
          {ticket.assignedTo?.name ?? "Unassigned"}
        </span>
      </p>

      {ticket.deadline ? (
        <DeadlineBadge status={status} deadline={ticket.deadline} />
      ) : (
        <p className="text-sm text-slate-400 mb-3">No deadline set</p>
      )}

      {canEditDeadline && (
        <div className="flex flex-wrap gap-2 mb-3">
          <input
            type="datetime-local"
            value={deadlineInput}
            onChange={(e) => setDeadlineInput(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void saveDeadline()}
            className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm disabled:opacity-50"
          >
            {saving ? "Saving..." : "Update deadline"}
          </button>
        </div>
      )}

      {isAssignee && mustExplainMiss && (
        <form
          onSubmit={submitMissReason}
          className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2"
        >
          <p className="text-sm font-medium text-amber-900">
            You missed this deadline. Please explain why:
          </p>
          <textarea
            value={missReason}
            onChange={(e) => setMissReason(e.target.value)}
            placeholder="Reason for missing the deadline..."
            className="w-full px-3 py-2 border border-amber-200 rounded-lg text-sm h-20 resize-none"
            required
          />
          <button
            type="submit"
            disabled={submittingMiss || !missReason.trim()}
            className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-sm disabled:opacity-50"
          >
            {submittingMiss ? "Saving..." : "Submit reason"}
          </button>
        </form>
      )}

      {canManage && !ticket.assignedTo && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reassignTo) return;
            const deadlineIso = fromDatetimeLocalValue(reassignDeadline);
            if (!deadlineIso) {
              alert("Set a deadline when assigning this ticket.");
              return;
            }
            setSaving(true);
            const res = await fetch(`/api/tickets/${ticket.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ assignedToId: reassignTo, deadline: deadlineIso }),
            });
            setSaving(false);
            if (res.ok) {
              setReassignTo("");
              setReassignDeadline("");
              onUpdated();
            } else {
              const data = await res.json().catch(() => ({}));
              alert(data.error || "Assign failed");
            }
          }}
          className="mb-4 p-3 border border-slate-200 rounded-lg space-y-2"
        >
          <p className="text-sm font-medium text-slate-800">Assign ticket</p>
          <select
            value={reassignTo}
            onChange={(e) => setReassignTo(e.target.value)}
            className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
            required
          >
            <option value="">Select assignee</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            value={reassignDeadline}
            onChange={(e) => setReassignDeadline(e.target.value)}
            className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
            required
          />
          <button
            type="submit"
            disabled={saving}
            className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm disabled:opacity-50"
          >
            {saving ? "Assigning..." : "Assign with deadline"}
          </button>
        </form>
      )}

      {canManage && ticket.assignedTo && (
        <div className="mb-4">
          {!showReassign ? (
            <button
              type="button"
              onClick={() => setShowReassign(true)}
              className="text-sm text-indigo-600 hover:underline"
            >
              Reassign to someone else
            </button>
          ) : (
            <form onSubmit={handleReassign} className="p-3 border border-slate-200 rounded-lg space-y-2">
              <p className="text-sm font-medium text-slate-800">Reassign ticket</p>
              {mustExplainMiss && (
                <textarea
                  value={reassignMissReason}
                  onChange={(e) => setReassignMissReason(e.target.value)}
                  placeholder="Reason current assignee missed the deadline..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm h-16 resize-none"
                  required
                />
              )}
              <select
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
                required
              >
                <option value="">Select new assignee</option>
                {contacts
                  .filter((c) => c.id !== ticket.assignedTo?.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
              <input
                type="datetime-local"
                value={reassignDeadline}
                onChange={(e) => setReassignDeadline(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
                required
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm disabled:opacity-50"
                >
                  {saving ? "Reassigning..." : "Reassign with new deadline"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowReassign(false)}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {ticket.deadlineHistory.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <DeadlineHistoryHeader />
          <div className="space-y-2 max-h-32 overflow-y-auto">
            {ticket.deadlineHistory.map((h) => (
              <div key={h.id} className="text-xs text-slate-600 border-l-2 border-slate-200 pl-3 py-1">
                <p className="font-medium text-slate-700">{h.assignee.name}</p>
                <p>Due {formatDeadline(h.deadline)}</p>
                {h.missedReason ? (
                  <p className="text-amber-700 mt-0.5">Miss reason: {h.missedReason}</p>
                ) : (
                  <p className="text-slate-400 mt-0.5">Reassigned / completed</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function DeadlineBadge({
  status,
  deadline,
}: {
  status: "none" | "upcoming" | "overdue";
  deadline: string;
}) {
  return (
    <div
      className={`flex items-center gap-2 text-sm px-3 py-2 rounded-lg mb-3 ${
        status === "overdue"
          ? "bg-red-50 text-red-800 border border-red-100"
          : "bg-emerald-50 text-emerald-800 border border-emerald-100"
      }`}
    >
      {status === "overdue" ? <AlertTriangle size={16} /> : <Clock size={16} />}
      <span>
        {status === "overdue" ? "Overdue: " : "Due: "}
        {formatDeadline(deadline)}
      </span>
    </div>
  );
}

function DeadlineHistoryHeader() {
  return (
    <div className="flex items-center gap-2 mb-2">
      <History size={14} className="text-slate-400" />
      <p className="text-xs font-semibold text-slate-500 uppercase">Deadline history</p>
    </div>
  );
}
