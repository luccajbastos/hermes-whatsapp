// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { startInjector } from "../../src/ext/wa/injector";
import { findAnchors } from "../../src/ext/wa/selectors";
import type { Conversation, ViewState } from "../../src/core/conversation";
import type { ChatMessage } from "../../src/core/types";

const WA = readFileSync("test/fixtures/wa-dom.html", "utf8");
const base: ViewState = { messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null };
const m = (id: string, role: "user" | "assistant", text: string): ChatMessage => ({ id, role, text, images: [], at: Number(id) * 1000 });
const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeConv() {
  let s = { ...base };
  const subs = new Set<(s: ViewState) => void>();
  const conv = {
    state: () => s,
    subscribe: (f: (s: ViewState) => void) => { subs.add(f); return () => subs.delete(f); },
    refresh: async () => {}, send: async () => {}, resume: async () => {}, answerApproval: async () => {}, stop: async () => {},
  } as Conversation;
  return { conv, push: (p: Partial<ViewState>) => { s = { ...s, ...p }; subs.forEach((f) => f(s)); } };
}

function setup(html = WA) {
  document.body.innerHTML = html;
  const mounts: unknown[] = [];
  const vis: boolean[] = [];
  const f = fakeConv();
  const inj = startInjector(document, {
    mount: ((root: ShadowRoot) => { mounts.push(root); return { setTheme() {}, focus() {}, destroy() {} }; }) as any,
    conversation: f.conv,
    agentName: "Clipador",
    onVisibility: (v) => vis.push(v),
  });
  current = inj;
  return { ...f, inj, mounts, vis };
}
const contact = () => document.getElementById("hwa-contact") as HTMLElement;
const panel = () => document.getElementById("hwa-panel") as HTMLElement | null;

let current: { stop(): void } | null = null;
afterEach(() => { current?.stop(); current = null; document.body.innerHTML = ""; vi.restoreAllMocks(); });

test("anchors are found in the WhatsApp layout", () => {
  document.body.innerHTML = WA;
  const a = findAnchors(document)!;
  expect(a.sidePane.id).toBe("pane-side");
  expect(a.mainHost.className).toBe("main-col");
});

test("the agent contact is inserted right before the chat list", () => {
  setup();
  expect(contact().nextElementSibling!.id).toBe("pane-side");
  expect(contact().shadowRoot!.textContent).toContain("Clipador");
});

test("clicking the contact opens the panel over the main column and mounts once", () => {
  const { mounts, vis } = setup();
  contact().click();
  expect(panel()!.parentElement!.className).toBe("main-col");
  expect(panel()!.hidden).toBe(false);
  contact().click();
  expect(mounts).toHaveLength(1);
  expect(vis).toEqual([true, true]);
});

test("clicking a real chat hides the panel", () => {
  const { vis } = setup();
  contact().click();
  (document.querySelector(".chat-b") as HTMLElement).click();
  expect(panel()!.hidden).toBe(true);
  expect(vis.at(-1)).toBe(false);
});

test("Escape hides the panel", () => {
  setup();
  contact().click();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(panel()!.hidden).toBe(true);
});

test("the contact is re-inserted when WhatsApp re-renders the sidebar", async () => {
  setup();
  contact().remove();
  await flush();
  expect(contact()).not.toBeNull();
});

test("without the WhatsApp anchors nothing is inserted and a warning is logged", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(() => setup("<div id='app'>outra coisa</div>")).not.toThrow();
  expect(contact()).toBeNull();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("[hermes-wa]"));
});

test("a new agent reply while the panel is hidden bumps the unread badge; opening clears it", () => {
  const { push } = setup();
  push({ messages: [m("1", "user", "oi"), m("2", "assistant", "olá")] });
  const badge = () => contact().shadowRoot!.querySelector(".hwa-unread") as HTMLElement;
  expect(badge().hidden).toBe(true);
  push({ messages: [m("1", "user", "oi"), m("2", "assistant", "olá"), m("3", "assistant", "pronto")] });
  expect(badge().hidden).toBe(false);
  expect(badge().textContent).toBe("1");
  contact().click();
  expect(badge().hidden).toBe(true);
});

test("the contact shows a preview of the last message", () => {
  const { push } = setup();
  push({ messages: [m("1", "user", "oi"), m("2", "assistant", "olá, tudo certo")] });
  expect(contact().shadowRoot!.querySelector(".hwa-preview-text")!.textContent).toBe("olá, tudo certo");
});

test("stop() removes everything it inserted", () => {
  const { inj } = setup();
  contact().click();
  inj.stop();
  expect(contact()).toBeNull();
  expect(panel()).toBeNull();
});

test("a second injector (extension reloaded) takes over: the old one stops, no duplicate contact", async () => {
  const first = setup();
  const f2 = fakeConv();
  const second = startInjector(document, { mount: (() => ({ setTheme() {}, focus() {}, destroy() {} })) as any, conversation: f2.conv, agentName: "Clipador", onVisibility: () => {} });
  await flush();
  expect(document.querySelectorAll("#hwa-contact")).toHaveLength(1);
  first.push({ messages: [m("9", "assistant", "velho")] });
  expect(contact().shadowRoot!.querySelector(".hwa-preview-text")!.textContent).toBe("");
  second.stop();
});

test("if something keeps removing the contact, the injector gives up instead of looping", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  setup();
  const fighter = new MutationObserver(() => document.getElementById("hwa-contact")?.remove());
  fighter.observe(document.body, { childList: true, subtree: true });
  document.getElementById("hwa-contact")?.remove(); // first removal starts the fight
  for (let i = 0; i < 200; i++) await flush();
  fighter.disconnect();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("desisti"));
});

test("the panel is pinned to the visible box of the main column (fixed, same rect)", () => {
  setup();
  const main = document.querySelector(".main-col") as HTMLElement;
  main.getBoundingClientRect = () => ({ top: 0, left: 420, width: 900, height: 700, right: 1320, bottom: 700, x: 420, y: 0, toJSON() {} }) as DOMRect;
  contact().click();
  const p = panel()!;
  expect(p.style.position).toBe("fixed");
  expect([p.style.top, p.style.left, p.style.width, p.style.height]).toEqual(["0px", "420px", "900px", "700px"]);
});
