import { formatVoice, parseVoice, waveform, voiceKey } from "../../src/ui/voice";

test("a voice message is the mic, the length and the transcript", () => {
  expect(formatVoice(7, "oi")).toBe("🎤 0:07 · oi");
  expect(formatVoice(75.6, " tudo bem ")).toBe("🎤 1:15 · tudo bem");
});

test("parse reads it back; plain text is not a voice message", () => {
  expect(parseVoice("🎤 1:15 · tudo bem\ncomo vai")).toEqual({ seconds: 75, label: "1:15", transcript: "tudo bem\ncomo vai" });
  expect(parseVoice("oi 🎤 0:07 · x")).toBeNull();
  expect(parseVoice("🎤 microfone")).toBeNull();
});

test("the waveform is the same for the same message, 28 bars between 0.2 and 1", () => {
  const a = waveform("🎤 0:07 · oi");
  expect(a).toHaveLength(28);
  expect(a).toEqual(waveform("🎤 0:07 · oi"));
  expect(a).not.toEqual(waveform("🎤 0:07 · outra"));
  expect(a.every((v) => v >= 0.2 && v <= 1)).toBe(true);
  expect(waveform("x", 10)).toHaveLength(10);
});

test("the recording is stored under the exact message text", () => {
  expect(voiceKey("🎤 0:07 · oi")).toBe("voice:🎤 0:07 · oi");
});
