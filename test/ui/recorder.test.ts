import { startRecording } from "../../src/ui/recorder";

function fakes(opts: { deny?: boolean } = {}) {
  const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  const stream = { getTracks: () => tracks };
  const nav = { mediaDevices: { getUserMedia: async () => { if (opts.deny) throw new Error("NotAllowed"); return stream; } } } as unknown as Navigator;
  class Rec {
    static last: Rec;
    state = "inactive"; mimeType = "audio/webm";
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    constructor(public s: unknown) { Rec.last = this; }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob([new Uint8Array([0])], { type: "audio/webm" }) }); this.onstop?.(); }
  }
  return { nav, Rec, tracks };
}

test("stop gives the recording as a data URL and releases the mic", async () => {
  const f = fakes();
  const r = (await startRecording(f.nav, f.Rec as unknown as typeof MediaRecorder))!;
  expect(f.Rec.last.state).toBe("recording");
  expect(await r.stop()).toBe("data:audio/webm;base64,AA==");
  expect(f.tracks[0].stopped).toBe(true);
});

test("cancel releases the mic and a later stop gives nothing", async () => {
  const f = fakes();
  const r = (await startRecording(f.nav, f.Rec as unknown as typeof MediaRecorder))!;
  r.cancel();
  expect(f.tracks[0].stopped).toBe(true);
  expect(await r.stop()).toBeNull();
});

test("no permission or no recorder means no recording", async () => {
  const f = fakes({ deny: true });
  expect(await startRecording(f.nav, f.Rec as unknown as typeof MediaRecorder)).toBeNull();
  expect(await startRecording(fakes().nav, undefined)).toBeNull();
});
