// A voice message travels to Hermes as text: "🎤 0:07 · <transcript>". The prefix lets every
// screen draw it as an audio bubble; the recording itself stays on the device that made it.

export type VoiceStore = { save(key: string, dataUrl: string): Promise<void>; load(key: string): Promise<string | null> };

const RE = /^🎤 (\d+):(\d{2}) · ([\s\S]*)$/;
const pad = (n: number) => String(n).padStart(2, "0");

export function formatVoice(seconds: number, transcript: string): string {
  const s = Math.max(0, Math.floor(seconds));
  return `🎤 ${Math.floor(s / 60)}:${pad(s % 60)} · ${transcript.trim()}`;
}

export function parseVoice(text: string): { seconds: number; label: string; transcript: string } | null {
  const m = RE.exec(text);
  if (!m) return null;
  return { seconds: Number(m[1]) * 60 + Number(m[2]), label: `${m[1]}:${m[2]}`, transcript: m[3] };
}

export const voiceKey = (text: string) => `voice:${text}`;

/** A fixed-looking waveform for a message (not the real audio): same text, same bars. */
export function waveform(seed: string, bars = 28): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ i;
    out.push(0.2 + 0.8 * (((h >>> 0) % 1000) / 999));
  }
  return out;
}
