import { prisma } from "./prisma";

export async function logActivity({
  userId,
  userName,
  userRole,
  actionType,
  moduleName,
  description,
  req,
}: {
  userId?: string | null;
  userName?: string | null;
  userRole?: string | null;
  actionType: string;
  moduleName: string;
  description: string;
  req?: Request | null;
}) {
  let ipAddress: string | null = null;
  let deviceInfo: string | null = null;

  try {
    if (req) {
      ipAddress = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip");
      deviceInfo = req.headers.get("user-agent");
    } else {
      // Dynamically import next/headers to prevent next/headers from initializing in Node custom server environment
      const { headers } = await import("next/headers");
      const headersList = await headers();
      ipAddress = headersList.get("x-forwarded-for") || headersList.get("x-real-ip");
      deviceInfo = headersList.get("user-agent");
    }
  } catch (e) {
    // Fail-safe for socket server / non-HTTP router environments
  }

  // Clean the IP address if it is a comma-separated list
  if (ipAddress && ipAddress.includes(",")) {
    ipAddress = ipAddress.split(",")[0].trim();
  }

  let resolvedUserName = userName;
  let resolvedUserRole = userRole;

  if (userId && (!resolvedUserName || !resolvedUserRole)) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, role: true },
      });
      if (user) {
        resolvedUserName = resolvedUserName || user.name;
        resolvedUserRole = resolvedUserRole || user.role;
      }
    } catch (err) {
      console.error("Error fetching user details in logActivity:", err);
    }
  }

  return await prisma.activityLog.create({
    data: {
      userId: userId || null,
      userName: resolvedUserName || null,
      userRole: resolvedUserRole || null,
      actionType,
      moduleName,
      description,
      ipAddress,
      deviceInfo,
    },
  });
}
