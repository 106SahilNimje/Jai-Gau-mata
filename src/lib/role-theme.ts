export const roleTheme = {
  ADMIN: {
    emoji: "👑",
    label: "Admin",
    bubbleOwn: "bg-[#3390ec] text-white",
    bubbleOther: "bg-white text-slate-900",
    accent: "text-amber-600",
    avatarBg: "bg-amber-500 text-white",
    replyBg: "bg-black/5 border-l-2 border-amber-500",
    replyBgOwn: "bg-white/15 border-l-2 border-white/50",
  },
  TEAMMATE: {
    emoji: "💼",
    label: "Teammate",
    bubbleOwn: "bg-[#3390ec] text-white",
    bubbleOther: "bg-white text-slate-900",
    accent: "text-indigo-600",
    avatarBg: "bg-indigo-500 text-white",
    replyBg: "bg-black/5 border-l-2 border-indigo-500",
    replyBgOwn: "bg-white/15 border-l-2 border-white/50",
  },
  CLIENT: {
    emoji: "🤝",
    label: "Client",
    bubbleOwn: "bg-[#3390ec] text-white",
    bubbleOther: "bg-white text-slate-900",
    accent: "text-teal-600",
    avatarBg: "bg-teal-500 text-white",
    replyBg: "bg-black/5 border-l-2 border-teal-500",
    replyBgOwn: "bg-white/15 border-l-2 border-white/50",
  },
} as const;

export function getRoleTheme(role: string) {
  return roleTheme[role as keyof typeof roleTheme] ?? roleTheme.CLIENT;
}
