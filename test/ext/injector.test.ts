// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { WA as WAC } from "../../src/ext/wa/waClasses";
import { startInjector } from "../../src/ext/wa/injector";
import { findAnchors } from "../../src/ext/wa/selectors";
import type { Conversation, ViewState } from "../../src/core/conversation";
import type { ChatMessage } from "../../src/core/types";

const WA = readFileSync("test/fixtures/wa-dom.html", "utf8");
const base: ViewState = { messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, activity: null, approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null };
const m = (id: string, role: "user" | "assistant", text: string): ChatMessage => ({ id, role, text, images: [], at: Number(id) * 1000 });
const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeConv() {
  let s = { ...base };
  const calls: { send?: unknown[][] } = {};
  const subs = new Set<(s: ViewState) => void>();
  const conv = {
    state: () => s,
    subscribe: (f: (s: ViewState) => void) => { subs.add(f); return () => subs.delete(f); },
    refresh: async () => {}, send: async (...a: unknown[]) => { (calls.send ??= []).push(a); }, resume: async () => {}, answerApproval: async () => {}, stop: async () => {},
  } as Conversation;
  return { conv, calls, push: (p: Partial<ViewState>) => { s = { ...s, ...p }; subs.forEach((f) => f(s)); } };
}

function setup(html: string | null = WA, o: { agentId?: string; order?: number; agentName?: string } = {}) {
  if (html !== null) document.body.innerHTML = html;
  const mounts: unknown[] = [];
  const vis: boolean[] = [];
  const f = fakeConv();
  const inj = startInjector(document, {
    mount: ((root: ShadowRoot) => { mounts.push(root); return { setTheme() {}, focus() {}, destroy() {} }; }) as any,
    conversation: f.conv,
    agentName: o.agentName ?? "Clipador",
    agentId: o.agentId ?? "a",
    order: o.order ?? 0,
    onVisibility: (v) => vis.push(v),

  });
  current.push(inj);
  return { ...f, inj, mounts, vis };
}
const contact = (id = "a") => document.getElementById("hwa-contact-" + id) as HTMLElement;
const panel = (id = "a") => document.getElementById("hwa-panel-" + id) as HTMLElement | null;

let current: { stop(): void }[] = [];
afterEach(() => { current.forEach((i) => i.stop()); current = []; document.body.innerHTML = ""; vi.restoreAllMocks(); });

test("anchors are found in the WhatsApp layout", () => {
  document.body.innerHTML = WA;
  const a = findAnchors(document)!;
  expect(a.sidePane.id).toBe("pane-side");
  expect(a.mainHost.className).toBe("main-col");
});

test("the agent contact is inserted right before the chat list", () => {
  setup();
  expect(contact().nextElementSibling!.id).toBe("pane-side");
  expect(contact().textContent).toContain("Clipador");
});

test("clicking the contact opens the panel over the main column and mounts once", () => {
  const { mounts, vis } = setup();
  contact().click();
  expect(panel()!.parentElement).toBe(document.body); // outside WhatsApp's tree: its drop/paste handlers never see our events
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
  const badge = () => contact().querySelector(".hwa-unread") as HTMLElement;
  expect(badge().hidden).toBe(true);
  push({ messages: [m("1", "user", "oi"), m("2", "assistant", "olá"), m("3", "assistant", "pronto")] });
  expect(badge().hidden).toBe(false);
  expect(badge().textContent).toBe("1");
  contact().click();
  expect(badge().hidden).toBe(true);
});

test("a voice message shows in the contact as the mic and its length", () => {
  const { push } = setup();
  push({ messages: [m("1", "user", "🎤 0:07 · oi tudo bem")] });
  expect(contact().querySelector(".hwa-preview-text")!.textContent).toBe("🎤 0:07");
});

test("the contact shows a preview of the last message", () => {
  const { push } = setup();
  push({ messages: [m("1", "user", "oi"), m("2", "assistant", "olá, tudo certo")] });
  expect(contact().querySelector(".hwa-preview-text")!.textContent).toBe("olá, tudo certo");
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
  const second = startInjector(document, { mount: (() => ({ setTheme() {}, focus() {}, destroy() {} })) as any, conversation: f2.conv, agentName: "Clipador", agentId: "a", order: 0, onVisibility: () => {} });
  await flush();
  expect(document.querySelectorAll(".hwa-contact")).toHaveLength(1);
  first.push({ messages: [m("9", "assistant", "velho")] });
  expect(contact().querySelector(".hwa-preview-text")!.textContent).toBe("");
  second.stop();
});

