import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { sendOTPEmail, sendPasswordResetEmail } from "@/lib/mail";
import { logActivity } from "@/lib/audit-logger";

const resendOtpSchema = z.object({
  userId: z.string().optional(),
  email: z.string().email().optional(),
  purpose: z.enum(["LOGIN", "PASSWORD_RESET"]),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, email, purpose } = resendOtpSchema.parse(body);

    if (!userId && !email) {
      return NextResponse.json({ error: "Either email or userId must be provided" }, { status: 400 });
    }

    // Find the user
    const user = await prisma.user.findUnique({
      where: userId ? { id: userId } : { email: email },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: "User not found or inactive" }, { status: 404 });
    }

    // Invalidate any existing active OTPs for the user
    await prisma.otpVerification.updateMany({
      where: { userId: user.id, isUsed: false },
      data: { isUsed: true },
    });

    // Generate secure 6-digit OTP
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes
    const hashedOtp = await bcrypt.hash(otpCode, 10);

    // Save in DB
    await prisma.otpVerification.create({
      data: {
        userId: user.id,
        otpCode: hashedOtp,
        expiresAt,
      },
    });

    // Send the correct email type
    if (purpose === "LOGIN") {
      await sendOTPEmail(user.email, otpCode, 5);
    } else if (purpose === "PASSWORD_RESET") {
      await sendPasswordResetEmail(user.email, otpCode, 5);
    }

    // Log the activity
    await logActivity({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: "OTP_GENERATED",
      moduleName: "SECURITY",
      description: `OTP resent to user ${user.name} for purpose: ${purpose}`,
      req: request,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid inputs" }, { status: 400 });
    }
    console.error("Resend OTP route error:", err);
    return NextResponse.json({ error: "Failed to resend code" }, { status: 500 });
  }
}
