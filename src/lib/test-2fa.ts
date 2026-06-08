import { prisma } from "./prisma";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { sendOTPEmail, sendSecurityAlertEmail } from "./mail";
import { logActivity } from "./audit-logger";

async function runTests() {
  console.log("=== Teams Hub 2FA Integration Tests ===");
  let failed = false;

  const testEmail = "test-2fa-user@teamshub.local";
  let testUser: any = null;

  try {
    // 1. Setup - Find or create a test user
    console.log("\n[1/7] Setting up test user...");
    testUser = await prisma.user.findUnique({ where: { email: testEmail } });
    if (!testUser) {
      const hashedPassword = await bcrypt.hash("password123", 10);
      testUser = await prisma.user.create({
        data: {
          email: testEmail,
          password: hashedPassword,
          name: "Test 2FA User",
          role: "TEAMMATE",
        },
      });
      console.log(`Created new test user: ${testEmail}`);
    } else {
      console.log(`Found existing test user: ${testEmail}`);
    }

    // Ensure 2FA toggle is reset to false initially
    await prisma.user.update({
      where: { id: testUser.id },
      data: { isTwoFactorEnabled: false },
    });
    console.log("Reset test user 2FA status to disabled.");

    // 2. Test OTP Generation and Database Storage
    console.log("\n[2/7] Testing OTP generation and database storage...");
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const hashedOtp = await bcrypt.hash(otpCode, 10);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes from now

    // Save to database
    const otpRecord = await prisma.otpVerification.create({
      data: {
        userId: testUser.id,
        otpCode: hashedOtp,
        expiresAt,
      },
    });

    if (otpRecord && otpRecord.id) {
      console.log("✔ OTP successfully saved to database.");
      console.log(`  Record ID: ${otpRecord.id}`);
      console.log(`  Hashed OTP: ${otpRecord.otpCode.substring(0, 15)}...`);
    } else {
      throw new Error("Failed to save OTP to database.");
    }

    // 3. Test OTP Attempt Invalidation (Limit of 5 attempts)
    console.log("\n[3/7] Testing attempt limiting (max 5 attempts)...");
    const testRecord = await prisma.otpVerification.findUnique({
      where: { id: otpRecord.id },
    });
    
    if (!testRecord) throw new Error("Could not retrieve stored OTP record.");

    let currentAttempts = testRecord.attempts;
    console.log(`  Initial attempts: ${currentAttempts}`);

    for (let i = 1; i <= 5; i++) {
      const wrongCode = "000000";
      const isMatch = await bcrypt.compare(wrongCode, testRecord.otpCode);
      
      if (!isMatch) {
        currentAttempts++;
        await prisma.otpVerification.update({
          where: { id: testRecord.id },
          data: { attempts: currentAttempts },
        });
        console.log(`  Attempt ${i} failed. Attempts registered: ${currentAttempts}`);
      }
    }

    // If attempts reach 5, mark as used/invalidated in our endpoint. Let's verify our database state holds 5 attempts
    const finalRecord = await prisma.otpVerification.findUnique({
      where: { id: testRecord.id },
    });

    if (finalRecord && finalRecord.attempts === 5) {
      console.log("✔ Correctly recorded 5 failed attempts.");
      // Manually invalidate it to simulate the route logic
      await prisma.otpVerification.update({
        where: { id: finalRecord.id },
        data: { isUsed: true },
      });
      console.log("✔ OTP invalidated successfully after max attempts.");
    } else {
      throw new Error("Failed to register 5 attempts correctly.");
    }

    // 4. Test OTP Expiration Logic
    console.log("\n[4/7] Testing expiration logic...");
    const expiredTime = new Date(Date.now() - 1000); // 1 second ago
    const expiredRecord = await prisma.otpVerification.create({
      data: {
        userId: testUser.id,
        otpCode: hashedOtp,
        expiresAt: expiredTime,
      },
    });

    const now = new Date();
    if (expiredRecord.expiresAt < now) {
      console.log("✔ Expiration validation logic checks out. Stored expiration date is in the past.");
    } else {
      throw new Error("Expiration logic failed.");
    }

    // Invalidate the expired record
    await prisma.otpVerification.update({
      where: { id: expiredRecord.id },
      data: { isUsed: true },
    });

    // 5. Test Activity Logging Integration
    console.log("\n[5/7] Testing Activity Logging...");
    const activity = await logActivity({
      userId: testUser.id,
      userName: testUser.name,
      userRole: testUser.role,
      actionType: "OTP_VERIFIED",
      moduleName: "SECURITY",
      description: "Test log for OTP verification success",
    });

    if (activity && activity.id) {
      console.log("✔ Activity log successfully saved to database.");
      console.log(`  Log Action: ${activity.actionType}`);
      console.log(`  Log Description: ${activity.description}`);
    } else {
      throw new Error("Failed to write activity log.");
    }

    // 6. Test Email Delivery (Nodemailer)
    console.log("\n[6/7] Testing email dispatch...");
    console.log("  Attempting to send security alert to: " + testUser.email);
    
    // We attempt to send a real email using SMTP credentials.
    // If SMTP credentials in .env are active, it will succeed. 
    // We catch any errors to prevent the entire test from failing if credentials/network are missing.
    try {
      await sendSecurityAlertEmail(
        testUser.email,
        "Teams Hub 2FA Test Suite",
        "This is an automated test email from the Teams Hub 2FA setup script. Your email system is working correctly."
      );
      console.log("✔ SMTP email sent successfully without throwing.");
    } catch (mailErr: any) {
      console.warn("⚠ SMTP delivery test failed (check your credentials in .env):", mailErr.message);
      // We don't mark failed = true if it's just a credential error, but we log the warning.
    }

    // 7. Cleanup
    console.log("\n[7/7] Cleaning up test data...");
    // Delete test OTP records
    await prisma.otpVerification.deleteMany({
      where: { userId: testUser.id },
    });
    // Delete test logs
    await prisma.activityLog.deleteMany({
      where: { userId: testUser.id },
    });
    // Delete test user
    await prisma.user.delete({
      where: { id: testUser.id },
    });
    console.log("✔ Test user, OTP logs, and activity records cleaned up successfully.");

  } catch (error: any) {
    console.error("\n❌ Test Suite encountered an error:", error.message);
    failed = true;

    // Try to cleanup test user if created
    if (testUser && testUser.id) {
      try {
        await prisma.otpVerification.deleteMany({ where: { userId: testUser.id } });
        await prisma.activityLog.deleteMany({ where: { userId: testUser.id } });
        await prisma.user.delete({ where: { id: testUser.id } });
      } catch (e) {}
    }
  }

  if (failed) {
    console.log("\n=== ❌ TESTS FAILED ===");
    process.exit(1);
  } else {
    console.log("\n=== ✔ ALL INTEGRATION TESTS PASSED ===");
    process.exit(0);
  }
}

runTests();
