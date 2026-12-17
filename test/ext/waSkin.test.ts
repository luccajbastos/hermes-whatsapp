// @vitest-environment jsdom
import { chatViewContract } from "../ui/chatViewContract";
import { waSkin } from "../../src/ext/wa/waSkin";
import { WA } from "../../src/ext/wa/waClasses";
import { mountChatView } from "../../src/ui/chatView";
import type { Conversation, ViewState } from "../../src/core/conversation";

chatViewContract("WhatsApp skin (extension)", waSkin);

const has = (el: Element | null, classes: string) => !!el && classes.split(" ").every((c) => el.classList.contains(c));

function mountWa(state: Partial<ViewState>) {
  const s = { messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, activity: null, approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null, ...state } as ViewState;
  const conv = { state: () => s, subscribe: () => () => {}, refresh: async () => {}, send: async () => {}, resume: async () => {}, answerApproval: async () => {}, stop: async () => {} } as Conversation;
  const host = document.createElement("div");
  host.id = "hwa-panel-x";
  host.className = "hwa-panel";
  document.body.append(host);
  mountChatView(host, conv, { agentName: "Clipador", theme: "dark" }, waSkin);
  return host;
}

test("the chat is drawn with WhatsApp's own classes (column, header, bubbles, text, composer)", () => {
  const host = mountWa({ messages: [
    { id: "1", role: "user", text: "oi", images: [], at: Date.now() },
    { id: "2", role: "assistant", text: "olá", images: [], at: Date.now() },
  ] });
  expect(has(host.querySelector(".hwa-app"), WA.main)).toBe(true);
  expect(has(host.querySelector("header"), WA.header)).toBe(true);
  const out = host.querySelector(".hwa-msg.hwa-out")!;
  const inc = host.querySelector(".hwa-msg.hwa-in")!;
  expect(has(out.querySelector(`[class="${WA.bubbleOut}"]`), WA.bubbleOut)).toBe(true);
  expect(has(inc.querySelector(`[class="${WA.bubbleIn}"]`), WA.bubbleIn)).toBe(true);
  expect(has(inc.querySelector(".hwa-text")!.parentElement, WA.text)).toBe(true);
  expect(inc.querySelector('[data-icon="tail-in"] svg')).not.toBeNull();
  expect(has(host.querySelector("footer"), WA.footer)).toBe(true);
});

test("the injected stylesheet only targets our panel (never WhatsApp's own elements)", () => {
  const selectors = waSkin.css.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.split("{")[0].trim()).filter(Boolean);
  expect(selectors.length).toBeGreaterThan(0);
  for (const sel of selectors) for (const part of sel.split(",")) expect(part.trim().startsWith(".hwa-panel")).toBe(true);
});

test("no id that WhatsApp or our own chat detection uses (#main, #side) is created", () => {
  const host = mountWa({});
  expect(host.querySelector("#main, #side, #pane-side")).toBeNull();
});

test("wallpaper: hidden until a real chat's doodle mask is known, then copied (and remembered)", async () => {
  const { syncWallpaper } = await import("../../src/ext/wa/waSkin");
  sessionStorage.clear();
  const host = mountWa({});
  const ours = host.querySelector<HTMLElement>("[data-hwa-wallpaper]")!;
  syncWallpaper(document, host);
  expect(ours.style.display).toBe("none");
  const main = document.createElement("div");
  main.id = "main";
  main.innerHTML = '<div data-testid="conversation-background-default_chat_wallpaper" style="mask-image: url(&quot;doodle.png&quot;); mask-size: 540px 960px;"></div>';
  document.body.append(main);
  syncWallpaper(document, host);
  expect(ours.getAttribute("style")).toContain("doodle.png");
  expect(ours.style.display).not.toBe("none");
  main.remove();
  const host2 = mountWa({});
  syncWallpaper(document, host2);
  expect(host2.querySelector<HTMLElement>("[data-hwa-wallpaper]")!.getAttribute("style")).toContain("doodle.png");
});

test("each bubble reserves room for the time at the end of the text, like WhatsApp (without changing the text)", () => {
  const host = mountWa({ messages: [{ id: "1", role: "assistant", text: "olá", images: [], at: new Date(2026, 11, 16, 9, 5).getTime() }] });
  const spacer = host.querySelector(".hwa-in .hwa-time-spacer") as HTMLElement;
  expect(spacer.parentElement!.classList.contains("selectable-text")).toBe(true);
  expect(host.querySelector(".hwa-in .hwa-time")!.closest("." + WA.textPadIn.split(" ").at(-1))).not.toBeNull();
  expect(spacer).not.toBeNull();
  expect(spacer.textContent).toBe("09:05");
  expect(spacer.getAttribute("aria-hidden")).toBe("true");
  expect(host.querySelector(".hwa-in .hwa-text")!.textContent).toBe("olá");
});

test("agent color rules touch only the agent's (incoming) bubbles, never the user's green ones", async () => {
  const { waSkin: skin } = await import("../../src/ext/wa/waSkin");
  const rules = skin.css.split("}").filter((r) => r.includes("[data-hwa-color]"));
  expect(rules.length).toBeGreaterThan(0);
  for (const r of rules) {
    expect(r).not.toContain("hwa-out");
    expect(r).toMatch(/hwa-in|tail-in/);
  }
});

test("the header avatar takes the agent color", () => {
  const s = { messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, activity: null, approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null } as ViewState;
  const conv = { state: () => s, subscribe: () => () => {}, refresh: async () => {}, send: async () => {}, resume: async () => {}, answerApproval: async () => {}, stop: async () => {} } as Conversation;
  const host = document.createElement("div");
  host.className = "hwa-panel";
  document.body.append(host);
  mountChatView(host, conv, { agentName: "Clipador", theme: "dark", color: "#2b5278" }, waSkin);
  expect((host.querySelector(".hwa-avatar") as HTMLElement).style.background).toContain("rgb(43, 82, 120)");
});

test("live bug: WhatsApp overlays the header info block, so a click on the block itself opens About", () => {
  const s = { messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, activity: null, approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null } as ViewState;
  const conv = { state: () => s, subscribe: () => () => {}, refresh: async () => {}, send: async () => {}, resume: async () => {}, answerApproval: async () => {}, stop: async () => {} } as Conversation;
  const host = document.createElement("div");
  host.className = "hwa-panel";
  document.body.append(host);
  let n = 0;
  mountChatView(host, conv, { agentName: "Clipador", theme: "dark", onHeaderClick: () => n++ }, waSkin);
  const info = host.querySelector("." + WA.headerInfo.split(" ").join(".")) as HTMLElement;
  info.click();
  expect(n).toBe(1);
  expect(info.style.cursor).toBe("pointer");
});

test("the mic is a green circle with a dark icon, red with a white icon while recording (never inherits the slot's dark colour)", () => {
  const rule = (sel: string) => waSkin.css.split("}").find((r) => r.split("{")[0].trim().endsWith(sel)) ?? "";
  expect(rule(".hwa-mic")).toMatch(/background:\s*#21c063/);
  expect(rule(".hwa-mic")).toMatch(/color:\s*#0b141a/);
  expect(rule(".hwa-mic.hwa-recording")).toMatch(/background:\s*#e5484d/);
  expect(rule(".hwa-mic.hwa-recording")).toMatch(/color:\s*#fff/);
});
