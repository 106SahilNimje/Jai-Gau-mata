import { Prisma } from "@prisma/client";

export interface SearchPermissions {
  conversationsFilter: Prisma.ConversationWhereInput;
  messagesFilter: Prisma.MessageWhereInput;
  filesFilter: Prisma.UploadedFileWhereInput;
  ticketsFilter: Prisma.TicketWhereInput;
  ticketCommentsFilter: Prisma.TicketCommentWhereInput;
  usersFilter: Prisma.UserWhereInput;
}

/**
 * Returns Prisma filter clauses that restrict search results based on the user's role.
 * Ensures strict security boundaries and prevents data leakage.
 */
export function getSearchPermissions(userId: string, role: string): SearchPermissions {
  switch (role) {
    case "SUPER_ADMIN":
      return {
        conversationsFilter: {},
        messagesFilter: {},
        filesFilter: {},
        ticketsFilter: {},
        ticketCommentsFilter: {},
        usersFilter: {},
      };

    case "ADMIN":
      // View all company-related data: view all group conversations, plus direct chats they participate in
      const adminConvFilter: Prisma.ConversationWhereInput = {
        OR: [
          { type: "GROUP" },
          { members: { some: { userId } } }
        ]
      };
      return {
        conversationsFilter: adminConvFilter,
        messagesFilter: {
          conversation: adminConvFilter
        },
        filesFilter: {
          OR: [
            { message: { conversation: adminConvFilter } },
            { ticketId: { not: null } },
            { commentId: { not: null } },
            { meetingId: { not: null } },
            { uploadedById: userId }
          ]
        },
        ticketsFilter: {}, // Admins can view all ticket communications
        ticketCommentsFilter: {},
        usersFilter: {}, // Admins can view all users
      };

    case "MANAGER":
      // Search messages of assigned teams (group chats they are in) and team conversations (direct/group they are in)
      const managerConvFilter: Prisma.ConversationWhereInput = {
        members: { some: { userId } }
      };
      // Search assigned tickets (tickets they created or are assigned to)
      const managerTicketFilter: Prisma.TicketWhereInput = {
        OR: [
          { createdById: userId },
          { assignedToId: userId }
        ]
      };
      return {
        conversationsFilter: managerConvFilter,
        messagesFilter: {
          conversation: managerConvFilter
        },
        filesFilter: {
          OR: [
            { message: { conversation: managerConvFilter } },
            { ticket: managerTicketFilter },
            { comment: { ticket: managerTicketFilter } },
            { uploadedById: userId }
          ]
        },
        ticketsFilter: managerTicketFilter,
        ticketCommentsFilter: {
          ticket: managerTicketFilter
        },
        usersFilter: {}, // Managers can see all directory names
      };

    case "DEVELOPER":
      // Search only conversations where they are participants
      const devConvFilter: Prisma.ConversationWhereInput = {
        members: { some: { userId } }
      };
      // Search assigned ticket discussions
      const devTicketFilter: Prisma.TicketWhereInput = {
        OR: [
          { createdById: userId },
          { assignedToId: userId }
        ]
      };
      return {
        conversationsFilter: devConvFilter,
        messagesFilter: {
          conversation: devConvFilter
        },
        filesFilter: {
          OR: [
            { message: { conversation: devConvFilter } },
            { ticket: devTicketFilter },
            { comment: { ticket: devTicketFilter } },
            { uploadedById: userId }
          ]
        },
        ticketsFilter: devTicketFilter,
        ticketCommentsFilter: {
          ticket: devTicketFilter
        },
        usersFilter: {}, // Developers can view user names
      };

    case "SUPPORT_EXECUTIVE":
      // Search client conversations assigned to them (conversations they participate in that include at least one client)
      const supportConvFilter: Prisma.ConversationWhereInput = {
        AND: [
          { members: { some: { userId } } },
          { members: { some: { user: { role: "CLIENT" } } } }
        ]
      };
      return {
        conversationsFilter: supportConvFilter,
        messagesFilter: {
          conversation: supportConvFilter
        },
        filesFilter: {
          OR: [
            { message: { conversation: supportConvFilter } },
            { ticketId: { not: null } },
            { commentId: { not: null } }
          ]
        },
        ticketsFilter: {}, // Can search ticket-related communications across all tickets
        ticketCommentsFilter: {},
        usersFilter: {}, // Can see directory
      };

    case "CLIENT":
      // Search only their own chats (where they are participants)
      const clientConvFilter: Prisma.ConversationWhereInput = {
        members: { some: { userId } }
      };
      // Search only their own tickets (created by them or assigned to them)
      const clientTicketFilter: Prisma.TicketWhereInput = {
        OR: [
          { createdById: userId },
          { assignedToId: userId }
        ]
      };
      // Limit user search: only see users with whom they share a conversation
      const clientUserFilter: Prisma.UserWhereInput = {
        conversationMembers: {
          some: {
            conversation: {
              members: { some: { userId } }
            }
          }
        }
      };
      return {
        conversationsFilter: clientConvFilter,
        messagesFilter: {
          conversation: clientConvFilter
        },
        filesFilter: {
          OR: [
            { message: { conversation: clientConvFilter } },
            { ticket: clientTicketFilter },
            { comment: { ticket: clientTicketFilter } }
          ]
        },
        ticketsFilter: clientTicketFilter,
        ticketCommentsFilter: {
          ticket: clientTicketFilter
        },
        usersFilter: clientUserFilter,
      };

    default: // Restrictive fallback (e.g. legacy teammate role, or unmapped role)
      const fallbackConvFilter: Prisma.ConversationWhereInput = {
        members: { some: { userId } }
      };
      return {
        conversationsFilter: fallbackConvFilter,
        messagesFilter: {
          conversation: fallbackConvFilter
        },
        filesFilter: {
          OR: [
            { message: { conversation: fallbackConvFilter } },
            { uploadedById: userId }
          ]
        },
        ticketsFilter: {
          OR: [{ createdById: userId }, { assignedToId: userId }]
        },
        ticketCommentsFilter: {
          ticket: { OR: [{ createdById: userId }, { assignedToId: userId }] }
        },
        usersFilter: {},
      };
  }
}
