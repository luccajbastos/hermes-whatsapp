import type { Conversation, ViewState } from "../core/conversation";
import type { ChatMessage } from "../core/types";
import { makeAvatar } from "./avatar";
import { renderMarkdown } from "./markdown";
import { browserDictation, type Dictation } from "./dictation";
import { startRecording, type Recording } from "./recorder";
import { formatVoice, parseVoice, voiceKey, waveform, type VoiceStore } from "./voice";
import { CHAT_CSS } from "./styles";
import { formatForward, type ForwardedMessage } from "../ext/wa/messages";

export type Theme = "light" | "dark";
export type ChatViewOptions = { agentName: string; avatarUrl?: string; theme: Theme; headerActions?: HTMLElement[]; color?: string; onHeaderClick?: () => void;
  /** Voice dictation into the composer; default: the browser's speech recognition (null hides the mic) */
  dictation?: () => Dictation | null;
  /** records the mic during a voice message; default: MediaRecorder (null: send without sound) */
  recorder?: () => Promise<Recording | null>;
  /** where this device keeps voice recordings, so the bubble can play them */
  voiceStore?: VoiceStore };

const CHOICE_LABELS: Record<string, string> = {
  once: "Aprovar uma vez",
  session: "Aprovar nesta conversa",
  always: "Sempre aprovar",
  deny: "Negar",
};

const MAX_IMAGE_SIDE = 1600;

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayLabel = (ms: number) => {
  const d = new Date(ms), today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Hoje";
  if (d.toDateString() === y.toDateString()) return "Ontem";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Read an image file as a data URL, downscaled to MAX_IMAGE_SIDE when the browser can. */
const ACTIVITY_CSS = `
.hwa-typing .hwa-time, .hwa-typing .hwa-time-spacer, .hwa-typing .hwa-meta, .hwa-typing .hwa-spacer { display: none !important; }
.hwa-typing-label { font-style: italic; opacity: .85; margin-right: 8px; }
.hwa-dots { display: inline-flex; gap: 3px; vertical-align: middle; }
.hwa-dots > span { width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .35; animation: hwa-dot 1.2s infinite ease-in-out; }
.hwa-dots > span:nth-child(2) { animation-delay: .2s; }
.hwa-dots > span:nth-child(3) { animation-delay: .4s; }
@keyframes hwa-dot { 0%, 60%, 100% { opacity: .35; transform: translateY(0); } 30% { opacity: 1; transform: translateY(-3px); } }
@media (prefers-reduced-motion: reduce) { .hwa-dots > span { animation: none; opacity: .6; } }
`;

const DICTATION_CSS = `
.hwa-btn[hidden], .hwa-rec[hidden] { display: none !important; }
.hwa-rec { display: flex; align-items: center; gap: 6px; }
.hwa-rec { flex: 1 1 auto; min-width: 0; }
.hwa-rec-time { font-variant-numeric: tabular-nums; font-size: 14px; }
.hwa-rec-live { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 14px; opacity: .7; font-style: italic; }
.hwa-voice { display: flex; align-items: center; gap: 8px; min-width: 220px; padding: 2px 0; }
.hwa-voice-play { flex: none; width: 34px; height: 34px; border: 0; border-radius: 50%; background: rgba(128, 128, 128, .25); color: inherit; cursor: pointer; font-size: 14px; display: grid; place-items: center; }
.hwa-voice-play:disabled { opacity: .4; cursor: default; }
.hwa-voice-wave { flex: 1 1 auto; display: flex; align-items: center; gap: 2px; height: 26px; }
.hwa-voice-wave > span { flex: 1 1 0; min-height: 3px; border-radius: 2px; background: currentColor; opacity: .45; }
.hwa-voice-wave > span.hwa-on { opacity: 1; }
.hwa-voice-len { flex: none; font-size: 12px; opacity: .75; font-variant-numeric: tabular-nums; }
.hwa-voice-text { display: block; font-size: 13px; opacity: .8; margin-top: 4px; white-space: pre-wrap; }
.hwa-rec-dot { width: 8px; height: 8px; border-radius: 50%; background: #e5484d; animation: hwa-rec-blink 1s infinite; }
@keyframes hwa-rec-blink { 50% { opacity: .2; } }
@media (prefers-reduced-motion: reduce) { .hwa-rec-dot { animation: none; } }
`;

export async function readImage(file: Blob): Promise<string> {
  const raw = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  if (typeof createImageBitmap !== "function") return raw;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1_500_000) return raw;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    return raw;
  }
}

export type BubbleData = { role: "user" | "assistant"; text: string; images: string[]; at: number };

