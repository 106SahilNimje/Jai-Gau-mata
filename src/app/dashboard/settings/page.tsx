"use client";

import { useEffect, useState } from "react";
import { Shield, ShieldAlert, ShieldCheck, KeyRound, Loader2, CheckCircle2, AlertCircle } from "lucide-react";

export default function SettingsPage() {
  const [is2faEnabled, setIs2faEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [modalError, setModalError] = useState("");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetch2faStatus();
  }, []);

  async function fetch2faStatus() {
    try {
      const res = await fetch("/api/auth/2fa-status");
      if (res.ok) {
        const data = await res.json();
        setIs2faEnabled(data.isTwoFactorEnabled);
      }
    } catch (err) {
      console.error("Failed to fetch 2FA status", err);
    } finally {
      setLoading(false);
    }
  }

  function handleToggleClick() {
    setModalError("");
    setPassword("");
    setModalOpen(true);
  }

  async function handleConfirmToggle(e: React.FormEvent) {
    e.preventDefault();
    setModalError("");
    setConfirming(true);

    const endpoint = is2faEnabled ? "/api/auth/disable-2fa" : "/api/auth/enable-2fa";

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setModalError(data.error || "Verification failed");
        return;
      }

      // Success
      setIs2faEnabled(!is2faEnabled);
      setMessage({
        type: "success",
        text: is2faEnabled
          ? "Two-Factor Authentication has been disabled successfully."
          : "Two-Factor Authentication has been enabled successfully.",
      });
      setModalOpen(false);
    } catch {
      setModalError("Something went wrong. Please try again.");
    } finally {
      setConfirming(false);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-indigo-600 animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex-1 p-8 overflow-y-auto max-w-4xl mx-auto w-full">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-3">
          <Shield className="text-indigo-600" /> Security Settings
        </h1>
        <p className="text-slate-500 mt-1.5">Manage your account security credentials and verification methods.</p>
      </div>

      {message && (
        <div
          className={`mb-6 p-4 rounded-xl border flex items-start gap-3 animate-fade-in ${
            message.type === "success"
              ? "bg-green-50 border-green-200 text-green-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {message.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-green-600 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-red-600 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-medium">{message.text}</p>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-100 rounded-2xl shadow-sm overflow-hidden mb-8">
        <div className="p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div
                className={`p-3 rounded-xl ${
                  is2faEnabled ? "bg-green-50 text-green-600" : "bg-slate-50 text-slate-400"
                }`}
              >
                {is2faEnabled ? <ShieldCheck size={32} /> : <ShieldAlert size={32} />}
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  Two-Factor Authentication (2FA)
                  {is2faEnabled !== null && (
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        is2faEnabled ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-800"
                      }`}
                    >
                      {is2faEnabled ? "Enabled" : "Disabled"}
                    </span>
                  )}
                </h3>
                <p className="text-slate-500 text-sm mt-1 max-w-lg">
                  Protect your account from unauthorized access by requiring an email verification OTP code in addition
                  to your password when signing in.
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <button
                onClick={handleToggleClick}
                className={`px-5 py-2.5 rounded-xl font-medium text-sm transition-all duration-200 shadow-sm hover:shadow ${
                  is2faEnabled
                    ? "bg-red-50 text-red-600 hover:bg-red-100 border border-red-200"
                    : "bg-indigo-600 text-white hover:bg-indigo-700"
                }`}
              >
                {is2faEnabled ? "Disable 2FA" : "Enable 2FA"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal dialog for Password Confirmation */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                <KeyRound size={20} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {is2faEnabled ? "Confirm Disabling 2FA" : "Confirm Enabling 2FA"}
                </h3>
                <p className="text-slate-500 text-xs mt-0.5">Please confirm your identity by entering your password.</p>
              </div>
            </div>

            <form onSubmit={handleConfirmToggle} className="space-y-4">
              {modalError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-100 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                  placeholder="••••••••"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 rounded-lg font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={confirming}
                  className={`px-4 py-2 text-sm text-white rounded-lg font-semibold shadow-sm hover:shadow flex items-center gap-2 transition-all duration-200 ${
                    is2faEnabled ? "bg-red-600 hover:bg-red-700" : "bg-indigo-600 hover:bg-indigo-700"
                  }`}
                >
                  {confirming ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Verifying...
                    </>
                  ) : (
                    "Confirm"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
