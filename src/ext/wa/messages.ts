import { WA_HOOKS } from "./waClasses";

// Reads a WhatsApp Web message (the one under the mouse) as plain data, for forwarding to the agent.
// Anchors: the message container has data-id; its text block carries data-pre-plain-text
// ("[21:50, 16/12/2026] Ana Souza: ") and the text sits in span.selectable-text.
// Checked against the real page on 2026-12-16 (test/fixtures/wa-chat.html mirrors it). data-id no
// longer tells in/out apart, and the chat title has no title attribute any more.

export type ForwardedMessage = { author: string; when: string; chat: string; text: string };

const PRE = /^\[([^,\]]+),\s*([^\]]+)\]\s*(.*?):\s*$/;

/** Text with emoji images turned back into their characters and <br> into newlines. */
function plainText(node: Node): string {
  let out = "";
  node.childNodes.forEach((c) => {
    if (c.nodeType === Node.TEXT_NODE) out += c.textContent ?? "";
    else if (c instanceof HTMLImageElement) out += c.alt ?? "";
    else if (c instanceof HTMLBRElement) out += "\n";
    else out += plainText(c);
  });
  return out;
}

export function chatName(doc: Document): string {
  const t = doc.querySelector<HTMLElement>(WA_HOOKS.chatTitle);
  if (t?.textContent?.trim()) return t.textContent.trim();
  const span = doc.querySelector<HTMLElement>("#main header span[dir='auto'][title], #main header span[title]");
  return (span?.getAttribute("title") || span?.textContent || "").trim();
}

/** The message containing `el`, or null when it has no text (stickers, media, system notices). */
export function readMessage(el: Element): ForwardedMessage | null {
  const box = el.closest("[data-id]") ?? el.closest('[role="row"]')?.querySelector("[data-id]") ?? el.querySelector("[data-id]");
  if (!box || !box.closest("#main")) return null;
  const pre = box.querySelector("[data-pre-plain-text]");
  const textEl = box.querySelector(".selectable-text");
  if (!pre || !textEl) return null;
  const m = PRE.exec(pre.getAttribute("data-pre-plain-text") ?? "");
  const text = plainText(textEl).replace(/[ \t]+\n/g, "\n").trim();
  if (!m || !text) return null;
  let author = m[3].trim();
  // unsaved contacts appear as a phone number; WhatsApp shows their own name ("~ Bruno") above the text
  const shown = box.querySelector('[data-testid="author"]')?.textContent?.replace(/^~\s*/, "").trim();
  if (shown && /^\+?[\d\s()-]{8,}$/.test(author) && shown !== author) author = `${shown} (${author})`;
  return { author, when: `${m[2].trim()} ${m[1].trim()}`, chat: chatName(el.ownerDocument), text };
}

export function formatForward(f: ForwardedMessage, comment?: string): string {
  const where = f.chat && f.chat !== f.author ? `conversa "${f.chat}", ${f.when}` : f.when;
  const quote = f.text.split("\n").map((l) => `> ${l}`).join("\n");
  const c = comment?.trim();
  return `Mensagem encaminhada de ${f.author} (${where}):\n${quote}${c ? `\n\nMeu comentário: ${c}` : ""}`;
}
