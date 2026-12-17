import type { HermesClient } from "./hermesClient";
import { HermesError, type ChatMessage, type RunEvent } from "./types";

export type Approval = { runId: string; requestId?: string; command?: string; description?: string; choices: string[] };

export type ViewState = {
  messages: ChatMessage[];
  pending: { text: string; images: string[] } | null;
  streamingText: string;
  typing: boolean;
  toolStatus: string | null;
  /** What the agent is doing now, shown in the chat: "Pensando…", "Usando <tool>…", "Digitando…". */
  activity: string | null;
  approval: Approval | null;
  error: string | null;
  activeRunId: string | null;
  lastSeq: number;
  /** A send that never reached Hermes: the view puts it back in the composer. */
  failedSend: { text: string; images: string[] } | null;
};

export type KeyValueStore = { get(k: string): Promise<any>; set(k: string, v: any): Promise<void> };

export type Conversation = {
  state(): ViewState;
  subscribe(fn: (s: ViewState) => void): () => void;
  refresh(): Promise<void>;
  send(text: string, images: string[]): Promise<void>;
  resume(): Promise<void>;
  answerApproval(choice: string): Promise<void>;
  stop(): Promise<void>;
};

type RunClient = Pick<HermesClient, "getMessages" | "startRun" | "streamRun" | "getRun" | "approve" | "stopRun">;

const RUN_KEY = "run";
const THINKING = "Pensando…";
const WRITING = "Digitando…";
const TERMINAL = new Set(["run.completed", "run.failed", "run.cancelled", "run.interrupted"]);
const TERMINAL_STATUS = new Set(["completed", "failed", "cancelled", "interrupted", "stopped"]);

