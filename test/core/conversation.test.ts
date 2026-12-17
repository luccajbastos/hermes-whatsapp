import { createConversation, type KeyValueStore, type ViewState } from "../../src/core/conversation";
import { HermesError, type ChatMessage, type RunEvent } from "../../src/core/types";
import type { HermesClient } from "../../src/core/hermesClient";

const msg = (id: string, role: "user" | "assistant", text: string): ChatMessage => ({ id, role, text, images: [], at: Number(id) });
const ev = (seq: number, event: string, data: Record<string, unknown> = {}): RunEvent => ({ seq, event, data: { event, seq, ...data } });

function memStore(init: Record<string, unknown> = {}): KeyValueStore & { data: Record<string, unknown> } {
  const data = { ...init };
  return { data, get: async (k) => data[k], set: async (k, v) => { data[k] = v; } };
}

type Script = { events?: RunEvent[]; error?: unknown };
function fakeClient(opts: { history?: ChatMessage[][]; runs?: Script[]; startError?: unknown; getRun?: () => Promise<any> } = {}) {
  const history = opts.history ?? [[]];
  let h = 0;
  const runs = opts.runs ?? [];
  let r = 0;
  const calls: Record<string, unknown[][]> = {};
  const rec = (name: string, args: unknown[]) => { (calls[name] ??= []).push(args); };
  const client = {
    getMessages: async (...a: unknown[]) => { rec("getMessages", a); return history[Math.min(h++, history.length - 1)]; },
    startRun: async (...a: unknown[]) => { rec("startRun", a); if (opts.startError) throw opts.startError; return "r1"; },
    streamRun: async (runId: string, lastSeq: number, onEvent: (e: RunEvent) => void) => {
      rec("streamRun", [runId, lastSeq]);
      const s = runs[r++] ?? {};
      if ((s as any).before) await (s as any).before;
      for (const e of s.events ?? []) onEvent(e);
      if (s.error) throw s.error;
    },
    getRun: async (...a: unknown[]) => { rec("getRun", a); return opts.getRun ? opts.getRun() : { status: "completed" }; },
    approve: async (...a: unknown[]) => { rec("approve", a); },
    stopRun: async (...a: unknown[]) => { rec("stopRun", a); },
  } as unknown as HermesClient;
  return { client, calls };
}

test("send shows the message as pending and typing, then settles on completion", async () => {
  const states: any[] = [];
  const { client, calls } = fakeClient({
    history: [[msg("1", "user", "oi"), msg("2", "assistant", "olá!")]],
    runs: [{ events: [ev(0, "message.delta", { delta: "ol" }), ev(1, "message.delta", { delta: "á!" }), ev(2, "run.completed", { output: "olá!" })] }],
  });
  const conv = createConversation(client, "S", memStore());
  conv.subscribe((s) => states.push(s));
  await conv.send("oi", []);
  expect(states.find((s) => s.pending?.text === "oi" && s.typing)).toBeTruthy();
  const end = conv.state();
  expect(end).toMatchObject({ pending: null, streamingText: "", typing: false, activeRunId: null });
  expect(end.messages.map((m) => m.text)).toEqual(["oi", "olá!"]);
  expect(calls.startRun[0]).toEqual(["S", "oi", []]);
});

test("tool events set and clear the tool status", async () => {
  const states: any[] = [];
  const { client } = fakeClient({ runs: [{ events: [ev(0, "tool.started", { tool: "terminal" }), ev(1, "tool.completed", { tool: "terminal" }), ev(2, "run.completed")] }] });
  const conv = createConversation(client, "S", memStore());
  conv.subscribe((s) => states.push(s.toolStatus));
  await conv.send("x", []);
  expect(states).toContain("usando: terminal");
  expect(conv.state().toolStatus).toBeNull();
});

test("activity walks Pensando → Usando → Pensando → Digitando and clears at the end", async () => {
  const seen: (string | null)[] = [];
  const { client } = fakeClient({ runs: [{ events: [
    ev(0, "tool.started", { tool: "terminal" }), ev(1, "tool.completed", { tool: "terminal" }),
    ev(2, "reasoning.available", { text: "hmm" }),
    ev(3, "message.delta", { delta: "ol" }), ev(4, "message.delta", { delta: "á" }), ev(5, "run.completed"),
  ] }] });
  const conv = createConversation(client, "S", memStore());
  conv.subscribe((s) => { if (seen.at(-1) !== s.activity) seen.push(s.activity); });
  await conv.send("x", []);
  expect(seen).toEqual(["Pensando…", "Usando terminal…", "Pensando…", "Digitando…", null]);
});

