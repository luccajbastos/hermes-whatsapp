import type { Conversation, ViewState } from "../../core/conversation";
import { makeAvatar } from "../../ui/avatar";
import type { mountChatView } from "../../ui/chatView";
import { parseVoice } from "../../ui/voice";
import { setShown } from "./show";
import { mountAbout, type AboutPanel } from "./aboutPanel";
import type { AgentAbout } from "../../core/types";
import { textOn } from "../config";
import { WA } from "./waClasses";
import { chatName, formatForward, type ForwardedMessage } from "./messages";
import { detectTheme, findAnchors, mainArea, type Anchors } from "./selectors";

/** the chat-list preview: a voice message shows as WhatsApp's "🎤 0:07" */
const previewOf = (text: string) => { const v = parseVoice(text); return v ? `🎤 ${v.label}` : text.replace(/\s+/g, " "); };

export type InjectorDeps = {
  mount: typeof mountChatView;
  conversation: Conversation;
  agentName: string;
  avatarUrl?: string;
  /** stable id from the options; several agents each get their own injector */
  agentId: string;
  /** position among the agent contacts (settings order) */
  order: number;
  /** #rrggbb for the agent's bubbles, avatar and tag; absent = WhatsApp default */
  color?: string;
  /** shown in the About panel */
  description?: string;
  /** model, cron jobs and skills for the About panel (fetched by the worker); no About without it */
  loadAbout?(): Promise<AgentAbout>;
  onVisibility(visible: boolean): void;
  /** called each time the panel is shown (e.g. to copy WhatsApp's current wallpaper) */
  onShow?(panel: HTMLElement): void;
};

// The contact row uses WhatsApp's own chat-list classes (waClasses.ts); this only adds what a
// real row gets from WhatsApp's state (selected background, unread badge) plus the "IA" tag.
const CONTACT_CSS = `
.hwa-contact { position: relative; }
.hwa-contact.hwa-open > div { background-color: rgba(134, 150, 160, .18); }
.hwa-contact .hwa-avatar { width: 49px; height: 49px; border-radius: 50%; display: grid; place-items: center; color: #fff; font-weight: 600; overflow: hidden; background: #25a18e; flex: none; }
.hwa-contact .hwa-avatar img { width: 100%; height: 100%; object-fit: cover; }
.hwa-contact .hwa-name { flex: 0 1 auto; }
.hwa-contact .hwa-tag { flex: none; margin-left: 6px; font-size: 10px; line-height: 14px; color: #fff; background: #8696a0; border-radius: 4px; padding: 0 4px; }
.hwa-contact .hwa-unread { flex: none; min-width: 20px; height: 20px; border-radius: 10px; background: #25d366; color: #111b21; font-size: 12px; font-weight: 600; display: grid; place-items: center; padding: 0 5px; box-sizing: border-box; margin-left: 6px; }
.hwa-contact .hwa-unread[hidden] { display: none; }
.hwa-contact.hwa-has-unread .hwa-time { color: #25d366; }
`;

const TAKEOVER = "hwa:takeover";
const MAX_REATTACH_PER_10S = 30;

