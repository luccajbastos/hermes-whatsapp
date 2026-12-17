// Records the microphone while the browser transcribes, so the voice bubble can play it back.

export type Recording = { stop(): Promise<string | null>; cancel(): void };

async function toDataUrl(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${b.type || "audio/webm"};base64,${btoa(bin)}`;
}

export async function startRecording(
  nav: Navigator = navigator,
  Rec: typeof MediaRecorder | undefined = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder,
): Promise<Recording | null> {
  if (!Rec || !nav.mediaDevices?.getUserMedia) return null;
  let stream: MediaStream;
  try { stream = await nav.mediaDevices.getUserMedia({ audio: true }); } catch { return null; }
  const release = () => stream.getTracks().forEach((t) => t.stop());
  let rec: MediaRecorder;
  try { rec = new Rec(stream); rec.start(); } catch { release(); return null; }
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  let cancelled = false;
  return {
    stop() {
      if (cancelled) return Promise.resolve(null);
      return new Promise((ok) => {
        rec.onstop = async () => {
          release();
          if (!chunks.length) return ok(null);
          try { ok(await toDataUrl(new Blob(chunks, { type: rec.mimeType || chunks[0].type }))); } catch { ok(null); }
        };
        if (rec.state === "inactive") rec.onstop(new Event("stop")); else rec.stop();
      });
    },
    cancel() {
      cancelled = true;
      rec.onstop = null;
      if (rec.state !== "inactive") { try { rec.stop(); } catch { /* already stopped */ } }
      release();
    },
  };
}
