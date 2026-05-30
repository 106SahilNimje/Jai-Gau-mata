"use client";

const EMOJIS = [
  "😀", "😂", "😊", "😍", "🥰", "😎", "🤔", "😢", "😡", "👍",
  "👎", "🙏", "👏", "🎉", "🔥", "❤️", "💯", "✅", "❌", "⭐",
  "💼", "📌", "📎", "📷", "🎤", "📞", "💬", "🤝", "👋", "🚀",
  "⚡", "💡", "📅", "⏰", "🎯", "🏆", "🛠️", "📊", "📝", "✨",
  "🙂", "😅", "🤣", "😇", "🥳", "😬", "🤯", "😴", "🤗", "💪",
];

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

export function EmojiPicker({ onSelect, onClose }: EmojiPickerProps) {
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden />
      <div className="absolute bottom-full left-0 mb-2 z-40 w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-3">
        <p className="text-xs font-medium text-slate-500 mb-2">Emoji</p>
        <div className="grid grid-cols-8 gap-0.5 max-h-40 overflow-y-auto">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onSelect(emoji);
                onClose();
              }}
              className="text-xl p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
