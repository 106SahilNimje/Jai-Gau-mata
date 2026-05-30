import { NextResponse } from "next/server";
import { getSession, createToken } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const token = await createToken(session);
  return NextResponse.json({ token, user: session });
}
