"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, Shield, ShieldCheck, Mail, KeyRound, Loader2, ArrowLeft, AlertCircle } from "lucide-react";
import Link from "next/link";

type ResetStep = "request" | "verify" | "reset" | "success";

export default function ForgotPasswordPage() {
  const router = useRouter();
  
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<ResetStep>("request");
  const [otpCode, setOtpCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  
  // Expiry Timer (5 minutes = 300 seconds)
  const [countdown, setCountdown] = useState(300);
  const [isTimerActive, setIsTimerActive] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  
  // Remaining attempts
  const [remainingAttempts, setRemainingAttempts] = useState(5);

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

  // Step 1: Send password reset OTP
  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to send reset code");
        return;
      }

      setSuccessMsg("Verification code sent to your email.");
      setRemainingAttempts(5);
      setStep("verify");
      startTimer();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Step 2: Verify password reset OTP
  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otpCode, purpose: "PASSWORD_RESET" }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification failed");
        
        // Parse attempts if available in response
        if (data.error && data.error.includes("attempt")) {
          // e.g., "Incorrect code. 4 attempts remaining."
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

      setResetToken(data.resetToken);
      setIsTimerActive(false);
      setSuccessMsg("");
      setError("");
      setStep("reset");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Resend OTP
  async function handleResendOtp() {
    setError("");
    setSuccessMsg("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, purpose: "PASSWORD_RESET" }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to resend code");
        return;
      }

      setSuccessMsg("Verification code resent to your email.");
      setRemainingAttempts(5);
      setOtpCode("");
      startTimer();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Step 3: Set new password
  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resetToken, newPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to reset password");
        return;
      }

      setStep("success");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Format seconds to MM:SS
  function formatTime(seconds: number) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  }

  return (
    <div className="min-h-screen flex bg-slate-50 items-center justify-center p-6 font-sans">
      <div className="w-full max-w-md bg-white border border-slate-100 shadow-xl rounded-2xl p-8 overflow-hidden relative">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 bg-indigo-500 rounded-xl flex items-center justify-center text-white shrink-0">
            <MessageSquare size={22} />
          </div>
          <h1 className="text-2xl font-bold text-indigo-950">Teams Hub</h1>
        </div>

        {/* STEP 1: Enter email */}
        {step === "request" && (
          <div>
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900">Forgot Password?</h2>
              <p className="text-slate-500 text-sm mt-1">
                Enter your email address and we&apos;ll send you a 6-digit OTP code to verify your identity.
              </p>
            </div>

            <form onSubmit={handleRequestOtp} className="space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <Mail size={18} />
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="you@company.com"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors shadow flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : "Send Verification Code"}
              </button>

              <Link
                href="/login"
                className="flex items-center justify-center gap-2 text-indigo-600 hover:text-indigo-700 text-sm font-semibold transition-colors mt-4"
              >
                <ArrowLeft size={16} /> Back to Sign In
              </Link>
            </form>
          </div>
        )}

        {/* STEP 2: Verify OTP */}
        {step === "verify" && (
          <div>
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <Shield className="text-indigo-600 w-6 h-6" /> Verify Your Identity
              </h2>
              <p className="text-slate-500 text-sm mt-1">
                Enter the 6-digit code sent to <strong className="text-slate-800">{email}</strong>.
              </p>
            </div>

            <form onSubmit={handleVerifyOtp} className="space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3 bg-green-50 border border-green-200 text-green-700 rounded-lg text-sm font-medium">
                  {successMsg}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Verification Code</label>
                <input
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
                    <span className="text-red-500 font-medium">Code expired</span>
                  )}
                </span>
                <span>
                  Remaining attempts: <span className="font-semibold text-slate-800">{remainingAttempts}</span>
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
                className="w-full py-2 bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-sm font-medium hover:bg-slate-100 disabled:opacity-50 transition-colors mt-2"
              >
                {isTimerActive ? `Resend Code in ${formatTime(countdown)}` : "Resend Verification Code"}
              </button>

              <button
                type="button"
                onClick={() => setStep("request")}
                className="flex items-center justify-center gap-2 text-slate-500 hover:text-slate-700 text-sm font-medium transition-colors w-full mt-4"
              >
                <ArrowLeft size={16} /> Use a different email
              </button>
            </form>
          </div>
        )}

        {/* STEP 3: Reset password */}
        {step === "reset" && (
          <div>
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="text-indigo-600 w-6 h-6" /> Choose New Password
              </h2>
              <p className="text-slate-500 text-sm mt-1">Create a new secure password for your account.</p>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">New Password</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="••••••••"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Confirm New Password</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors shadow flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : "Update Password"}
              </button>
            </form>
          </div>
        )}

        {/* STEP 4: Success */}
        {step === "success" && (
          <div className="text-center py-4">
            <div className="w-16 h-16 bg-green-50 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4 border border-green-100">
              <ShieldCheck size={36} />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Password Updated</h2>
            <p className="text-slate-500 text-sm mt-2 mb-6">
              Your password has been changed successfully. You can now log in using your new credentials.
            </p>
            <button
              onClick={() => router.push("/login")}
              className="w-full py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 transition-colors shadow"
            >
              Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
