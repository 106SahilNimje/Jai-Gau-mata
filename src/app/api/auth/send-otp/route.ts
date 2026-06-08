import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { sendPasswordResetEmail } from "@/lib/mail";
import { logActivity } from "@/lib/audit-logger";

const sendOtpSchema = z.object({
  email: z.string().email(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email } = sendOtpSchema.parse(body);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) {
      // Return 404 if user not found or inactive
      return NextResponse.json({ error: "User not found or inactive" }, { status: 404 });
    }

    // Generate secure 6-digit OTP
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes
    const hashedOtp = await bcrypt.hash(otpCode, 10);

    // Invalidate any active OTPs for password reset/verification first
    await prisma.otpVerification.updateMany({
      where: { userId: user.id, isUsed: false },
      data: { isUsed: true },
    });

    // Create verification record
    await prisma.otpVerification.create({
      data: {
        userId: user.id,
        otpCode: hashedOtp,
        expiresAt,
      },
    });

    // Send password reset email
    await sendPasswordResetEmail(user.email, otpCode, 5);

    // Log security activity
    await logActivity({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: "OTP_GENERATED",
      moduleName: "SECURITY",
      description: `Password reset OTP generated and sent to user ${user.name}`,
      req: request,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
    }
    console.error("Send OTP route error:", err);
    return NextResponse.json({ error: "Failed to send verification code" }, { status: 500 });
  }
}
