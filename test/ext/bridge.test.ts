import { createRemoteConversation, exposeConversation, type PortLike } from "../../src/ext/bridge";
import { portPair } from "./ports";
import type { Conversation, ViewState } from "../../src/core/conversation";


const tick = () => new Promise((r) => setTimeout(r, 0));
const base: ViewState = { messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, activity: null, approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null };

function realishConv() {
  let s = { ...base };
  const subs = new Set<(s: ViewState) => void>();
  const calls: unknown[][] = [];
  const conv: Conversation = {
    state: () => s,
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
    refresh: async () => {},
    send: async (text: string) => { calls.push(["send", text]); s = { ...s, typing: true }; subs.forEach((f) => f(s)); },
    resume: async () => {},
    answerApproval: async () => { throw new Error("falhou"); },
    stop: async () => {},
  };
  return { conv, calls };
}

test("a call from the content side runs on the worker side and resolves", async () => {
  const [content, worker] = portPair();
  const { conv, calls } = realishConv();
  exposeConversation(worker, conv);
  const remote = createRemoteConversation(() => content);
  await remote.send("oi", []);
  expect(calls).toEqual([["send", "oi"]]);
});

test("worker state changes reach content subscribers", async () => {
  const [content, worker] = portPair();
  const { conv } = realishConv();
  exposeConversation(worker, conv);
  const remote = createRemoteConversation(() => content);
  const seen: boolean[] = [];
  remote.subscribe((s) => seen.push(s.typing));
  await remote.send("oi", []);
  await tick();
  expect(seen).toContain(true);
  expect(remote.state().typing).toBe(true);
});

test("an error on the worker side becomes a rejection on the content side", async () => {
  const [content, worker] = portPair();
  exposeConversation(worker, realishConv().conv);
  const remote = createRemoteConversation(() => content);
  await expect(remote.answerApproval("deny")).rejects.toThrow("falhou");
});

test("worker sends the current state as soon as it is exposed", async () => {
  const [content, worker] = portPair();
  const remote = createRemoteConversation(() => content);
  const { conv } = realishConv();
  await conv.send("x", []);
  exposeConversation(worker, conv);
  await tick();
  expect(remote.state().typing).toBe(true);
});

test("after the worker goes away, the next call reconnects and restores visibility", async () => {
  const ports: PortLike[] = [];
  const workerMsgs: any[] = [];
  const connect = () => {
    const [content, worker] = portPair();
    worker.onMessage.addListener((m) => workerMsgs.push(m));
    exposeConversation(worker, realishConv().conv);
    ports.push(worker);
    return content;
  };
  const remote = createRemoteConversation(connect);
  remote.setVisible(true);
  await tick();
  ports[0].disconnect(); // service worker terminated
  await tick();
  await remote.send("de novo", []);
  expect(ports).toHaveLength(2);
  expect(workerMsgs.filter((m) => m.type === "visibility" && m.visible)).toHaveLength(2);
});

test("while hidden and idle a dropped connection is not reopened until needed", async () => {
  let n = 0;
  const workers: PortLike[] = [];
  const connect = () => { n++; const [c, w] = portPair(); exposeConversation(w, realishConv().conv); workers.push(w); return c; };
  createRemoteConversation(connect);
  await tick();
  workers[0].disconnect();
  await tick();
  expect(n).toBe(1);
});

test("when the extension was reloaded (connect throws), it stops quietly and asks for a page reload", async () => {
  const remote = createRemoteConversation(() => { throw new Error("Extension context invalidated."); });
  expect(remote.state().error).toBe("A extensão foi atualizada. Recarregue a página do WhatsApp.");
  await expect(remote.send("oi", [])).rejects.toThrow("Recarregue a página");
  expect(() => remote.setVisible(true)).not.toThrow();
});

test("a reconnect that throws after a worker drop does not raise either", async () => {
  let n = 0;
  const workers: PortLike[] = [];
  const remote = createRemoteConversation(() => {
    if (n++ > 0) throw new Error("Extension context invalidated.");
    const [c, w] = portPair(); exposeConversation(w, realishConv().conv); workers.push(w); return c;
  });
  remote.setVisible(true);
  await tick();
  workers[0].disconnect();
  await tick();
  expect(remote.state().error).toBe("A extensão foi atualizada. Recarregue a página do WhatsApp.");
});

test("while the panel is visible the worker is pinged so Chrome does not stop it (no idle restarts)", async () => {
  vi.useFakeTimers();
  try {
    const sent: string[] = [];
    const [content, worker] = portPair();
    worker.onMessage.addListener((m: any) => sent.push(m.type));
    const remote = createRemoteConversation(() => content);
    remote.setVisible(true);
    await vi.advanceTimersByTimeAsync(45_000);
    expect(sent.filter((t) => t === "ping").length).toBeGreaterThanOrEqual(2);
    remote.setVisible(false);
    sent.length = 0;
    await vi.advanceTimersByTimeAsync(45_000);
    expect(sent.filter((t) => t === "ping")).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

test("port names carry the agent id", async () => {
  const { portName, agentIdFrom } = await import("../../src/ext/bridge");
  expect(agentIdFrom(portName("agente-2"))).toBe("agente-2");
  expect(agentIdFrom("outra")).toBeNull();
  expect(agentIdFrom("hwa:")).toBeNull();
});
