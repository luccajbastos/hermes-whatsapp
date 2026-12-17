import { createRemoteConversation, exposeConversation, type PortLike } from "../../src/ext/bridge";
import type { Conversation, ViewState } from "../../src/core/conversation";

export function portPair(): [PortLike, PortLike] {
  const mk = () => ({ msg: new Set<(m: any) => void>(), disc: new Set<() => void>() });
  const a = mk(), b = mk();
  const port = (self: ReturnType<typeof mk>, other: ReturnType<typeof mk>): PortLike => ({
    postMessage: (m: unknown) => queueMicrotask(() => other.msg.forEach((f) => f(structuredClone(m)))),
    onMessage: { addListener: (f) => self.msg.add(f), removeListener: (f) => self.msg.delete(f) },
    onDisconnect: { addListener: (f) => self.disc.add(f), removeListener: (f) => self.disc.delete(f) },
    disconnect: () => { other.disc.forEach((f) => f()); },
  });
  return [port(a, b), port(b, a)];
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const base: ViewState = { messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, approval: null, error: null, activeRunId: null, lastSeq: -1 };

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
  const remote = createRemoteConversation(content);
  await remote.send("oi", []);
  expect(calls).toEqual([["send", "oi"]]);
});

test("worker state changes reach content subscribers", async () => {
  const [content, worker] = portPair();
  const { conv } = realishConv();
  exposeConversation(worker, conv);
  const remote = createRemoteConversation(content);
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
  const remote = createRemoteConversation(content);
  await expect(remote.answerApproval("deny")).rejects.toThrow("falhou");
});

test("worker sends the current state as soon as it is exposed", async () => {
  const [content, worker] = portPair();
  const remote = createRemoteConversation(content);
  const { conv } = realishConv();
  await conv.send("x", []);
  exposeConversation(worker, conv);
  await tick();
  expect(remote.state().typing).toBe(true);
});
