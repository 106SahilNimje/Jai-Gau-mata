"use client";

import { useCallback, useEffect, useState } from "react";
import { Columns3, GripVertical, Plus, Trash2 } from "lucide-react";
import { TicketBoardModal } from "@/components/TicketBoardModal";
import { priorityColors, ticketPriorityLabels } from "@/lib/utils";
import { deadlineStatus, formatDeadline } from "@/lib/ticket-deadline";
import { canMoveTicket } from "@/lib/ticket-permissions";

interface Ticket {
  id: string;
  title: string;
  description: string;
  priority: string;
  position: number;
  createdById: string;
  assignedToId: string | null;
  deadline: string | null;
  createdBy: { id: string; name: string };
  assignedTo: { id: string; name: string } | null;
}

interface Bucket {
  id: string;
  name: string;
  color: string;
  order: number;
  isDone: boolean;
  tickets: Ticket[];
}

export default function BoardPage() {
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [userRole, setUserRole] = useState<string>("");
  const [userId, setUserId] = useState<string>("");
  const [newBucketName, setNewBucketName] = useState("");
  const [showAddBucket, setShowAddBucket] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverBucketId, setDragOverBucketId] = useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const loadBoard = useCallback(() => {
    fetch("/api/buckets")
      .then((r) => r.json())
      .then(setBuckets);
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        setUserRole(d.user?.role ?? "");
        setUserId(d.user?.id ?? "");
      });
    loadBoard();
  }, [loadBoard]);

  const canManageBuckets = userRole === "ADMIN" || userRole === "TEAMMATE";

  async function createBucket(e: React.FormEvent) {
    e.preventDefault();
    if (!newBucketName.trim()) return;
    await fetch("/api/buckets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newBucketName.trim() }),
    });
    setNewBucketName("");
    setShowAddBucket(false);
    loadBoard();
  }

  async function deleteBucket(id: string) {
    if (!confirm("Delete this bucket? Tickets will move to the first column.")) return;
    await fetch(`/api/buckets/${id}`, { method: "DELETE" });
    loadBoard();
  }

  async function moveTicket(ticketId: string, bucketId: string, position: number) {
    const res = await fetch(`/api/tickets/${ticketId}/move`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucketId, position }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "You cannot move this ticket");
      return;
    }
    loadBoard();
  }

  function userCanMoveTicket(ticket: Ticket) {
    if (!userId) return false;
    return canMoveTicket(
      { id: userId, role: userRole },
      { createdById: ticket.createdById, assignedToId: ticket.assignedToId }
    );
  }

  function handleDragStart(e: React.DragEvent, ticketId: string) {
    e.dataTransfer.setData("ticketId", ticketId);
    e.dataTransfer.effectAllowed = "move";
    setDraggingId(ticketId);
  }

  function handleDragEnd() {
    setDraggingId(null);
    setDragOverBucketId(null);
  }

  function handleDragOver(e: React.DragEvent, bucketId: string) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverBucketId(bucketId);
  }

  function handleDrop(e: React.DragEvent, bucket: Bucket) {
    e.preventDefault();
    const ticketId = e.dataTransfer.getData("ticketId");
    if (!ticketId) return;

    const ticket = buckets.flatMap((b) => b.tickets).find((t) => t.id === ticketId);
    if (ticket && !userCanMoveTicket(ticket)) return;

    const position = bucket.tickets.length;
    moveTicket(ticketId, bucket.id, position);
    setDragOverBucketId(null);
    setDraggingId(null);
  }

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-6 shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Columns3 size={24} />
            Ticket Board
          </h1>
          <p className="text-slate-500 mt-1">
            Drag tickets between columns · Drop in Completed when done
          </p>
        </div>
        {canManageBuckets && (
          <button
            onClick={() => setShowAddBucket(!showAddBucket)}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm hover:bg-indigo-700"
          >
            <Plus size={16} />
            Add Bucket
          </button>
        )}
      </div>

      {showAddBucket && canManageBuckets && (
        <form
          onSubmit={createBucket}
          className="mb-4 flex gap-2 bg-white p-4 rounded-xl border border-slate-200 shrink-0"
        >
          <input
            value={newBucketName}
            onChange={(e) => setNewBucketName(e.target.value)}
            placeholder="Bucket name (e.g. QA, Blocked)"
            className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm"
            required
          />
          <button
            type="submit"
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm"
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setShowAddBucket(false)}
            className="px-4 py-2 border border-slate-200 rounded-lg text-sm"
          >
            Cancel
          </button>
        </form>
      )}

      <div className="flex-1 overflow-x-auto overflow-y-hidden pb-4">
        <div className="flex gap-4 h-full min-w-max">
          {buckets.map((bucket) => (
            <div
              key={bucket.id}
              className={`w-72 shrink-0 flex flex-col rounded-xl border-2 transition-colors ${
                dragOverBucketId === bucket.id
                  ? "border-indigo-400 bg-indigo-50/50"
                  : "border-slate-200 bg-slate-100/80"
              }`}
              onDragOver={(e) => handleDragOver(e, bucket.id)}
              onDragLeave={() => setDragOverBucketId(null)}
              onDrop={(e) => handleDrop(e, bucket)}
            >
              <div
                className="px-3 py-3 border-b border-slate-200/80 flex items-center justify-between rounded-t-xl"
                style={{ borderTopColor: bucket.color, borderTopWidth: 3 }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: bucket.color }}
                  />
                  <h2 className="font-semibold text-sm text-slate-800 truncate">
                    {bucket.name}
                  </h2>
                  <span className="text-xs text-slate-500 bg-white/80 px-1.5 py-0.5 rounded">
                    {bucket.tickets.length}
                  </span>
                </div>
                {canManageBuckets && !bucket.isDone && buckets.length > 1 && (
                  <button
                    onClick={() => deleteBucket(bucket.id)}
                    className="p-1 text-slate-400 hover:text-red-500 rounded"
                    title="Delete bucket"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-2 min-h-[120px]">
                {bucket.tickets.map((ticket) => {
                  const movable = userCanMoveTicket(ticket);
                  return (
                  <div
                    key={ticket.id}
                    draggable={movable}
                    onDragStart={(e) => {
                      if (!movable) {
                        e.preventDefault();
                        return;
                      }
                      handleDragStart(e, ticket.id);
                    }}
                    onDragEnd={handleDragEnd}
                    className={`bg-white rounded-lg border border-slate-200 p-3 shadow-sm transition-shadow ${
                      movable
                        ? "cursor-grab active:cursor-grabbing hover:shadow-md"
                        : "cursor-default opacity-90"
                    } ${draggingId === ticket.id ? "opacity-50 ring-2 ring-indigo-300" : ""}`}
                  >
                    <div className="flex items-start gap-2">
                      {movable ? (
                      <GripVertical
                        size={14}
                        className="text-slate-300 shrink-0 mt-0.5"
                        aria-hidden
                      />
                      ) : (
                        <span className="w-3.5 shrink-0" aria-hidden />
                      )}
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setSelectedTicketId(ticket.id)}
                          className="font-medium text-sm text-slate-900 hover:text-indigo-600 line-clamp-2 text-left w-full"
                        >
                          {ticket.title}
                        </button>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                          {ticket.description}
                        </p>
                        <div className="flex items-center justify-between mt-2 gap-1">
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded ${
                              priorityColors[ticket.priority]
                            }`}
                          >
                            {ticketPriorityLabels[ticket.priority]}
                          </span>
                          <span className="text-[10px] text-slate-400 truncate">
                            {ticket.assignedTo?.name ?? ticket.createdBy.name}
                          </span>
                        </div>
                        {ticket.deadline && (
                          <p
                            className={`text-[10px] mt-1 ${
                              deadlineStatus(ticket.deadline) === "overdue"
                                ? "text-red-600 font-medium"
                                : "text-slate-500"
                            }`}
                          >
                            Due {formatDeadline(ticket.deadline)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
                })}
                {bucket.tickets.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-6 px-2">
                    {bucket.isDone
                      ? "Drop tickets here when completed"
                      : "Drop tickets here"}
                  </p>
                )}
              </div>
            </div>
          ))}

          {buckets.length === 0 && (
            <div className="flex items-center justify-center w-full text-slate-400">
              <p>Loading board… Run npm run db:setup if buckets are missing.</p>
            </div>
          )}
        </div>
      </div>

      {selectedTicketId && (
        <TicketBoardModal
          ticketId={selectedTicketId}
          onClose={() => setSelectedTicketId(null)}
          onUpdated={loadBoard}
        />
      )}
    </div>
  );
}