test("if something keeps removing the contact, the injector gives up instead of looping", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  setup();
  const fighter = new MutationObserver(() => document.querySelector(".hwa-contact")?.remove());
  fighter.observe(document.body, { childList: true, subtree: true });
  document.querySelector(".hwa-contact")?.remove(); // first removal starts the fight
  for (let i = 0; i < 200; i++) await flush();
  fighter.disconnect();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("desisti"));
});

const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() {} }) as DOMRect;

test("the panel covers exactly the area right of the chat list, inside the WhatsApp layout", () => {
  setup();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1400 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
  (document.querySelector(".layout") as HTMLElement).getBoundingClientRect = rect(0, 0, 1320, 700);
  (document.querySelector(".side-col") as HTMLElement).getBoundingClientRect = rect(64, 0, 356, 700);
  document.getElementById("side")!.getBoundingClientRect = rect(64, 0, 356, 700);
  (document.querySelector(".main-col") as HTMLElement).getBoundingClientRect = rect(420, 0, 2000, 3000); // misleading column box
  contact().click();
  const p = panel()!;
  expect(p.style.position).toBe("fixed");
  expect([p.style.top, p.style.left, p.style.width, p.style.height]).toEqual(["0px", "420px", "900px", "700px"]);
});

test("I1: anchors briefly missing (another WhatsApp tab) do not make the injector give up", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  setup();
  const side = document.getElementById("side")!;
  const parent = side.parentElement!;
  side.remove();
  await flush();
  for (let i = 0; i < 40; i++) { document.body.append(document.createElement("span")); await flush(); }
  parent.append(side);
  await flush();
  expect(contact()).not.toBeNull();
  expect(warn).not.toHaveBeenCalledWith(expect.stringContaining("desisti"));
});

test("I7: a real chat opened by other means (#main appears/changes) hides the panel", async () => {
  const { vis } = setup();
  contact().click();
  const main = document.createElement("div");
  main.id = "main";
  document.querySelector(".main-col")!.append(main);
  await flush();
  expect(panel()!.hidden).toBe(true);
  expect(vis.at(-1)).toBe(false);
});

test("panel and contact are plain DOM so WhatsApp's stylesheet paints them (ruling: replaces I5 closed shadow)", () => {
  document.body.innerHTML = WA;
  const f = fakeConv();
  current.push(startInjector(document, { mount: (() => ({ setTheme() {}, focus() {}, destroy() {} })) as any, conversation: f.conv, agentName: "Clipador", agentId: "a", order: 0, onVisibility: () => {} }));
  contact().click();
  expect(contact().shadowRoot).toBeNull();
  expect(panel()!.shadowRoot).toBeNull();
  expect(contact().querySelector('[data-testid="cell-frame-container"], .' + WAC.cellFrame.split(" ")[0])).not.toBeNull();
});

test("routeEvent hands shielded events to the open panel's view only", () => {
  document.body.innerHTML = WA;
  const handled: string[] = [];
  const f = fakeConv();
  const inj = startInjector(document, { mount: (() => ({ setTheme() {}, focus() {}, destroy() {}, handleEvent: (e: Event) => handled.push(e.type) })) as any, conversation: f.conv, agentName: "C", agentId: "a", order: 0, onVisibility: () => {} });
  current.push(inj);
  inj.routeEvent(new KeyboardEvent("keydown"));
  expect(handled).toEqual([]);
  contact().click();
  inj.routeEvent(new KeyboardEvent("keydown"));
  expect(handled).toEqual(["keydown"]);
});

test("forward 'send' opens the panel and sends the quoted message; 'comment' opens it with the quote", () => {
  document.body.innerHTML = WA;
  const quotes: unknown[] = [];
  const f = fakeConv();
  const inj = startInjector(document, { mount: (() => ({ setTheme() {}, focus() {}, destroy() {}, setQuote: (q: unknown) => quotes.push(q) })) as any, conversation: f.conv, agentName: "C", agentId: "a", order: 0, onVisibility: () => {} });
  current.push(inj);
  const m = { author: "Ana", when: "x", chat: "Ana", text: "Viu?" };
  inj.forward(m, "comment");
  expect(panel()!.hidden).toBe(false);
  expect(quotes).toEqual([m]);
  inj.forward(m, "send");
  expect(f.calls.send?.[0]).toEqual(["Mensagem encaminhada de Ana (x):\n> Viu?", []]);
});

