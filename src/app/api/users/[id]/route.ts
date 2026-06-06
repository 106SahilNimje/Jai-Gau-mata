import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { logActivity } from "@/lib/audit-logger";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await params;
    const body = await request.json();

    const existingUser = await prisma.user.findUnique({ where: { id } });
    if (!existingUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const updateData: any = {};
    if (body.isActive !== undefined) updateData.isActive = body.isActive;
    if (body.name !== undefined) updateData.name = body.name;
    if (body.role !== undefined) updateData.role = body.role;

    const user = await prisma.user.update({
      where: { id },
      data: updateData,
      select: { id: true, email: true, name: true, role: true, isActive: true },
    });

    // Logging based on updates
    if (body.isActive !== undefined && existingUser.isActive !== body.isActive) {
      await logActivity({
        userId: admin.id,
        userName: admin.name,
        userRole: admin.role,
        actionType: body.isActive ? "ACCOUNT_CREATION" : "ACCOUNT_DEACTIVATION",
        moduleName: "ADMIN",
        description: `${body.isActive ? "Activated" : "Deactivated"} account for ${user.name} (${user.email})`,
        req: request,
      });
    }

    if (body.name !== undefined && existingUser.name !== body.name) {
      await logActivity({
        userId: admin.id,
        userName: admin.name,
        userRole: admin.role,
        actionType: "PROFILE_UPDATE",
        moduleName: "AUTH",
        description: `Updated profile name for ${user.email} from "${existingUser.name}" to "${body.name}"`,
        req: request,
      });
    }

    if (body.role !== undefined && existingUser.role !== body.role) {
      await logActivity({
        userId: admin.id,
        userName: admin.name,
        userRole: admin.role,
        actionType: "ROLE_CHANGE",
        moduleName: "ADMIN",
        description: `Changed role for ${user.name} (${user.email}) from ${existingUser.role} to ${body.role}`,
        req: request,
      });
    }

    return NextResponse.json(user);
  } catch (err) {
    console.error("Failed to update user:", err);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await params;

    if (id === admin.id) {
      return NextResponse.json({ error: "Cannot delete yourself" }, { status: 400 });
    }

    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    await prisma.user.update({ where: { id }, data: { isActive: false } });

    await logActivity({
      userId: admin.id,
      userName: admin.name,
      userRole: admin.role,
      actionType: "USER_DELETION",
      moduleName: "ADMIN",
      description: `Deactivated/Deleted user account ${targetUser.name} (${targetUser.email})`,
      req: request,
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Failed to deactivate user" }, { status: 500 });
  }
}
