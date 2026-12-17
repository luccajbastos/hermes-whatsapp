import type { Conversation, ViewState } from "../../core/conversation";
import { makeAvatar } from "../../ui/avatar";
import type { mountChatView } from "../../ui/chatView";
import { setShown } from "./show";
import { chatName, formatForward, type ForwardedMessage } from "./messages";
import { detectTheme, findAnchors, mainArea, type Anchors } from "./selectors";

export type InjectorDeps = {
  mount: typeof mountChatView;
  conversation: Conversation;
  agentName: string;
  avatarUrl?: string;
  onVisibility(visible: boolean): void;
  /** "closed" (default) keeps page scripts out of the transcript and controls; tests use "open". */
  shadowMode?: ShadowRootMode;
};

const CONTACT_CSS = `
:host { all: initial; display: block; }
.row { display: flex; align-items: center; height: 72px; padding: 0 15px 0 13px; gap: 15px; cursor: pointer;
  font: 14px "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif; color: #111b21; background: #fff; }
.row:hover { background: #f5f6f6; }
.row.open { background: #f0f2f5; }
.dark .row { background: #111b21; color: #e9edef; }
.dark .row:hover { background: #202c33; }
.dark .row.open { background: #2a3942; }
.hwa-avatar { width: 49px; height: 49px; border-radius: 50%; display: grid; place-items: center; color: #fff; font-weight: 600; overflow: hidden; background: #25a18e; flex: none; }
.hwa-avatar img { width: 100%; height: 100%; object-fit: cover; }
.body { flex: 1; min-width: 0; border-bottom: 1px solid #e9edef; height: 100%; display: flex; flex-direction: column; justify-content: center; }
.dark .body { border-color: #222d34; }
.top, .bottom { display: flex; align-items: center; gap: 6px; }
.name { flex: 1; font-size: 17px; line-height: 21px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tag { font-size: 10px; color: #fff; background: #8696a0; border-radius: 4px; padding: 0 4px; }
.time { font-size: 12px; color: #667781; }
.hwa-preview-text { flex: 1; font-size: 14px; color: #667781; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px; }
.dark .time, .dark .hwa-preview-text { color: #8696a0; }
.hwa-unread { min-width: 20px; height: 20px; border-radius: 10px; background: #25d366; color: #fff; font-size: 12px; font-weight: 600; display: grid; place-items: center; padding: 0 4px; box-sizing: border-box; }
.hwa-unread[hidden] { display: none; }
.unread .time { color: #1fa855; }
`;

const TAKEOVER = "hwa:takeover";
const MAX_REATTACH_PER_10S = 30;

