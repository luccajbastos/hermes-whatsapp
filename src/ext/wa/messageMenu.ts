import { readMessage, type ForwardedMessage } from "./messages";
import { WA_HOOKS } from "./waClasses";

export type ForwardMode = "send" | "comment";
export type MessageMenuDeps = { agentName: string; onForward(m: ForwardedMessage, mode: ForwardMode): void };

const ICON_SEND = `<svg viewBox="0 0 24 24" height="18" width="18" fill="currentColor"><path d="M12 2l1.9 4.6L18.5 8.5l-4.6 1.9L12 15l-1.9-4.6L5.5 8.5l4.6-1.9L12 2zm6 11l.95 2.3 2.3.95-2.3.95L18 19.5l-.95-2.3-2.3-.95 2.3-.95L18 13zM6 14l.8 1.9 1.9.8-1.9.8L6 19.4l-.8-1.9-1.9-.8 1.9-.8L6 14z"/></svg>`;
const ICON_COMMENT = `<svg viewBox="0 0 24 24" height="18" width="18" fill="currentColor"><path d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8l-4 4V5a2 2 0 0 1 2-2zm3 5v2h10V8H7zm0 4v2h7v-2H7z"/></svg>`;

/**
 * Adds "Encaminhar ao <agente>" and "Comentar com o <agente>" to WhatsApp's own message menu
 * (the ∨ on a message, or right-click), cloned from its "Forward" item so they look native.
 */
export function startMessageMenu(doc: Document, deps: MessageMenuDeps): { stop(): void } {
  const win = doc.defaultView!;
  let lastRow: Element | null = null;
  let lastAt = 0;
  let hiddenPopover: HTMLElement | null = null;

  const onPress = (e: Event) => {
    const t = e.target as Element | null;
    if (!t?.closest) return;
    if (t.closest(WA_HOOKS.menu)) return; // clicks inside a menu keep the message it belongs to
    if (hiddenPopover) { hiddenPopover.style.removeProperty("display"); hiddenPopover = null; }
    const row = t.closest(WA_HOOKS.messageRow);
    lastRow = row;
    lastAt = Date.now();
  };

  const popoverOf = (menu: HTMLElement): HTMLElement => {
    let e: HTMLElement = menu;
    while (e.parentElement && e.parentElement !== doc.body && e.parentElement.id !== "wa-popovers-bucket" && !e.parentElement.classList.contains("app-wrapper-web")) e = e.parentElement;
    return e;
  };

  const closeMenu = (menu: HTMLElement) => {
    menu.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
    if (menu.isConnected) {
      // WhatsApp keeps it until the next outside click: hide it now, restore on that click
      hiddenPopover = popoverOf(menu);
      hiddenPopover.style.setProperty("display", "none", "important");
    }
  };

  const makeItem = (model: HTMLElement, label: string, svg: string, mode: ForwardMode, msg: ForwardedMessage, menu: HTMLElement) => {
    const item = model.cloneNode(true) as HTMLElement; // no React handlers come with a clone
    item.removeAttribute("id");
    item.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    item.setAttribute("aria-label", label);
    item.setAttribute("data-hwa", mode);
    const iconSpan = item.querySelector("svg")?.parentElement;
    if (iconSpan) { iconSpan.textContent = ""; iconSpan.insertAdjacentHTML("beforeend", svg); }
    const textSpan = [...item.querySelectorAll("span")].reverse().find((s) => !s.querySelector("svg") && s.children.length === 0);
    if (textSpan) textSpan.textContent = label;
    item.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(menu);
      deps.onForward(msg, mode);
    });
    return item;
  };

  /** WhatsApp placed the menu before our two items made it taller: move it up if it now overflows. */
  const keepInView = (menu: HTMLElement) => {
    const r = menu.getBoundingClientRect();
    const over = Math.min(r.bottom - win.innerHeight + 8, r.top - 8);
    if (over <= 0) return;
    let box: HTMLElement | null = menu;
    while (box && box !== doc.body && !/fixed|absolute/.test(win.getComputedStyle(box).position)) box = box.parentElement;
    (box && box !== doc.body ? box : menu).style.translate = `0px -${Math.round(over)}px`;
  };

  const fill = (menu: HTMLElement) => {
    // WhatsApp mounts the menu first and its items a moment later; the reaction bar is a
    // role=menu without menu items. Only a menu that has items is settled.
    const items = [...menu.querySelectorAll<HTMLElement>(WA_HOOKS.menuItem)];
    if (!items.length) return;
    menu.setAttribute("data-hwa-done", "1");
    if (!lastRow?.isConnected || Date.now() - lastAt > 5_000) return;
    const msg = readMessage(lastRow);
    if (!msg) return;
    const forward = items.find((i) => WA_HOOKS.forwardLabel.test(i.getAttribute("aria-label") ?? "")) ?? items.at(-1)!;
    const a = makeItem(forward, `Encaminhar ao ${deps.agentName}`, ICON_SEND, "send", msg, menu);
    const b = makeItem(forward, `Comentar com o ${deps.agentName}`, ICON_COMMENT, "comment", msg, menu);
    forward.after(a, b);
    keepInView(menu);
  };

  const observer = new MutationObserver(() => {
    for (const menu of doc.querySelectorAll<HTMLElement>(`${WA_HOOKS.menu}:not([data-hwa-done])`)) {
      try { fill(menu); } catch (e) { console.warn("[hermes-wa] não consegui pôr o agente no menu da mensagem", e); }
    }
  });
  observer.observe(doc.body, { childList: true, subtree: true });
  win.addEventListener("pointerdown", onPress, true);
  win.addEventListener("contextmenu", onPress, true);

  return {
    stop() {
      observer.disconnect();
      win.removeEventListener("pointerdown", onPress, true);
      win.removeEventListener("contextmenu", onPress, true);
      if (hiddenPopover) hiddenPopover.style.removeProperty("display");
    },
  };
}