test("activity clears when the send fails and when the run fails", async () => {
  const a = createConversation(fakeClient({ startError: new HermesError("network", "x") }).client, "S", memStore());
  await a.send("oi", []);
  expect(a.state().activity).toBeNull();
  const b = createConversation(fakeClient({ runs: [{ events: [ev(0, "run.failed", { error: "x" })] }] }).client, "S", memStore());
  await b.send("oi", []);
  expect(b.state().activity).toBeNull();
});

test("approval.request is exposed and answerApproval sends the choice and clears it", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const { client, calls } = fakeClient();
  (client as any).streamRun = async (_id: string, _s: number, onEvent: (e: RunEvent) => void) => {
    onEvent(ev(0, "approval.request", { request_id: "req_1", command: "rm x", description: "Apagar", choices: ["once", "deny"] }));
    await gate;
    onEvent(ev(1, "run.completed"));
  };
  const conv = createConversation(client, "S", memStore());
  const sending = conv.send("apaga", []);
  await new Promise((r) => setTimeout(r, 0));
  expect(conv.state().approval).toEqual({ runId: "r1", requestId: "req_1", command: "rm x", description: "Apagar", choices: ["once", "deny"] });
  await conv.answerApproval("deny");
  expect(calls.approve[0]).toEqual(["r1", "deny", "req_1"]);
  expect(conv.state().approval).toBeNull();
  release();
  await sending;
});

test("run.failed shows the error and stops typing", async () => {
  const { client } = fakeClient({ runs: [{ events: [ev(0, "run.failed", { error: "modelo fora do ar" })] }] });
  const conv = createConversation(client, "S", memStore());
  await conv.send("x", []);
  expect(conv.state()).toMatchObject({ error: "modelo fora do ar", typing: false, activeRunId: null });
});

test("network error on send returns the text as failedSend and shows the Tailscale hint", async () => {
  const { client } = fakeClient({ startError: new HermesError("network", "Failed to fetch") });
  const conv = createConversation(client, "S", memStore());
  await conv.send("oi", []);
  expect(conv.state()).toMatchObject({ error: "Sem conexão com o Hermes. O Tailscale está ligado?", typing: false, pending: null, failedSend: { text: "oi", images: [] } });
});

test("auth and server errors have their own messages", async () => {
  const a = createConversation(fakeClient({ startError: new HermesError("auth", "x", 401) }).client, "S", memStore());
  await a.send("oi", []);
  expect(a.state().error).toBe("Chave da API recusada pelo Hermes.");
  const s = createConversation(fakeClient({ startError: new HermesError("server", "x", 502) }).client, "S", memStore());
  await s.send("oi", []);
  expect(s.state().error).toBe("O Hermes respondeu com erro (502).");
});

test("run id and last seq are persisted on every non-delta event", async () => {
  const store = memStore();
  const seen: unknown[] = [];
  const { client } = fakeClient();
  (client as any).streamRun = async (_id: string, _s: number, onEvent: (e: RunEvent) => void) => {
    onEvent(ev(0, "tool.started", { tool: "terminal" }));
    seen.push(structuredClone(store.data.run));
    onEvent(ev(1, "run.completed"));
  };
  const conv = createConversation(client, "S", store);
  await conv.send("x", []);
  expect(seen[0]).toEqual({ activeRunId: "r1", lastSeq: 0 });
  expect(store.data.run).toBeNull();
});

test("resume replays a saved run from the start (the server keeps the backlog while it runs)", async () => {
  const { client, calls } = fakeClient({ runs: [{ events: [ev(6, "run.completed")] }] });
  const conv = createConversation(client, "S", memStore({ run: { activeRunId: "r1", lastSeq: 5 } }));
  await conv.resume();
  expect(calls.streamRun[0]).toEqual(["r1", -1]);
  expect(conv.state().activeRunId).toBeNull();
});