test("bug: a WhatsApp capture handler that stops clicks above the list does not keep the panel open", () => {
  setup();
  const block = (e: Event) => e.stopPropagation();
  document.getElementById("app")!.addEventListener("click", block, true);
  document.getElementById("app")!.addEventListener("mousedown", block, true);
  contact().click();
  expect(panel()!.hidden).toBe(false);
  const chat = document.querySelector(".chat-a")!;
  chat.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  chat.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(panel()!.hidden).toBe(true);
  document.getElementById("app")!.removeEventListener("click", block, true);
  document.getElementById("app")!.removeEventListener("mousedown", block, true);
});

test("bug: switching chats while #main stays the same element (header changes) hides the panel", async () => {
  document.body.innerHTML = WA;
  const main = document.createElement("div");
  main.id = "main";
  main.innerHTML = '<header><span dir="auto" title="Maria">Maria</span></header>';
  document.querySelector(".main-col")!.append(main);
  const f = fakeConv();
  current.push(startInjector(document, { mount: (() => ({ setTheme() {}, focus() {}, destroy() {} })) as any, conversation: f.conv, agentName: "C", agentId: "a", order: 0, onVisibility: () => {} }));
  contact().click();
  await flush();
  expect(panel()!.hidden).toBe(false);
  main.querySelector("span")!.setAttribute("title", "João");
  main.querySelector("span")!.textContent = "João";
  await flush();
  expect(panel()!.hidden).toBe(true);
});

test("bug: Esc typed inside the panel (routed by the key shield) closes it", () => {
  document.body.innerHTML = WA;
  const f = fakeConv();
  const inj = startInjector(document, { mount: (() => ({ setTheme() {}, focus() {}, destroy() {}, handleEvent() {} })) as any, conversation: f.conv, agentName: "C", agentId: "a", order: 0, onVisibility: () => {} });
  current.push(inj);
  contact().click();
  inj.routeEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(panel()!.hidden).toBe(true);
});

test("bug: page CSS that sets display on divs cannot keep a hidden panel/bar on screen", () => {
  const css = document.createElement("style");
  css.textContent = "body > div { display: block; } div[id] { display: flex; }";
  document.head.append(css);
  try {
    setup();
    contact().click();
    expect(getComputedStyle(panel()!).display).not.toBe("none");
    document.querySelector<HTMLElement>(".chat-a")!.click();
    expect(getComputedStyle(panel()!).display).toBe("none");
  } finally {
    css.remove();
  }
});

test("a pointerdown alone on another chat closes the panel (WhatsApp may cancel the mouse events)", () => {
  setup();
  contact().click();
  document.querySelector(".chat-a")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  expect(panel()!.hidden).toBe(true);
});

const shown = (el: HTMLElement | null) => !!el && el.style.display !== "none" && !el.hidden;

test("two agents get two contacts above the chat list, in settings order (whoever starts first)", () => {
  setup(WA, { agentId: "b", order: 1, agentName: "Bravo" });
  setup(null, { agentId: "a", order: 0, agentName: "Alfa" });
  const ids = [...document.querySelectorAll(".hwa-contact")].map((e) => e.id);
  expect(ids).toEqual(["hwa-contact-a", "hwa-contact-b"]);
  expect(contact("b").nextElementSibling!.id).toBe("pane-side");
});

test("after WhatsApp re-renders the list, contacts come back in order", async () => {
  setup(WA, { agentId: "a", order: 0 });
  setup(null, { agentId: "b", order: 1 });
  const pane = document.getElementById("pane-side")!;
  const parent = pane.parentElement!;
  contact("a").remove();
  contact("b").remove();
  const fresh = pane.cloneNode(true) as HTMLElement;
  pane.remove();
  parent.append(fresh);
  await flush();
  await flush();
  expect([...parent.children].map((e) => e.id).filter(Boolean)).toEqual(["hwa-contact-a", "hwa-contact-b", "pane-side"]);
});

