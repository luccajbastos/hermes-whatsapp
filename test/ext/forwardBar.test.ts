// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { startForwardBar } from "../../src/ext/wa/forwardBar";

let stop: (() => void) | null = null;
afterEach(() => { stop?.(); stop = null; });

function setup() {
  document.body.innerHTML = readFileSync("test/fixtures/wa-chat.html", "utf8");
  const calls: [string, string][] = [];
  const bar = startForwardBar(document, { onForward: (m, mode) => calls.push([m.text, mode]), shadowMode: "open", isPanelOpen: () => false });
  stop = bar.stop;
  return { calls, host: () => document.getElementById("hwa-fwd")! };
}
const hover = (sel: string) => document.querySelector(sel)!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));

test("hovering a text message shows the bar with both actions", () => {
  const { host } = setup();
  expect(host().hidden).toBe(true);
  hover('[data-id^="false_120@g.us_AAA"] .selectable-text');
  expect(host().hidden).toBe(false);
  const labels = [...host().shadowRoot!.querySelectorAll("button")].map((b) => b.getAttribute("data-mode"));
  expect(labels).toEqual(["send", "comment"]);
});

test("clicking an action forwards the hovered message in that mode", () => {
  const { calls, host } = setup();
  hover('[data-id^="false_120@g.us_AAA"] .selectable-text');
  host().shadowRoot!.querySelector<HTMLButtonElement>('[data-mode="comment"]')!.click();
  expect(calls).toEqual([["Viu o corte do Podpah? 😂\nFicou ótimo", "comment"]]);
  expect(host().hidden).toBe(true);
});

test("no bar for messages without text, outside the chat, or while the agent panel is open", () => {
  const { host } = setup();
  hover('[data-id^="false_120@g.us_CCC"] .sticker');
  expect(host().hidden).toBe(true);
  hover("#pane-side");
  expect(host().hidden).toBe(true);
  stop!();
  document.body.innerHTML = readFileSync("test/fixtures/wa-chat.html", "utf8");
  const b = startForwardBar(document, { onForward: () => {}, shadowMode: "open", isPanelOpen: () => true });
  stop = b.stop;
  hover('[data-id^="false_120@g.us_AAA"] .selectable-text');
  expect(document.getElementById("hwa-fwd")!.hidden).toBe(true);
});

test("bug: page CSS cannot keep the hidden bar on screen", () => {
  const css = document.createElement("style");
  css.textContent = "body > div { display: block; }";
  document.head.append(css);
  try {
    const { host } = setup();
    expect(getComputedStyle(host()).display).toBe("none");
    hover('[data-id^="false_120@g.us_AAA"] .selectable-text');
    expect(getComputedStyle(host()).display).not.toBe("none");
  } finally { css.remove(); }
});