const pad = (n: number) => String(n).padStart(2, "0");
const timeLabel = (ms: number) => {
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString() ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const warn = (msg: string, e?: unknown) => (e === undefined ? console.warn(`[hermes-wa] ${msg}`) : console.warn(`[hermes-wa] ${msg}`, e));

export type Injector = { stop(): void; routeEvent(e: Event): void; forward(m: ForwardedMessage, mode: "send" | "comment"): void; isOpen(): boolean };

export function startInjector(doc: Document, deps: InjectorDeps): Injector {
  const win = doc.defaultView!;
  const mode = deps.shadowMode ?? "closed";
  let anchors: Anchors | null = null;
  let contact: HTMLElement | null = null;
  let contactRoot: ShadowRoot | null = null;
  let panel: HTMLElement | null = null;
  let view: ReturnType<typeof mountChatView> | null = null;
  let open = false;
  let mainAtOpen: Element | null = null;
  let chatAtOpen = "";
  let unread = 0;
  let seenAssistant: Set<string> | null = null;
  let theme = detectTheme(doc);
  let stopped = false;
  // An orphaned copy (extension reloaded without reloading the tab) would fight this one: stop it.
  doc.dispatchEvent(new CustomEvent(TAKEOVER));

  const makeContact = () => {
    const host = doc.createElement("div");
    host.id = "hwa-contact";
    const root = host.attachShadow({ mode });
    const style = doc.createElement("style");
    style.textContent = CONTACT_CSS;
    const wrap = doc.createElement("div");
    wrap.className = `wrap ${theme}`;
    wrap.innerHTML = `<div class="row"><div class="body"><div class="top"><span class="name"></span><span class="tag">IA</span><span class="time"></span></div><div class="bottom"><span class="hwa-preview-text"></span><span class="hwa-unread" hidden></span></div></div></div>`;
    wrap.querySelector(".row")!.prepend(makeAvatar(deps.agentName, deps.avatarUrl));
    wrap.querySelector(".name")!.textContent = deps.agentName;
    root.append(style, wrap);
    contactRoot = root;
    return host;
  };

  const renderContact = (s: ViewState = deps.conversation.state()) => {
    const root = contactRoot;
    if (!root) return;
    root.querySelector(".wrap")!.className = `wrap ${theme}`;
    const row = root.querySelector(".row")!;
    row.classList.toggle("open", open);
    row.classList.toggle("unread", unread > 0);
    const last = s.messages.at(-1);
    root.querySelector(".hwa-preview-text")!.textContent = s.typing ? (s.toolStatus ?? "digitando…") : last ? last.text.replace(/\s+/g, " ") : "";
    root.querySelector(".time")!.textContent = last ? timeLabel(last.at) : "";
    const badge = root.querySelector<HTMLElement>(".hwa-unread")!;
    badge.hidden = unread === 0;
    badge.textContent = String(unread);
  };

  let resizeObs: ResizeObserver | null = null;
  function placePanel() {
    if (!panel || !anchors) return;
    const b = mainArea(anchors, win);
    Object.assign(panel.style, { top: `${b.top}px`, left: `${b.left}px`, width: `${b.width}px`, height: `${b.height}px` });
  }
  const onWinResize = () => placePanel();

  // The panel lives on <body>, outside WhatsApp's tree, and swallows events so that WhatsApp's
  // drop/paste/key handlers (e.g. on the chat still open underneath) never act on them.
  const SWALLOW = ["paste", "drop", "dragenter", "dragover", "keydown", "keyup", "keypress", "input", "beforeinput", "copy", "cut"];
  const swallow = (e: Event) => {
    e.stopPropagation();
    if (e.type === "drop" || e.type === "dragover") e.preventDefault();
  };

  function ensurePanel(): HTMLElement | null {
    if (!anchors) return null;
    if (panel?.isConnected) return panel;
    view?.destroy();
    view = null;
    panel = doc.createElement("div");
    panel.id = "hwa-panel";
    panel.style.cssText = "position:fixed;z-index:1000;";
    for (const t of SWALLOW) panel.addEventListener(t, swallow);
    const root = panel.attachShadow({ mode });
    doc.body.append(panel);
    view = deps.mount(root, deps.conversation, { agentName: deps.agentName, avatarUrl: deps.avatarUrl, theme });
    resizeObs?.disconnect();
    resizeObs = typeof ResizeObserver === "function" ? new ResizeObserver(placePanel) : null;
    resizeObs?.observe(anchors.side);
    return panel;
  }

  function show() {
    try {
      const a = findAnchors(doc); // re-resolve: WhatsApp may have re-rendered since the last attach
      if (a) anchors = a;
      const p = ensurePanel();
      if (!p) return;
      placePanel();
      setShown(p, true);
      open = true;
      mainAtOpen = doc.getElementById("main");
      chatAtOpen = chatName(doc);
      unread = 0;
      renderContact();
      view?.focus();
      deps.onVisibility(true);
    } catch (e) { fail("falha ao abrir o painel", e); }
  }

  function hide() {
    if (!open) return;
    open = false;
    if (panel) setShown(panel, false);
    renderContact();
    deps.onVisibility(false);
  }

  // On window, capture phase: runs before any WhatsApp handler, which could stop the event first.
  const onListPress = (e: Event) => {
    const t = e.target as Element | null;
    if (t?.closest?.("#hwa-contact")) {
      e.stopPropagation(); // WhatsApp must not treat it as a click on its own list
      if (e.type === "click") show();
      return;
    }
    if (open && t?.closest?.("#pane-side")) hide();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && open) hide(); };

  function attach(a: Anchors) {
    anchors = a;
    if (!contact) contact = makeContact();
    if (contact.nextElementSibling !== a.sidePane) a.sidePane.before(contact);
    if (open) placePanel();
    renderContact();
  }

  function detach() {
    contact?.remove();
    panel?.remove();
    view?.destroy();
    view = null;
    panel = null;
    anchors = null;
    if (open) { open = false; deps.onVisibility(false); }
  }

  function fail(msg: string, e?: unknown) {
    warn(msg, e);
    try { detach(); } catch { /* ignore */ }
  }

  const unsubscribe = deps.conversation.subscribe((s) => {
    const ids = s.messages.filter((m) => m.role === "assistant").map((m) => m.id);
    if (seenAssistant === null) {
      if (s.messages.length) seenAssistant = new Set(ids);
    } else {
      const fresh = ids.filter((id) => !seenAssistant!.has(id));
      fresh.forEach((id) => seenAssistant!.add(id));
      if (!open && fresh.length) unread += fresh.length;
    }
    renderContact(s);
  });

  const themeObserver = new MutationObserver(() => {
    const t = detectTheme(doc);
    if (t !== theme) { theme = t; view?.setTheme(t); renderContact(); }
  });

  let reattachTimes: number[] = [];
  const observer = new MutationObserver(() => {
    if (stopped) return;
    try {
      if (open) {
        const main = doc.getElementById("main");
        // a real chat was opened some other way (new #main, or the same #main showing another chat)
        if ((main && main !== mainAtOpen) || (main && chatName(doc) !== chatAtOpen)) hide();
      }
      const pane = doc.getElementById("pane-side");
      if (contact?.isConnected && contact.nextElementSibling === pane && anchors?.sidePane === pane) return; // cheap common case
      if (!pane) {
        // WhatsApp is showing another screen (Status, Channels, …): step aside without counting.
        if (contact?.isConnected || panel) detach();
        return;
      }
      const a = findAnchors(doc);
      if (!a) return;
      const now = Date.now();
      reattachTimes = reattachTimes.filter((t) => now - t < 10_000);
      reattachTimes.push(now);
      if (reattachTimes.length > MAX_REATTACH_PER_10S) {
        warn("o WhatsApp está removendo o contato sem parar; desisti de encaixar até recarregar a página");
        api.stop();
        return;
      }
      attach(a);
    } catch (e) { fail("falha ao reencaixar", e); }
  });

  try {
    const a = findAnchors(doc);
    if (a) attach(a);
    else warn("não encontrei a lista de conversas do WhatsApp (#side/#pane-side); nada foi alterado");
  } catch (e) { fail("falha ao encaixar no WhatsApp", e); }
  observer.observe(doc.body, { childList: true, subtree: true });
  themeObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
  themeObserver.observe(doc.body, { attributes: true, attributeFilter: ["class", "style"] });
  doc.addEventListener("keydown", onKey);
  win.addEventListener("pointerdown", onListPress, true);
  win.addEventListener("mousedown", onListPress, true);
  win.addEventListener("click", onListPress, true);
  win.addEventListener("resize", onWinResize);
  const onTakeover = () => api.stop();
  doc.addEventListener(TAKEOVER, onTakeover);

  const api: Injector = {
    isOpen: () => open,
    forward(m, mode) {
      show();
      if (!open) return;
      if (mode === "send") void deps.conversation.send(formatForward(m), []);
      else view?.setQuote?.(m);
    },
    routeEvent(e: Event) {
      if (!open) return;
      // the key shield stops keys from our panel before the document listener: handle Esc here
      if (e.type === "keydown" && (e as KeyboardEvent).key === "Escape") { hide(); return; }
      view?.handleEvent?.(e);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      doc.removeEventListener(TAKEOVER, onTakeover);
      observer.disconnect();
      themeObserver.disconnect();
      unsubscribe();
      doc.removeEventListener("keydown", onKey);
      win.removeEventListener("pointerdown", onListPress, true);
      win.removeEventListener("mousedown", onListPress, true);
      win.removeEventListener("click", onListPress, true);
      win.removeEventListener("resize", onWinResize);
      resizeObs?.disconnect();
      detach();
      contact = null;
      contactRoot = null;
    },
  };
  return api;
}