export function errorText(e: unknown): string {
  if (e instanceof HermesError) {
    if (e.kind === "auth") return "Chave da API recusada pelo Hermes.";
    if (e.kind === "forbidden") return "O Hermes bloqueou a origem deste app (403). Falta liberar a origem no Hermes.";
    if (e.kind === "network") return "Sem conexão com o Hermes. O Tailscale está ligado?";
    if (e.kind === "server") return `O Hermes respondeu com erro (${e.status}).`;
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
}

export type ConversationOptions = { retryDelayMs?: number; maxRetries?: number };

export function createConversation(client: RunClient, sessionId: string, store: KeyValueStore, opts: ConversationOptions = {}): Conversation {
  const retryDelayMs = opts.retryDelayMs ?? 2_000;
  const maxRetries = opts.maxRetries ?? 3;
  let s: ViewState = {
    messages: [], pending: null, streamingText: "", typing: false, toolStatus: null, activity: null,
    approval: null, error: null, activeRunId: null, lastSeq: -1, failedSend: null,
  };
  let busy = false; // a send or a follow is in flight (guards against double runs)
  let checking: Promise<void> | null = null; // resume() looking for a saved run
  const BUSY = "O agente ainda está respondendo. Espere terminar ou toque em ■ para parar.";
  let stickyError = false; // run/send errors survive the periodic refresh; connection errors do not
  const subs = new Set<(s: ViewState) => void>();
  const set = (patch: Partial<ViewState>) => {
    s = { ...s, ...patch };
    for (const fn of subs) fn(s);
  };

  async function refresh() {
    try {
      const messages = await client.getMessages(sessionId);
      set(stickyError ? { messages } : { messages, error: null });
    } catch (e) {
      if (!stickyError) set({ error: errorText(e) });
    }
  }

  async function finish(error: string | null) {
    await store.set(RUN_KEY, null);
    stickyError = !!error;
    await refresh();
    set({ pending: null, streamingText: "", typing: false, toolStatus: null, activity: null, approval: null, activeRunId: null, lastSeq: -1, ...(error ? { error } : {}) });
  }

  /** Stop following without forgetting the saved run (resume() picks it up later). */
  function detachRun(error: string) {
    stickyError = false;
    set({ pending: null, streamingText: "", typing: false, toolStatus: null, activity: null, approval: null, activeRunId: null, error });
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  function onEvent(runId: string, e: RunEvent): string | null {
    // Deltas are not shown (the reply appears only when complete) and are not persisted:
    // resume() replays the run from the start anyway.
    if (e.event === "message.delta") {
      if (s.activity !== WRITING) set({ activity: WRITING });
      return null;
    }
    if (e.seq >= 0) {
      s = { ...s, lastSeq: e.seq };
      void store.set(RUN_KEY, { activeRunId: runId, lastSeq: e.seq });
    }
    const d = e.data;
    switch (e.event) {
      case "tool.started": {
        const tool = String(d.tool ?? "ferramenta");
        set({ toolStatus: `usando: ${tool}`, activity: `Usando ${tool}…` });
        break;
      }
      case "tool.completed": set({ toolStatus: null, activity: THINKING }); break;
      case "reasoning.available": set({ activity: THINKING }); break;
      case "approval.request":
        set({ approval: {
          runId,
          requestId: d.request_id as string | undefined,
          command: d.command as string | undefined,
          description: d.description as string | undefined,
          choices: Array.isArray(d.choices) ? (d.choices as string[]) : ["once", "deny"],
        } });
        break;
      case "approval.responded": set({ approval: null }); break;
    }
    return TERMINAL.has(e.event) ? e.event : null;
  }

  async function follow(runId: string, fromSeq: number, attempt = 0): Promise<void> {
    set({ activeRunId: runId, typing: true, activity: fromSeq < 0 ? THINKING : s.activity ?? THINKING, lastSeq: fromSeq, streamingText: fromSeq < 0 ? "" : s.streamingText });
    let terminal: string | null = null;
    let failure: string | null = null;
    let dropped: unknown = null;
    try {
      await client.streamRun(runId, fromSeq, (e) => {
        const t = onEvent(runId, e);
        if (t) {
          terminal = t;
          if (t === "run.failed") failure = String(e.data.error ?? "O agente falhou.");
        }
      });
    } catch (e) {
      if (!(e instanceof HermesError && e.kind === "not_found")) dropped = e;
    }
    if (!terminal) {
      let st: { status: string; error?: string } | null = null;
      try {
        st = await client.getRun(runId);
      } catch (e) {
        if (!(e instanceof HermesError && e.kind === "not_found")) return detachRun(errorText(dropped ?? e));
      }
      if (st && !TERMINAL_STATUS.has(st.status)) {
        // Still running on Hermes: follow again (full replay), a few times, then let resume() take over.
        if (attempt < maxRetries) { await sleep(retryDelayMs); return follow(runId, -1, attempt + 1); }
        return detachRun("A resposta ainda está em andamento no Hermes. Ela aparece aqui quando terminar.");
      }
      if (st?.status === "failed") failure = st.error ?? "O agente falhou.";
    }
    await finish(failure);
  }

  async function send(text: string, images: string[]) {
    if (checking) await checking; // a worker restart checks for a saved run first: wait, do not drop
    if (busy || s.activeRunId) {
      // never silent: the view puts the text back in the composer
      stickyError = true;
      set({ failedSend: { text, images }, error: BUSY });
      return;
    }
    busy = true;
    try {
      stickyError = false;
      set({ pending: { text, images }, failedSend: null, typing: true, error: null, streamingText: "", toolStatus: null, activity: THINKING });
      let runId: string;
      try {
        runId = await client.startRun(sessionId, text, images);
      } catch (e) {
        stickyError = true;
        set({ pending: null, typing: false, activity: null, failedSend: { text, images }, error: errorText(e) });
        return;
      }
      await store.set(RUN_KEY, { activeRunId: runId, lastSeq: -1 });
      await follow(runId, -1);
    } finally {
      busy = false;
    }
  }

  async function resume() {
    if (busy || checking) return;
    let done!: () => void;
    checking = new Promise<void>((r) => { done = r; });
    let saved: Record<string, unknown> | null | undefined;
    try {
      saved = (await store.get(RUN_KEY)) as Record<string, unknown> | null | undefined;
    } finally {
      checking = null;
      done();
    }
    if (!saved?.activeRunId || busy) return;
    busy = true;
    try {
      // the server keeps the run's backlog while it runs: replay from the start for the full reply
      await follow(String(saved.activeRunId), -1);
    } finally {
      busy = false;
    }
  }

  async function answerApproval(choice: string) {
    const a = s.approval;
    if (!a) return;
    try {
      await client.approve(a.runId, choice, a.requestId);
      set({ approval: null });
    } catch (e) {
      set({ error: errorText(e) });
    }
  }

  async function stop() {
    if (!s.activeRunId) return;
    try {
      await client.stopRun(s.activeRunId);
    } catch (e) {
      set({ error: errorText(e) });
    }
  }

  return {
    state: () => s,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    refresh, send, resume, answerApproval, stop,
  };
}
