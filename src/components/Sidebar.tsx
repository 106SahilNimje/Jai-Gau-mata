"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Calendar,
  Columns3,
  FileText,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Ticket,
  Users,
} from "lucide-react";
import { cn, getInitials, roleLabels } from "@/lib/utils";
import { disconnectSocket } from "@/lib/socket";

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
}

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/tickets", label: "Tickets", icon: Ticket },
  { href: "/dashboard/board", label: "Board", icon: Columns3 },
  { href: "/dashboard/chat", label: "Chat", icon: MessageSquare },
  { href: "/dashboard/calendar", label: "Calendar", icon: Calendar },
  { href: "/dashboard/files", label: "Files", icon: FileText },
];

export default function Sidebar({ user }: { user: User }) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    disconnectSocket();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const adminNav = { href: "/dashboard/admin", label: "Manage Users", icon: Users };

  return (
    <aside className="w-64 bg-indigo-950 text-white flex flex-col shrink-0">
      <div className="p-5 border-b border-indigo-800">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-indigo-500 rounded-lg flex items-center justify-center">
            <MessageSquare size={16} />
          </div>
          <span className="font-bold text-lg">Teams Hub</span>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {navItems.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors",
                active
                  ? "bg-indigo-700 text-white"
                  : "text-indigo-200 hover:bg-indigo-900 hover:text-white"
              )}
            >
              <item.icon size={18} />
              {item.label}
            </Link>
          );
        })}
        {user.role === "ADMIN" && (
          <Link
            href={adminNav.href}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors",
              pathname.startsWith(adminNav.href)
                ? "bg-indigo-700 text-white"
                : "text-indigo-200 hover:bg-indigo-900 hover:text-white"
            )}
          >
            <adminNav.icon size={18} />
            {adminNav.label}
          </Link>
        )}
      </nav>

      <UserFooter user={user} onLogout={handleLogout} />
    </aside>
  );
}

function UserFooter({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <div className="p-4 border-t border-indigo-800">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-9 h-9 bg-indigo-600 rounded-full flex items-center justify-center text-sm font-medium">
          {getInitials(user.name)}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{user.name}</p>
          <p className="text-xs text-indigo-300">{roleLabels[user.role]}</p>
        </div>
      </div>
      <button
        onClick={onLogout}
        className="flex items-center gap-2 w-full px-3 py-2 text-sm text-indigo-200 hover:text-white hover:bg-indigo-900 rounded-lg transition-colors"
      >
        <LogOut size={16} />
        Sign out
      </button>
    </div>
  );
}