/** The parts the behaviour owns; a skin only arranges and decorates them. */
export type SkinParts = {
  avatar: HTMLElement; name: HTMLElement; sub: HTMLElement; actions: HTMLElement[];
  errorSlot: HTMLElement; quoteBox: HTMLElement; preview: HTMLElement;
  attach: HTMLButtonElement; file: HTMLInputElement; input: HTMLTextAreaElement; stopBtn: HTMLButtonElement; sendBtn: HTMLButtonElement;
  /** dictation: the mic button and, while recording, the cancel button and timer (.hwa-rec) */
  micBtn: HTMLButtonElement; recBox: HTMLElement;
};

/**
 * How the chat looks. Contract (the tests rely on it): the root has .hwa-app; bubbles are
 * .hwa-msg.hwa-in/.hwa-out holding .hwa-text, .hwa-time and (outgoing) .hwa-ticks.
 */
export type ChatSkin = {
  css: string;
  /** headerHit: the block that takes header clicks (holds avatar and name), when the skin has one */
  layout(p: SkinParts, opts: ChatViewOptions): { app: HTMLElement; scroller: HTMLElement; rows: HTMLElement; headerHit?: HTMLElement };
  bubble(m: BubbleData, extra: string, ticks?: string): HTMLElement;
  day(label: string): HTMLElement;
};

export const defaultSkin: ChatSkin = {
  css: CHAT_CSS,
  layout(p, opts) {
    const app = el("div", "hwa-app");
    app.setAttribute("data-theme", opts.theme);
    const header = el("div", "hwa-header");
    const headerText = el("div", "hwa-header-text");
    headerText.append(p.name, p.sub);
    header.append(p.avatar, headerText, ...p.actions);
    const list = el("div", "hwa-list");
    const composer = el("div", "hwa-composer");
    composer.append(p.attach, p.file, p.recBox, p.input, p.stopBtn, p.micBtn, p.sendBtn);
    app.append(header, p.errorSlot, list, p.quoteBox, p.preview, composer);
    return { app, scroller: list, rows: list };
  },
  bubble(m, extra, ticks) {
    const b = el("div", `hwa-msg ${m.role === "user" ? "hwa-out" : "hwa-in"} ${extra}`.trim());
    for (const src of m.images) { const img = el("img", "hwa-img"); img.src = src; b.append(img); }
    const t = el("div", "hwa-text");
    const meta = el("span", "hwa-meta");
    meta.append(el("span", "hwa-time", hhmm(m.at)));
    if (ticks) meta.append(el("span", "hwa-ticks", ticks));
    const spacer = el("span", "hwa-spacer");
    spacer.style.width = ticks ? "70px" : "50px";
    t.append(renderMarkdown(m.text), spacer);
    b.append(t, meta);
    return b;
  },
  day: (label) => el("div", "hwa-day", label),
};

