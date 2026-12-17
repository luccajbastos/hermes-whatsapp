import type { HermesClient } from "./hermesClient";
import { HermesError, type ChatMessage, type RunEvent } from "./types";

export type Approval = { runId: string; requestId?: string; command?: string; description?: string; choices: string[] };

export type ViewState = {
  messages: ChatMessage[];
  pending: { text: string; images: string[] } | null;
  streamingText: string;
  typing: boolean;
  toolStatus: string | null;
  approval: Approval | null;
  error: string | null;
  activeRunId: string | null;
  lastSeq: number;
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

export function createConversation(client: RunClient, sessionId: string, store: KeyValueStore): Conversation {
  let s: ViewState = {
    messages: [], pending: null, streamingText: "", typing: false, toolStatus: null,
    approval: null, error: null, activeRunId: null, lastSeq: -1,
  };
  const subs = new Set<(s: ViewState) => void>();
  const set = (patch: Partial<ViewState>) => {
    s = { ...s, ...patch };
    for (const fn of subs) fn(s);
  };

  async function refresh() {
    try {
      const messages = await client.getMessages(sessionId);
      set({ messages, error: null });
    } catch (e) {
      set({ error: errorText(e) });
    }
  }

  async function finish(error: string | null) {
    await store.set(RUN_KEY, null);
    await refresh();
    set({ pending: null, streamingText: "", typing: false, toolStatus: null, approval: null, activeRunId: null, lastSeq: -1, error });
  }

  function onEvent(runId: string, e: RunEvent): string | null {
    if (e.seq >= 0) {
      set({ lastSeq: e.seq });
      void store.set(RUN_KEY, { activeRunId: runId, lastSeq: e.seq });
    }
    const d = e.data;
    switch (e.event) {
      case "message.delta": set({ streamingText: s.streamingText + String(d.delta ?? "") }); break;
      case "tool.started": set({ toolStatus: `usando: ${String(d.tool ?? "ferramenta")}` }); break;
      case "tool.completed": set({ toolStatus: null }); break;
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

  async function follow(runId: string, fromSeq: number) {
    set({ activeRunId: runId, typing: true, lastSeq: fromSeq });
    let terminal: string | null = null;
    let failure: string | null = null;
    try {
      await client.streamRun(runId, fromSeq, (e) => {
        const t = onEvent(runId, e);
        if (t) {
          terminal = t;
          if (t === "run.failed") failure = String(e.data.error ?? "O agente falhou.");
        }
      });
    } catch (e) {
      if (e instanceof HermesError && e.kind === "not_found") {
        // Run is gone from the live stream table: fall through to the status check.
      } else {
        set({ typing: false, toolStatus: null, error: errorText(e) });
        return; // keep the saved run so resume() can pick it up
      }
    }
    if (!terminal) {
      try {
        const st = await client.getRun(runId);
        if (!TERMINAL_STATUS.has(st.status)) {
          set({ typing: false, error: "A resposta ainda está em andamento no Hermes. Reabra a conversa para acompanhar." });
          return;
        }
        if (st.status === "failed") failure = st.error ?? "O agente falhou.";
      } catch (e) {
        if (!(e instanceof HermesError && e.kind === "not_found")) {
          set({ typing: false, error: errorText(e) });
          return;
        }
      }
    }
    await finish(failure);
  }

  async function send(text: string, images: string[]) {
    if (s.activeRunId) return;
    set({ pending: { text, images }, typing: true, error: null, streamingText: "", toolStatus: null });
    let runId: string;
    try {
      runId = await client.startRun(sessionId, text, images);
    } catch (e) {
      set({ typing: false, error: errorText(e) });
      return;
    }
    await store.set(RUN_KEY, { activeRunId: runId, lastSeq: -1 });
    await follow(runId, -1);
  }

  async function resume() {
    const saved = await store.get(RUN_KEY);
    if (!saved?.activeRunId || s.activeRunId) return;
    await follow(String(saved.activeRunId), Number(saved.lastSeq ?? -1));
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
