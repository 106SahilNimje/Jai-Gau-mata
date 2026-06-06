"use client";

import { useEffect, useState, useRef } from "react";
import {
  Search,
  Filter,
  User,
  FileText,
  Ticket,
  Users,
  MessageSquare,
  TrendingUp,
  History,
  AlertCircle,
  Clock,
  X,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Lock,
  Download,
  ExternalLink,
  Calendar
} from "lucide-react";
import { getRoleTheme } from "@/lib/role-theme";
import { getFileSizeString, getFileCategory } from "@/lib/file-validation";
import { roleLabels } from "@/lib/utils";

interface SearchResult {
  messages: any[];
  files: any[];
  tickets: any[];
  users: any[];
  pagination: {
    page: number;
    limit: number;
    totalMessages: number;
    totalFiles: number;
    totalTickets: number;
    totalUsers: number;
    totalResults: number;
  };
}

interface AnalyticsData {
  totalSearches: number;
  failedSearches: number;
  topKeywords: { word: string; count: number }[];
  activityLogs: any[];
  chartData: { date: string; count: number }[];
}

export default function SearchDashboardPage() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [contacts, setContacts] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState("all"); // 'all' | 'messages' | 'files' | 'tickets' | 'users' | 'analytics'
  const [loading, setLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(true);

  // Filters State
  const [filterUser, setFilterUser] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterConvType, setFilterConvType] = useState("");
  const [filterTicketId, setFilterTicketId] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");
  const [filterFileType, setFilterFileType] = useState("");
  const [filterMessageType, setFilterMessageType] = useState("");
  const [filterSender, setFilterSender] = useState("");

  // Pagination State
  const [page, setPage] = useState(1);
  const [limit] = useState(15);
  const skip = (page - 1) * limit;

  // Results State
  const [results, setResults] = useState<SearchResult>({
    messages: [],
    files: [],
    tickets: [],
    users: [],
    pagination: {
      page: 1,
      limit: 15,
      totalMessages: 0,
      totalFiles: 0,
      totalTickets: 0,
      totalUsers: 0,
      totalResults: 0,
    },
  });

  // Admin Analytics State
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Debounce query search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1); // Reset page on query edit
    }, 400);

    return () => clearTimeout(handler);
  }, [query]);

  // Load Bootstrap Data (User & Contacts)
  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setCurrentUser(d.user))
      .catch((err) => console.error("Error fetching me", err));

    fetch("/api/contacts")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d)) setContacts(d);
      })
      .catch((err) => console.error("Error fetching contacts", err));
  }, []);

  // Fetch search results from backend API
  const fetchSearchResults = () => {
    setLoading(true);
    const params = new URLSearchParams({
      q: debouncedQuery,
      page: String(page),
      limit: String(limit),
    });

    if (filterUser) params.append("user", filterUser);
    if (filterRole) params.append("role", filterRole);
    if (filterConvType) params.append("type", filterConvType);
    if (filterTicketId) params.append("ticketId", filterTicketId);
    if (filterStartDate) params.append("startDate", filterStartDate);
    if (filterEndDate) params.append("endDate", filterEndDate);
    if (filterFileType) params.append("fileType", filterFileType);
    if (filterMessageType) params.append("messageType", filterMessageType);
    if (filterSender) params.append("sender", filterSender);

    fetch(`/api/search?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (data && !data.error) {
          setResults(data);
        }
      })
      .catch((err) => console.error("Search error", err))
      .finally(() => setLoading(false));
  };

  // Fetch analytics if admin/super_admin on select tab
  const fetchAnalyticsData = () => {
    setAnalyticsLoading(true);
    fetch("/api/search/analytics")
      .then((r) => r.json())
      .then((data) => {
        if (data && !data.error) {
          setAnalytics(data);
        }
      })
      .catch((err) => console.error("Analytics fetch error", err))
      .finally(() => setAnalyticsLoading(false));
  };

  useEffect(() => {
    if (activeTab === "analytics") {
      fetchAnalyticsData();
    } else {
      fetchSearchResults();
    }
  }, [
    debouncedQuery,
    page,
    filterUser,
    filterRole,
    filterConvType,
    filterTicketId,
    filterStartDate,
    filterEndDate,
    filterFileType,
    filterMessageType,
    filterSender,
    activeTab,
  ]);

  const resetFilters = () => {
    setFilterUser("");
    setFilterRole("");
    setFilterConvType("");
    setFilterTicketId("");
    setFilterStartDate("");
    setFilterEndDate("");
    setFilterFileType("");
    setFilterMessageType("");
    setFilterSender("");
    setPage(1);
  };

  const isAdmin = currentUser?.role === "ADMIN" || currentUser?.role === "SUPER_ADMIN";

  function highlightKeyword(text: string, keyword: string) {
    if (!keyword || !text) return text;
    const parts = String(text).split(new RegExp(`(${escapeRegExp(keyword)})`, "gi"));
    return (
      <>
        {parts.map((part, i) =>
          part.toLowerCase() === keyword.toLowerCase() ? (
            <mark key={i} className="bg-yellow-200 text-yellow-950 font-semibold px-0.5 rounded">
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </>
    );
  }

  function escapeRegExp(string: string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function getFileCategoryIcon(type: string, name: string) {
    const cat = getFileCategory(type, name);
    switch (cat) {
      case "image":
        return "🖼️";
      case "video":
        return "🎥";
      case "audio":
        return "🎵";
      default:
        return "📎";
    }
  }

  return (
    <div className="p-6 max-w-7xl mx-auto flex-1 flex flex-col min-h-0 bg-slate-50">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6 shrink-0">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Search className="text-indigo-600 w-8 h-8" />
            Global Search Engine
          </h1>
          <p className="text-slate-500 mt-1">
            Search messages, files, tickets, user profiles, and view search insights.
          </p>
        </div>
      </div>

      {/* Main Search Panel */}
      <div className="flex flex-col lg:flex-row gap-6 flex-1 min-h-0">
        
        {/* LEFT: Search Controls & Results */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 space-y-4">
          
          {/* Top Search Bar & Tabs */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 shrink-0 space-y-4">
            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input
                  type="text"
                  placeholder="Type keywords to search..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="w-full pl-12 pr-10 py-3 border border-slate-200 rounded-xl text-base bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition-all font-medium"
                />
                {query && (
                  <button
                    onClick={() => setQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-200 rounded-full text-slate-400 hover:text-slate-600"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <button
                onClick={() => setShowFilters(!showFilters)}
                className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-semibold transition-all ${
                  showFilters
                    ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                <SlidersHorizontal size={18} />
                Filters
              </button>
            </div>

            {/* Category Tab Menu */}
            <div className="flex border-b border-slate-200 overflow-x-auto scrollbar-none gap-2">
              <button
                onClick={() => { setActiveTab("all"); setPage(1); }}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === "all"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                All Results ({results.pagination.totalResults})
              </button>
              <button
                onClick={() => { setActiveTab("messages"); setPage(1); }}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === "messages"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                Messages ({results.pagination.totalMessages})
              </button>
              <button
                onClick={() => { setActiveTab("files"); setPage(1); }}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === "files"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                Files ({results.pagination.totalFiles})
              </button>
              <button
                onClick={() => { setActiveTab("tickets"); setPage(1); }}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === "tickets"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                Tickets ({results.pagination.totalTickets})
              </button>
              <button
                onClick={() => { setActiveTab("users"); setPage(1); }}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === "users"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-900"
                }`}
              >
                Directory ({results.pagination.totalUsers})
              </button>
              {isAdmin && (
                <button
                  onClick={() => { setActiveTab("analytics"); }}
                  className={`pb-3 px-4 text-sm font-semibold border-b-2 whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                    activeTab === "analytics"
                      ? "border-amber-500 text-amber-600 font-bold"
                      : "border-transparent text-amber-600/80 hover:text-amber-700"
                  }`}
                >
                  <TrendingUp size={15} />
                  Admin Analytics
                </button>
              )}
            </div>
          </div>

          {/* Results Lists */}
          <div className="flex-1 overflow-y-auto min-h-0 pr-1 space-y-4">
            {loading ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
                <div className="animate-pulse flex flex-col items-center justify-center space-y-2">
                  <div className="h-6 w-32 bg-slate-200 rounded"></div>
                  <div className="h-4 w-48 bg-slate-200 rounded"></div>
                </div>
              </div>
            ) : activeTab === "analytics" ? (
              /* ADMIN ANALYTICS PANEL VIEW */
              <AdminAnalyticsPanel 
                analytics={analytics} 
                analyticsLoading={analyticsLoading} 
                fetchAnalyticsData={fetchAnalyticsData} 
              />
            ) : (
              /* RESULTS ITEMS VIEW */
              <>
                {/* 1. MESSAGES */}
                {(activeTab === "all" || activeTab === "messages") && results.messages.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-400 tracking-wider uppercase flex items-center gap-1">
                      <MessageSquare size={14} /> Messages
                    </h3>
                    <div className="grid gap-3">
                      {results.messages.map((msg) => {
                        const theme = getRoleTheme(msg.sender.role);
                        return (
                          <div
                            key={msg.id}
                            className="bg-white hover:bg-indigo-50/20 border border-slate-200 rounded-xl p-4 transition-all shadow-sm flex flex-col md:flex-row justify-between md:items-start gap-4"
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className={`font-bold ${theme.accent} flex items-center gap-1`}>
                                  {theme.emoji} {msg.sender.name}
                                </span>
                                <span className="text-slate-400">in</span>
                                <span className="font-semibold text-slate-700 inline-flex items-center gap-1 bg-slate-100 px-2 py-0.5 rounded text-[10px]">
                                  💬 {msg.conversation.name || (msg.conversation.type === "DIRECT" ? "Direct Chat" : "Group Chat")}
                                </span>
                                <span className="text-slate-400">·</span>
                                <span className="text-slate-400">{new Date(msg.createdAt).toLocaleString()}</span>
                              </div>
                              <p className="text-slate-800 text-sm break-words leading-relaxed whitespace-pre-wrap">
                                {highlightKeyword(msg.content, debouncedQuery)}
                              </p>
                              {msg.fileName && (
                                <div className="inline-flex items-center gap-1 bg-slate-100 px-2 py-1 rounded text-xs text-slate-600 font-medium">
                                  {getFileCategoryIcon(msg.fileType || "", msg.fileName)} {msg.fileName}
                                </div>
                              )}
                            </div>
                            <a
                              href={`/dashboard/chat?c=${msg.conversation.id}`}
                              className="text-xs text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1 shrink-0 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition-colors select-none self-end md:self-start border border-indigo-100 hover:no-underline"
                            >
                              Go to chat <ExternalLink size={12} />
                            </a>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. FILES */}
                {(activeTab === "all" || activeTab === "files") && results.files.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-400 tracking-wider uppercase flex items-center gap-1">
                      <FileText size={14} /> Shared Files
                    </h3>
                    <div className="grid gap-3">
                      {results.files.map((file) => (
                        <div
                          key={file.id}
                          className="bg-white hover:bg-indigo-50/20 border border-slate-200 rounded-xl p-4 transition-all shadow-sm flex flex-col md:flex-row justify-between md:items-center gap-4"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-xl shrink-0">
                              {getFileCategoryIcon(file.type, file.name)}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-slate-800 text-sm truncate">
                                {highlightKeyword(file.name, debouncedQuery)}
                              </h4>
                              <p className="text-xs text-slate-400 mt-0.5">
                                {getFileSizeString(file.size)} · By {file.uploadedBy.name} · {new Date(file.createdAt).toLocaleDateString()}
                              </p>
                              <div className="mt-1 flex gap-2">
                                {file.ticket && (
                                  <a
                                    href={`/dashboard/tickets/${file.ticket.id}`}
                                    className="text-[10px] bg-slate-100 text-slate-600 font-semibold px-2 py-0.5 rounded hover:bg-slate-200 hover:no-underline"
                                  >
                                    🎫 Ticket: {file.ticket.title}
                                  </a>
                                )}
                                {file.message && (
                                  <a
                                    href={`/dashboard/chat?c=${file.message.conversationId}`}
                                    className="text-[10px] bg-indigo-50 text-indigo-600 font-semibold px-2 py-0.5 rounded hover:bg-indigo-100 hover:no-underline"
                                  >
                                    💬 Chat Link
                                  </a>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex gap-2 self-end md:self-center shrink-0">
                            <a
                              href={`${file.url}?download=true`}
                              className="p-2 border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 text-slate-600 rounded-lg transition-colors"
                              title="Download File"
                            >
                              <Download size={16} />
                            </a>
                            {file.message && (
                              <a
                                href={`/dashboard/chat?c=${file.message.conversationId}`}
                                className="p-2 border border-slate-200 hover:border-indigo-300 bg-white hover:bg-indigo-50 text-indigo-600 rounded-lg transition-colors"
                                title="Open Chat"
                              >
                                <ExternalLink size={16} />
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 3. TICKETS */}
                {(activeTab === "all" || activeTab === "tickets") && results.tickets.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-400 tracking-wider uppercase flex items-center gap-1">
                      <Ticket size={14} /> Tickets
                    </h3>
                    <div className="grid gap-3">
                      {results.tickets.map((ticket) => (
                        <div
                          key={ticket.id}
                          className="bg-white hover:bg-indigo-50/20 border border-slate-200 rounded-xl p-4 transition-all shadow-sm flex flex-col md:flex-row justify-between md:items-start gap-4"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="bg-slate-200 text-slate-700 font-bold px-2 py-0.5 rounded">
                                #{ticket.id.slice(-6).toUpperCase()}
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                ticket.status === "OPEN" ? "bg-blue-100 text-blue-800" :
                                ticket.status === "IN_PROGRESS" ? "bg-yellow-100 text-yellow-800" :
                                ticket.status === "RESOLVED" ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"
                              }`}>
                                {ticket.status}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-400">Created by {ticket.createdBy.name}</span>
                            </div>
                            <h4 className="font-extrabold text-slate-800 text-sm">
                              {highlightKeyword(ticket.title, debouncedQuery)}
                            </h4>
                            <p className="text-slate-500 text-xs line-clamp-2">
                              {highlightKeyword(ticket.description, debouncedQuery)}
                            </p>
                          </div>
                          <a
                            href={`/dashboard/tickets/${ticket.id}`}
                            className="text-xs text-indigo-600 hover:text-indigo-800 font-bold flex items-center gap-1 shrink-0 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg transition-colors border border-indigo-100 hover:no-underline self-end md:self-start"
                          >
                            Open Ticket <ExternalLink size={12} />
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4. DIRECTORY USERS */}
                {(activeTab === "all" || activeTab === "users") && results.users.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-400 tracking-wider uppercase flex items-center gap-1">
                      <Users size={14} /> User Directory
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {results.users.map((user) => {
                        const theme = getRoleTheme(user.role);
                        return (
                          <div
                            key={user.id}
                            className="bg-white hover:border-slate-300 border border-slate-200 rounded-xl p-4 transition-all shadow-sm flex items-center gap-3"
                          >
                            <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 ${theme.avatarBg}`}>
                              {user.name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-slate-800 text-sm truncate">
                                {highlightKeyword(user.name, debouncedQuery)}
                              </h4>
                              <p className="text-xs text-slate-400 truncate">{user.email}</p>
                              <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded mt-1 ${theme.avatarBg} bg-opacity-10 ${theme.accent}`}>
                                {theme.emoji} {roleLabels[user.role] || user.role}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Empty State */}
                {results.pagination.totalResults === 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center flex flex-col items-center justify-center">
                    <AlertCircle size={48} className="text-slate-300 mb-3" />
                    <h4 className="font-bold text-slate-700 text-lg">No Results Found</h4>
                    <p className="text-slate-400 text-sm mt-1 max-w-sm">
                      We couldn&apos;t find anything matching your search. Try adjusting your search query or filters.
                    </p>
                  </div>
                )}

                {/* PAGINATION CONTROLS */}
                {results.pagination.totalResults > 0 && (
                  <div className="flex items-center justify-between bg-white px-4 py-3 border border-slate-200 rounded-xl shadow-sm shrink-0">
                    <div className="text-xs text-slate-500 font-semibold">
                      Showing results {skip + 1} - {Math.min(skip + limit, results.pagination.totalResults)} of {results.pagination.totalResults}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setPage(p => Math.max(1, p - 1))}
                        disabled={page === 1}
                        className="p-1.5 border border-slate-200 rounded bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-600 shrink-0"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <button
                        onClick={() => setPage(p => p + 1)}
                        disabled={skip + limit >= results.pagination.totalResults}
                        className="p-1.5 border border-slate-200 rounded bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-600 shrink-0"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* RIGHT: Advanced Filters Drawer/Sidebar */}
        {showFilters && activeTab !== "analytics" && (
          <aside className="w-full lg:w-72 shrink-0 bg-white border border-slate-200 shadow-sm rounded-2xl p-5 h-fit space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-slate-900 flex items-center gap-1.5">
                <Filter className="text-indigo-600 w-5 h-5" />
                Advanced Filters
              </h3>
              <button
                onClick={resetFilters}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
              >
                Reset All
              </button>
            </div>

            <div className="space-y-4 text-sm">
              {/* Date Filters */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  Date Range
                </label>
                <div className="space-y-2">
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                    <input
                      type="date"
                      value={filterStartDate}
                      onChange={(e) => setFilterStartDate(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
                    <input
                      type="date"
                      value={filterEndDate}
                      onChange={(e) => setFilterEndDate(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Sender Filter */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  Sender / Uploader
                </label>
                <select
                  value={filterSender}
                  onChange={(e) => { setFilterSender(e.target.value); setFilterUser(e.target.value); }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none"
                >
                  <option value="">Any Sender</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({roleLabels[c.role] || c.role})
                    </option>
                  ))}
                </select>
              </div>

              {/* Message Type Filter */}
              {(activeTab === "all" || activeTab === "messages") && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                    Message Type
                  </label>
                  <select
                    value={filterMessageType}
                    onChange={(e) => setFilterMessageType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none"
                  >
                    <option value="">Any Message Type</option>
                    <option value="text">📄 Plain Text</option>
                    <option value="file">📎 File Attachment</option>
                    <option value="voice">🎤 Voice Note</option>
                  </select>
                </div>
              )}

              {/* Chat Type Filter */}
              {(activeTab === "all" || activeTab === "messages") && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                    Conversation Type
                  </label>
                  <select
                    value={filterConvType}
                    onChange={(e) => setFilterConvType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none"
                  >
                    <option value="">Any Type</option>
                    <option value="DIRECT">Direct Chats (1:1)</option>
                    <option value="GROUP">Group Chats</option>
                  </select>
                </div>
              )}

              {/* File Category Filter */}
              {(activeTab === "all" || activeTab === "files") && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                    File Type
                  </label>
                  <select
                    value={filterFileType}
                    onChange={(e) => setFilterFileType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none"
                  >
                    <option value="">Any File Category</option>
                    <option value="image">🖼️ Images</option>
                    <option value="video">🎥 Videos</option>
                    <option value="audio">🎵 Audio Tracks</option>
                    <option value="pdf">📄 PDFs</option>
                    <option value="document">📝 Documents</option>
                    <option value="archive">📦 Archives (.zip, .rar)</option>
                  </select>
                </div>
              )}

              {/* Ticket ID Filter */}
              {(activeTab === "all" || activeTab === "tickets" || activeTab === "files") && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                    Ticket Number
                  </label>
                  <input
                    type="text"
                    placeholder="Search by Ticket ID..."
                    value={filterTicketId}
                    onChange={(e) => setFilterTicketId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none"
                  />
                </div>
              )}

              {/* Role Filter */}
              {activeTab === "users" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                    Role Directory
                  </label>
                  <select
                    value={filterRole}
                    onChange={(e) => setFilterRole(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:bg-white focus:outline-none"
                  >
                    <option value="">Any Role</option>
                    <option value="SUPER_ADMIN">Super Admin</option>
                    <option value="ADMIN">Admin</option>
                    <option value="MANAGER">Manager</option>
                    <option value="DEVELOPER">Developer</option>
                    <option value="SUPPORT_EXECUTIVE">Support</option>
                    <option value="CLIENT">Client</option>
                  </select>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

/* ADMIN ANALYTICS COMPONENT */
interface AdminAnalyticsPanelProps {
  analytics: AnalyticsData | null;
  analyticsLoading: boolean;
  fetchAnalyticsData: () => void;
}

function AdminAnalyticsPanel({ analytics, analyticsLoading, fetchAnalyticsData }: AdminAnalyticsPanelProps) {
  if (analyticsLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
        Loading analytics monitoring logs...
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
        <Lock className="text-amber-500 w-12 h-12 mx-auto mb-3" />
        <h4 className="font-bold text-slate-800 text-lg">Access Restrained</h4>
        <p className="text-slate-400 text-sm mt-1">Failed to fetch search insights.</p>
        <button
          onClick={fetchAnalyticsData}
          className="mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition-colors"
        >
          Retry Load
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Counters grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex justify-between items-center text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Total Searches</span>
            <Search size={18} className="text-indigo-500" />
          </div>
          <div className="text-3xl font-extrabold text-slate-800 mt-2">
            {analytics.totalSearches}
          </div>
          <p className="text-[10px] text-slate-400 mt-1">Accumulated query history logs</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex justify-between items-center text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Failed Queries</span>
            <AlertCircle size={18} className="text-red-500" />
          </div>
          <div className="text-3xl font-extrabold text-red-600 mt-2">
            {analytics.failedSearches}
          </div>
          <p className="text-[10px] text-slate-400 mt-1">Zero result or error counts</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex justify-between items-center text-slate-400">
            <span className="text-xs font-bold uppercase tracking-wider">Success Rate</span>
            <TrendingUp size={18} className="text-green-500" />
          </div>
          <div className="text-3xl font-extrabold text-green-600 mt-2">
            {analytics.totalSearches > 0
              ? `${Math.round(((analytics.totalSearches - analytics.failedSearches) / analytics.totalSearches) * 100)}%`
              : "100%"}
          </div>
          <p className="text-[10px] text-slate-400 mt-1">Effective queries percentage</p>
        </div>
      </div>

      {/* Popular terms & volume chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Popular Keywords */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col">
          <h4 className="font-extrabold text-slate-900 text-sm mb-4 flex items-center gap-1.5 border-b border-slate-100 pb-2">
            <TrendingUp size={16} className="text-indigo-600" />
            Top Searched Keywords
          </h4>
          <div className="flex-1 space-y-3">
            {analytics.topKeywords.length === 0 ? (
              <p className="text-slate-400 text-xs text-center py-6">No search query analytics recorded.</p>
            ) : (
              analytics.topKeywords.map((item, idx) => (
                <div key={item.word} className="flex items-center justify-between text-xs font-semibold">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-300 font-bold">#{idx + 1}</span>
                    <span className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg">
                      {item.word}
                    </span>
                  </div>
                  <span className="text-slate-400 font-bold">{item.count} times</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Volume Over Past 7 Days */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col">
          <h4 className="font-extrabold text-slate-900 text-sm mb-4 flex items-center gap-1.5 border-b border-slate-100 pb-2">
            <Clock size={16} className="text-indigo-600" />
            Search Activity (Past 7 Days)
          </h4>
          <div className="flex-1 flex items-end justify-between gap-1.5 h-40 pt-4 px-2">
            {analytics.chartData.map((day) => {
              const maxVal = Math.max(...analytics.chartData.map(d => d.count), 1);
              const heightPct = (day.count / maxVal) * 100;
              return (
                <div key={day.date} className="flex-1 flex flex-col items-center group">
                  <div className="text-[9px] font-bold text-indigo-600 mb-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {day.count}
                  </div>
                  <div 
                    className="w-full bg-indigo-500 group-hover:bg-indigo-600 rounded-t transition-all" 
                    style={{ height: `${Math.max(5, heightPct)}%` }} 
                  />
                  <div className="text-[9px] text-slate-400 font-semibold mt-2 -rotate-12 translate-y-1">
                    {day.date.slice(5)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Query logs list */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
        <h4 className="font-extrabold text-slate-900 text-sm mb-4 flex items-center gap-1.5 border-b border-slate-100 pb-2">
          <History size={16} className="text-indigo-600" />
          Recent Search Logs
        </h4>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-2">User</th>
                <th className="px-4 py-2">Query</th>
                <th className="px-4 py-2">Matches</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
              {analytics.activityLogs.slice(0, 25).map((log) => (
                <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-2.5 truncate max-w-[150px]" title={log.user.email}>
                    {log.user.name}
                  </td>
                  <td className="px-4 py-2.5 italic">
                    {log.query ? `"${log.query}"` : <span className="text-slate-300">empty</span>}
                  </td>
                  <td className="px-4 py-2.5 font-bold text-slate-500">{log.resultsCount}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                      log.status === "SUCCESS" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
                    }`}>
                      {log.status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
