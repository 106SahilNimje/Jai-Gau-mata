"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import Link from "next/link";
import {
  Calendar,
  MessageSquare,
  Ticket,
  Users,
  FileText,
  Clock,
  Download,
  Filter,
  RefreshCw,
  TrendingUp,
  FileCheck
} from "lucide-react";
import {
  SVGLineChart,
  SVGBarChart,
  SVGPieChart,
  SVGActivityHeatmap
} from "@/components/SVGCharts";
import { getSocket } from "@/lib/socket";
import { useSocketToken } from "@/hooks/useSocketToken";

interface TicketStats {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  closed: number;
  pending: number;
  critical: number;
  high: number;
  avgResolutionHours: number;
  avgResponseHours: number;
}

interface UserStats {
  total: number;
  active: number;
  inactive: number;
  online: number;
  registrations: Record<string, number>;
}

interface CommunicationStats {
  totalMessages: number;
  totalConversations: number;
  groupConversations: number;
  totalCalls: number;
  messageTrend: { date: string; count: number }[];
}

interface MeetingStats {
  total: number;
  upcoming: number;
  completed: number;
}

interface FileStats {
  total: number;
  storageBytes: number;
  types: Record<string, number>;
}

interface TeamPerformanceRank {
  userId: string;
  name: string;
  resolvedCount: number;
  avgResolutionHours: number;
}

interface DashboardAnalytics {
  tickets: TicketStats;
  users: UserStats;
  teamPerformance: TeamPerformanceRank[];
  communication: CommunicationStats;
  meetings: MeetingStats;
  files: FileStats;
}

