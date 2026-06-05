import { getSearchPermissions } from "./search-permissions";

function runTests() {
  console.log("==================================================");
  console.log("RUNNING ADVANCED SEARCH RBAC PERMISSIONS TESTS...");
  console.log("==================================================");

  let successCount = 0;
  let failCount = 0;

  function assert(condition: boolean, message: string) {
    if (condition) {
      console.log(`[PASS] ${message}`);
      successCount++;
    } else {
      console.error(`[FAIL] ${message}`);
      failCount++;
    }
  }

  const mockUserId = "user-123";

  // Test Case 1: Super Admin permissions
  const superAdmin = getSearchPermissions(mockUserId, "SUPER_ADMIN");
  assert(
    Object.keys(superAdmin.conversationsFilter).length === 0,
    "Super Admin should have unrestricted access to all conversations (empty filter)."
  );
  assert(
    Object.keys(superAdmin.ticketsFilter).length === 0,
    "Super Admin should have unrestricted access to all tickets (empty filter)."
  );

  // Test Case 2: Client permissions (Strict Isolation)
  const client = getSearchPermissions(mockUserId, "CLIENT");
  
  // Verify client is isolated to their own conversations
  const clientConvFilter = client.conversationsFilter as any;
  assert(
    clientConvFilter.members?.some?.userId === mockUserId,
    "Client conversation search filter must be restricted only to conversations where the client is a member."
  );

  // Verify client is isolated to their own tickets
  const clientTicketFilter = client.ticketsFilter as any;
  assert(
    clientTicketFilter.OR?.[0]?.createdById === mockUserId &&
    clientTicketFilter.OR?.[1]?.assignedToId === mockUserId,
    "Client ticket search filter must restrict results to tickets created by or assigned to the client."
  );

  // Verify client is isolated to directory members they share a chat with
  const clientUserFilter = client.usersFilter as any;
  assert(
    clientUserFilter.conversationMembers?.some?.conversation?.members?.some?.userId === mockUserId,
    "Client directory search filter must prevent directory indexing of users they do not share a conversation with."
  );

  // Test Case 3: Admin permissions
  const admin = getSearchPermissions(mockUserId, "ADMIN");
  const adminConvFilter = admin.conversationsFilter as any;
  assert(
    adminConvFilter.OR?.[0]?.type === "GROUP" &&
    adminConvFilter.OR?.[1]?.members?.some?.userId === mockUserId,
    "Admin conversation search filter should include all group chats, but restrict direct chats to those they participate in."
  );
  assert(
    Object.keys(admin.ticketsFilter).length === 0,
    "Admin should have access to search all tickets."
  );

  // Test Case 4: Developer permissions
  const developer = getSearchPermissions(mockUserId, "DEVELOPER");
  const devConvFilter = developer.conversationsFilter as any;
  const devTicketFilter = developer.ticketsFilter as any;
  assert(
    devConvFilter.members?.some?.userId === mockUserId,
    "Developer conversation search must be isolated to conversations they participate in."
  );
  assert(
    devTicketFilter.OR?.[0]?.createdById === mockUserId &&
    devTicketFilter.OR?.[1]?.assignedToId === mockUserId,
    "Developer ticket search must be restricted only to assigned/created tickets."
  );

  // Test Case 5: Support Executive permissions
  const support = getSearchPermissions(mockUserId, "SUPPORT_EXECUTIVE");
  const supportConvFilter = support.conversationsFilter as any;
  assert(
    supportConvFilter.AND?.[0]?.members?.some?.userId === mockUserId &&
    supportConvFilter.AND?.[1]?.members?.some?.user?.role === "CLIENT",
    "Support Executive search filter must restrict conversation searches to client conversations assigned to them (contains executive AND a client)."
  );
  assert(
    Object.keys(support.ticketsFilter).length === 0,
    "Support Executive should be allowed to search all tickets."
  );

  console.log("==================================================");
  console.log(`TEST RESULTS: ${successCount} PASSED, ${failCount} FAILED.`);
  console.log("==================================================");

  if (failCount > 0) {
    process.exit(1);
  }
}

runTests();
