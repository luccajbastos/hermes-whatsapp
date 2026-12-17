import { handleConnection } from "../../src/ext/worker";
import { DEFAULT_CONFIG, type ExtConfig } from "../../src/ext/config";
import { createConversation } from "../../src/core/conversation";
import type { HermesClient } from "../../src/core/hermesClient";
import { createRemoteConversation } from "../../src/ext/bridge";
import { portPair } from "./ports";

const tick = () => new Promise((r) => setTimeout(r, 5));

function deps(config: Partial<ExtConfig>, client: Partial<HermesClient> = {}) {
  const calls: Record<string, unknown[][]> = {};
  const rec = (n: string, v: any = undefined) => async (...a: unknown[]) => { (calls[n] ??= []).push(a); return v; };
  const fullClient = {
    ensureSession: rec("ensureSession", "S"),
    getMessages: rec("getMessages", []),
    startRun: rec("startRun", "r1"),
    streamRun: rec("streamRun"),
    getRun: rec("getRun", { status: "completed" }),
    approve: rec("approve"),
    stopRun: rec("stopRun"),
    ...client,
  } as unknown as HermesClient;
  const kv = new Map<string, unknown>();
  const timers: Array<() => void> = [];
  return {
    calls, kv, timers,
    deps: {
      getConfig: async () => ({ ...DEFAULT_CONFIG, ...config }),
      store: { get: async (k: string) => kv.get(k), set: async (k: string, v: unknown) => { kv.set(k, v); } },
      createClient: (cfg: { baseUrl: string; apiKey: string }) => { (calls.createClient ??= []).push([cfg]); return fullClient; },
      createConversation,
      every: (_ms: number, fn: () => void) => { timers.push(fn); return () => { timers.splice(timers.indexOf(fn), 1); }; },
    },
  };
}

test("without an API key the content side gets a configuration error", async () => {
  const [content, worker] = portPair();
  const d = deps({ apiKey: "" });
  const remote = createRemoteConversation(() => content);
  handleConnection(worker, d.deps);
  await tick();
  expect(remote.state().error).toBe("Configure a chave do Hermes nas opções da extensão.");
  expect(d.calls.createClient).toBeUndefined();
});

test("with config it ensures the session once and loads history", async () => {
  const [content, worker] = portPair();
  const d = deps({ apiKey: "k" });
  createRemoteConversation(() => content);
  handleConnection(worker, d.deps);
  await tick();
  expect(d.calls.ensureSession).toEqual([["Canal WhatsApp"]]);
  expect(d.calls.createClient[0][0]).toEqual({ baseUrl: "https://hermes.tail9f4409.ts.net:10000/p/clipador", apiKey: "k" });
  expect(d.calls.getMessages).toHaveLength(1);
});

test("state and agent info sent to the content side never include the API key", async () => {
  const [content, worker] = portPair();
  const seen: string[] = [];
  content.onMessage.addListener((m) => seen.push(JSON.stringify(m)));
  const d = deps({ apiKey: "segredo-123", agentName: "Clipador" });
  handleConnection(worker, d.deps);
  await tick();
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.some((s) => s.includes("segredo-123"))).toBe(false);
  expect(seen.some((s) => s.includes('"agentName":"Clipador"'))).toBe(true);
});

test("a saved run is resumed on connect", async () => {
  const [content, worker] = portPair();
  const d = deps({ apiKey: "k" });
  d.kv.set("run:S:run", { activeRunId: "r9", lastSeq: 3 });
  createRemoteConversation(() => content);
  handleConnection(worker, d.deps);
  await tick();
  expect(d.calls.streamRun?.[0]).toEqual(["r9", -1, expect.any(Function)]);
});

test("refreshes every 30 s only while the panel is visible", async () => {
  const [content, worker] = portPair();
  const d = deps({ apiKey: "k" });
  const remote = createRemoteConversation(() => content);
  handleConnection(worker, d.deps);
  await tick();
  expect(d.timers).toHaveLength(0);
  remote.setVisible(true);
  await tick();
  expect(d.timers).toHaveLength(1);
  d.timers[0]();
  await tick();
  expect(d.calls.getMessages.length).toBeGreaterThanOrEqual(2);
  remote.setVisible(false);
  await tick();
  expect(d.timers).toHaveLength(0);
});

test("a failed session lookup shows the error and retries when the panel opens", async () => {
  const [content, worker] = portPair();
  let fail = true;
  const d = deps({ apiKey: "k" }, {
    ensureSession: (async () => { if (fail) { const { HermesError } = await import("../../src/core/types"); throw new HermesError("network", "x"); } return "S"; }) as any,
  });
  const remote = createRemoteConversation(() => content);
  handleConnection(worker, d.deps);
  await tick();
  expect(remote.state().error).toBe("Sem conexão com o Hermes. O Tailscale está ligado?");
  fail = false;
  remote.setVisible(true);
  await tick();
  expect(remote.state().error).toBeNull();
});

test("C1: opening the panel also resumes a saved run", async () => {
  const [content, worker] = portPair();
  const d = deps({ apiKey: "k" });
  const remote = createRemoteConversation(() => content);
  handleConnection(worker, d.deps);
  await tick();
  d.kv.set("run:S:run", { activeRunId: "r7", lastSeq: -1 });
  remote.setVisible(true);
  await tick();
  expect(d.calls.streamRun?.some((c) => c[0] === "r7")).toBe(true);
});
