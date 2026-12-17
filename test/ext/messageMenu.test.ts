// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { startMessageMenu } from "../../src/ext/wa/messageMenu";

const flush = () => new Promise((r) => setTimeout(r, 0));
let stop: (() => void) | null = null;
afterEach(() => { stop?.(); stop = null; });

const ITEM = (label: string) => `<button aria-label="${label}" role="menuitem" type="button" class="html-button x13fuv20 xh8yej3"><div class="x6s0dn4 x78zum5"><div class="x6s0dn4 x2lah0s"><span aria-hidden="true"><svg viewBox="0 0 24 24"><title>${label}</title><path d="M0 0"></path></svg></span></div><div class="x78zum5 xdt5ytf"><span class="x140p0ai x1f6kntn">${label}</span></div></div></button>`;
/** what WhatsApp does when its ∨ button is clicked: a menu appears in the popover layer */
function openNativeMenu(onMessage: string | null) {
  if (onMessage) document.querySelector(onMessage)!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  const menu = document.createElement("div");
  menu.innerHTML = `<div role="menu">${["Reply", "Copy", "React", "Forward", "Pin", "Delete"].map(ITEM).join("")}</div>`;
  document.getElementById("wa-popovers-bucket")!.append(menu);
  return menu.querySelector('[role="menu"]') as HTMLElement;
}
function setup(agents = [{ id: "a", name: "Clipador" }]) {
  document.body.innerHTML = readFileSync("test/fixtures/wa-chat.html", "utf8");
  const calls: [string, string, string][] = [];
  stop = startMessageMenu(document, { agents, onComment: (id, m) => calls.push([m.author, m.text, id]) }).stop;
  return { calls };
}
const labels = (menu: HTMLElement) => [...menu.querySelectorAll('[role="menuitem"]')].map((b) => b.getAttribute("aria-label"));

test("the message ∨ menu gets only 'Comentar com o agente' right after Forward (no direct forward), looking like the native ones", async () => {
  setup();
  const menu = openNativeMenu(".msg-a-menu");
  await flush();
  expect(labels(menu)).toEqual(["Reply", "Copy", "React", "Forward", "Comentar com o Clipador", "Pin", "Delete"]);
  const fwd = menu.querySelector('[aria-label="Forward"]')!;
  const ours = menu.querySelector('[aria-label="Comentar com o Clipador"]')!;
  expect(ours.className).toBe(fwd.className);
  expect(ours.textContent).toBe("Comentar com o Clipador");
  expect(ours.querySelector("svg")).not.toBeNull();
});

test("choosing an item forwards that message in that mode and closes the menu", async () => {
  const { calls } = setup();
  const menu = openNativeMenu(".msg-a-menu");
  await flush();
  (menu.querySelector('[aria-label="Comentar com o Clipador"]') as HTMLElement).click();
  expect(calls).toEqual([["Ana Souza", "Viu o corte do Podpah? 😂\nFicou ótimo", "a"]]);
  expect(getComputedStyle(menu.parentElement!).display).toBe("none");
});

test("right-click on a message (context menu) works the same way", async () => {
  const { calls } = setup();
  document.querySelector('[data-id="3EB0BBB"] span span')!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  const menu = openNativeMenu(null);
  await flush();
  (menu.querySelector('[aria-label="Comentar com o Clipador"]') as HTMLElement).click();
  expect(calls[0]).toEqual(["+55 69 9999-0000", "sim", "a"]);
});

test("no items for messages without text, nor for menus that are not about a message", async () => {
  setup();
  const m1 = openNativeMenu(".msg-c-menu");
  await flush();
  expect(labels(m1)).not.toContain("Comentar com o Clipador");
  m1.parentElement!.remove();
  const m2 = openNativeMenu(".chat-a"); // a chat-list menu
  await flush();
  expect(labels(m2)).not.toContain("Comentar com o Clipador");
});

test("the same menu is never filled twice", async () => {
  setup();
  const menu = openNativeMenu(".msg-a-menu");
  await flush();
  menu.append(document.createElement("span")); // WhatsApp re-renders inside the menu
  await flush();
  expect(labels(menu).filter((l) => l === "Comentar com o Clipador")).toHaveLength(1);
});

test("real WhatsApp: the menu shows up empty and gets its items a moment later (and the reaction bar is also a 'menu')", async () => {
  setup();
  document.querySelector(".msg-a-menu")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  const bucket = document.getElementById("wa-popovers-bucket")!;
  bucket.insertAdjacentHTML("beforeend", '<div><div role="menu" class="reactions"><span>👍</span></div></div>');
  const wrap = document.createElement("div");
  wrap.innerHTML = '<div role="menu"></div>';
  bucket.append(wrap);
  await flush();
  const menu = wrap.querySelector('[role="menu"]') as HTMLElement;
  menu.innerHTML = ["Reply", "Copy", "Forward", "Delete"].map(ITEM).join("");
  await flush();
  expect(labels(menu)).toEqual(["Reply", "Copy", "Forward", "Comentar com o Clipador", "Delete"]);
  expect(bucket.querySelector(".reactions [data-hwa]")).toBeNull();
});

test("a menu that the new item pushes past the bottom of the window is moved up into view", async () => {
  setup();
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  document.querySelector(".msg-a-menu")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  const wrap = document.createElement("div");
  wrap.style.position = "fixed";
  wrap.innerHTML = '<div role="menu"></div>';
  document.getElementById("wa-popovers-bucket")!.append(wrap);
  const menu = wrap.querySelector('[role="menu"]') as HTMLElement;
  menu.getBoundingClientRect = () => ({ top: 600, bottom: 980, left: 0, right: 200, width: 200, height: 380, x: 0, y: 600, toJSON() {} }) as DOMRect;
  menu.innerHTML = ["Reply", "Forward", "Delete"].map(ITEM).join("");
  await flush();
  expect(wrap.style.translate).toBe("0px -88px"); // 980 - 900 + 8 px margin
});

test("two agents: one Comentar item per agent, in settings order, right after Forward", async () => {
  const { calls } = setup([{ id: "a", name: "Clipador" }, { id: "b", name: "Bravo" }]);
  const menu = openNativeMenu(".msg-a-menu");
  await flush();
  expect(labels(menu)).toEqual(["Reply", "Copy", "React", "Forward", "Comentar com o Clipador", "Comentar com o Bravo", "Pin", "Delete"]);
  (menu.querySelector('[aria-label="Comentar com o Bravo"]') as HTMLElement).click();
  expect(calls.map((c) => c[2])).toEqual(["b"]);
});

test("more than three agents: one 'Comentar com…' item that turns the menu into the agent list", async () => {
  const agents = ["A", "B", "C", "D"].map((n) => ({ id: n.toLowerCase(), name: n }));
  const { calls } = setup(agents);
  const menu = openNativeMenu(".msg-a-menu");
  await flush();
  expect(labels(menu)).toEqual(["Reply", "Copy", "React", "Forward", "Comentar com…", "Pin", "Delete"]);
  (menu.querySelector('[aria-label="Comentar com…"]') as HTMLElement).click();
  const visible = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((b) => b.style.display !== "none").map((b) => b.getAttribute("aria-label"));
  expect(visible).toEqual(["Comentar com o A", "Comentar com o B", "Comentar com o C", "Comentar com o D"]);
  expect(calls).toHaveLength(0);
  (menu.querySelector('[aria-label="Comentar com o C"]') as HTMLElement).click();
  expect(calls.map((c) => c[2])).toEqual(["c"]);
});
