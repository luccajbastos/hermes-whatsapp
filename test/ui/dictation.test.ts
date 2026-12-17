import { browserDictation, dictationError } from "../../src/ui/dictation";

class FakeRec {
  static last: FakeRec;
  lang = ""; continuous = false; interimResults = false;
  onresult: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;
  calls: string[] = [];
  constructor() { FakeRec.last = this; }
  start() { this.calls.push("start"); }
  stop() { this.calls.push("stop"); }
  abort() { this.calls.push("abort"); }
}
const result = (text: string, isFinal: boolean) => Object.assign([{ transcript: text }], { isFinal });
const win = (extra: object = { SpeechRecognition: FakeRec }) => extra as unknown as Window;
function started() {
  const d = browserDictation(win())!;
  const texts: string[] = [];
  const ends: (string | undefined)[] = [];
  d.start({ onText: (t) => texts.push(t), onEnd: (e) => ends.push(e) });
  return { d, rec: FakeRec.last, texts, ends };
}

test("no SpeechRecognition in the browser means no dictation", () => {
  expect(browserDictation(win({}))).toBeNull();
});

test("uses the webkit-prefixed constructor too, in Portuguese, continuous with partial results", () => {
  const d = browserDictation(win({ webkitSpeechRecognition: FakeRec }))!;
  d.start({ onText() {}, onEnd() {} });
  expect(FakeRec.last).toMatchObject({ lang: "pt-BR", continuous: true, interimResults: true });
  expect(FakeRec.last.calls).toEqual(["start"]);
});

test("each result event gives the whole text so far, final and partial joined", () => {
  const { rec, texts } = started();
  rec.onresult!({ results: [result("olá ", true), result(" mundo", false)] });
  expect(texts).toEqual(["olá mundo"]);
});

test("stop asks the recognizer to finish; a plain end reports no error", () => {
  const { d, rec, ends } = started();
  d.stop();
  expect(rec.calls).toContain("stop");
  rec.onend!();
  expect(ends).toEqual([undefined]);
});

test("cancel aborts and ignores any late text and the late end", () => {
  const { d, rec, texts, ends } = started();
  d.cancel();
  expect(rec.calls).toContain("abort");
  rec.onresult!({ results: [result("tarde", true)] });
  rec.onend!();
  expect(texts).toEqual([]);
  expect(ends).toEqual([]);
});

test("an error is reported once, in Portuguese, when the recognizer ends", () => {
  const { rec, ends } = started();
  rec.onerror!({ error: "not-allowed" });
  rec.onend!();
  expect(ends).toEqual(["Sem permissão para usar o microfone."]);
});

test("error messages", () => {
  expect(dictationError("not-allowed")).toBe("Sem permissão para usar o microfone.");
  expect(dictationError("service-not-allowed")).toBe("Sem permissão para usar o microfone.");
  expect(dictationError("audio-capture")).toBe("Nenhum microfone encontrado.");
  expect(dictationError("network")).toBe("Sem internet para transcrever o áudio.");
  expect(dictationError("no-speech")).toBe("Não ouvi nada. Tente de novo.");
  expect(dictationError("language-not-supported")).toBe("O ditado falhou (language-not-supported).");
  expect(dictationError("aborted")).toBeNull();
});
