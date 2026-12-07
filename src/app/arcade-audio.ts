"use client";

const MUTE_KEY = "terprally.muted";

let sharedCtx: AudioContext | null = null;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (localStorage.getItem(MUTE_KEY) === "1") return null;
  } catch {}
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) sharedCtx = new AudioCtx();
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function isMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {}
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = "triangle",
  gainPeak = 0.08,
  delay = 0,
) {
  const ctx = context();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSwish() {
  tone(587.33, 0.11, "triangle", 0.09, 0);
  tone(880, 0.18, "triangle", 0.1, 0.07);
}

export function playMiss() {
  tone(165, 0.12, "sine", 0.06, 0);
}

const PENTATONIC = [
  329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5,
];

export function playSpotTone(spotIndex: number) {
  const freq = PENTATONIC[Math.abs(spotIndex) % PENTATONIC.length];
  tone(freq, 0.16, "triangle", 0.085, 0);
}

export function playVoteLock() {
  tone(493.88, 0.09, "triangle", 0.07, 0);
  tone(739.99, 0.14, "triangle", 0.08, 0.055);
}
