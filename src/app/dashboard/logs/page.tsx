"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Calendar,
  Clock,
  History,
  Monitor,
  Shield,
  ShieldAlert,
  User,
  Users,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  Search,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Filter,
  Layers,
  CalendarRange,
  Printer,
  ChevronLeft,
  ChevronRight,
  Info
} from "lucide-react";
import { format } from "date-fns";

interface LogEntry {
  id: string;
  userId: string | null;
  userName: string | null;
  userRole: string | null;
  actionType: string;
  moduleName: string;
  description: string;
  ipAddress: string | null;
  deviceInfo: string | null;
  timestamp: string;
}

interface PaginationInfo {
  page: number;
  limit: number;
  totalCount: number;
  totalPages: number;
}

interface Contacts {
  id: string;
  name: string;
  email: string;
  role: string;
}

export default function LogsPage() {
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedLog, setExpandedLog] = useState<string | null>(null);

  // Filters state
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [dateRange, setDateRange] = useState("all"); // all, today, week, month, custom
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  
  // Pagination
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    limit: 15,
    totalCount: 0,
    totalPages: 1
  });

  // Statistics
  const [stats, setStats] = useState({
    totalCount: 0,
    securityAlertCount: 0
  });

  // Filter options data
  const [contacts, setContacts] = useState<Contacts[]>([]);

  // Fetch Current User
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.user) {
          setCurrentUser(data.user);
        }
      })
      .catch((err) => console.error("Error fetching session:", err));

    // Fetch contacts for dropdown
    fetch("/api/contacts")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setContacts(data);
        }
      })
      .catch((err) => console.error("Error fetching contacts:", err));
  }, []);

  // Fetch Logs
  const fetchLogs = () => {
    setLoading(true);
    setError(null);

    // Build query params
    const params = new URLSearchParams();
    params.set("page", page.toString());
    params.set("limit", limit.toString());

    if (search) params.set("search", search);
    if (moduleFilter) params.set("moduleName", moduleFilter);
    if (actionFilter) params.set("actionType", actionFilter);
    if (userFilter) params.set("userId", userFilter);

    // Date range calculations
    if (dateRange === "today") {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      params.set("startDate", today.toISOString());
    } else if (dateRange === "week") {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      params.set("startDate", weekAgo.toISOString());
    } else if (dateRange === "month") {
      const monthAgo = new Date();
      monthAgo.setMonth(monthAgo.getMonth() - 1);
      params.set("startDate", monthAgo.toISOString());
    } else if (dateRange === "custom") {
      if (startDate) params.set("startDate", new Date(startDate).toISOString());
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        params.set("endDate", end.toISOString());
      }
    }

    fetch(`/api/logs?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load audit logs");
        return res.json();
      })
      .then((data) => {
        setLogs(data.logs || []);
        setPagination(data.pagination);
        setStats(data.stats);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  };

  // Trigger reload on filter/page changes
  useEffect(() => {
    fetchLogs();
  }, [page, limit, moduleFilter, actionFilter, userFilter, dateRange, startDate, endDate]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchLogs();
  };

  const handleResetFilters = () => {
    setSearch("");
    setModuleFilter("");
    setActionFilter("");
    setUserFilter("");
    setDateRange("all");
    setStartDate("");
    setEndDate("");
    setPage(1);
  };

  // Export Log Data
  const handleExport = (formatType: "csv" | "excel") => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (moduleFilter) params.set("moduleName", moduleFilter);
    if (actionFilter) params.set("actionType", actionFilter);
    if (userFilter) params.set("userId", userFilter);

    if (dateRange === "today") {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      params.set("startDate", today.toISOString());
    } else if (dateRange === "week") {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      params.set("startDate", weekAgo.toISOString());
    } else if (dateRange === "month") {
      const monthAgo = new Date();
      monthAgo.setMonth(monthAgo.getMonth() - 1);
      params.set("startDate", monthAgo.toISOString());
    } else if (dateRange === "custom") {
      if (startDate) params.set("startDate", new Date(startDate).toISOString());
      if (endDate) params.set("endDate", new Date(endDate).toISOString());
    }

    window.open(`/api/logs/export?${params.toString()}`);
  };

  const handlePrint = () => {
    window.print();
  };

  const toggleExpand = (id: string) => {
    setExpandedLog((prev) => (prev === id ? null : id));
  };

  const getModuleBadgeColor = (module: string) => {
    switch (module) {
      case "AUTH":
        return "bg-sky-50 text-sky-700 border-sky-200";
      case "MESSAGE":
        return "bg-purple-50 text-purple-700 border-purple-200";
      case "TICKET":
        return "bg-indigo-50 text-indigo-700 border-indigo-200";
      case "MEETING":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "ADMIN":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "FILE":
        return "bg-teal-50 text-teal-700 border-teal-200";
      case "SECURITY":
        return "bg-rose-50 text-rose-700 border-rose-200";
      default:
        return "bg-slate-50 text-slate-700 border-slate-200";
    }
  };

  const getActionTypeClass = (action: string) => {
    const upper = action.toUpperCase();
    if (
      upper.includes("FAIL") ||
      upper.includes("UNAUTHORIZED") ||
      upper.includes("VIOLATION") ||
      upper.includes("DEACTIVATE") ||
      upper.includes("DELETE")
    ) {
      return "bg-red-50 text-red-700 border-red-200 font-semibold";
    }
    if (upper.includes("CREATE") || upper.includes("CLOSE")) {
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    }
    if (upper.includes("EDIT") || upper.includes("UPDATE") || upper.includes("RENAME")) {
      return "bg-orange-50 text-orange-700 border-orange-200";
    }
    return "bg-slate-100 text-slate-700 border-slate-200";
  };

  // Role Access Scopes
  const canSeeOtherUsers = currentUser && ["SUPER_ADMIN", "ADMIN", "MANAGER", "SUPPORT_EXECUTIVE"].includes(currentUser.role);
  const showSecurityWarnings = currentUser && ["SUPER_ADMIN", "ADMIN"].includes(currentUser.role);

  return (
    <div className="p-8 h-full overflow-y-auto bg-slate-50 font-sans print:bg-white print:p-0">
      
      {/* Print-Only Report Header */}
      <div className="hidden print:block mb-8 border-b pb-4">
        <h1 className="text-3xl font-bold text-slate-900">Teams Hub Audit Logs Report</h1>
        <p className="text-sm text-slate-500 mt-2">
          Generated on: {format(new Date(), "PPPP p")} | Scope: {currentUser?.role} Mode
        </p>
      </div>

      {/* Screen Dashboard Header */}
      <div className="mb-8 flex flex-col md:flex-row md:items-center md:justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-650/20">
            <History size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Audit Logs & Compliance</h1>
            <p className="text-sm text-slate-500 mt-1">
              Secure, immutable system activity trail for security monitoring and audit readiness.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleExport("csv")}
            className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
          >
            <Download size={16} />
            Export CSV
          </button>
          <button
            onClick={() => handleExport("excel")}
            className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
          >
            <FileSpreadsheet size={16} />
            Excel
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
          >
            <Printer size={16} />
            Print Report
          </button>
          <button
            onClick={fetchLogs}
            className="p-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-650 transition"
            title="Refresh Logs"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Analytics Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8 print:hidden">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3.5 bg-indigo-50 rounded-xl text-indigo-600">
            <Activity size={20} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Total Actions</p>
            <h3 className="text-xl font-bold text-slate-800 mt-1">{stats.totalCount}</h3>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className={`p-3.5 rounded-xl ${stats.securityAlertCount > 0 ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"}`}>
            {stats.securityAlertCount > 0 ? <ShieldAlert size={20} /> : <ShieldCheck size={20} />}
          </div>
          <div>
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Security Alerts</p>
            <h3 className={`text-xl font-bold mt-1 ${stats.securityAlertCount > 0 ? "text-rose-600" : "text-slate-800"}`}>
              {stats.securityAlertCount}
            </h3>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3.5 bg-sky-50 rounded-xl text-sky-600">
            <Users size={20} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Account Role Scope</p>
            <h3 className="text-base font-bold text-slate-800 mt-1 truncate max-w-[150px]">
              {currentUser?.role?.replace("_", " ") || "Retrieving..."}
            </h3>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
          <div className="p-3.5 bg-emerald-50 rounded-xl text-emerald-600">
            <Shield size={20} />
          </div>
          <div>
            <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider">Log Status</p>
            <h3 className="text-sm font-bold text-emerald-600 mt-1.5 flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              Immutable Trail
            </h3>
          </div>
        </div>
      </div>

      {/* Interactive Filters Panel */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-6 print:hidden">
        <form onSubmit={handleSearchSubmit} className="space-y-4">
          <div className="flex flex-col lg:flex-row gap-4">
            
            {/* Search Input */}
            <div className="flex-1 relative">
              <span className="absolute left-3 top-3.5 text-slate-400">
                <Search size={18} />
              </span>
              <input
                type="text"
                placeholder="Search audit trail by description, username, roles, action..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 text-sm outline-none transition"
              />
            </div>

            <div className="flex gap-2 shrink-0">
              <button
                type="submit"
                className="px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition shadow-md shadow-indigo-600/10 cursor-pointer"
              >
                Search
              </button>
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-2">
            
            {/* Module Filter */}
            <div>
              <label className="text-xs text-slate-400 font-bold block mb-1.5 uppercase tracking-wide">Module</label>
              <div className="relative">
                <select
                  value={moduleFilter}
                  onChange={(e) => setModuleFilter(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white appearance-none cursor-pointer"
                >
                  <option value="">All Modules</option>
                  <option value="AUTH">AUTH (Authentication)</option>
                  <option value="MESSAGE">MESSAGE (Communication)</option>
                  <option value="TICKET">TICKET (Service Desk)</option>
                  <option value="MEETING">MEETING (Collab/Calls)</option>
                  <option value="ADMIN">ADMIN (Account Config)</option>
                  <option value="FILE">FILE (Document Mgmt)</option>
                  <option value="SECURITY">SECURITY (Guardrails)</option>
                </select>
                <span className="absolute right-3 top-3.5 text-slate-400 pointer-events-none">
                  <ChevronDown size={14} />
                </span>
              </div>
            </div>

            {/* User Filter (visible only to managers/admins) */}
            <div>
              <label className="text-xs text-slate-400 font-bold block mb-1.5 uppercase tracking-wide">Actor / User</label>
              <div className="relative">
                <select
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                  disabled={!canSeeOtherUsers}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white appearance-none disabled:opacity-50 cursor-pointer"
                >
                  <option value="">{canSeeOtherUsers ? "All Users" : "Personal Activities"}</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.role.replace("_", " ").toLowerCase()})
                    </option>
                  ))}
                </select>
                <span className="absolute right-3 top-3.5 text-slate-400 pointer-events-none">
                  <ChevronDown size={14} />
                </span>
              </div>
            </div>

            {/* Date Range Preselect */}
            <div>
              <label className="text-xs text-slate-400 font-bold block mb-1.5 uppercase tracking-wide">Time Period</label>
              <div className="relative">
                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white appearance-none cursor-pointer"
                >
                  <option value="all">All-time Trail</option>
                  <option value="today">Today / Daily Report</option>
                  <option value="week">Weekly Report (Last 7d)</option>
                  <option value="month">Monthly Report (Last 30d)</option>
                  <option value="custom">Custom Date Range...</option>
                </select>
                <span className="absolute right-3 top-3.5 text-slate-400 pointer-events-none">
                  <ChevronDown size={14} />
                </span>
              </div>
            </div>

            {/* Action filter */}
            <div>
              <label className="text-xs text-slate-400 font-bold block mb-1.5 uppercase tracking-wide">Trigger Action</label>
              <div className="relative">
                <select
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white appearance-none cursor-pointer"
                >
                  <option value="">All Actions</option>
                  <option value="USER_LOGIN">User Login</option>
                  <option value="USER_LOGOUT">User Logout</option>
                  <option value="FAILED_LOGIN_ATTEMPT">Failed Login Attempts</option>
                  <option value="ACCOUNT_CREATION">Account Creation</option>
                  <option value="ACCOUNT_DEACTIVATION">Account Deactivation</option>
                  <option value="TICKET_CREATION">Ticket Creation</option>
                  <option value="TICKET_CLOSED">Ticket Closed</option>
                  <option value="TICKET_REOPENED">Ticket Reopened</option>
                  <option value="FILE_UPLOAD">File Upload</option>
                  <option value="FILE_DELETE">File Delete</option>
                  <option value="MESSAGE_EDITED">Message Edited</option>
                  <option value="MESSAGE_DELETED">Message Deleted</option>
                </select>
                <span className="absolute right-3 top-3.5 text-slate-400 pointer-events-none">
                  <ChevronDown size={14} />
                </span>
              </div>
            </div>
          </div>

          {/* Custom Date Picker inputs */}
          {dateRange === "custom" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 animate-fadeIn">
              <div>
                <label className="text-xs text-slate-400 font-bold block mb-1">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 font-bold block mb-1">End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white"
                />
              </div>
            </div>
          )}
        </form>
      </div>

      {/* Main Audit Trail List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mb-6">
        
        {loading && (
          <div className="flex flex-col items-center justify-center p-24 gap-3 text-slate-400">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
            <p className="text-sm font-semibold">Decrypting compliance database audit logs...</p>
          </div>
        )}

        {!loading && error && (
          <div className="p-8 text-center text-red-500">
            <ShieldAlert className="mx-auto mb-2 opacity-50 text-red-500" size={32} />
            <p className="text-sm font-semibold">{error}</p>
          </div>
        )}

        {!loading && !error && logs.length === 0 && (
          <div className="p-20 text-center text-slate-400">
            <Shield className="mx-auto mb-4 opacity-20 text-indigo-600" size={48} />
            <h3 className="font-bold text-slate-800 text-base mb-1">No logs found</h3>
            <p className="text-sm text-slate-500 max-w-sm mx-auto mt-1">
              There are no audit events matching the selected filters.
            </p>
          </div>
        )}

        {!loading && !error && logs.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-bold tracking-wider print:bg-slate-100">
                <tr>
                  <th className="px-6 py-4">Timestamp</th>
                  <th className="px-6 py-4">Actor</th>
                  <th className="px-6 py-4">Module</th>
                  <th className="px-6 py-4">Trigger / Action</th>
                  <th className="px-6 py-4">Description</th>
                  <th className="px-6 py-4 text-right print:hidden">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {logs.map((log) => {
                  const logDate = format(new Date(log.timestamp), "PP p");
                  const isExpanded = expandedLog === log.id;
                  const isAlert =
                    log.moduleName === "SECURITY" ||
                    log.actionType.includes("FAILED") ||
                    log.actionType.includes("DELETE");

                  return (
                    <div key={log.id} className="contents">
                      <tr
                        className={`hover:bg-slate-55/40 transition-colors ${
                          isAlert ? "bg-rose-50/10 hover:bg-rose-50/20" : ""
                        }`}
                      >
                        <td className="px-6 py-4.5 text-xs text-slate-400 font-medium whitespace-nowrap">
                          {logDate}
                        </td>
                        <td className="px-6 py-4.5 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 bg-slate-100 text-slate-600 rounded-full flex items-center justify-center font-bold text-xs">
                              {log.userName ? log.userName.slice(0, 2).toUpperCase() : "S"}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-800 text-xs">
                                {log.userName || "System Process"}
                              </p>
                              <p className="text-[9px] text-slate-400 tracking-wide font-medium">
                                {log.userRole?.replace("_", " ") || "SYSTEM"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4.5 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] border font-bold ${getModuleBadgeColor(log.moduleName)}`}>
                            {log.moduleName}
                          </span>
                        </td>
                        <td className="px-6 py-4.5 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] border font-semibold ${getActionTypeClass(log.actionType)}`}>
                            {log.actionType.replace(/_/g, " ").toLowerCase()}
                          </span>
                        </td>
                        <td className="px-6 py-4.5 max-w-sm">
                          <p className="text-xs text-slate-700 font-medium leading-relaxed truncate">
                            {log.description}
                          </p>
                        </td>
                        <td className="px-6 py-4.5 text-right whitespace-nowrap print:hidden">
                          <button
                            type="button"
                            onClick={() => toggleExpand(log.id)}
                            className="p-1 hover:bg-slate-150 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                        </td>
                      </tr>

                      {/* Expandable Device / IP details */}
                      {isExpanded && (
                        <tr className="bg-slate-50/50 border-t border-b border-slate-100/80 print:hidden">
                          <td colSpan={6} className="px-8 py-4 text-xs">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-slate-500 font-medium">
                              <div>
                                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">IP Address</p>
                                <p className="font-mono text-slate-700">{log.ipAddress || "Not Available (System Event)"}</p>
                              </div>
                              <div className="md:col-span-2">
                                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Device / Agent Signature</p>
                                <p className="text-slate-600 truncate max-w-xl" title={log.deviceInfo || "N/A"}>
                                  {log.deviceInfo || "N/A"}
                                </p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </div>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Dashboard Pagination */}
        {!loading && !error && logs.length > 0 && (
          <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden">
            <div className="text-xs text-slate-500 font-medium">
              Showing <span className="font-bold text-slate-700">{(page - 1) * limit + 1}</span> to{" "}
              <span className="font-bold text-slate-700">
                {Math.min(page * limit, pagination.totalCount)}
              </span>{" "}
              of <span className="font-bold text-slate-700">{pagination.totalCount}</span> logs
            </div>

            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                <span>Logs per page:</span>
                <select
                  value={limit}
                  onChange={(e) => {
                    setLimit(parseInt(e.target.value, 10));
                    setPage(1);
                  }}
                  className="bg-white border border-slate-200 rounded px-1.5 py-0.5 outline-none cursor-pointer"
                >
                  <option value="15">15</option>
                  <option value="30">30</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                </select>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage((p) => Math.max(p - 1, 1))}
                  disabled={page === 1}
                  className="p-1 bg-white border border-slate-200 rounded-md hover:bg-slate-50 text-slate-500 disabled:opacity-50 transition cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
                <div className="text-xs text-slate-500 font-semibold px-2">
                  Page {page} of {pagination.totalPages || 1}
                </div>
                <button
                  onClick={() => setPage((p) => Math.min(p + 1, pagination.totalPages))}
                  disabled={page === pagination.totalPages}
                  className="p-1 bg-white border border-slate-200 rounded-md hover:bg-slate-50 text-slate-500 disabled:opacity-50 transition cursor-pointer"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Compliance Notice Footer */}
      <div className="bg-slate-100 rounded-xl p-4 border border-slate-200/80 flex items-start gap-3 text-slate-500 max-w-5xl print:hidden">
        <Info size={16} className="shrink-0 text-slate-400 mt-0.5" />
        <p className="text-xs leading-relaxed">
          <strong className="text-slate-700">Immutable Cryptographic Trail:</strong> These logs are write-only records. Standard database operations are restricted to prevent any alteration, editing, or deletion of log entries by users of any privilege level to ensure maximum compliance, security accountability, and data integrity.
        </p>
      </div>
    </div>
  );
}
