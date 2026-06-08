import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createToken } from "@/lib/auth";
import { z } from "zod";
import { logActivity } from "@/lib/audit-logger";
import crypto from "crypto";
import { sendOTPEmail, sendSecurityAlertEmail } from "@/lib/mail";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = loginSchema.parse(body);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) {
      await logActivity({
        actionType: "FAILED_LOGIN_ATTEMPT",
        moduleName: "SECURITY",
        description: `Failed login attempt for email: ${email} (User not found or inactive)`,
        req: request,
      });
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      await logActivity({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        actionType: "FAILED_LOGIN_ATTEMPT",
        moduleName: "SECURITY",
        description: `Failed login attempt for email: ${email} (Incorrect password)`,
        req: request,
      });
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    if (user.isTwoFactorEnabled) {
      // Generate a secure 6-digit OTP
      const otpCode = crypto.randomInt(100000, 1000000).toString();
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes
      const hashedOtp = await bcrypt.hash(otpCode, 10);

      // Invalidate any active OTPs first
      await prisma.otpVerification.updateMany({
        where: { userId: user.id, isUsed: false },
        data: { isUsed: true },
      });

      // Create new OTP verification record
      await prisma.otpVerification.create({
        data: {
          userId: user.id,
          otpCode: hashedOtp,
          expiresAt,
        },
      });

      // Send OTP via Nodemailer
      await sendOTPEmail(user.email, otpCode, 5);

      await logActivity({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        actionType: "OTP_GENERATED",
        moduleName: "SECURITY",
        description: `OTP generated for login verification for user ${user.name}`,
        req: request,
      });

      return NextResponse.json({
        requiresOTP: true,
        userId: user.id,
      });
    }

    const token = await createToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    await logActivity({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: "USER_LOGIN",
      moduleName: "AUTH",
      description: `User ${user.name} logged in successfully`,
      req: request,
    });

    // Send New Login Security Email
    const ipAddress = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip");
    const deviceInfo = request.headers.get("user-agent");
    try {
      await sendSecurityAlertEmail(
        user.email,
        "New Login Detected",
        `A new login was detected on your account at ${new Date().toLocaleString()}.`,
        { ipAddress, deviceInfo }
      );
    } catch (mailErr) {
      console.error("Failed to send login security email:", mailErr);
    }

    const response = NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
    });

    response.cookies.set("session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7,
      path: "/",
    });

    return response;
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }
    console.error("Login route error:", err);
    return NextResponse.json({ error: "Login failed" }, { status: 500 });
  }
}

