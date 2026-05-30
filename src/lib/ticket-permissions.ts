export interface TicketAccessUser {
  id: string;
  role: string;
}

export interface TicketAccessFields {
  createdById: string;
  assignedToId: string | null;
}

/** Admin, teammates, ticket creator, or assignee may move tickets between buckets. */
export function canMoveTicket(
  user: TicketAccessUser,
  ticket: TicketAccessFields
): boolean {
  if (user.role === "ADMIN" || user.role === "TEAMMATE") return true;
  if (ticket.createdById === user.id) return true;
  if (ticket.assignedToId === user.id) return true;
  return false;
}

/** May open ticket details (board modal, ticket page). */
export function canViewTicket(user: TicketAccessUser, ticket: TicketAccessFields): boolean {
  if (user.role === "ADMIN" || user.role === "TEAMMATE") return true;
  if (ticket.createdById === user.id) return true;
  if (ticket.assignedToId === user.id) return true;
  return false;
}

/** May update ticket fields (status, assignee, deadline, etc.). */
export function canUpdateTicket(user: TicketAccessUser, ticket: TicketAccessFields): boolean {
  if (user.role === "ADMIN" || user.role === "TEAMMATE") return true;
  if (ticket.createdById === user.id) return true;
  if (ticket.assignedToId === user.id) return true;
  return false;
}

/** Tickets visible on the board for this user. */
export function boardTicketsWhere(user: TicketAccessUser) {
  if (user.role === "ADMIN" || user.role === "TEAMMATE") {
    return undefined;
  }
  return {
    OR: [{ createdById: user.id }, { assignedToId: user.id }],
  };
}
