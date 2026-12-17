import type { Conversation, ViewState } from "../core/conversation";
import type { AgentAbout } from "../core/types";
import type { PublicAgent } from "./config";

/** The subset of chrome.runtime.Port the bridge needs (lets tests use a fake pair). */
export type PortLike = {
  postMessage(m: unknown): void;
  onMessage: { addListener(f: (m: any) => void): void; removeListener(f: (m: any) => void): void };
  onDisconnect: { addListener(f: () => void): void; removeListener(f: () => void): void };
  disconnect(): void;
};

const PORT_PREFIX = "hwa:";
/** One port per agent: its name carries the agent id. */
export const portName = (agentId: string) => PORT_PREFIX + agentId;
export const agentIdFrom = (name: string) => (name.startsWith(PORT_PREFIX) && name.length > PORT_PREFIX.length ? name.slice(PORT_PREFIX.length) : null);
const METHODS = ["refresh", "send", "resume", "answerApproval", "stop"] as const;
type Method = (typeof METHODS)[number];

export type AgentInfo = PublicAgent;

export type ToWorker =
  | { type: "call"; id: number; method: Method; args: unknown[] }
  | { type: "about"; id: number }
  | { type: "visibility"; visible: boolean }
  | { type: "ping" };

export type ToContent =
  | { type: "result"; id: number; ok: true; value?: unknown }
  | { type: "result"; id: number; ok: false; error: string }
  | { type: "state"; state: ViewState }
  | { type: "agent"; agent: AgentInfo };

export const EMPTY_STATE: ViewState = {
  messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, activity: null,
  approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null,
};

const PING_MS = 20_000;

export type RemoteConversation = Conversation & {
  setVisible(visible: boolean): void;
  onAgent(fn: (a: AgentInfo) => void): void;
  /** the agent's model, cron jobs and skills, fetched by the worker (which holds the key) */
  about(): Promise<AgentAbout>;
  close(): void;
};

/**
 * Content-script side: same interface as a local Conversation, backed by the worker.
 * MV3 workers die when idle, which drops the port: reconnect at once while the panel is
 * visible or a reply is in progress, otherwise lazily on the next call.
 */
export function createRemoteConversation(connect: () => PortLike): RemoteConversation {
  let state: ViewState = EMPTY_STATE;
  let nextId = 1;
  let port: PortLike | null = null;
  let visible = false;
  let closed = false;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  const subs = new Set<(s: ViewState) => void>();
  const agentSubs = new Set<(a: AgentInfo) => void>();
  let agent: AgentInfo | null = null;
  let pinger: ReturnType<typeof setInterval> | null = null;

  const syncPing = () => {
    // Chrome stops an idle worker after ~30 s; each restart re-initializes the conversation.
    const want = (state.typing || visible) && port;
    if (want && !pinger) pinger = setInterval(() => { try { port?.postMessage({ type: "ping" } satisfies ToWorker); } catch { die(); } }, PING_MS);
    if (!want && pinger) { clearInterval(pinger); pinger = null; }
  };

  const onMessage = (m: ToContent) => {
    if (m.type === "state") {
      state = m.state;
      syncPing();
      subs.forEach((f) => f(state));
    } else if (m.type === "agent") {
      agent = m.agent;
      agentSubs.forEach((f) => f(m.agent));
    } else if (m.type === "result") {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.ok) p.resolve(m.value);
      else p.reject(new Error(m.error));
    }
  };

  const RELOAD = "A extensão foi atualizada. Recarregue a página do WhatsApp.";
  let dead = false; // this copy belongs to an extension version that no longer exists
  function die() {
    dead = true;
    closed = true;
    if (pinger) { clearInterval(pinger); pinger = null; }
    state = { ...state, typing: false, error: RELOAD };
    subs.forEach((f) => f(state));
  }

  function open(): PortLike | null {
    if (port) return port;
    if (dead) return null;
    let p: PortLike;
    try {
      p = connect();
    } catch {
      die();
      return null;
    }
    port = p;
    p.onMessage.addListener(onMessage);
    queueMicrotask(syncPing);
    p.onDisconnect.addListener(() => {
      if (port !== p) return;
      port = null;
      for (const x of pending.values()) x.reject(new Error("Conexão com a extensão caiu. Tente de novo."));
      pending.clear();
      syncPing();
      if (!closed && (visible || state.typing)) queueMicrotask(() => { if (!port && !closed) open(); });
    });
    if (visible) p.postMessage({ type: "visibility", visible: true } satisfies ToWorker);
    return p;
  }

  const request = (make: (id: number) => ToWorker) =>
    new Promise<any>((resolve, reject) => {
      const p = open();
      if (!p) return reject(new Error(RELOAD));
      const id = nextId++;
      pending.set(id, { resolve, reject });
      try {
        p.postMessage(make(id));
      } catch {
        pending.delete(id);
        die();
        reject(new Error(RELOAD));
      }
    });

  const call = (method: Method, args: unknown[]) => request((id) => ({ type: "call", id, method, args }));

  open();

  return {
    state: () => state,
    subscribe: (f) => { subs.add(f); return () => subs.delete(f); },
    refresh: () => call("refresh", []),
    send: (text, images) => call("send", [text, images]),
    resume: () => call("resume", []),
    answerApproval: (choice) => call("answerApproval", [choice]),
    stop: () => call("stop", []),
    setVisible: (v) => {
      visible = v;
      if (v && !port) open(); // open() announces visibility itself
      else try { port?.postMessage({ type: "visibility", visible: v } satisfies ToWorker); } catch { die(); }
      syncPing();
    },
    onAgent: (f) => { agentSubs.add(f); if (agent) f(agent); },
    about: () => request((id) => ({ type: "about", id })),
    close: () => { closed = true; port?.disconnect(); port = null; },
  };
}

/** Worker side: runs calls on the real Conversation and streams its state to the content script. */
export function exposeConversation(port: PortLike, conv: Conversation): () => void {
  const post = (m: ToContent) => { try { port.postMessage(m); } catch { /* port gone */ } };
  const unsubscribe = conv.subscribe((state) => post({ type: "state", state }));
  const onMessage = async (m: ToWorker) => {
    if (m?.type !== "call" || !METHODS.includes(m.method)) return;
    try {
      const value = await (conv[m.method] as (...a: unknown[]) => Promise<unknown>)(...m.args);
      post({ type: "result", id: m.id, ok: true, value });
    } catch (e) {
      post({ type: "result", id: m.id, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  };
  port.onMessage.addListener(onMessage);
  post({ type: "state", state: conv.state() });
  return () => { unsubscribe(); port.onMessage.removeListener(onMessage); };
}
