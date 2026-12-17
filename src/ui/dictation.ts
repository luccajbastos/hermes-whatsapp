// Voice dictation with the browser's own speech recognition (in Chrome the audio is sent to
// Google to be transcribed). Hermes' run endpoint takes only text and images, so the voice
// becomes text in the composer before it is sent.

export type DictationHandlers = { onText(text: string): void; onEnd(error?: string): void };
export type Dictation = { start(h: DictationHandlers): void; stop(): void; cancel(): void };

type Recognizer = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};

const ERRORS: Record<string, string> = {
  "not-allowed": "Sem permissão para usar o microfone.",
  "service-not-allowed": "Sem permissão para usar o microfone.",
  "audio-capture": "Nenhum microfone encontrado.",
  network: "Sem internet para transcrever o áudio.",
  "no-speech": "Não ouvi nada. Tente de novo.",
};

export function dictationError(code: string): string | null {
  if (code === "aborted") return null;
  return ERRORS[code] ?? `O ditado falhou (${code}).`;
}

export function browserDictation(win: Window = window): Dictation | null {
  const w = win as unknown as Record<string, (new () => Recognizer) | undefined>;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  let rec: Recognizer | null = null;
  return {
    start(h) {
      rec?.abort();
      const r = new Ctor();
      rec = r;
      r.lang = "pt-BR";
      r.continuous = true;
      r.interimResults = true;
      let error: string | undefined;
      r.onresult = (e) => {
        if (rec !== r) return;
        let text = "";
        for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
        h.onText(text.replace(/\s+/g, " ").trim());
      };
      r.onerror = (e) => { error ??= dictationError(e.error) ?? undefined; };
      r.onend = () => {
        if (rec !== r) return; // cancelled or replaced: the caller already moved on
        rec = null;
        h.onEnd(error);
      };
      r.start();
    },
    stop() { rec?.stop(); },
    cancel() {
      const r = rec;
      rec = null;
      r?.abort();
    },
  };
}
