import { createConversation as createConv, errorText, type Conversation, type KeyValueStore } from "../core/conversation";
import type { HermesClient } from "../core/hermesClient";
import type { ApiConfig } from "../core/types";
import { EMPTY_STATE, exposeConversation, type PortLike, type ToContent, type ToWorker } from "./bridge";
import { toPublic, type AgentConfig } from "./config";
import type { AgentAbout } from "../core/types";

export const REFRESH_MS = 30_000;
const NO_KEY = "Configure a chave do Hermes nas opções da extensão.";
const REMOVED = "Agente removido das opções. Recarregue a aba.";

export type WorkerDeps = {
  getAgent(id: string): Promise<AgentConfig | undefined>;
  store: KeyValueStore;
  createClient(cfg: ApiConfig): HermesClient;
  createConversation: typeof createConv;
  every(ms: number, fn: () => void): () => void;
};

/** One WhatsApp tab talking to one agent: owns its Conversation; the API key never leaves this side. */
export function handleConnection(port: PortLike, deps: WorkerDeps, agentId: string): void {
  let conv: Conversation | null = null;
  let client: HermesClient | null = null;
  let initializing: Promise<void> | null = null;
  let stopTimer: (() => void) | null = null;
  let unexpose: (() => void) | null = null;
  let closed = false;
  const post = (m: ToContent) => { if (!closed) try { port.postMessage(m); } catch { /* gone */ } };
  const postError = (error: string) => post({ type: "state", state: { ...EMPTY_STATE, error } });

  async function init() {
    const cfg = await deps.getAgent(agentId);
    if (!cfg) { postError(REMOVED); return; }
    post({ type: "agent", agent: toPublic(cfg) });
    if (!cfg.apiKey) { postError(NO_KEY); return; }
    client = deps.createClient({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey });
    let sessionId: string;
    try {
      sessionId = await client.ensureSession(cfg.sessionTitle);
    } catch (e) {
      postError(errorText(e));
      return;
    }
    if (closed) return;
    const prefix = `run:${sessionId}:`;
    const store: KeyValueStore = { get: (k) => deps.store.get(prefix + k), set: (k, v) => deps.store.set(prefix + k, v) };
    conv = deps.createConversation(client, sessionId, store);
    unexpose = exposeConversation(port, conv);
    await conv.refresh();
    void conv.resume();
  }
  const ensureInit = () => {
    if (conv) return Promise.resolve();
    initializing ??= init().finally(() => { initializing = null; });
    return initializing;
  };

  async function about(): Promise<AgentAbout> {
    if (!client) await ensureInit();
    if (!client) throw new Error("Hermes indisponível.");
    const [models, jobs, skills] = await Promise.all([client.listModels(), client.listJobs(), client.listSkills()]);
    const order = (n: number | null) => n ?? Number.POSITIVE_INFINITY;
    jobs.sort((a, b) => Number(a.paused) - Number(b.paused) || order(a.nextRunAt) - order(b.nextRunAt));
    return { model: models[0] ?? null, jobs, skills };
  }

  port.onMessage.addListener(async (m: ToWorker) => {
    if (m?.type === "about") {
      about().then(
        (value) => post({ type: "result", id: m.id, ok: true, value }),
        (e: unknown) => post({ type: "result", id: m.id, ok: false, error: errorText(e) }),
      );
    } else if (m?.type === "visibility") {
      stopTimer?.();
      stopTimer = null;
      if (m.visible) {
        await ensureInit();
        if (conv) { void conv.refresh(); void conv.resume(); stopTimer = deps.every(REFRESH_MS, () => void conv?.refresh()); }
      }
    } else if (m?.type === "call" && !conv) {
      await ensureInit();
      if (!conv) post({ type: "result", id: m.id, ok: false, error: "Hermes indisponível." });
      // conv was created after this message arrived, so exposeConversation missed it: run it here
      else (conv[m.method] as (...a: unknown[]) => Promise<unknown>)(...m.args).then(
        (value: unknown) => post({ type: "result", id: m.id, ok: true, value }),
        (e: unknown) => post({ type: "result", id: m.id, ok: false, error: errorText(e) }),
      );
    }
  });
  port.onDisconnect.addListener(() => { closed = true; stopTimer?.(); unexpose?.(); });
  void ensureInit();
}