test("resume of a run the server no longer streams checks its status and reloads history", async () => {
  const store = memStore({ run: { activeRunId: "r1", lastSeq: 5 } });
  const { client, calls } = fakeClient({
    history: [[msg("1", "user", "longa"), msg("2", "assistant", "pronto")]],
    runs: [{ error: new HermesError("not_found", "gone", 404) }],
  });
  const conv = createConversation(client, "S", store);
  await conv.resume();
  expect(calls.getRun).toHaveLength(1);
  expect(conv.state().messages.map((m) => m.text)).toEqual(["longa", "pronto"]);
  expect(store.data.run).toBeNull();
});

test("a stream that ends without a terminal event falls back to the run status", async () => {
  const { client, calls } = fakeClient({ runs: [{ events: [ev(0, "message.delta", { delta: "a" })] }], getRun: async () => ({ status: "completed" }) });
  const conv = createConversation(client, "S", memStore());
  await conv.send("x", []);
  expect(calls.getRun).toHaveLength(1);
  expect(conv.state()).toMatchObject({ typing: false, activeRunId: null });
});

test("network drop mid-run keeps the saved run so resume can pick it up", async () => {
  const store = memStore();
  const { client } = fakeClient({ runs: [{ events: [ev(0, "message.delta", { delta: "a" })], error: new HermesError("network", "reset") }], getRun: async () => { throw new HermesError("network", "down"); } });
  const conv = createConversation(client, "S", store);
  await conv.send("x", []);
  expect(conv.state().error).toBe("Sem conexão com o Hermes. O Tailscale está ligado?");
  expect(store.data.run).toEqual({ activeRunId: "r1", lastSeq: -1 });
});

test("refresh twice with a new message from the phone shows each message once, in order", async () => {
  const a = [msg("1", "user", "oi"), msg("2", "assistant", "olá")];
  const { client } = fakeClient({ history: [a, [...a, msg("3", "user", "do celular")]] });
  const conv = createConversation(client, "S", memStore());
  await conv.refresh();
  await conv.refresh();
  expect(conv.state().messages.map((m) => m.id)).toEqual(["1", "2", "3"]);
});

test("stop asks the server to stop the active run", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const { client, calls } = fakeClient();
  (client as any).streamRun = async (_id: string, _s: number, onEvent: (e: RunEvent) => void) => { await gate; onEvent(ev(0, "run.cancelled")); };
  const conv = createConversation(client, "S", memStore());
  const sending = conv.send("x", []);
  await new Promise((r) => setTimeout(r, 0));
  await conv.stop();
  expect(calls.stopRun[0]).toEqual(["r1"]);
  release();
  await sending;
  expect(conv.state().typing).toBe(false);
});

test("a connection error clears once a refresh succeeds again", async () => {
  const { client } = fakeClient({ history: [[msg("1", "user", "oi")]] });
  let fail = true;
  const orig = client.getMessages;
  (client as any).getMessages = async (id: string) => { if (fail) throw new HermesError("network", "x"); return orig(id); };
  const conv = createConversation(client, "S", memStore());
  await conv.refresh();
  expect(conv.state().error).toBe("Sem conexão com o Hermes. O Tailscale está ligado?");
  fail = false;
  await conv.refresh();
  expect(conv.state().error).toBeNull();
});

test("forbidden has its own message", async () => {
  const c = createConversation(fakeClient({ startError: new HermesError("forbidden", "x", 403) }).client, "S", memStore());
  await c.send("oi", []);
  expect(c.state().error).toBe("O Hermes bloqueou a origem deste app (403). Falta liberar a origem no Hermes.");
});

// ---- final review fixes ----

test("C1: after a dropped stream the user can resume and send again, and the old pending bubble is gone", async () => {
  const store = memStore();
  const { client, calls } = fakeClient({
    history: [[msg("1", "user", "x"), msg("2", "assistant", "pronto")]],
    runs: [
      { events: [ev(0, "message.delta", { delta: "a" })], error: new HermesError("network", "reset") },
      { events: [ev(1, "run.completed")] },
    ],
    getRun: async () => { throw new HermesError("network", "still down"); },
  });
  const conv = createConversation(client, "S", store);
  await conv.send("x", []);
  expect(conv.state()).toMatchObject({ activeRunId: null, typing: false, pending: null });
  expect(store.data.run).toEqual({ activeRunId: "r1", lastSeq: -1 });
  await conv.resume();
  expect(calls.streamRun.at(-1)).toEqual(["r1", -1]); // full replay while still running
  expect(conv.state().messages.map((m) => m.text)).toEqual(["x", "pronto"]);
  await conv.send("de novo", []);
  expect(calls.startRun).toHaveLength(2);
});

