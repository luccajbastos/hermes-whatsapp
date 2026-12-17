import type { ChatSkin } from "../../ui/chatView";
import { renderMarkdown } from "../../ui/markdown";
import { WA } from "./waClasses";

// The agent's chat drawn with WhatsApp's own classes (see waClasses.ts): WhatsApp's stylesheet
// paints it, so it matches the real chats and follows the theme. Only the extras WhatsApp has no
// equivalent for (error strip, approval box, quote, thumbnails) are styled here, scoped to our panel.

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const add = (e: HTMLElement, cls: string) => { e.classList.add(...cls.split(" ").filter(Boolean)); return e; };
const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

const TAIL_IN_SVG = `<svg viewBox="0 0 8 13" height="13" width="8" preserveAspectRatio="xMidYMid meet"><path fill="currentColor" d="M1.533,2.568L8,11.193V0L2.812,0C1.042,0,0.474,1.156,1.533,2.568z"></path></svg>`;
const SEND_SVG = `<svg viewBox="0 0 24 24" height="24" width="24"><path fill="currentColor" d="M1.101 21.757 23.8 12.028 1.101 2.3l.011 7.912 13.623 1.816-13.623 1.817-.011 7.912z"></path></svg>`;
const ATTACH_SVG = `<svg viewBox="0 0 24 24" height="24" width="24"><path fill="currentColor" d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"></path></svg>`;
const MIC_SVG = `<svg viewBox="0 0 24 24" height="24" width="24"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"></rect><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"></path></svg>`;
const STOP_SVG = `<svg viewBox="0 0 24 24" height="22" width="22"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"></rect></svg>`;

const icon = (b: HTMLButtonElement, svg: string) => { b.textContent = ""; b.insertAdjacentHTML("beforeend", svg); };

const P = ".hwa-panel";
const CSS = `
/* agent color (set by the injector): only the agent's bubbles, the user's stay green */
${P}[data-hwa-color] .hwa-in [data-icon="tail-in"] { color: var(--WDS-systems-bubble-surface-incoming); }
${P}[data-hwa-color] .hwa-in .selectable-text, ${P}[data-hwa-color] .hwa-in .hwa-text { color: var(--hwa-in-text); }
${P}[data-hwa-color] .hwa-in .hwa-time { color: var(--hwa-in-text); opacity: .75; }
${P} [hidden] { display: none !important; }
${P} .hwa-app { height: 100%; position: relative; }
${P} .hwa-avatar { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; overflow: hidden; background: #25a18e; color: #fff; font-weight: 600; flex: none; }
${P} .hwa-avatar img { width: 100%; height: 100%; object-fit: cover; }
${P} .hwa-sub { font-size: 13px; line-height: 20px; opacity: .7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${P} .hwa-error { background: rgba(234, 0, 56, .16); padding: 8px 16px; font-size: 13px; position: relative; z-index: 1; }
${P} .hwa-btn { background: none; border: 0; padding: 8px; margin: 0 2px; color: inherit; opacity: .75; cursor: pointer; display: grid; place-items: center; border-radius: 50%; }
${P} .hwa-btn:hover { opacity: 1; }
/* the mic, as in WhatsApp: a green circle (the button slot would hand it a dark colour on a dark background) */
${P} .hwa-btn.hwa-mic { background: #21c063; color: #0b141a; opacity: 1; width: 40px; height: 40px; padding: 0; }
${P} .hwa-btn.hwa-mic.hwa-recording { background: #e5484d; color: #fff; }
${P} .hwa-rec { min-height: 40px; padding: 0 4px; }
${P} textarea.hwa-input { display: block; width: 100%; box-sizing: border-box; background: transparent; border: 0; outline: 0; resize: none; color: inherit; font: inherit; line-height: 20px; max-height: 120px; padding: 9px 0; margin: 0; }
${P} .hwa-ticks { margin-left: 3px; font-size: 11px; letter-spacing: -3px; color: #53bdeb; }
${P} .hwa-pending .hwa-ticks { color: inherit; opacity: .6; }
${P} .hwa-img { display: block; max-width: 260px; max-height: 260px; border-radius: 6px; margin-bottom: 4px; }
${P} .hwa-text pre { white-space: pre; overflow-x: auto; padding: 6px 8px; border-radius: 6px; background: rgba(128, 128, 128, .15); font: 12.5px/17px Consolas, Menlo, monospace; margin: 4px 0; }
${P} .hwa-text code { padding: 0 3px; border-radius: 3px; background: rgba(128, 128, 128, .15); font: 12.5px Consolas, Menlo, monospace; }
${P} .hwa-text ul, ${P} .hwa-text ol { margin: 2px 0; padding-left: 22px; }
${P} .hwa-approval { align-self: flex-start; max-width: 65%; margin: 8px 0 8px 63px; padding: 8px 10px 0; border-radius: 7.5px; background: rgba(128, 128, 128, .2); }
${P} .hwa-approval pre { white-space: pre-wrap; padding: 6px 8px; border-radius: 6px; background: rgba(0, 0, 0, .2); font: 12.5px Consolas, Menlo, monospace; }
${P} .hwa-approval button { display: block; width: calc(100% + 20px); margin: 0 -10px; padding: 10px; background: none; border: 0; border-top: 1px solid rgba(134, 150, 160, .25); color: #00a884; font: inherit; cursor: pointer; }
${P} .hwa-approval button[data-choice="deny"] { color: #ea0038; }
${P} .hwa-quote { display: flex; align-items: flex-start; gap: 8px; padding: 6px 16px 0; }
${P} .hwa-quote-body { flex: 1; min-width: 0; border-left: 4px solid #06cf9c; border-radius: 6px; padding: 6px 10px; background: rgba(128, 128, 128, .15); }
${P} .hwa-quote-author { color: #06cf9c; font-weight: 600; font-size: 12.5px; margin-bottom: 2px; }
${P} .hwa-quote-text { white-space: pre-wrap; font-size: 13px; opacity: .8; max-height: 80px; overflow: auto; }
${P} .hwa-quote-close { background: none; border: 0; color: inherit; opacity: .7; cursor: pointer; padding: 4px 6px; }
${P} .hwa-preview { display: flex; flex-wrap: wrap; gap: 8px; padding: 6px 16px 0; }
${P} .hwa-thumb { position: relative; }
${P} .hwa-thumb img { width: 64px; height: 64px; object-fit: cover; border-radius: 6px; display: block; }
${P} .hwa-thumb button { position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; border-radius: 50%; border: 0; background: #54656f; color: #fff; font-size: 11px; cursor: pointer; }
`;

