import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { createToken } from "@/lib/auth";
import { logActivity } from "@/lib/audit-logger";
import { sendSecurityAlertEmail } from "@/lib/mail";
import { SignJWT } from "jose";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "dev-secret-change-in-production-long-random-string"
);

const verifyOtpSchema = z.object({
  userId: z.string().optional(),
  email: z.string().email().optional(),
  otpCode: z.string().length(6),
  purpose: z.enum(["LOGIN", "PASSWORD_RESET"]),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, email, otpCode, purpose } = verifyOtpSchema.parse(body);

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

    // Get the latest unused verification record
    const record = await prisma.otpVerification.findFirst({
      where: { userId: user.id, isUsed: false },
      orderBy: { createdAt: "desc" },
    });

    if (!record) {
      return NextResponse.json({ error: "No active verification code request found" }, { status: 400 });
    }

    const now = new Date();

    // Check if OTP has already expired
    if (record.expiresAt < now) {
      await prisma.otpVerification.update({
        where: { id: record.id },
        data: { isUsed: true },
      });

      await logActivity({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        actionType: "OTP_EXPIRED",
        moduleName: "SECURITY",
        description: `OTP verification failed: code expired for user ${user.name}`,
        req: request,
      });

      return NextResponse.json({ error: "Verification code has expired. Please request a new one." }, { status: 400 });
    }

    // Check if maximum attempts have been reached
    if (record.attempts >= 5) {
      await prisma.otpVerification.update({
        where: { id: record.id },
        data: { isUsed: true },
      });

      await logActivity({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        actionType: "OTP_FAILED",
        moduleName: "SECURITY",
        description: `OTP verification failed: maximum attempts exceeded for user ${user.name}`,
        req: request,
      });

      // Send security alert
      try {
        await sendSecurityAlertEmail(
          user.email,
          "Multiple Failed OTP Attempts",
          `Multiple failed OTP verification attempts were detected on your account. The active OTP code has been invalidated.`
        );
      } catch (e) {
        console.error("Failed to send multiple failed attempts alert:", e);
      }

      return NextResponse.json({ error: "Maximum attempts exceeded. Please request a new code." }, { status: 400 });
    }

    // Compare codes
    const isMatch = await bcrypt.compare(otpCode, record.otpCode);

    if (!isMatch) {
      const updatedAttempts = record.attempts + 1;
      const remains = 5 - updatedAttempts;

      await prisma.otpVerification.update({
        where: { id: record.id },
        data: { attempts: updatedAttempts },
      });

      if (updatedAttempts >= 5) {
        // Invalidate on hitting max
        await prisma.otpVerification.update({
          where: { id: record.id },
          data: { isUsed: true },
        });

        await logActivity({
          userId: user.id,
          userName: user.name,
          userRole: user.role,
          actionType: "OTP_FAILED",
          moduleName: "SECURITY",
          description: `OTP verification failed: maximum attempts reached for user ${user.name}`,
          req: request,
        });

        // Send alert
        try {
          await sendSecurityAlertEmail(
            user.email,
            "Multiple Failed OTP Attempts",
            `Maximum verification attempts reached. The code for your account has been invalidated for security purposes.`
          );
        } catch (e) {
          console.error("Failed to send maximum attempts alert:", e);
        }

        return NextResponse.json(
          { error: "Incorrect code. Maximum attempts reached. Code invalidated." },
          { status: 400 }
        );
      }

      await logActivity({
        userId: user.id,
        userName: user.name,
        userRole: user.role,
        actionType: "OTP_FAILED",
        moduleName: "SECURITY",
        description: `OTP verification failed: incorrect code entered for user ${user.name} (${remains} attempts remaining)`,
        req: request,
      });

      return NextResponse.json(
        { error: `Incorrect code. ${remains} attempt${remains === 1 ? "" : "s"} remaining.` },
        { status: 400 }
      );
    }

    // Mark as used on successful verification
    await prisma.otpVerification.update({
      where: { id: record.id },
      data: { isUsed: true },
    });

    await logActivity({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: "OTP_VERIFIED",
      moduleName: "SECURITY",
      description: `OTP successfully verified for user ${user.name}`,
      req: request,
    });

    if (purpose === "LOGIN") {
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
        description: `User ${user.name} logged in successfully after 2FA OTP verification`,
        req: request,
      });

      // Send New Login security email
      const ipAddress = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip");
      const deviceInfo = request.headers.get("user-agent");
      try {
        await sendSecurityAlertEmail(
          user.email,
          "New Login Detected",
          `A new login was detected on your account after successful OTP verification at ${new Date().toLocaleString()}.`,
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
    } else if (purpose === "PASSWORD_RESET") {
      // Create a short-lived reset token
      const resetToken = await new SignJWT({ email: user.email, purpose: "PASSWORD_RESET" })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuedAt()
        .setExpirationTime("10m") // 10 minutes
        .sign(JWT_SECRET);

      return NextResponse.json({ resetToken });
    }

    return NextResponse.json({ error: "Unsupported purpose" }, { status: 400 });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid inputs" }, { status: 400 });
    }
    console.error("Verify OTP route error:", err);
    return NextResponse.json({ error: "Verification failed" }, { status: 500 });
  }
}