test("opening agent B closes agent A's panel", async () => {
  const a = setup(WA, { agentId: "a", order: 0 });
  const b = setup(null, { agentId: "b", order: 1 });
  contact("a").click();
  expect(shown(panel("a"))).toBe(true);
  contact("b").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  contact("b").click();
  expect(shown(panel("a"))).toBe(false);
  expect(shown(panel("b"))).toBe(true);
  expect(a.vis.at(-1)).toBe(false);
  expect(b.vis.at(-1)).toBe(true);
});

test("a takeover for agent A leaves agent B running", () => {
  setup(WA, { agentId: "a", order: 0 });
  setup(null, { agentId: "b", order: 1 });
  setup(null, { agentId: "a", order: 0 }); // a fresh copy of A (extension reloaded) takes over the old A
  expect(document.querySelectorAll("#hwa-contact-a")).toHaveLength(1);
  expect(contact("b")).not.toBeNull();
  expect(document.querySelectorAll(".hwa-contact")).toHaveLength(2);
});

function setupColored(color?: string) {
  document.body.innerHTML = WA;
  const f = fakeConv();
  const inj = startInjector(document, { mount: (() => ({ setTheme() {}, focus() {}, destroy() {} })) as any, conversation: f.conv, agentName: "Clipador", agentId: "a", order: 0, color, onVisibility: () => {} });
  current.push(inj);
  contact().click();
  return panel()!;
}

test("an agent color goes on its panel as WhatsApp's incoming-bubble color, with readable text", () => {
  const p = setupColored("#f5e6a8");
  expect(p.dataset.hwaColor).toBe("#f5e6a8");
  expect(p.style.getPropertyValue("--WDS-systems-bubble-surface-incoming")).toBe("#f5e6a8");
  expect(p.style.getPropertyValue("--hwa-in-text")).toBe("#111b21");
});

test("no color leaves WhatsApp's default bubbles", () => {
  const p = setupColored(undefined);
  expect(p.dataset.hwaColor).toBeUndefined();
  expect(p.style.getPropertyValue("--WDS-systems-bubble-surface-incoming")).toBe("");
});

test("the contact's avatar and IA tag use the agent color", () => {
  setupColored("#2b5278");
  expect((contact().querySelector(".hwa-avatar") as HTMLElement).style.background).toContain("rgb(43, 82, 120)");
  expect((contact().querySelector(".hwa-tag") as HTMLElement).style.background).toContain("rgb(43, 82, 120)");
});

test("header click opens About; the first Esc closes About, the second closes the panel", async () => {
  document.body.innerHTML = WA;
  const f = fakeConv();
  let headerClick: (() => void) | undefined;
  const inj = startInjector(document, {
    mount: ((_r: HTMLElement, _c: unknown, o: { onHeaderClick?: () => void }) => { headerClick = o.onHeaderClick; return { setTheme() {}, focus() {}, destroy() {}, handleEvent() {} }; }) as any,
    conversation: f.conv, agentName: "Clipador", agentId: "a", order: 0, onVisibility: () => {},
    description: "d", loadAbout: async () => ({ model: "m", jobs: [], skills: [] }),
  });
  current.push(inj);
  contact().click();
  headerClick!();
  await flush();
  expect(panel()!.classList.contains("hwa-about-open")).toBe(true);
  inj.routeEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(panel()!.classList.contains("hwa-about-open")).toBe(false);
  expect(panel()!.hidden).toBe(false);
  inj.routeEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(panel()!.hidden).toBe(true);
});

test("hiding the panel also closes About", async () => {
  document.body.innerHTML = WA;
  const f = fakeConv();
  let headerClick: (() => void) | undefined;
  const inj = startInjector(document, {
    mount: ((_r: HTMLElement, _c: unknown, o: { onHeaderClick?: () => void }) => { headerClick = o.onHeaderClick; return { setTheme() {}, focus() {}, destroy() {} }; }) as any,
    conversation: f.conv, agentName: "Clipador", agentId: "a", order: 0, onVisibility: () => {},
    loadAbout: async () => ({ model: "m", jobs: [], skills: [] }),
  });
  current.push(inj);
  contact().click();
  headerClick!();
  document.getElementById("pane-side")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  contact().click();
  expect(panel()!.classList.contains("hwa-about-open")).toBe(false);
});