const pad = (n: number) => String(n).padStart(2, "0");
const timeLabel = (ms: number) => {
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString() ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const warn = (msg: string, e?: unknown) => (e === undefined ? console.warn(`[hermes-wa] ${msg}`) : console.warn(`[hermes-wa] ${msg}`, e));

export type Injector = { stop(): void; routeEvent(e: Event): void; forward(m: ForwardedMessage, mode: "send" | "comment"): void; isOpen(): boolean; close(): void };

export function startInjector(doc: Document, deps: InjectorDeps): Injector {
  const win = doc.defaultView!;
  let anchors: Anchors | null = null;
  let contact: HTMLElement | null = null;
  let panel: HTMLElement | null = null;
  let view: ReturnType<typeof mountChatView> | null = null;
  let about: AboutPanel | null = null;
  let open = false;
  let mainAtOpen: Element | null = null;
  let chatAtOpen = "";
  let unread = 0;
  let seenAssistant: Set<string> | null = null;
  let theme = detectTheme(doc);
  let stopped = false;
  // An orphaned copy (extension reloaded without reloading the tab) would fight this one: stop it.
  doc.dispatchEvent(new CustomEvent(TAKEOVER, { detail: deps.agentId }));

  const ensureContactStyle = () => {
    if (doc.getElementById("hwa-contact-style")) return; // shared by every agent
    const style = doc.createElement("style");
    style.id = "hwa-contact-style";
    style.textContent = CONTACT_CSS;
    doc.head.append(style);
  };

  const mk = (tag: string, cls: string, text?: string) => {
    const e = doc.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  const makeContact = () => {
    ensureContactStyle();
    const host = doc.createElement("div");
    host.id = `hwa-contact-${deps.agentId}`;
    host.className = "hwa-contact";
    host.dataset.hwaAgent = deps.agentId;
    host.dataset.hwaOrder = String(deps.order);
    const frame = mk("div", WA.cellFrame);
    const avatarCol = mk("div", "x78zum5");
    const avatarSlot = mk("div", WA.cellAvatarCol);
    avatarSlot.append(makeAvatar(deps.agentName, deps.avatarUrl, "hwa-avatar", deps.color));
    avatarCol.append(avatarSlot);
    const main = mk("div", WA.cellMain);
    const top = mk("div", WA.cellTop);
    const title = mk("div", WA.cellTitle);
    const tag = mk("span", "hwa-tag", "IA");
    if (deps.color) { tag.style.background = deps.color; tag.style.color = textOn(deps.color); }
    title.append(mk("span", `${WA.cellTitleText} hwa-name`, deps.agentName), tag);
    const time = mk("div", WA.cellTime);
    time.append(mk("span", `${WA.cellTimeText} hwa-time`));
    top.append(title, time);
    const bottom = mk("div", WA.cellBottom);
    const preview = mk("div", WA.cellPreview);
    preview.append(mk("span", "hwa-preview-text"));
    const badge = mk("span", "hwa-unread");
    badge.hidden = true;
    bottom.append(preview, badge);
    main.append(top, bottom);
    frame.append(avatarCol, main);
    host.append(frame);
    return host;
  };

  const renderContact = (s: ViewState = deps.conversation.state()) => {
    if (!contact) return;
    contact.classList.toggle("hwa-open", open);
    contact.classList.toggle("hwa-has-unread", unread > 0);
    const last = s.messages.at(-1);
    contact.querySelector(".hwa-preview-text")!.textContent = s.typing ? (s.toolStatus ?? "digitando…") : last ? previewOf(last.text) : "";
    contact.querySelector(".hwa-time")!.textContent = last ? timeLabel(last.at) : "";
    const badge = contact.querySelector<HTMLElement>(".hwa-unread")!;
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
    about?.destroy();
    about = null;
    panel = doc.createElement("div");
    panel.id = `hwa-panel-${deps.agentId}`;
    panel.className = "hwa-panel";
    panel.style.cssText = "position:fixed;z-index:1000;";
    if (deps.color) {
      panel.dataset.hwaColor = deps.color;
      panel.style.setProperty("--WDS-systems-bubble-surface-incoming", deps.color);
      panel.style.setProperty("--hwa-in-text", textOn(deps.color));
    }
    for (const t of SWALLOW) panel.addEventListener(t, swallow);
    doc.body.append(panel);
    const loadAbout = deps.loadAbout;
    const onHeaderClick = loadAbout ? () => about?.open() : undefined;
    view = deps.mount(panel, deps.conversation, { agentName: deps.agentName, avatarUrl: deps.avatarUrl, theme, color: deps.color, onHeaderClick });
    if (loadAbout) about = mountAbout(panel, { name: deps.agentName, avatarUrl: deps.avatarUrl, color: deps.color, description: deps.description }, loadAbout);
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
      try { deps.onShow?.(p); } catch (e) { warn("falha ao preparar o painel", e); }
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
    about?.close();
    if (panel) setShown(panel, false);
    renderContact();
    deps.onVisibility(false);
  }

  // On window, capture phase: runs before any WhatsApp handler, which could stop the event first.
  const onListPress = (e: Event) => {
    const t = e.target as Element | null;
    const row = t?.closest?.(".hwa-contact");
    if (row === contact && contact) {
      e.stopPropagation(); // WhatsApp must not treat it as a click on its own list
      if (e.type === "click") show();
      return;
    }
    if (row) { if (open) hide(); return; } // another agent's contact
    if (open && t?.closest?.("#pane-side")) hide();
  };
  /** Esc closes the About panel first, then the conversation. */
  const escape = () => { if (!about?.close()) hide(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && open) escape(); };

  const orderOf = (el: Element | null) => (el?.classList.contains("hwa-contact") ? Number((el as HTMLElement).dataset.hwaOrder) : NaN);
  /** Contacts sit right above the chat list, in settings order. */
  const inPlace = (pane: Element) => {
    if (!contact?.isConnected || contact.parentElement !== pane.parentElement) return false;
    const next = contact.nextElementSibling;
    const prev = contact.previousElementSibling;
    return (next === pane || orderOf(next) > deps.order) && !(orderOf(prev) > deps.order);
  };
  function place(pane: Element) {
    if (!contact || inPlace(pane)) return;
    const later = [...(pane.parentElement?.children ?? [])].find((el) => el !== contact && orderOf(el) > deps.order);
    (later ?? pane).before(contact);
  }

  function attach(a: Anchors) {
    anchors = a;
    if (!contact) contact = makeContact();
    place(a.sidePane);
    if (open) placePanel();
    renderContact();
  }

  function detach() {
    contact?.remove();
    panel?.remove();
    about?.destroy();
    about = null;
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
      if (pane && inPlace(pane) && anchors?.sidePane === pane) return; // cheap common case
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
  const onTakeover = (e: Event) => { if ((e as CustomEvent<string>).detail === deps.agentId) api.stop(); };
  doc.addEventListener(TAKEOVER, onTakeover);

  const api: Injector = {
    isOpen: () => open,
    close: () => hide(),
    forward(m, mode) {
      show();
      if (!open) return;
      if (mode === "send") void deps.conversation.send(formatForward(m), []);
      else view?.setQuote?.(m);
    },
    routeEvent(e: Event) {
      if (!open) return;
      // the key shield stops keys from our panel before the document listener: handle Esc here
      if (e.type === "keydown" && (e as KeyboardEvent).key === "Escape") { escape(); return; }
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
      if (!doc.querySelector(".hwa-contact")) doc.getElementById("hwa-contact-style")?.remove();
    },
  };
  return api;
}