export default function DashboardPage() {
  const token = useSocketToken();
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [user, setUser] = useState<{ id: string; name: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [timeRange, setTimeRange] = useState<"7d" | "30d" | "all">("30d");

  // Calculate start/end dates based on filter selection
  const getDateRange = useCallback(() => {
    const end = new Date();
    let start = new Date();
    if (timeRange === "7d") {
      start.setDate(end.getDate() - 7);
    } else if (timeRange === "30d") {
      start.setDate(end.getDate() - 30);
    } else {
      start.setDate(end.getDate() - 365); // Default to last 1 year for "all"
    }
    return {
      start: start.toISOString().split("T")[0],
      end: end.toISOString().split("T")[0],
    };
  }, [timeRange]);

  const loadAnalytics = useCallback(async (showRefreshIndicator = false) => {
    if (showRefreshIndicator) setRefreshing(true);
    else setLoading(true);

    const { start, end } = getDateRange();
    try {
      const authRes = await fetch("/api/auth/me");
      const authData = await authRes.json();
      setUser(authData.user);

      const analyticRes = await fetch(`/api/dashboard/analytics?startDate=${start}&endDate=${end}`);
      const analyticData = await analyticRes.json();
      setAnalytics(analyticData);
    } catch (err) {
      console.error("Failed to load dashboard analytics:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [getDateRange]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  // Real-time Dashboard updates via WebSockets
  useEffect(() => {
    if (!token) return;
    const socket = getSocket(token);

    const handleRealtimeRefresh = () => {
      // Trigger a silent background update of analytics stats
      void loadAnalytics(true);
    };

    socket.on("ticket:created", handleRealtimeRefresh);
    socket.on("ticket:updated", handleRealtimeRefresh);
    socket.on("meeting:scheduled", handleRealtimeRefresh);
    socket.on("file:uploaded", handleRealtimeRefresh);
    socket.on("message:new", handleRealtimeRefresh);

    return () => {
      socket.off("ticket:created", handleRealtimeRefresh);
      socket.off("ticket:updated", handleRealtimeRefresh);
      socket.off("meeting:scheduled", handleRealtimeRefresh);
      socket.off("file:uploaded", handleRealtimeRefresh);
      socket.off("message:new", handleRealtimeRefresh);
    };
  }, [token, loadAnalytics]);

  const handleExportCSV = () => {
    const { start, end } = getDateRange();
    window.open(`/api/dashboard/analytics/export?startDate=${start}&endDate=${end}`, "_blank");
  };

  const handlePrintPDF = () => {
    window.print();
  };

  if (loading || !analytics || !user) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-slate-500">
        <RefreshCw className="animate-spin text-indigo-600" size={32} />
        <p className="text-sm font-semibold">Generating your workspace reports...</p>
      </div>
    );
  }

  // Format bytes helper
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const isClient = user.role === "CLIENT";
  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  const isManager = user.role === "MANAGER";
  const isDev = user.role === "DEVELOPER";
  const isSupport = user.role === "SUPPORT_EXECUTIVE";

  return (
    <div className="p-6 h-full overflow-y-auto bg-slate-50/50 print:bg-white print:p-0 print:overflow-visible">
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6 border-b border-slate-200 pb-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Workspace Intelligence</h1>
          <p className="text-sm text-slate-500 mt-1">
            Realtime performance metrics, team tracking, and report exports for <span className="font-semibold text-indigo-600">{user.role.replace("_", " ")}</span>
          </p>
        </div>

        {/* Filters and Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-2 py-1.5 shadow-sm">
            <Filter size={14} className="text-slate-400" />
            <select
              value={timeRange}
              onChange={(e: any) => setTimeRange(e.target.value)}
              className="text-xs font-semibold text-slate-700 bg-transparent outline-none cursor-pointer"
            >
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="all">Full History (1 Year)</option>
            </select>
          </div>

          <button
            onClick={() => loadAnalytics(true)}
            className="p-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl shadow-sm transition-all"
            title="Refresh dashboard"
          >
            <RefreshCw size={15} className={refreshing ? "animate-spin text-indigo-600" : ""} />
          </button>

          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 bg-white border border-slate-200/85 hover:bg-slate-50 text-slate-700 px-3 py-2 rounded-xl text-xs font-bold shadow-sm transition-all"
          >
            <Download size={14} />
            Export CSV
          </button>

          <button
            onClick={handlePrintPDF}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-sm transition-all"
          >
            Print PDF
          </button>
        </div>
      </div>

      {/* Print-Only Report Header */}
      <div className="hidden print:block mb-8">
        <h1 className="text-3xl font-extrabold text-slate-900">Teams Hub Workspace Analytics Report</h1>
        <p className="text-slate-500 mt-2 text-sm">
          Report Generated: {new Date().toLocaleString()} | User Scope: {user.name} ({user.role}) | Range: {timeRange.toUpperCase()}
        </p>
      </div>

      {/* ========================================================
          ROLE SCAN: CORE KPIS CARDS GRID
         ======================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 mb-6">
        {/* KPI 1: Tickets Resolution Summary */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Tickets Created</span>
            <div className="w-9 h-9 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105">
              <Ticket size={18} />
            </div>
          </div>
          <p className="text-3xl font-bold text-slate-900 tracking-tight">{analytics.tickets.total}</p>
          <div className="flex items-center gap-2 mt-2 text-xs">
            <span className="text-amber-600 font-semibold bg-amber-50 px-1.5 py-0.5 rounded">
              {analytics.tickets.pending} Pending
            </span>
            <span className="text-emerald-600 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded">
              {analytics.tickets.resolved + analytics.tickets.closed} Done
            </span>
          </div>
        </div>

        {/* KPI 2: Support Resolution Times */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Avg Resolution Time</span>
            <div className="w-9 h-9 bg-purple-50 text-purple-600 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105">
              <Clock size={18} />
            </div>
          </div>
          <p className="text-3xl font-bold text-slate-900 tracking-tight">
            {analytics.tickets.avgResolutionHours} hrs
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            Average hours between ticket opening and final closure state
          </p>
        </div>

        {/* KPI 3: Agent Response Times */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Avg Response Delay</span>
            <div className="w-9 h-9 bg-rose-50 text-rose-600 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105">
              <TrendingUp size={18} />
            </div>
          </div>
          <p className="text-3xl font-bold text-slate-900 tracking-tight">
            {analytics.tickets.avgResponseHours} hrs
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            Average duration to receive the first response comment from an agent
          </p>
        </div>

        {/* KPI 4: Multi-Role Dependent Stat card */}
        {isAdmin && (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Active Workspace Size</span>
              <div className="w-9 h-9 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105">
                <Users size={18} />
              </div>
            </div>
            <p className="text-3xl font-bold text-slate-900 tracking-tight">{analytics.users.total}</p>
            <div className="flex items-center gap-2 mt-2 text-xs">
              <span className="text-emerald-600 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded">
                {analytics.users.active} Active
              </span>
              <span className="text-indigo-600 font-semibold bg-indigo-50 px-1.5 py-0.5 rounded">
                {analytics.users.online} Online Now
              </span>
            </div>
          </div>
        )}

        {isClient && (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Scheduled Calls</span>
              <div className="w-9 h-9 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105">
                <Calendar size={18} />
              </div>
            </div>
            <p className="text-3xl font-bold text-slate-900 tracking-tight">{analytics.meetings.upcoming}</p>
            <p className="text-[11px] text-slate-400 mt-2">Upcoming live sync meetings scheduled with developers</p>
          </div>
        )}

        {(isDev || isSupport || isManager) && (
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Resolved Tickets</span>
              <div className="w-9 h-9 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105">
                <FileCheck size={18} />
              </div>
            </div>
            <p className="text-3xl font-bold text-slate-900 tracking-tight">
              {analytics.tickets.resolved + analytics.tickets.closed}
            </p>
            <p className="text-[11px] text-slate-400 mt-2">
              Resolved or closed ticket cases handled in selected timeframe
            </p>
          </div>
        )}
      </div>

      {/* ========================================================
          CHARTS SECTION (LINE & BAR VISUALIZATIONS)
         ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        {/* Line Chart: Communication Flow */}
        <div className="bg-white rounded-2xl border border-slate-200/95 p-6 shadow-sm flex flex-col min-h-[300px]">
          <div className="mb-4">
            <h3 className="font-bold text-slate-800 text-sm tracking-tight">Communication Flow Trend</h3>
            <p className="text-xs text-slate-400 mt-0.5">Total message count trends over the last week</p>
          </div>
          <div className="flex-1 w-full relative">
            <SVGLineChart
              data={analytics.communication.messageTrend.map((m) => ({
                label: m.date.slice(5), // Short date MM-DD
                value: m.count,
              }))}
            />
          </div>
        </div>

        {/* Bar Chart: Priority workload distribution */}
        <div className="bg-white rounded-2xl border border-slate-200/95 p-6 shadow-sm flex flex-col min-h-[300px]">
          <div className="mb-4">
            <h3 className="font-bold text-slate-800 text-sm tracking-tight">Workload Scopes & Critical Cases</h3>
            <p className="text-xs text-slate-400 mt-0.5">Distribution of current ticket priority levels</p>
          </div>
          <div className="flex-1 w-full relative">
            <SVGBarChart
              data={[
                { label: "Low", value: analytics.tickets.total - (analytics.tickets.critical + analytics.tickets.high) },
                { label: "High", value: analytics.tickets.high },
                { label: "Urgent", value: analytics.tickets.critical },
              ]}
            />
          </div>
        </div>
      </div>

      {/* ========================================================
          ADVANCED REPORT SECTIONS (DONUT, PERFORMANCE, HEATMAP)
         ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Pie/Donut Chart: Storage & File distribution */}
        <div className="bg-white rounded-2xl border border-slate-200/95 p-6 shadow-sm flex flex-col lg:col-span-1 min-h-[310px]">
          <div className="mb-2">
            <h3 className="font-bold text-slate-800 text-sm tracking-tight">Shared Files by Type</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Type distribution. Total volume:{" "}
              <span className="font-bold text-slate-600">{formatBytes(analytics.files.storageBytes)}</span>
            </p>
          </div>
          <div className="flex-1 flex items-center justify-center">
            <SVGPieChart
              data={Object.entries(analytics.files.types).map(([key, val]) => ({
                label: key.toUpperCase(),
                value: val,
              }))}
            />
          </div>
        </div>

        {/* List / Table: Team Resolution Performance Rankings */}
        <div className="bg-white rounded-2xl border border-slate-200/95 p-6 shadow-sm lg:col-span-2 flex flex-col min-h-[310px]">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-800 text-sm tracking-tight">Teammate Performance Leaderboard</h3>
              <p className="text-xs text-slate-400 mt-0.5">Top responders ranked by resolved tickets count</p>
            </div>
            <span className="text-[10px] bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full font-bold uppercase tracking-wider">
              Top 5
            </span>
          </div>
          <div className="flex-1 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-bold">
                  <th className="py-2.5">Name</th>
                  <th className="py-2.5 text-center">Tickets Resolved</th>
                  <th className="py-2.5 text-right">Avg Resolution Speed</th>
                </tr>
              </thead>
              <tbody>
                {analytics.teamPerformance.map((rank, idx) => (
                  <tr key={rank.userId} className="border-b border-slate-100/60 last:border-0 hover:bg-slate-50/50">
                    <td className="py-3 font-semibold text-slate-800 flex items-center gap-2">
                      <span className="w-5 h-5 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center font-bold text-[10px]">
                        {idx + 1}
                      </span>
                      {rank.name}
                    </td>
                    <td className="py-3 text-center text-slate-700 font-bold">{rank.resolvedCount}</td>
                    <td className="py-3 text-right text-indigo-600 font-bold">
                      {rank.resolvedCount > 0 ? `${rank.avgResolutionHours.toFixed(1)} hrs` : "—"}
                    </td>
                  </tr>
                ))}
                {analytics.teamPerformance.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-slate-400 italic">
                      No resolved records available for this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ========================================================
          HEATMAP COMPONENT: WORKSPACE ACTION HEATMAP
         ======================================================== */}
      {isAdmin && (
        <div className="bg-white rounded-2xl border border-slate-200/95 p-6 shadow-sm mb-6 print:hidden">
          <div className="mb-4">
            <h3 className="font-bold text-slate-800 text-sm tracking-tight">Workspace Action Activity Grid</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Heatmap showing daily action intensity (ticket closures, registrations, and discussions) over the past 12 weeks
            </p>
          </div>
          <SVGActivityHeatmap data={analytics.users.registrations} />
        </div>
      )}

      {/* ========================================================
          QUICK ACTIONS SECTION
         ======================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mt-6 print:hidden">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 hover:shadow-md transition-shadow">
          <h4 className="font-bold text-slate-800 text-xs tracking-tight mb-1">Ticket board</h4>
          <p className="text-[11px] text-slate-400 mb-3">Process and move tickets across buckets</p>
          <Link
            href="/dashboard/board"
            className="inline-block px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-[10px] border border-slate-200"
          >
            Open Board
          </Link>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 hover:shadow-md transition-shadow">
          <h4 className="font-bold text-slate-800 text-xs tracking-tight mb-1">Schedule Sync</h4>
          <p className="text-[11px] text-slate-400 mb-3">Schedule video calls using calendar</p>
          <Link
            href="/dashboard/calendar"
            className="inline-block px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-[10px] border border-slate-200"
          >
            Calendar
          </Link>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 hover:shadow-md transition-shadow">
          <h4 className="font-bold text-slate-800 text-xs tracking-tight mb-1">Teammate Chats</h4>
          <p className="text-[11px] text-slate-400 mb-3">Collaborate directly or in group topics</p>
          <Link
            href="/dashboard/chat"
            className="inline-block px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-[10px] border border-slate-200"
          >
            Chats
          </Link>
        </div>

        {isAdmin && (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 hover:shadow-md transition-shadow">
            <h4 className="font-bold text-slate-800 text-xs tracking-tight mb-1">Onboard staff</h4>
            <p className="text-[11px] text-slate-400 mb-3">Manage directory and user accounts</p>
            <Link
              href="/dashboard/admin"
              className="inline-block px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-[10px] border border-slate-200"
            >
              Onboard User
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
