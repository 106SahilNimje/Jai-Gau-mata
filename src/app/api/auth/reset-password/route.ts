import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { jwtVerify } from "jose";
import { logActivity } from "@/lib/audit-logger";
import { sendSecurityAlertEmail } from "@/lib/mail";

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || "dev-secret-change-in-production-long-random-string"
);

const resetPasswordSchema = z.object({
  resetToken: z.string(),
  newPassword: z.string().min(6), // Minimum 6 characters for safety
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { resetToken, newPassword } = resetPasswordSchema.parse(body);

    let email: string;
    try {
      const { payload } = await jwtVerify(resetToken, JWT_SECRET);
      
      if (payload.purpose !== "PASSWORD_RESET" || typeof payload.email !== "string") {
        return NextResponse.json({ error: "Invalid token purpose" }, { status: 400 });
      }
      
      email = payload.email;
    } catch (jwtErr) {
      return NextResponse.json({ error: "Invalid or expired reset token. Please start over." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) {
      return NextResponse.json({ error: "User not found or inactive" }, { status: 404 });
    }

    // Hash the new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update password
    await prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    });

    // Invalidate all unused OTP codes for this user just in case
    await prisma.otpVerification.updateMany({
      where: { userId: user.id, isUsed: false },
      data: { isUsed: true },
    });

    // Log password change
    await logActivity({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: "PASSWORD_CHANGE",
      moduleName: "SECURITY",
      description: `Password reset successfully completed for user ${user.name}`,
      req: request,
    });

    // Send security notification email
    const ipAddress = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip");
    const deviceInfo = request.headers.get("user-agent");
    try {
      await sendSecurityAlertEmail(
        user.email,
        "Password Changed Successfully",
        `The password for your Teams Hub account has been successfully changed. If you did not make this change, please contact your administrator immediately.`,
        { ipAddress, deviceInfo }
      );
    } catch (mailErr) {
      console.error("Failed to send password reset success email:", mailErr);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Password must be at least 6 characters long" }, { status: 400 });
    }
    console.error("Reset password route error:", err);
    return NextResponse.json({ error: "Failed to reset password" }, { status: 500 });
  }
}
