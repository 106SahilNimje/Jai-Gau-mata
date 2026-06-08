"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, Ticket, Users, Video, Shield, Loader2, AlertCircle, ArrowLeft } from "lucide-react";
import { disconnectSocket } from "@/lib/socket";
import Link from "next/link";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // 2FA OTP States
  const [otpMode, setOtpMode] = useState(false);
  const [userId, setUserId] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [remainingAttempts, setRemainingAttempts] = useState(5);
  
  // Timer States (5 minutes = 300 seconds)
  const [countdown, setCountdown] = useState(300);
  const [isTimerActive, setIsTimerActive] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    disconnectSocket();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isTimerActive && countdown > 0) {
      timerRef.current = setTimeout(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    } else if (countdown === 0) {
      setIsTimerActive(false);
    }

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [countdown, isTimerActive]);

  function startTimer() {
    if (timerRef.current) clearTimeout(timerRef.current);
    setCountdown(300);
    setIsTimerActive(true);
  }

  // Handle credentials submission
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

      // If user requires 2FA OTP
      if (data.requiresOTP) {
        setUserId(data.userId);
        setOtpMode(true);
        setRemainingAttempts(5);
        setOtpCode("");
        startTimer();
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

  // Handle OTP verification
  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, otpCode, purpose: "LOGIN" }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification failed");
        
        // Parse attempts if available in response
        if (data.error && data.error.includes("attempt")) {
          const match = data.error.match(/(\d+)\s+attempt/);
          if (match && match[1]) {
            setRemainingAttempts(parseInt(match[1], 10));
          }
        } else if (data.error && data.error.includes("Maximum attempts")) {
          setRemainingAttempts(0);
          setIsTimerActive(false);
        }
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

  // Handle Resend OTP
  async function handleResendOtp() {
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, purpose: "LOGIN" }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to resend code");
        return;
      }

      setRemainingAttempts(5);
      setOtpCode("");
      startTimer();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Format countdown into MM:SS
  function formatTime(seconds: number) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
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
      
      <div className="flex-1 flex items-center justify-center p-8 bg-slate-50 lg:bg-white">
        <div className="w-full max-w-md bg-white p-6 sm:p-8 rounded-2xl border border-slate-100 lg:border-none shadow-xl lg:shadow-none">
          
          {/* LOGIN CREDENTIALS FORM */}
          {!otpMode ? (
            <>
              <div className="mb-8">
                <h2 className="text-2xl font-bold text-slate-900">Welcome back</h2>
                <p className="text-slate-500 mt-1">Sign in to your Teams Hub account</p>
              </div>
              
              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2 animate-fade-in">
                    <AlertCircle size={16} className="shrink-0 mt-0.5" />
                    <span>{error}</span>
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
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                    placeholder="you@company.com"
                    required
                  />
                </div>
                
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                      Password
                    </label>
                    <Link
                      href="/forgot-password"
                      className="text-xs text-indigo-600 hover:text-indigo-700 font-semibold transition-colors"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                    placeholder="••••••••"
                    required
                  />
                </div>
                
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors shadow flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" /> Signing in...
                    </>
                  ) : (
                    "Sign in"
                  )}
                </button>
              </form>
            </>
          ) : (
            
            /* 2FA OTP VERIFICATION SCREEN */
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="mb-6">
                <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                  <Shield className="text-indigo-600 w-6 h-6 animate-pulse" /> Two-Factor Verification
                </h2>
                <p className="text-slate-500 text-sm mt-1.5">
                  An email with a 6-digit verification code was sent to <strong className="text-slate-800">{email}</strong>.
                </p>
              </div>

              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {error && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
                    <AlertCircle size={16} className="shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="otp" className="block text-sm font-medium text-slate-700 mb-1">
                    Verification Code
                  </label>
                  <input
                    id="otp"
                    type="text"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    className="w-full text-center tracking-[0.5em] text-lg font-bold py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="••••••"
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                  <span>
                    {countdown > 0 ? (
                      <>
                        Expires in <span className="font-semibold text-indigo-600">{formatTime(countdown)}</span>
                      </>
                    ) : (
                      <span className="text-red-500 font-semibold">Code expired</span>
                    )}
                  </span>
                  <span>
                    Attempts remaining: <span className="font-semibold text-slate-800">{remainingAttempts}</span>
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={loading || otpCode.length !== 6 || countdown === 0 || remainingAttempts === 0}
                  className="w-full py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors shadow flex items-center justify-center gap-2"
                >
                  {loading ? <Loader2 size={18} className="animate-spin" /> : "Verify Code"}
                </button>

                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={loading || isTimerActive}
                  className="w-full py-2 bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-sm font-medium hover:bg-slate-100 disabled:opacity-50 transition-colors"
                >
                  {isTimerActive ? `Resend Code in ${formatTime(countdown)}` : "Resend Code"}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOtpMode(false);
                    setError("");
                  }}
                  className="flex items-center justify-center gap-2 text-slate-500 hover:text-slate-700 text-sm font-medium transition-colors w-full mt-4"
                >
                  <ArrowLeft size={16} /> Back to credentials
                </button>
              </form>
            </div>
          )}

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
