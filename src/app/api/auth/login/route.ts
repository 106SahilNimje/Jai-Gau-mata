import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createToken } from "@/lib/auth";
import { z } from "zod";
import { logActivity } from "@/lib/audit-logger";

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
    return NextResponse.json({ error: "Login failed" }, { status: 500 });
  }
}