test("C1: a dropped stream whose run is still going is followed again automatically", async () => {
  const { client, calls } = fakeClient({
    runs: [
      { events: [ev(0, "message.delta", { delta: "a" })], error: new HermesError("network", "reset") },
      { events: [ev(0, "message.delta", { delta: "a" }), ev(1, "message.delta", { delta: "b" }), ev(2, "run.completed")] },
    ],
    getRun: async () => ({ status: "running" }),
  });
  const conv = createConversation(client, "S", memStore(), { retryDelayMs: 0 });
  await conv.send("x", []);
  expect(calls.streamRun).toHaveLength(2);
  expect(conv.state()).toMatchObject({ typing: false, activeRunId: null, error: null });
});

test("C1: two sends in a row while the first is starting produce only one run", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const { client, calls } = fakeClient({ runs: [{ events: [ev(0, "run.completed")] }] });
  const orig = client.startRun;
  (client as any).startRun = async (...a: any[]) => { await gate; return (orig as any)(...a); };
  const conv = createConversation(client, "S", memStore());
  const a = conv.send("um", []);
  const b = conv.send("dois", []);
  release();
  await Promise.all([a, b]);
  expect(calls.startRun).toHaveLength(1);
});

test("I3: a failed send gives the text back as failedSend and the error survives a refresh", async () => {
  const { client } = fakeClient({ startError: new HermesError("network", "x"), history: [[msg("1", "user", "velha")]] });
  const conv = createConversation(client, "S", memStore());
  await conv.send("oi", ["data:img"]);
  expect(conv.state()).toMatchObject({ pending: null, failedSend: { text: "oi", images: ["data:img"] } });
  await conv.refresh();
  expect(conv.state().error).toBe("Sem conexão com o Hermes. O Tailscale está ligado?");
});

test("I3: a run failure error survives the periodic refresh", async () => {
  const { client } = fakeClient({ runs: [{ events: [ev(0, "run.failed", { error: "quebrou" })] }] });
  const conv = createConversation(client, "S", memStore());
  await conv.send("x", []);
  await conv.refresh();
  expect(conv.state().error).toBe("quebrou");
});

test("the reply is only shown when complete: deltas do not change the visible state", async () => {
  const states: ViewState[] = [];
  const { client } = fakeClient({ history: [[msg("1", "user", "oi"), msg("2", "assistant", "olá!")]], runs: [{ events: [ev(0, "message.delta", { delta: "ol" }), ev(1, "message.delta", { delta: "á!" }), ev(2, "run.completed")] }] });
  const conv = createConversation(client, "S", memStore());
  conv.subscribe((s) => states.push(s));
  await conv.send("oi", []);
  expect(states.every((s) => s.streamingText === "")).toBe(true);
  expect(conv.state().messages.at(-1)!.text).toBe("olá!");
});

test("bug: a send that arrives while resume() is checking for a saved run is not dropped", async () => {
  let releaseGet!: () => void;
  const slowGet = new Promise<void>((r) => { releaseGet = r; });
  const base = memStore();
  const store: KeyValueStore = { get: async (k) => { await slowGet; return base.get(k); }, set: base.set };
  const { client, calls } = fakeClient({ runs: [{ events: [ev(0, "run.completed")] }] });
  const conv = createConversation(client, "S", store);
  const r = conv.resume();
  const s = conv.send("oi", []);
  releaseGet();
  await Promise.all([r, s]);
  expect(calls.startRun).toEqual([["S", "oi", []]]);
});

test("bug: a send that cannot go out (reply in progress) is never silent: the text comes back", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const { client } = fakeClient({ runs: [{ events: [ev(0, "run.completed")], before: gate } as any] });
  const conv = createConversation(client, "S", memStore());
  const first = conv.send("primeira", []);
  await new Promise((r) => setTimeout(r, 0));
  await conv.send("segunda", []);
  expect(conv.state().failedSend).toEqual({ text: "segunda", images: [] });
  expect(conv.state().error).toBe("O agente ainda está respondendo. Espere terminar ou toque em ■ para parar.");
  release();
  await first;
});