export function mountChatView(root: ShadowRoot | HTMLElement, conv: Conversation, opts: ChatViewOptions, skin: ChatSkin = defaultSkin) {
  const style = el("style");
  style.textContent = skin.css + ACTIVITY_CSS + DICTATION_CSS;
  const name = el("div", "hwa-name", opts.agentName);
  const sub = el("div", "hwa-sub", "online");
  const errorSlot = el("div");
  const stateError = el("div");
  const recError = el("div");
  errorSlot.append(stateError, recError);

  // quoted message being commented (forward with comment)
  const quoteBox = el("div", "hwa-quote");
  quoteBox.hidden = true;
  let quote: ForwardedMessage | null = null;
  const setQuote = (q: ForwardedMessage | null) => {
    quote = q;
    quoteBox.replaceChildren();
    quoteBox.hidden = !q;
    updateButtons();
    if (!q) return;
    const body = el("div", "hwa-quote-body");
    body.append(el("div", "hwa-quote-author", q.chat && q.chat !== q.author ? `${q.author} · ${q.chat}` : q.author), el("div", "hwa-quote-text", q.text));
    const x = el("button", "hwa-quote-close", "✕");
    x.title = "Cancelar encaminhamento";
    x.onclick = () => setQuote(null);
    quoteBox.append(body, x);
  };

  // composer
  const preview = el("div", "hwa-preview");
  preview.hidden = true;
  const attach = el("button", "hwa-btn hwa-attach", "📎");
  attach.title = "Anexar imagem";
  const file = el("input");
  file.type = "file";
  file.accept = "image/*";
  file.hidden = true;
  const input = el("textarea", "hwa-input");
  input.rows = 1;
  input.placeholder = "Digite uma mensagem";
  const stopBtn = el("button", "hwa-btn hwa-stop", "■");
  stopBtn.title = "Parar resposta";
  stopBtn.hidden = true;
  const sendBtn = el("button", "hwa-btn hwa-send", "➤");
  sendBtn.title = "Enviar";
  const dictation = (opts.dictation ?? (() => browserDictation()))();
  const micBtn = el("button", "hwa-btn hwa-mic", "🎤");
  micBtn.title = "Gravar áudio";
  micBtn.hidden = !dictation;
  const recBox = el("div", "hwa-rec");
  recBox.hidden = true;
  const recCancel = el("button", "hwa-btn hwa-rec-cancel", "✕");
  recCancel.title = "Cancelar áudio";
  const recTime = el("span", "hwa-rec-time", "0:00");
  const recLive = el("span", "hwa-rec-live");
  recBox.append(recCancel, el("span", "hwa-rec-dot"), recTime, recLive);
  const avatar = makeAvatar(opts.agentName, opts.avatarUrl, "hwa-avatar", opts.color);
  const { app, scroller: list, rows, headerHit } = skin.layout(
    { avatar, name, sub, actions: opts.headerActions ?? [], errorSlot, quoteBox, preview, attach, file, input, stopBtn, sendBtn, micBtn, recBox },
    opts,
  );
  root.append(style, app);
  if (opts.onHeaderClick) {
    // one target per click: the skin's header block if it has one (WhatsApp overlays it), else avatar and name
    for (const e of headerHit ? [headerHit] : [avatar, name]) {
      e.style.cursor = "pointer";
      e.title = "Dados do agente";
      e.addEventListener("click", () => opts.onHeaderClick!());
    }
  }

  let images: string[] = [];
  const renderPreview = () => {
    preview.replaceChildren(...images.map((src, i) => {
      const t = el("div", "hwa-thumb");
      const img = el("img");
      img.src = src;
      const x = el("button", undefined, "✕");
      x.title = "Remover";
      x.onclick = () => { images.splice(i, 1); renderPreview(); };
      t.append(img, x);
      return t;
    }));
    preview.hidden = images.length === 0;
    updateButtons();
  };
  const addFiles = async (files: Iterable<Blob>) => {
    for (const f of files) if (f.type.startsWith("image/")) images.push(await readImage(f));
    renderPreview();
  };

  // mic when the box is empty (and while recording), send otherwise — as in WhatsApp
  function updateButtons() {
    if (!dictation) return;
    const empty = !input.value.trim() && !images.length && !quote;
    micBtn.hidden = !(recording || empty);
    sendBtn.hidden = !micBtn.hidden;
  }

  // Voice message, as in WhatsApp: record (the browser transcribes, the mic is recorded too),
  // click again to send at once. Hermes gets "🎤 m:ss · <transcript>"; the sound stays here.
  let recording = false;
  let recTimer: ReturnType<typeof setInterval> | undefined;
  let session: { cancelled: boolean; rec: Promise<Recording | null>; stopAt?: number } | null = null;
  const endRecording = () => {
    recording = false;
    clearInterval(recTimer);
    recBox.hidden = true;
    input.hidden = false;
    attach.hidden = false;
    recLive.textContent = "";
    micBtn.classList.remove("hwa-recording");
    micBtn.title = "Gravar áudio";
    autosize();
  };
  const showRecError = (msg: string) => recError.replaceChildren(el("div", "hwa-error hwa-rec-error", msg));
  const beginVoice = () => {
    if (!dictation || recording) return;
    recError.replaceChildren();
    recording = true;
    const t0 = Date.now();
    const me = { cancelled: false, rec: (opts.recorder ?? (() => startRecording()))().catch(() => null) } as NonNullable<typeof session>;
    session = me;
    let words = "";
    recTime.textContent = "0:00";
    recTimer = setInterval(() => {
      const sec = Math.floor((Date.now() - t0) / 1000);
      recTime.textContent = `${Math.floor(sec / 60)}:${pad(sec % 60)}`;
    }, 1000);
    recBox.hidden = false;
    input.hidden = true;
    attach.hidden = true;
    micBtn.classList.add("hwa-recording");
    micBtn.title = "Enviar áudio";
    updateButtons();
    dictation.start({
      onText: (t) => { words = t; recLive.textContent = t; },
      onEnd: async (err) => {
        if (me.cancelled) return;
        const seconds = ((me.stopAt ?? Date.now()) - t0) / 1000;
        session = null;
        endRecording();
        const rec = await me.rec;
        if (!words.trim()) {
          rec?.cancel();
          showRecError(err ?? "Não ouvi nada. Tente de novo.");
          return;
        }
        const text = formatVoice(seconds, words);
        const audio = rec ? await rec.stop() : null;
        if (audio && opts.voiceStore) { try { await opts.voiceStore.save(voiceKey(text), audio); } catch { /* sent without sound */ } }
        void conv.send(text, []);
      },
    });
  };
  const cancelRecording = () => {
    const me = session;
    if (!recording || !me) return;
    me.cancelled = true;
    session = null;
    dictation!.cancel();
    void me.rec.then((r) => r?.cancel());
    endRecording();
  };
  micBtn.onclick = () => {
    if (!recording) return beginVoice();
    if (session) session.stopAt ??= Date.now();
    dictation!.stop();
  };
  recCancel.onclick = cancelRecording;

  const submit = () => {
    let text = input.value.trim();
    if (!text && !images.length && !quote) return;
    if (conv.state().activeRunId) return;
    if (recording) cancelRecording();
    recError.replaceChildren();
    if (quote) { text = formatForward(quote, text); setQuote(null); }
    void conv.send(text, images);
    input.value = "";
    images = [];
    renderPreview();
    autosize();
  };
  function autosize() { input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight, 120)}px`; updateButtons(); }

  const onKeydown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
  };
  input.addEventListener("keydown", (e) => {
    e.stopPropagation(); // keep WhatsApp shortcuts from firing while typing here
    onKeydown(e);
  });
  input.addEventListener("keyup", (e) => e.stopPropagation());
  input.addEventListener("keypress", (e) => e.stopPropagation());
  input.addEventListener("input", autosize);
  const onPaste = (e: ClipboardEvent) => {
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) { e.preventDefault(); void addFiles(files); }
  };
  input.addEventListener("paste", onPaste);
  sendBtn.onclick = submit;
  attach.onclick = () => file.click();
  file.onchange = () => { void addFiles(file.files ?? []); file.value = ""; };
  stopBtn.onclick = () => void conv.stop();

  // one recording plays at a time
  let playing: { audio: HTMLAudioElement; btn: HTMLButtonElement } | null = null;
  const stopPlaying = () => {
    if (!playing) return;
    playing.audio.pause();
    playing.btn.textContent = "▶";
    playing = null;
  };
  const voiceBubble = (b: HTMLElement, text: string, v: NonNullable<ReturnType<typeof parseVoice>>) => {
    b.classList.add("hwa-voice-msg");
    const box = el("div", "hwa-voice");
    const play = el("button", "hwa-voice-play", "▶");
    play.title = "Ouvir";
    const wave = el("div", "hwa-voice-wave");
    const bars = waveform(text).map((h) => { const s = el("span"); s.style.height = `${Math.round(h * 100)}%`; return s; });
    wave.append(...bars);
    box.append(play, wave, el("span", "hwa-voice-len", v.label));
    b.querySelector(".hwa-text")?.replaceChildren(box, el("div", "hwa-voice-text", v.transcript));
    const elsewhere = () => { play.disabled = true; play.title = "Áudio gravado em outro aparelho"; };
    if (!opts.voiceStore) return elsewhere();
    const url = opts.voiceStore.load(voiceKey(text)).catch(() => null);
    void url.then((u) => { if (!u) elsewhere(); });
    play.onclick = async () => {
      if (playing?.btn === play) return stopPlaying();
      const u = await url;
      if (!u) return elsewhere();
      stopPlaying();
      const audio = new Audio(u);
      playing = { audio, btn: play };
      play.textContent = "❚❚";
      audio.ontimeupdate = () => {
        const n = audio.duration > 0 ? Math.round((audio.currentTime / audio.duration) * bars.length) : 0;
        bars.forEach((s, i) => s.classList.toggle("hwa-on", i < n));
      };
      audio.onended = () => { if (playing?.audio === audio) stopPlaying(); bars.forEach((s) => s.classList.remove("hwa-on")); };
      void audio.play();
    };
  };
  const bubble = (m: BubbleData, extra = "", ticks?: string) => {
    const b = skin.bubble(m, extra, ticks);
    const v = parseVoice(m.text);
    if (v) voiceBubble(b, m.text, v);
    return b;
  };

  // History and the "tail" (pending / approval) render separately, and only when they change:
  // the view lives inside WhatsApp's page, so needless rebuilds cost its main thread and selections.
  const historyBox = el("div", "hwa-history");
  const tailBox = el("div", "hwa-tail");
  historyBox.style.display = tailBox.style.display = "contents";
  rows.append(historyBox, tailBox);
  let historySig = "";
  let tailSig = "";
  let lastFailed: ViewState["failedSend"] = null;

  function render(s: ViewState) {
    sub.textContent = s.toolStatus ?? (s.typing ? "digitando…" : "online");
    stateError.replaceChildren(...(s.error ? [el("div", "hwa-error", s.error)] : []));
    stopBtn.hidden = !(s.typing && s.activeRunId);

    if (s.failedSend && s.failedSend !== lastFailed && !input.value.trim() && !images.length) {
      input.value = s.failedSend.text;
      images = [...s.failedSend.images];
      renderPreview();
      autosize();
    }
    lastFailed = s.failedSend;

    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    let scroll = false;
    let lastDay = "", lastRole = "";
    const place = (nodes: HTMLElement[], m: BubbleData, extra: string, ticks?: string) => {
      const day = dayLabel(m.at);
      if (day !== lastDay) { nodes.push(skin.day(day)); lastDay = day; lastRole = ""; }
      nodes.push(bubble(m, `${extra} ${m.role === lastRole ? "hwa-same" : ""}`, ticks));
      lastRole = m.role;
    };

    const hSig = s.messages.map((m) => `${m.id}:${m.at}:${m.text.length}:${m.text.slice(-16)}`).join("|");
    if (hSig !== historySig) {
      historySig = hSig;
      const nodes: HTMLElement[] = [];
      for (const m of s.messages) place(nodes, m, "", m.role === "user" ? "✓✓" : undefined);
      historyBox.replaceChildren(...nodes);
      scroll = nearBottom;
    } else {
      const last = s.messages.at(-1);
      lastDay = last ? dayLabel(last.at) : "";
      lastRole = last?.role ?? "";
    }

    const activity = s.typing && !s.approval && !s.streamingText ? s.activity : null;
    const tSig = JSON.stringify([s.pending, s.streamingText, s.approval, activity]);
    if (tSig !== tailSig) {
      if (s.pending && !tailSig.includes(JSON.stringify(s.pending.text))) scroll = true; // user just sent
      tailSig = tSig;
      const nodes: HTMLElement[] = [];
      const now = Date.now();
      if (s.pending) place(nodes, { role: "user", text: s.pending.text, images: s.pending.images, at: now }, "hwa-pending", "✓");
      if (s.streamingText) place(nodes, { role: "assistant", text: s.streamingText, images: [], at: now }, "hwa-streaming");
      if (activity) {
        // the agent's bubble, like WhatsApp's "typing" one: what it is doing now and three dots
        place(nodes, { role: "assistant", text: "", images: [], at: now }, "hwa-typing");
        const dots = el("span", "hwa-dots");
        dots.append(el("span"), el("span"), el("span"));
        nodes.at(-1)!.querySelector(".hwa-text")?.replaceChildren(el("span", "hwa-typing-label", activity), dots);
      }
      if (s.approval) {
        const a = s.approval;
        const box = el("div", "hwa-approval");
        box.append(el("div", undefined, a.description || "O agente pediu aprovação para executar:"));
        if (a.command) box.append(el("pre", undefined, a.command));
        const choices = el("div", "hwa-choices");
        for (const c of a.choices) {
          const btn = el("button", undefined, CHOICE_LABELS[c] ?? c);
          btn.setAttribute("data-choice", c);
          btn.onclick = () => void conv.answerApproval(c);
          choices.append(btn);
        }
        box.append(choices);
        nodes.push(box);
        scroll = true;
      }
      tailBox.replaceChildren(...nodes);
      scroll ||= nearBottom;
    }
    if (scroll) list.scrollTop = list.scrollHeight;
  }

  const unsubscribe = conv.subscribe(render);
  render(conv.state());
  updateButtons();

  return {
    setTheme(t: Theme) { app.setAttribute("data-theme", t); },
    focus() { input.focus(); },
    /** Forward with comment: show the message above the composer; it goes out with what is typed. */
    setQuote(q: ForwardedMessage | null) { setQuote(q); input.focus(); },
    /** Events stopped upstream (extension key shield) are handed here instead of reaching the textarea. */
    handleEvent(e: Event) {
      const focused = (root as ShadowRoot).activeElement === input || (root as HTMLElement).ownerDocument?.activeElement === input;
      if (!focused) return;
      if (e.type === "keydown") onKeydown(e as KeyboardEvent);
      else if (e.type === "paste") onPaste(e as ClipboardEvent);
      else if (e.type === "input") autosize();
    },
    destroy() { cancelRecording(); stopPlaying(); unsubscribe(); style.remove(); app.remove(); },
  };
}
