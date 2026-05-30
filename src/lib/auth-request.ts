import { NextRequest } from "next/server";
import { verifyToken } from "./auth";

export async function getSessionFromRequest(
  request: NextRequest
): Promise<{ id: string; email: string; name: string; role: string } | null> {
  const token = request.cookies.get("session")?.value;
  if (!token) return null;
  return verifyToken(token);
}
