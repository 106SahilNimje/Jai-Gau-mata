"use client";

import { useEffect, useState } from "react";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
  startOfWeek,
  endOfWeek,
  isToday,
} from "date-fns";
import { ChevronLeft, ChevronRight, Plus, Video } from "lucide-react";
import { useSocketToken } from "@/hooks/useSocketToken";
import { getSocket } from "@/lib/socket";
import { useActiveCall } from "@/contexts/ActiveCallContext";

interface MeetingRecording {
  id: string;
  title: string;
  duration: number;
  size: number;
  createdAt: string;
}

interface Meeting {
  id: string;
  title: string;
  description: string | null;
  startTime: string;
  endTime: string;
  meetingLink: string | null;
  organizer: { name: string };
  participants: { user: { id: string; name: string; role: string } }[];
  recordings?: MeetingRecording[];
}

interface Contact {
  id: string;
  name: string;
}

export default function CalendarPage() {
  const token = useSocketToken();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    startTime: "",
    endTime: "",
    participantIds: [] as string[],
  });
  const [currentUser, setCurrentUser] = useState<{ id: string; name: string } | null>(
    null
  );
  const { startCall } = useActiveCall();

  function loadMeetings() {
    const start = startOfMonth(currentMonth).toISOString();
    const end = endOfMonth(currentMonth).toISOString();
    fetch(`/api/meetings?start=${start}&end=${end}`)
      .then((r) => r.json())
      .then(setMeetings);
  }

  useEffect(() => {
    loadMeetings();
    fetch("/api/contacts").then((r) => r.json()).then(setContacts);
    fetch("/api/auth/me").then((r) => r.json()).then((d) => setCurrentUser(d.user));
  }, [currentMonth]);

  function joinMeeting(m: Meeting) {
    const roomId = m.meetingLink || `meeting-${m.id}`;
    const others = m.participants
      .map((p) => p.user)
      .filter((u) => u.id !== currentUser?.id);

    if (token) {
      getSocket(token).emit("meeting:ring", {
        meetingId: m.id,
        roomId,
        title: m.title,
        participantIds: m.participants.map((p) => p.user.id),
      });
    }

    startCall({
      roomId,
      conversationId: null,
      isGroup: true,
      participants: others.map((p) => ({ id: p.id, name: p.name })),
      isInitiator: true,
    });
  }

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calendarStart = startOfWeek(monthStart);
  const calendarEnd = endOfWeek(monthEnd);
  const days = eachDayOfInterval({ start: calendarStart, end: calendarEnd });

  const dayMeetings = meetings.filter((m) =>
    isSameDay(new Date(m.startTime), selectedDate)
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/meetings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setForm({ title: "", description: "", startTime: "", endTime: "", participantIds: [] });
    setShowForm(false);
    loadMeetings();
  }

  function getMeetingsForDay(day: Date) {
    return meetings.filter((m) => isSameDay(new Date(m.startTime), day));
  }

  return (
    <div className="p-8 h-full flex flex-col">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Calendar</h1>
          <p className="text-slate-500 mt-1">Schedule and join team meetings</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 text-sm"
        >
          <Plus size={16} />
          Schedule Meeting
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white rounded-xl border border-slate-200 p-6 mb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <input
            placeholder="Meeting title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="md:col-span-2 px-3 py-2 border border-slate-200 rounded-lg"
            required
          />
          <textarea
            placeholder="Description (optional)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="md:col-span-2 px-3 py-2 border border-slate-200 rounded-lg h-20 resize-none"
          />
          <div>
            <label className="text-xs text-slate-500 mb-1 block">Start</label>
            <input
              type="datetime-local"
              value={form.startTime}
              onChange={(e) => setForm({ ...form, startTime: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="text-xs text-slate-500 mb-1 block">End</label>
            <input
              type="datetime-local"
              value={form.endTime}
              onChange={(e) => setForm({ ...form, endTime: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              required
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-slate-500 mb-1 block">Participants</label>
            <div className="flex flex-wrap gap-2">
              {contacts.map((c) => (
                <label key={c.id} className="flex items-center gap-1 text-sm border border-slate-200 rounded-lg px-2 py-1">
                  <input
                    type="checkbox"
                    checked={form.participantIds.includes(c.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setForm({ ...form, participantIds: [...form.participantIds, c.id] });
                      } else {
                        setForm({
                          ...form,
                          participantIds: form.participantIds.filter((id) => id !== c.id),
                        });
                      }
                    }}
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm">
              Schedule
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 border border-slate-200 rounded-lg text-sm">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="flex gap-6 flex-1 min-h-0">
        <div className="flex-1 bg-white rounded-xl border border-slate-200 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => setCurrentMonth(subMonths(currentMonth, 1))} className="p-1 hover:bg-slate-100 rounded">
              <ChevronLeft size={20} />
            </button>
            <h2 className="font-semibold">{format(currentMonth, "MMMM yyyy")}</h2>
            <button onClick={() => setCurrentMonth(addMonths(currentMonth, 1))} className="p-1 hover:bg-slate-100 rounded">
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="text-center text-xs font-medium text-slate-400 py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 flex-1">
            {days.map((day) => {
              const dayMs = getMeetingsForDay(day);
              const selected = isSameDay(day, selectedDate);
              return (
                <button
                  key={day.toISOString()}
                  onClick={() => setSelectedDate(day)}
                  className={`min-h-16 p-1 rounded-lg text-left text-sm border transition-colors ${
                    selected
                      ? "border-indigo-500 bg-indigo-50"
                      : "border-transparent hover:bg-slate-50"
                  } ${!isSameMonth(day, currentMonth) ? "opacity-40" : ""}`}
                >
                  <span
                    className={`inline-flex w-6 h-6 items-center justify-center rounded-full text-xs ${
                      isToday(day) ? "bg-indigo-600 text-white font-bold" : ""
                    }`}
                  >
                    {format(day, "d")}
                  </span>
                  {dayMs.length > 0 && (
                    <div className="mt-0.5 w-full h-1 bg-indigo-400 rounded-full" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="w-80 bg-white rounded-xl border border-slate-200 p-4 flex flex-col">
          <h3 className="font-semibold text-slate-900 mb-1">
            {format(selectedDate, "EEEE, MMM d")}
          </h3>
          <p className="text-xs text-slate-500 mb-4">{dayMeetings.length} meeting(s)</p>
          <div className="flex-1 overflow-y-auto space-y-3">
            {dayMeetings.map((m) => (
              <div key={m.id} className="border border-slate-100 rounded-lg p-3">
                <p className="font-medium text-sm">{m.title}</p>
                <p className="text-xs text-slate-500 mt-1">
                  {format(new Date(m.startTime), "h:mm a")} – {format(new Date(m.endTime), "h:mm a")}
                </p>
                <p className="text-xs text-slate-400 mt-1">By {m.organizer.name}</p>
                <p className="text-xs text-slate-400">
                  {m.participants.map((p) => p.user.name).join(", ")}
                </p>
                <button
                  type="button"
                  onClick={() => joinMeeting(m)}
                  className="mt-2 flex items-center gap-1 text-xs text-indigo-600 hover:underline font-medium"
                >
                  <Video size={12} /> Join meeting
                </button>

                {/* Associated Recordings */}
                {m.recordings && m.recordings.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100">
                    <p className="text-xs font-semibold text-slate-700">Recordings:</p>
                    <div className="space-y-1.5 mt-1.5">
                      {m.recordings.map((rec) => (
                        <div key={rec.id} className="flex items-center justify-between text-xs bg-slate-50 border border-slate-150 rounded-lg p-2">
                          <span className="font-medium text-slate-800 truncate max-w-[120px]" title={rec.title}>
                            {rec.title}
                          </span>
                          <a
                            href={`/api/recordings/${rec.id}/download?download=true`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-600 hover:text-indigo-800 font-semibold"
                          >
                            Download
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
            {dayMeetings.length === 0 && (
              <p className="text-sm text-slate-400">No meetings scheduled</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
