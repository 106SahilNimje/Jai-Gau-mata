"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, Ticket, Users, Video } from "lucide-react";
import { disconnectSocket } from "@/lib/socket";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    disconnectSocket();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex">
      <div className="hidden lg:flex lg:w-1/2 bg-indigo-950 text-white flex-col justify-center p-12">
        <div className="max-w-md">
          <LoginLogo />
          <p className="text-indigo-200 text-lg mb-10">
            Your all-in-one workspace for tickets, chat, calls, and meetings — no Telegram needed.
          </p>
          <div className="space-y-4">
            <Feature icon={<Ticket size={20} />} text="Track tickets from open to resolved" />
            <Feature icon={<MessageSquare size={20} />} text="Chat 1:1 or in groups with your team & clients" />
            <Feature icon={<Video size={20} />} text="Voice & video calls, including group calls" />
            <Feature icon={<Users size={20} />} text="Admin-managed accounts for teammates & clients" />
          </div>
        </div>
      </div>
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-slate-900">Welcome back</h2>
            <p className="text-slate-500 mt-1">Sign in to your Teams Hub account</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
                {error}
              </div>
            )}
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="you@company.com"
                required
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="••••••••"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <p className="text-xs text-slate-400 mt-6 text-center">
            Default admin: admin@teamshub.local / admin123
          </p>
        </div>
      </div>
    </div>
  );
}

function LoginLogo() {
  return (
    <div className="flex items-center gap-3 mb-8">
      <div className="w-10 h-10 bg-indigo-500 rounded-xl flex items-center justify-center">
        <MessageSquare size={22} />
      </div>
      <h1 className="text-3xl font-bold">Teams Hub</h1>
    </div>
  );
}

function Feature({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-3 text-indigo-100">
      <div className="w-8 h-8 bg-indigo-800 rounded-lg flex items-center justify-center shrink-0">
        {icon}
      </div>
      <span>{text}</span>
    </div>
  );
}
