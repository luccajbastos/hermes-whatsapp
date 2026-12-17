// @vitest-environment jsdom
import { installKeyShield } from "../../src/ext/keyShield";

test("keys typed in our panel reach our handler and never WhatsApp's earlier-registered blockers", () => {
  const routed: string[] = [];
  const shield = installKeyShield(window, (e) => routed.push(`${e.type}:${(e as KeyboardEvent).key ?? ""}`));
  // WhatsApp registers its blocker AFTER us (we run at document_start)
  const waSaw: string[] = [];
  const wa = (e: Event) => { waSaw.push(e.type); e.preventDefault(); e.stopPropagation(); };
  window.addEventListener("keydown", wa, true);

  const host = document.createElement("div");
  host.id = "hwa-panel-x";
  host.className = "hwa-panel";
  document.body.append(host);
  const root = host.attachShadow({ mode: "closed" });
  const ta = document.createElement("textarea");
  root.append(ta);

  const ev = new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, composed: true, cancelable: true });
  ta.dispatchEvent(ev);
  expect(routed).toEqual(["keydown:Backspace"]);
  expect(waSaw).toEqual([]);
  expect(ev.defaultPrevented).toBe(false); // the browser still deletes the character

  // keys elsewhere are untouched
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true }));
  expect(waSaw).toEqual(["keydown"]);
  window.removeEventListener("keydown", wa, true);
  shield.uninstall();
});
