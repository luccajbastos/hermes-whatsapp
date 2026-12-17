import { setShown } from "./show";
import { readMessage, type ForwardedMessage } from "./messages";

export type ForwardMode = "send" | "comment";
export type ForwardBarDeps = {
  onForward(m: ForwardedMessage, mode: ForwardMode): void;
  isPanelOpen(): boolean;
  shadowMode?: ShadowRootMode;
};

const CSS = `
:host { all: initial; }
.bar { display: flex; gap: 4px; padding: 3px; border-radius: 16px; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.3); font: 12px/1 system-ui, sans-serif; }
.bar.dark { background: #233138; }
button { all: unset; cursor: pointer; padding: 5px 9px; border-radius: 12px; color: #111b21; white-space: nowrap; }
.dark button { color: #e9edef; }
button:hover { background: rgba(0,168,132,.18); }
`;

/**
 * A small floating bar (one element on <body>, not inside WhatsApp's tree) that follows the
 * message under the mouse in the open chat: "Encaminhar ao agente" / "Comentar com o agente".
 */
export function startForwardBar(doc: Document, deps: ForwardBarDeps, agentName = "agente") {
  const host = doc.createElement("div");
  host.id = "hwa-fwd";
  host.style.cssText = "position:fixed;z-index:1001;";
  setShown(host, false);
  const root = host.attachShadow({ mode: deps.shadowMode ?? "closed" });
  const style = doc.createElement("style");
  style.textContent = CSS;
  const bar = doc.createElement("div");
  bar.className = "bar";
  const mk = (mode: ForwardMode, label: string, title: string) => {
    const b = doc.createElement("button");
    b.setAttribute("data-mode", mode);
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const m = current;
      setShown(host, false);
      current = null;
      if (m) deps.onForward(m, mode);
    });
    return b;
  };
  bar.append(
    mk("send", `↪ ${agentName}`, `Encaminhar ao ${agentName}`),
    mk("comment", "💬 Comentar", `Comentar esta mensagem com o ${agentName}`),
  );
  root.append(style, bar);
  doc.body.append(host);

  let current: ForwardedMessage | null = null;
  let currentBox: Element | null = null;

  const onOver = (e: Event) => {
    const t = e.target as Element | null;
    if (!t || host.contains(t)) return;
    if (deps.isPanelOpen()) { setShown(host, false); return; }
    const box = t.closest?.("[data-id]");
    if (box === currentBox && !host.hidden) return;
    const m = box ? readMessage(t) : null;
    if (!m || !box) { setShown(host, false); currentBox = null; return; } // (moving onto the bar itself returned above)
    current = m;
    currentBox = box;
    const r = (box.querySelector("[data-pre-plain-text]") ?? box).getBoundingClientRect();
    const dark = doc.body.classList.contains("dark") || doc.documentElement.classList.contains("dark");
    bar.className = `bar${dark ? " dark" : ""}`;
    host.style.top = `${Math.max(0, r.top - 14)}px`; // overlaps the bubble: moving up to it never crosses another message
    host.style.left = `${Math.max(0, r.right - 190)}px`;
    setShown(host, true);
  };
  const onScroll = () => { setShown(host, false); currentBox = null; };

  doc.addEventListener("mouseover", onOver, true);
  doc.addEventListener("scroll", onScroll, true);
  return {
    stop() {
      doc.removeEventListener("mouseover", onOver, true);
      doc.removeEventListener("scroll", onScroll, true);
      host.remove();
    },
  };
}
