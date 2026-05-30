export interface TicketDeadlineFields {
  assignedToId: string | null;
  deadline: string | Date | null;
}

export interface DeadlineHistoryEntry {
  assigneeId?: string;
  assignee?: { id: string };
  deadline: string | Date;
  missedReason?: string | null;
}

function historyAssigneeId(entry: DeadlineHistoryEntry): string | undefined {
  return entry.assigneeId ?? entry.assignee?.id;
}

export function parseDeadline(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isDeadlineOverdue(deadline: string | Date | null | undefined): boolean {
  const date = parseDeadline(deadline);
  if (!date) return false;
  return date.getTime() < Date.now();
}

export function hasRecordedMissReason(
  ticket: TicketDeadlineFields,
  history: DeadlineHistoryEntry[]
): boolean {
  if (!ticket.assignedToId || !ticket.deadline) return true;
  const deadlineMs = parseDeadline(ticket.deadline)?.getTime();
  if (deadlineMs == null) return true;
  return history.some(
    (h) =>
      historyAssigneeId(h) === ticket.assignedToId &&
      parseDeadline(h.deadline)?.getTime() === deadlineMs &&
      !!h.missedReason
  );
}

export function needsMissReason(
  ticket: TicketDeadlineFields,
  history: DeadlineHistoryEntry[]
): boolean {
  if (!ticket.assignedToId || !ticket.deadline) return false;
  if (!isDeadlineOverdue(ticket.deadline)) return false;
  return !hasRecordedMissReason(ticket, history);
}

export function toDatetimeLocalValue(value: string | Date | null | undefined): string {
  const date = parseDeadline(value);
  if (!date) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDatetimeLocalValue(value: string): string | null {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatDeadline(value: string | Date | null | undefined): string {
  const date = parseDeadline(value);
  if (!date) return "—";
  return date.toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function deadlineStatus(
  deadline: string | Date | null | undefined
): "none" | "upcoming" | "overdue" {
  const date = parseDeadline(deadline);
  if (!date) return "none";
  return date.getTime() < Date.now() ? "overdue" : "upcoming";
}