export const waSkin: ChatSkin = {
  css: CSS,

  layout(p, opts) {
    const app = el("div", `hwa-app ${WA.main}`);
    app.setAttribute("data-theme", opts.theme);

    const header = el("header", WA.header);
    const info = el("div", WA.headerInfo);
    const avatarWrap = el("div", WA.headerAvatarWrap);
    avatarWrap.append(p.avatar);
    const content = el("div", WA.headerContent);
    const titleRow = el("div", WA.headerTitleRow);
    add(p.name, WA.headerTitle);
    titleRow.append(p.name);
    content.append(titleRow, p.sub);
    info.append(avatarWrap, content);
    header.append(info, ...p.actions);

    const body = el("div", WA.body);
    body.style.flex = "1 1 auto";
    const scroller = el("div", WA.messages);
    scroller.style.overflowY = "auto";
    const rows = el("div", WA.messagesPad);
    scroller.append(rows);
    body.append(scroller);

    const footer = el("footer", WA.footer);
    const footerRow = el("div", WA.footerRow);
    const box = el("div", WA.composeBox);
    const pill = el("div", WA.composePill);
    const inputWrap = el("div", WA.composeInputWrap);
    add(p.input, WA.composeInput);
    p.input.placeholder = "Digite uma mensagem";
    inputWrap.append(p.input, p.recBox); // while recording the bar takes the box's place
    icon(p.attach, ATTACH_SVG);
    icon(p.stopBtn, STOP_SVG);
    icon(p.sendBtn, SEND_SVG);
    icon(p.micBtn, MIC_SVG);
    const right = el("div", WA.composeButtonSlot);
    right.append(p.stopBtn, p.micBtn, p.sendBtn);
    pill.append(p.attach, p.file, inputWrap, right);
    box.append(pill);
    footerRow.append(box);
    footer.append(p.quoteBox, p.preview, footerRow);

    const wallpaper = el("div", WA.wallpaper);
    wallpaper.setAttribute("data-hwa-wallpaper", "");
    wallpaper.style.display = "none"; // until syncWallpaper() knows the doodle mask
    app.append(wallpaper, header, p.errorSlot, body, footer);
    return { app, scroller, rows, headerHit: info };
  },

  bubble(m, extra, ticks) {
    const incoming = m.role === "assistant";
    const row = el("div", `${WA.rowItem} hwa-msg ${incoming ? "hwa-in" : "hwa-out"} ${extra}`.replace(/\s+/g, " ").trim());
    const col = el("div", WA.rowCol);
    const wrap = el("div");
    const line = el("div", incoming ? WA.lineIn : WA.lineOut);
    const container = el("div", WA.msgContainer);
    if (incoming && !/\bhwa-same\b/.test(extra)) {
      const tail = el("span", WA.tailIn);
      tail.setAttribute("data-icon", "tail-in");
      tail.setAttribute("aria-hidden", "true");
      tail.insertAdjacentHTML("beforeend", TAIL_IN_SVG);
      container.append(tail);
    }
    const bubble = el("div", incoming ? WA.bubbleIn : WA.bubbleOut);
    const inner = el("div");
    const inner2 = el("div");
    const textPad = el("div", incoming ? WA.textPadIn : WA.textPadOut);
    for (const src of m.images) { const img = el("img", "hwa-img"); img.src = src; textPad.append(img); }
    const copyable = el("div", "copyable-text");
    const textWrap = el("div", WA.textWrap);
    // WhatsApp: span.selectable-text holds the text and, at its end, an invisible copy of the time
    const textBox = el("span", WA.text);
    textBox.setAttribute("dir", "auto");
    const text = el("span", "hwa-text");
    text.append(renderMarkdown(m.text));
    const spacer = el("span", `${WA.timeSpacer} hwa-time-spacer`);
    spacer.setAttribute("aria-hidden", "true");
    spacer.style.visibility = "hidden";
    spacer.append(el("span", WA.timeSpacerTicks), el("span", WA.timeSpacerText, hhmm(m.at)));
    if (ticks) spacer.append(el("span", WA.timeSpacerText, ticks));
    textBox.append(text, spacer);
    textWrap.append(textBox);
    copyable.append(textWrap);
    textPad.append(copyable);
    const metaParent = el("div", incoming ? WA.metaParentIn : WA.metaParentOut);
    const meta = el("div", WA.meta);
    const timeWrap = el("span", WA.metaTimeWrap);
    timeWrap.append(el("span", `${WA.metaTime} hwa-time`, hhmm(m.at)));
    meta.append(timeWrap);
    if (ticks) meta.append(el("span", "hwa-ticks", ticks));
    metaParent.append(meta);
    textPad.append(metaParent); // the (absolute) time lives inside the text block, as in WhatsApp
    inner2.append(textPad);
    inner.append(inner2);
    bubble.append(inner);
    container.append(bubble);
    line.append(container);
    wrap.append(line);
    col.append(wrap);
    row.append(col);
    return row;
  },

  day(label) {
    const row = el("div", `${WA.dayRow} hwa-day`);
    const chip = el("div", WA.dayChip);
    chip.append(el("span", WA.dayText, label));
    row.append(chip);
    return row;
  },
};

const WALLPAPER_KEY = "hwa.wallpaperStyle";

/**
 * WhatsApp draws the chat doodle as a mask (inline style) on its wallpaper layer. Copy it from a
 * real chat when one is open, remember it for later, and keep our layer hidden without it
 * (unmasked, the layer would grey out the whole chat).
 */
export function syncWallpaper(doc: Document, panel: HTMLElement) {
  const ours = panel.querySelector<HTMLElement>("[data-hwa-wallpaper]");
  if (!ours) return;
  const real = doc.querySelector<HTMLElement>('#main [data-testid^="conversation-background"]');
  let style = real?.getAttribute("style") ?? "";
  try {
    if (/mask/.test(style)) sessionStorage.setItem(WALLPAPER_KEY, style);
    else style = sessionStorage.getItem(WALLPAPER_KEY) ?? "";
  } catch { /* storage unavailable */ }
  if (/mask/.test(style)) ours.setAttribute("style", style);
  else ours.style.display = "none";
}
