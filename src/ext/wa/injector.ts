import type { Conversation, ViewState } from "../../core/conversation";
import { makeAvatar } from "../../ui/avatar";
import type { mountChatView } from "../../ui/chatView";
import { detectTheme, findAnchors, type Anchors } from "./selectors";

export type InjectorDeps = {
  mount: typeof mountChatView;
  conversation: Conversation;
  agentName: string;
  avatarUrl?: string;
  onVisibility(visible: boolean): void;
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

export function startInjector(doc: Document, deps: InjectorDeps): { stop(): void } {
  let anchors: Anchors | null = null;
  let contact: HTMLElement | null = null;
  let panel: HTMLElement | null = null;
  let view: ReturnType<typeof mountChatView> | null = null;
  let open = false;
  let unread = 0;
  let seenAssistant: Set<string> | null = null;
  let theme = detectTheme(doc);
  let stopped = false;
  // An orphaned copy (extension reloaded without reloading the tab) would fight this one: stop it.
  doc.dispatchEvent(new CustomEvent(TAKEOVER));

  // contact row (own shadow root so WhatsApp CSS can't touch it)
  const makeContact = () => {
    const host = doc.createElement("div");
    host.id = "hwa-contact";
    const root = host.attachShadow({ mode: "open" });
    const style = doc.createElement("style");
    style.textContent = CONTACT_CSS;
    const wrap = doc.createElement("div");
    wrap.className = `wrap ${theme}`;
    wrap.innerHTML = `<div class="row"><div class="body"><div class="top"><span class="name"></span><span class="tag">IA</span><span class="time"></span></div><div class="bottom"><span class="hwa-preview-text"></span><span class="hwa-unread" hidden></span></div></div></div>`;
    const row = wrap.querySelector(".row")!;
    row.prepend(makeAvatar(deps.agentName, deps.avatarUrl));
    wrap.querySelector(".name")!.textContent = deps.agentName;
    root.append(style, wrap);
    host.addEventListener("click", (e) => { e.stopPropagation(); show(); });
    return host;
  };

  const renderContact = (s: ViewState = deps.conversation.state()) => {
    const root = contact?.shadowRoot;
    if (!root) return;
    const wrap = root.querySelector(".wrap")!;
    wrap.className = `wrap ${theme}`;
    root.querySelector(".row")!.classList.toggle("open", open);
    root.querySelector(".row")!.classList.toggle("unread", unread > 0);
    const last = s.messages.at(-1);
    const preview = s.typing ? (s.toolStatus ?? "digitando…") : last ? last.text.replace(/\s+/g, " ") : "";
    root.querySelector(".hwa-preview-text")!.textContent = preview;
    root.querySelector(".time")!.textContent = last ? timeLabel(last.at) : "";
    const badge = root.querySelector<HTMLElement>(".hwa-unread")!;
    badge.hidden = unread === 0;
    badge.textContent = String(unread);
  };

  let resizeObs: ResizeObserver | null = null;
  // Pin the panel to the VISIBLE box of the right-hand column (its DOM box can be taller than the window).
  function placePanel() {
    if (!panel || !anchors) return;
    const r = anchors.mainHost.getBoundingClientRect();
    const vh = doc.defaultView?.innerHeight || r.height;
    const top = Math.max(0, r.top);
    const height = Math.max(0, Math.min(r.bottom, vh || r.bottom) - top) || r.height;
    Object.assign(panel.style, { top: `${top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${height}px` });
  }
  const onWinResize = () => placePanel();

  function ensurePanel(): HTMLElement | null {
    if (!anchors) return null;
    if (panel && anchors.mainHost.contains(panel)) return panel;
    panel?.remove();
    view?.destroy();
    view = null;
    const host = anchors.mainHost;
    panel = doc.createElement("div");
    panel.id = "hwa-panel";
    panel.style.cssText = "position:fixed;z-index:1000;";
    const root = panel.attachShadow({ mode: "open" });
    host.append(panel);
    view = deps.mount(root, deps.conversation, { agentName: deps.agentName, avatarUrl: deps.avatarUrl, theme });
    placePanel();
    resizeObs?.disconnect();
    resizeObs = typeof ResizeObserver === "function" ? new ResizeObserver(placePanel) : null;
    resizeObs?.observe(host);
    return panel;
  }

  function show() {
    try {
      const p = ensurePanel();
      if (!p) return;
      placePanel();
      p.hidden = false;
      open = true;
      unread = 0;
      renderContact();
      view?.focus();
      deps.onVisibility(true);
    } catch (e) { fail("falha ao abrir o painel", e); }
  }

  function hide() {
    if (!open) return;
    open = false;
    if (panel) panel.hidden = true;
    renderContact();
    deps.onVisibility(false);
  }

  const onListClick = (e: Event) => {
    if (open && anchors?.sidePane.contains(e.target as Node)) hide();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && open) hide(); };

  function attach(): boolean {
    const a = findAnchors(doc);
    if (!a) { detach(); return false; }
    if (anchors?.sidePane !== a.sidePane) {
      anchors?.sidePane.removeEventListener("click", onListClick, true);
      a.sidePane.addEventListener("click", onListClick, true);
    }
    anchors = a;
    if (!contact) contact = makeContact();
    if (contact.nextElementSibling !== a.sidePane) a.sidePane.before(contact);
    if (open && panel && !a.mainHost.contains(panel)) ensurePanel();
    renderContact();
    return true;
  }

  function detach() {
    anchors?.sidePane.removeEventListener("click", onListClick, true);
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
      const needs = !contact?.isConnected || !anchors?.sidePane.isConnected || (contact && contact.nextElementSibling !== anchors?.sidePane);
      if (!needs) return;
      const now = Date.now();
      reattachTimes = reattachTimes.filter((t) => now - t < 10_000);
      reattachTimes.push(now);
      if (reattachTimes.length > MAX_REATTACH_PER_10S) {
        warn("o WhatsApp está removendo o contato sem parar; desisti de encaixar até recarregar a página");
        api.stop();
        return;
      }
      attach();
    } catch (e) { fail("falha ao reencaixar", e); }
  });

  try {
    if (!attach()) warn("não encontrei a lista de conversas do WhatsApp (#side/#pane-side); nada foi alterado");
  } catch (e) { fail("falha ao encaixar no WhatsApp", e); }
  observer.observe(doc.body, { childList: true, subtree: true });
  themeObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
  themeObserver.observe(doc.body, { attributes: true, attributeFilter: ["class", "style"] });
  doc.addEventListener("keydown", onKey);
  doc.defaultView?.addEventListener("resize", onWinResize);
  const onTakeover = () => api.stop();
  doc.addEventListener(TAKEOVER, onTakeover);

  const api = {
    stop() {
      if (stopped) return;
      doc.removeEventListener(TAKEOVER, onTakeover);
      stopped = true;
      observer.disconnect();
      themeObserver.disconnect();
      unsubscribe();
      doc.removeEventListener("keydown", onKey);
      doc.defaultView?.removeEventListener("resize", onWinResize);
      resizeObs?.disconnect();
      detach();
      contact = null;
    },
  };
  return api;
}
