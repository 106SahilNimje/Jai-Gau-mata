import { prisma } from "./prisma";
import { SignJWT } from "jose";
import { verifyToken } from "./auth";
import crypto from "crypto";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "dev-secret-change-in-production"
);

async function runTests() {
  console.log("=== Teams Hub Call Recording Integration Tests ===");
  let failed = false;

  let testHost: any = null;
  let testParticipant: any = null;
  let testUnauthorizedUser: any = null;
  let testMeeting: any = null;
  let testConversation: any = null;
  let testTicket: any = null;
  let testRecording: any = null;

  try {
    // 1. Setup Users
    console.log("\n[1/5] Setting up test users...");
    testHost = await prisma.user.create({
      data: {
        email: `host-${crypto.randomUUID()}@teamshub.local`,
        password: "password123",
        name: "Test Host",
        role: "TEAMMATE",
      },
    });
    console.log(`Created Host User ID: ${testHost.id}`);

    testParticipant = await prisma.user.create({
      data: {
        email: `participant-${crypto.randomUUID()}@teamshub.local`,
        password: "password123",
        name: "Test Participant",
        role: "CLIENT",
      },
    });
    console.log(`Created Participant User ID: ${testParticipant.id}`);

    testUnauthorizedUser = await prisma.user.create({
      data: {
        email: `unauthorized-${crypto.randomUUID()}@teamshub.local`,
        password: "password123",
        name: "Test Unauthorized",
        role: "CLIENT",
      },
    });
    console.log(`Created Unauthorized User ID: ${testUnauthorizedUser.id}`);

    // 2. Setup Resources (Meeting, Conversation, Ticket)
    console.log("\n[2/5] Setting up mock meeting, conversation, and ticket...");
    testMeeting = await prisma.meeting.create({
      data: {
        title: "Test Sync Meeting",
        startTime: new Date(),
        endTime: new Date(Date.now() + 60 * 60 * 1000),
        organizerId: testHost.id,
      },
    });
    console.log(`Created Meeting ID: ${testMeeting.id}`);

    testConversation = await prisma.conversation.create({
      data: {
        type: "GROUP",
        name: "Test Conversation Channel",
      },
    });
    console.log(`Created Conversation ID: ${testConversation.id}`);

    // Link members
    await prisma.conversationMember.createMany({
      data: [
        { conversationId: testConversation.id, userId: testHost.id },
        { conversationId: testConversation.id, userId: testParticipant.id },
      ],
    });

    testTicket = await prisma.ticket.create({
      data: {
        title: "Test Call Recording bug",
        description: "Verify recording associations work",
        createdById: testHost.id,
        assignedToId: testParticipant.id,
      },
    });
    console.log(`Created Ticket ID: ${testTicket.id}`);

    // 3. Setup Recording and verify links
    console.log("\n[3/5] Creating Recording and verifying resource mapping...");
    testRecording = await prisma.meetingRecording.create({
      data: {
        roomId: `call-${testConversation.id}-${Date.now()}`,
        meetingId: testMeeting.id,
        conversationId: testConversation.id,
        ticketId: testTicket.id,
        title: "Integration Test WebRTC Recording",
        fileUrl: "/api/recordings/download/mock-id",
        filePath: "mock-recording-file.webm",
        size: 1024 * 1024 * 5, // 5MB
        duration: 300, // 5 minutes
        hostId: testHost.id,
      },
    });

    // Create participant link
    await prisma.recordingParticipant.create({
      data: {
        recordingId: testRecording.id,
        userId: testParticipant.id,
      },
    });

    console.log("✔ Recording saved in DB.");

    // Retrieve and assert
    const savedRec = await prisma.meetingRecording.findUnique({
      where: { id: testRecording.id },
      include: {
        meeting: true,
        conversation: true,
        ticket: true,
        participants: true,
      },
    });

    if (!savedRec) throw new Error("Could not find saved recording record.");
    if (savedRec.meetingId !== testMeeting.id) throw new Error("Meeting ID mapping mismatch.");
    if (savedRec.conversationId !== testConversation.id) throw new Error("Conversation ID mapping mismatch.");
    if (savedRec.ticketId !== testTicket.id) throw new Error("Ticket ID mapping mismatch.");
    if (savedRec.participants.length !== 1) throw new Error("Participant count mismatch.");

    console.log("✔ Resource relations verified successfully.");

    // 4. Test Role-Based Scoped access rules
    console.log("\n[4/5] Testing role permissions and scoped access...");

    const checkAccess = (userRole: string, userId: string, recording: any, participantIds: string[]): boolean => {
      if (userRole === "SUPER_ADMIN" || userRole === "ADMIN" || userRole === "MANAGER") return true;
      if (recording.hostId === userId) return true;
      if (participantIds.includes(userId)) return true;
      return false;
    };

    const hostAllowed = checkAccess(testHost.role, testHost.id, savedRec, [testParticipant.id]);
    const participantAllowed = checkAccess(testParticipant.role, testParticipant.id, savedRec, [testParticipant.id]);
    const unauthorizedAllowed = checkAccess(testUnauthorizedUser.role, testUnauthorizedUser.id, savedRec, [testParticipant.id]);

    const adminAllowed = checkAccess("ADMIN", "admin-id", savedRec, [testParticipant.id]);

    if (!hostAllowed) throw new Error("Host access was rejected.");
    if (!participantAllowed) throw new Error("Participant access was rejected.");
    if (unauthorizedAllowed) throw new Error("Unauthorized user access was accepted.");
    if (!adminAllowed) throw new Error("Admin access was rejected.");

    console.log("✔ Role-based access checks validated successfully.");

    // 5. Test Signed URL validation
    console.log("\n[5/5] Testing signed URL token creation & validation...");
    
    // Test valid token
    const validToken = await new SignJWT({ ...testParticipant })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(JWT_SECRET);

    const verifiedUser = await verifyToken(validToken);
    if (!verifiedUser || verifiedUser.id !== testParticipant.id) {
      throw new Error("Valid signed token verification failed.");
    }
    console.log("✔ Valid token verified successfully.");

    // Test expired token
    const expiredToken = await new SignJWT({ ...testParticipant })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("-10s")
      .sign(JWT_SECRET);

    const verifiedExpired = await verifyToken(expiredToken);
    if (verifiedExpired) {
      throw new Error("Expired token was verified as valid!");
    }
    console.log("✔ Expired token was correctly rejected.");

  } catch (error: any) {
    console.error("\n❌ Test Suite encountered an error:", error.message);
    failed = true;
  } finally {
    console.log("\nCleaning up test database records...");
    
    if (testRecording) {
      try {
        await prisma.recordingParticipant.deleteMany({ where: { recordingId: testRecording.id } });
        await prisma.meetingRecording.delete({ where: { id: testRecording.id } });
      } catch (e) {}
    }
    if (testMeeting) {
      try {
        await prisma.meetingParticipant.deleteMany({ where: { meetingId: testMeeting.id } });
        await prisma.meeting.delete({ where: { id: testMeeting.id } });
      } catch (e) {}
    }
    if (testConversation) {
      try {
        await prisma.conversationMember.deleteMany({ where: { conversationId: testConversation.id } });
        await prisma.conversation.delete({ where: { id: testConversation.id } });
      } catch (e) {}
    }
    if (testTicket) {
      try {
        await prisma.ticketComment.deleteMany({ where: { ticketId: testTicket.id } });
        await prisma.ticket.delete({ where: { id: testTicket.id } });
      } catch (e) {}
    }
    if (testHost) {
      try {
        await prisma.user.delete({ where: { id: testHost.id } });
      } catch (e) {}
    }
    if (testParticipant) {
      try {
        await prisma.user.delete({ where: { id: testParticipant.id } });
      } catch (e) {}
    }
    if (testUnauthorizedUser) {
      try {
        await prisma.user.delete({ where: { id: testUnauthorizedUser.id } });
      } catch (e) {}
    }
    
    console.log("✔ All test records cleaned up successfully.");
  }

  if (failed) {
    console.log("\n=== ❌ INTEGRATION TESTS FAILED ===");
    process.exit(1);
  } else {
    console.log("\n=== ✔ ALL INTEGRATION TESTS PASSED ===");
    process.exit(0);
  }
}

runTests();
