import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { logActivity } from "@/lib/audit-logger";
import { sendSecurityAlertEmail } from "@/lib/mail";
import bcrypt from "bcryptjs";
import { z } from "zod";

const disableSchema = z.object({
  password: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { password } = disableSchema.parse(body);

    const user = await prisma.user.findUnique({
      where: { id: session.id },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Verify password before disabling (Required by specs)
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return NextResponse.json({ error: "Incorrect password" }, { status: 400 });
    }

    if (!user.isTwoFactorEnabled) {
      return NextResponse.json({ success: true, message: "2FA is already disabled" });
    }

    // Disable 2FA
    await prisma.user.update({
      where: { id: user.id },
      data: { isTwoFactorEnabled: false },
    });

    // Log the activity
    await logActivity({
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      actionType: "2FA_DISABLED",
      moduleName: "SECURITY",
      description: `Two-factor authentication (2FA) disabled for user ${user.name}`,
      req: request,
    });

    // Send security alert email
    try {
      await sendSecurityAlertEmail(
        user.email,
        "Two-Factor Authentication Disabled",
        `Warning: Two-Factor Authentication (2FA) has been disabled on your Teams Hub account. If you did not authorize this change, please change your password immediately to secure your account.`
      );
    } catch (mailErr) {
      console.error("Failed to send 2FA disabled security alert:", mailErr);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Password is required" }, { status: 400 });
    }
    console.error("Disable 2FA route error:", err);
    return NextResponse.json({ error: "Failed to disable 2FA" }, { status: 500 });
  }
}
