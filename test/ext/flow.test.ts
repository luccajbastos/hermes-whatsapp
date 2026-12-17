// @vitest-environment jsdom
import { handleConnection } from "../../src/ext/worker";
import { DEFAULT_AGENT } from "../../src/ext/config";
import { createConversation } from "../../src/core/conversation";
import type { HermesClient } from "../../src/core/hermesClient";
import { createRemoteConversation } from "../../src/ext/bridge";
import { mountChatView } from "../../src/ui/chatView";
import { portPair } from "./ports";

const tick = () => new Promise((r) => setTimeout(r, 10));

test("bug: a sent message shows at once as pending while the agent works (worker + bridge + view)", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const history: any[] = [];
  const client = {
    ensureSession: async () => "S",
    getMessages: async () => history,
    startRun: async () => "r1",
    streamRun: async (_id: string, _seq: number, onEvent: (e: any) => void) => { await gate; onEvent({ seq: 1, event: "run.completed", data: {} }); },
    getRun: async () => ({ status: "completed" }),
    approve: async () => {}, stopRun: async () => {},
  } as unknown as HermesClient;
  const kv = new Map<string, unknown>();
  const [content, worker] = portPair();
  handleConnection(worker, {
    getAgent: async () => ({ ...DEFAULT_AGENT, apiKey: "k" }),
    store: { get: async (k) => kv.get(k), set: async (k, v) => { kv.set(k, v); } },
    createClient: () => client,
    createConversation,
    every: () => () => {},
  }, "agente-1");
  const remote = createRemoteConversation(() => content);
  const host = document.createElement("div");
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  mountChatView(root, remote, { agentName: "C", theme: "dark" });
  await tick();
  remote.setVisible(true);
  await tick();

  const ta = root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!;
  ta.value = "oi";
  ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  await tick();
  expect(ta.value).toBe("");
  expect([...root.querySelectorAll(".hwa-msg .hwa-text")].map((n) => n.firstChild?.textContent)).toContain("oi");
  expect(root.querySelector(".hwa-sub")!.textContent).toBe("digitando…");

  history.push({ id: "1", role: "user", text: "oi", images: [], at: Date.now() }, { id: "2", role: "assistant", text: "olá", images: [], at: Date.now() });
  release();
  await tick();
  expect([...root.querySelectorAll(".hwa-msg .hwa-text")].map((n) => n.firstChild?.textContent)).toEqual(["oi", "olá"]);
});

test("bug: Enter routed through the key shield and injector shows the message as pending", async () => {
  const { readFileSync } = await import("node:fs");
  const { startInjector } = await import("../../src/ext/wa/injector");
  const { installKeyShield } = await import("../../src/ext/keyShield");
  document.body.innerHTML = readFileSync("test/fixtures/wa-dom.html", "utf8");
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const client = {
    ensureSession: async () => "S", getMessages: async () => [], startRun: async () => "r1",
    streamRun: async () => { await gate; }, getRun: async () => ({ status: "running" }),
    approve: async () => {}, stopRun: async () => {},
  } as unknown as HermesClient;
  const kv = new Map<string, unknown>();
  const [content, worker] = portPair();
  handleConnection(worker, {
    getAgent: async () => ({ ...DEFAULT_AGENT, apiKey: "k" }),
    store: { get: async (k) => kv.get(k), set: async (k, v) => { kv.set(k, v); } },
    createClient: () => client, createConversation, every: () => () => {},
  }, "agente-1");
  const remote = createRemoteConversation(() => content);
  const inj = startInjector(document, { mount: mountChatView, conversation: remote, agentName: "C", agentId: "a", order: 0, onVisibility: (v) => remote.setVisible(v) });
  const shield = installKeyShield(window, (e) => inj.routeEvent(e));
  try {
    await tick();
    (document.querySelector(".hwa-contact") as HTMLElement).click();
    await tick();
    const root = document.querySelector(".hwa-panel") as HTMLElement;
    const ta = root.querySelector<HTMLTextAreaElement>("textarea.hwa-input")!;
    ta.focus();
    ta.value = "oi";
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true, cancelable: true }));
    await tick();
    expect(ta.value).toBe("");
    expect(root.querySelector(".hwa-pending")?.textContent).toContain("oi");
  } finally {
    release();
    shield.uninstall();
    inj.stop();
  }
});
