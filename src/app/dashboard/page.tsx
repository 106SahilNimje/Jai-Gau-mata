"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, MessageSquare, Ticket, Users } from "lucide-react";

interface Stats {
  ticketCount: number;
  openTickets: number;
  conversationCount: number;
  upcomingMeetings: number;
  userCount: number;
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [user, setUser] = useState<{ name: string; role: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/me").then((r) => r.json()).then((d) => setUser(d.user));
    fetch("/api/dashboard/stats").then((r) => r.json()).then(setStats);
  }, []);

  const cards = [
    {
      label: "Total Tickets",
      value: stats?.ticketCount ?? "—",
      icon: Ticket,
      href: "/dashboard/tickets",
      color: "bg-blue-500",
    },
    {
      label: "Open Tickets",
      value: stats?.openTickets ?? "—",
      icon: Ticket,
      href: "/dashboard/board",
      color: "bg-orange-500",
    },
    {
      label: "Conversations",
      value: stats?.conversationCount ?? "—",
      icon: MessageSquare,
      href: "/dashboard/chat",
      color: "bg-green-500",
    },
    {
      label: "Upcoming Meetings",
      value: stats?.upcomingMeetings ?? "—",
      icon: Calendar,
      href: "/dashboard/calendar",
      color: "bg-purple-500",
    },
  ];

  if (user?.role === "ADMIN") {
    cards.push({
      label: "Active Users",
      value: stats?.userCount ?? "—",
      icon: Users,
      href: "/dashboard/admin",
      color: "bg-indigo-500",
    });
  }

  return (
    <div className="p-8 h-full overflow-y-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">
          Welcome back{user ? `, ${user.name.split(" ")[0]}` : ""}
        </h1>
        <p className="text-slate-500 mt-1">Here&apos;s what&apos;s happening in your workspace</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-8">
        {cards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="bg-white rounded-xl border border-slate-200 p-5 hover:shadow-md transition-shadow"
          >
            <div className="flex items-center justify-between mb-3">
              <div className={`w-10 h-10 ${card.color} rounded-lg flex items-center justify-center text-white`}>
                <card.icon size={20} />
              </div>
            </div>
            <p className="text-2xl font-bold text-slate-900">{card.value}</p>
            <p className="text-sm text-slate-500 mt-1">{card.label}</p>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <QuickAction
          title="Ticket Board"
          description="Drag tickets across buckets and mark them completed."
          href="/dashboard/board"
          action="Open Board"
        />
        <QuickAction
          title="Create a Ticket"
          description="Report an issue or request support from your team."
          href="/dashboard/tickets?new=1"
          action="New Ticket"
        />
        <QuickAction
          title="Start a Chat"
          description="Message teammates or clients directly or in a group."
          href="/dashboard/chat"
          action="Open Chat"
        />
        <QuickAction
          title="Schedule a Meeting"
          description="Book a call with your team using the calendar."
          href="/dashboard/calendar?new=1"
          action="Schedule"
        />
        {user?.role === "ADMIN" && (
          <QuickAction
            title="Onboard Users"
            description="Create accounts for new teammates and clients."
            href="/dashboard/admin"
            action="Manage Users"
          />
        )}
      </div>
    </div>
  );
}

function QuickAction({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description: string;
  href: string;
  action: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6">
      <h3 className="font-semibold text-slate-900 mb-1">{title}</h3>
      <p className="text-sm text-slate-500 mb-4">{description}</p>
      <Link
        href={href}
        className="inline-flex px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 transition-colors"
      >
        {action}
      </Link>
    </div>
  );
}
