"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Calendar,
  Clock,
  History,
  Monitor,
  Phone,
  Shield,
  ShieldAlert,
  User,
  Users,
  Video,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import { formatDistanceToNow, format } from "date-fns";

interface Participant {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

interface ActivityLog {
  id: string;
  userId: string;
  userName: string;
  activityType: string;
  details: string | null;
  timestamp: string;
}

interface CallSession {
  id: string;
  conversationId: string | null;
  isGroup: boolean;
  startedById: string;
  startedAt: string;
  endedAt: string | null;
  participants: Participant[];
  activityLogs: ActivityLog[];
}

export default function LogsPage() {
  const [sessions, setSessions] = useState<CallSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSession, setExpandedSession] = useState<string | null>(null);

  // Message Activity Logs States
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [msgLogs, setMsgLogs] = useState<any[]>([]);
  const [msgLogsLoading, setMsgLogsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"calls" | "messages">("calls");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.user) {
          setCurrentUser(data.user);
        }
      })
      .catch((err) => console.error("Error fetching user session:", err));

    fetch("/api/calls/logs")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load logs");
        return res.json();
      })
      .then((data) => {
        setSessions(data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (activeTab === "messages" && msgLogs.length === 0) {
      setMsgLogsLoading(true);
      fetch("/api/chat/logs")
        .then((res) => {
          if (!res.ok) throw new Error("Failed to load message audit logs");
          return res.json();
        })
        .then((data) => {
          setMsgLogs(data);
          setMsgLogsLoading(false);
        })
        .catch((err) => {
          console.error("Failed to load message activity logs:", err);
          setMsgLogsLoading(false);
        });
    }
  }, [activeTab, msgLogs.length]);

  const toggleExpand = (id: string) => {
    setExpandedSession((prev) => (prev === id ? null : id));
  };

  const getDurationString = (start: string, end: string | null) => {
    if (!end) return "Active / In Progress";
    const diffMs = new Date(end).getTime() - new Date(start).getTime();
    const totalSecs = Math.floor(diffMs / 1000);
    const hours = Math.floor(totalSecs / 3600);
    const minutes = Math.floor((totalSecs % 3600) / 60);
    const seconds = totalSecs % 60;

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    }
    return `${seconds}s`;
  };

  const getActivityLabel = (type: string, name: string) => {
    switch (type) {
      case "CALL_STARTED":
        return "Call session started";
      case "PARTICIPANT_JOINED":
        return `${name} joined the call`;
      case "PARTICIPANT_LEFT":
        return `${name} left the call`;
      case "SCREEN_SHARE_STARTED":
        return `${name} started screen sharing`;
      case "SCREEN_SHARE_STOPPED":
        return `${name} stopped screen sharing`;
      case "PRESENTER_CHANGED":
        return `Presenter changed`;
      case "PERMISSION_CHANGED":
        return "Screen sharing permissions updated";
      case "CALL_ENDED":
        return "Call session ended";
      default:
        return type.replace(/_/g, " ").toLowerCase();
    }
  };

  const getActivityColor = (type: string) => {
    switch (type) {
      case "CALL_STARTED":
      case "PARTICIPANT_JOINED":
        return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case "PARTICIPANT_LEFT":
        return "bg-amber-500/10 text-amber-400 border-amber-500/20";
      case "SCREEN_SHARE_STARTED":
      case "PRESENTER_CHANGED":
        return "bg-indigo-500/10 text-indigo-400 border-indigo-500/20";
      case "SCREEN_SHARE_STOPPED":
        return "bg-slate-500/10 text-slate-400 border-slate-500/20";
      case "CALL_ENDED":
        return "bg-rose-500/10 text-rose-400 border-rose-500/20";
      default:
        return "bg-slate-800 text-slate-400 border-slate-700";
    }
  };

  const isAuditRole = currentUser && (currentUser.role === "SUPER_ADMIN" || currentUser.role === "ADMIN" || currentUser.role === "MANAGER");

  return (
    <div className="p-8 h-full overflow-y-auto bg-slate-50 font-sans">
      <div className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-650/20">
            <History size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Activity Logs & Analytics</h1>
            <p className="text-sm text-slate-500 mt-1">Review meeting sessions, call metrics, and message audits.</p>
          </div>
        </div>
      </div>

      {isAuditRole && (
        <div className="flex border-b border-slate-200 mb-6 gap-6">
          <button
            type="button"
            onClick={() => setActiveTab("calls")}
            className={`pb-3 text-sm font-semibold border-b-2 px-1 transition-all cursor-pointer ${
              activeTab === "calls"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-400 hover:text-slate-600"
            }`}
          >
            Call & Meeting History
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("messages")}
            className={`pb-3 text-sm font-semibold border-b-2 px-1 transition-all cursor-pointer ${
              activeTab === "messages"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-400 hover:text-slate-600"
            }`}
          >
            Message Audit Logs
          </button>
        </div>
      )}

      {activeTab === "calls" && (
        <div>
          {loading && (
            <div className="flex flex-col items-center justify-center p-20 gap-3 text-slate-400">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
              <p className="text-sm font-medium">Fetching history database logs...</p>
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 flex items-center gap-3 text-sm">
              <ShieldAlert className="shrink-0" size={18} />
              <span>Error loading call logs: {error}</span>
            </div>
          )}

          {!loading && !error && sessions.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 max-w-lg mx-auto shadow-sm">
              <Phone className="mx-auto mb-4 opacity-30 text-indigo-600" size={48} />
              <h3 className="font-bold text-slate-800 text-base mb-1">No call logs found</h3>
              <p className="text-sm text-slate-500">You haven&apos;t participated in any calls yet, or there are no logs recorded.</p>
            </div>
          )}

          {!loading && !error && sessions.length > 0 && (
            <div className="space-y-4 max-w-5xl">
              {sessions.map((session) => {
                const isExpanded = expandedSession === session.id;
                const participantsCount = session.participants.length;
                const formattedDate = format(new Date(session.startedAt), "PPP p");
                const duration = getDurationString(session.startedAt, session.endedAt);

                return (
                  <div
                    key={session.id}
                    className={`bg-white rounded-2xl border transition-all duration-200 overflow-hidden ${
                      isExpanded ? "border-indigo-500/30 shadow-md" : "border-slate-200 hover:border-slate-300 hover:shadow-sm"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleExpand(session.id)}
                      className="w-full text-left p-5 flex flex-wrap items-center justify-between gap-4 cursor-pointer"
                    >
                      <div className="flex items-center gap-4 min-w-[280px]">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          session.isGroup ? "bg-indigo-50 text-indigo-600" : "bg-emerald-50 text-emerald-600"
                        }`}>
                          {session.isGroup ? <Users size={18} /> : <Video size={18} />}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-800 text-sm flex items-center gap-2">
                            {session.isGroup ? "Group Meeting" : "Direct Call"}
                            {session.endedAt === null && (
                              <span className="px-2 py-0.5 bg-green-100 text-green-700 text-[10px] font-bold rounded-full animate-pulse">
                                Ongoing
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-400 mt-0.5">{formattedDate}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-6">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <Clock size={14} className="text-slate-400" />
                          <span>{duration}</span>
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <User size={14} className="text-slate-400" />
                          <span>{participantsCount} participant{participantsCount === 1 ? "" : "s"}</span>
                        </div>

                        <div className="text-slate-400">
                          {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                        </div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-slate-100 bg-slate-50/50 p-6">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                          <div className="md:col-span-1 border-r border-slate-200/60 pr-4">
                            <h4 className="font-bold text-xs uppercase text-slate-400 tracking-wider mb-3">Participants</h4>
                            <div className="space-y-2 max-h-60 overflow-y-auto">
                              {session.participants.map((p) => (
                                <div key={p.user.id} className="flex items-center gap-2.5 p-2 rounded-lg bg-white border border-slate-100">
                                  <div className="w-7 h-7 bg-indigo-100 text-indigo-700 rounded-full flex items-center justify-center font-bold text-xs">
                                    {p.user.name.slice(0, 2).toUpperCase()}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-slate-800 truncate">{p.user.name}</p>
                                    <p className="text-[10px] text-slate-400 truncate">{p.user.email}</p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="md:col-span-2">
                            <h4 className="font-bold text-xs uppercase text-slate-400 tracking-wider mb-3">Session Activity Audit Timeline</h4>
                            {session.activityLogs.length === 0 ? (
                              <p className="text-xs text-slate-400 p-4">No detailed activity logs recorded for this session.</p>
                            ) : (
                              <div className="relative border-l border-slate-200 ml-2.5 pl-6 space-y-4">
                                {session.activityLogs.map((log) => {
                                  const time = format(new Date(log.timestamp), "p");
                                  const detailsObj = log.details ? JSON.parse(log.details) : null;
                                  
                                  return (
                                    <div key={log.id} className="relative">
                                      <span className="absolute -left-[31px] top-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-slate-100 border border-slate-300">
                                        <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                                      </span>
                                      
                                      <div className="flex items-center gap-3">
                                        <span className="text-[10px] text-slate-400 font-semibold w-12 shrink-0">{time}</span>
                                        <div className="flex flex-wrap gap-2 items-center">
                                          <span className={`px-2 py-0.5 rounded-md text-[10px] border font-medium uppercase shrink-0 ${getActivityColor(log.activityType)}`}>
                                            {log.activityType.replace(/_/g, " ")}
                                          </span>
                                          <p className="text-xs text-slate-700 font-medium">
                                            {getActivityLabel(log.activityType, log.userName)}
                                          </p>
                                        </div>
                                      </div>
                                      {detailsObj && (
                                        <div className="ml-15 mt-1 text-[10px] text-slate-400 max-w-lg">
                                          {detailsObj.from && detailsObj.to && (
                                            <span>Presenter transition from {detailsObj.from} to {detailsObj.to}</span>
                                          )}
                                          {detailsObj.allowed !== undefined && (
                                            <span>Participant sharing permissions updated to: {detailsObj.allowed ? "Allowed" : "Restricted"}</span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === "messages" && (
        <div>
          {msgLogsLoading && msgLogs.length === 0 && (
            <div className="flex flex-col items-center justify-center p-20 gap-3 text-slate-400">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
              <p className="text-sm font-medium">Fetching message activity logs...</p>
            </div>
          )}

          {!msgLogsLoading && msgLogs.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 max-w-lg mx-auto shadow-sm">
              <Activity className="mx-auto mb-4 opacity-30 text-indigo-600" size={48} />
              <h3 className="font-bold text-slate-800 text-base mb-1">No activity logs found</h3>
              <p className="text-sm text-slate-500">There are no message edits, deletions, or moderator actions logged yet.</p>
            </div>
          )}

          {msgLogs.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm max-w-5xl">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-bold tracking-wider">
                    <tr>
                      <th className="px-6 py-4">Timestamp</th>
                      <th className="px-6 py-4">Action</th>
                      <th className="px-6 py-4">User</th>
                      <th className="px-6 py-4">Message ID</th>
                      <th className="px-6 py-4">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {msgLogs.map((log) => {
                      const logDate = format(new Date(log.timestamp), "PP p");
                      const actionColors: Record<string, string> = {
                        EDIT: "bg-indigo-50 border-indigo-150 text-indigo-700 border-indigo-200",
                        DELETE_FOR_ME: "bg-slate-50 border-slate-200 text-slate-600 border-slate-300",
                        DELETE_FOR_EVERYONE: "bg-red-50 border-red-100 text-red-700 border-red-200",
                        MODERATOR_DELETE: "bg-amber-50 border-amber-100 text-amber-700 border-amber-200",
                      };
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/50">
                          <td className="px-6 py-4 text-xs font-medium text-slate-400 whitespace-nowrap">{logDate}</td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold border ${
                              actionColors[log.actionType] || "bg-slate-100 text-slate-800"
                            }`}>
                              {log.actionType.replace(/_/g, " ").toLowerCase()}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div>
                              <p className="font-semibold text-slate-800 text-xs">{log.userName}</p>
                              <p className="text-[9px] text-slate-400">{log.userRole.replace(/_/g, " ")}</p>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-xs font-mono text-slate-400 whitespace-nowrap">{log.messageId}</td>
                          <td className="px-6 py-4 max-w-sm">
                            <div className="text-xs space-y-1">
                              {log.oldContent && (
                                <p className="text-slate-400 truncate"><span className="font-semibold text-slate-500">Original:</span> {log.oldContent}</p>
                              )}
                              {log.newContent && (
                                <p className="text-slate-800 font-medium truncate"><span className="font-semibold text-slate-600">Updated:</span> {log.newContent}</p>
                              )}
                              {!log.oldContent && !log.newContent && (
                                <span className="text-slate-400 italic">No content details</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
