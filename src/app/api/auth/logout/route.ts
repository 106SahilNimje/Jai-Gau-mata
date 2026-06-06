import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { logActivity } from "@/lib/audit-logger";

export async function POST() {
  try {
    const session = await getSession();
    if (session) {
      await logActivity({
        userId: session.id,
        userName: session.name,
        userRole: session.role,
        actionType: "USER_LOGOUT",
        moduleName: "AUTH",
        description: `User ${session.name} logged out`,
      });
    }
  } catch (err) {
    console.error("Logout logging failed:", err);
  }

  const cookieStore = await cookies();
  cookieStore.delete("session");
  return NextResponse.json({ success: true });
}
