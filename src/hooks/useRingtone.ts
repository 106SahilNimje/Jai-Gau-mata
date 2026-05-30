"use client";

import { useCallback, useRef } from "react";

function playRingBurst(ctx: AudioContext) {
  const start = ctx.currentTime;
  [440, 480].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = start + i * 0.45;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.04);
    gain.gain.linearRampToValueAtTime(0, t + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.42);
  });
}

export function useRingtone() {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const vibrateRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (vibrateRef.current) {
      clearInterval(vibrateRef.current);
      vibrateRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(0);
    }
  }, []);

  const start = useCallback(() => {
    stop();
    if (typeof window === "undefined") return;

    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      void ctx.resume().then(() => playRingBurst(ctx));
      intervalRef.current = setInterval(() => {
        if (audioCtxRef.current?.state === "running") {
          playRingBurst(audioCtxRef.current);
        }
      }, 2800);

      if (navigator.vibrate) {
        navigator.vibrate([500, 300, 500, 300, 500]);
        vibrateRef.current = setInterval(() => {
          navigator.vibrate?.([500, 300, 500, 300, 500]);
        }, 3500);
      }
    } catch {
      /* blocked by autoplay policy */
    }
  }, [stop]);

  return { start, stop };
}
