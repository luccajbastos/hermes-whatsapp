import { parseSse } from "./sse";
import { HermesError, type AgentJob, type AgentSkill, type ApiConfig, type ChatMessage, type RunEvent } from "./types";

const TERMINAL = new Set(["run.completed", "run.failed", "run.cancelled", "run.interrupted"]);
const IMAGE_MARKER = /\n*\[Image attached at: [^\]]*\](?:\n\[[a-z _-]+\])?/g;

export type RunStatus = { status: string; output?: string; error?: string };

export type HermesClient = ReturnType<typeof createHermesClient>;

export type ClientOptions = { requestTimeoutMs?: number; streamIdleMs?: number };

export function createHermesClient(cfg: ApiConfig, fetchImpl: typeof fetch = fetch, opts: ClientOptions = {}) {
  const base = cfg.baseUrl.replace(/\/+$/, "");
  const requestTimeoutMs = opts.requestTimeoutMs ?? 20_000;
  // The server sends ": keepalive" every 10 s; silence longer than this means a dead connection.
  const streamIdleMs = opts.streamIdleMs ?? 35_000;

  async function request(path: string, init: RequestInit = {}, timeout = true): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${cfg.apiKey}`);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    let res: Response;
    try {
      const signal = timeout && !init.signal ? AbortSignal.timeout(requestTimeoutMs) : init.signal;
      res = await fetchImpl(base + path, { ...init, headers, signal });
    } catch (e) {
      throw new HermesError("network", e instanceof Error ? e.message : String(e));
    }
    if (res.ok) return res;
    const status = res.status;
    const kind = status === 401 ? "auth" : status === 403 ? "forbidden" : status === 404 ? "not_found" : status >= 500 ? "server" : "bad_request";
    let message = `HTTP ${status}`;
    try {
      const body = await res.json();
      message = body?.error?.message ?? body?.error ?? message;
    } catch { /* not json */ }
    throw new HermesError(kind, String(message), status);
  }

  const getJson = async (path: string) => (await request(path)).json();
  const postJson = async (path: string, body: unknown) =>
    (await request(path, { method: "POST", body: JSON.stringify(body) })).json();

  type SessionRow = { id?: unknown; title?: string };
  const byTitle = (rows: SessionRow[] | undefined, title: string) => (rows ?? []).find((s) => s.title === title);

  // Hermes' title search only looks at a window of recent text matches: a title that also appears
  // in many other sessions (e.g. the agent's own name) falls outside it. Sessions this channel
  // creates are source=api_server, so ask for those, and if the search still misses, walk that list.
  async function findSessionByTitle(title: string): Promise<string | null> {
    const body = await getJson(`/api/sessions?title=${encodeURIComponent(title)}&source=api_server&limit=200`);
    let hit = byTitle(body.data, title);
    for (let offset = 0, page = 0; !hit && page < 25; offset += 200, page++) {
      const list = await getJson(`/api/sessions?source=api_server&limit=200&offset=${offset}`);
      hit = byTitle(list.data, title);
      if (!list.has_more) break;
    }
    return hit ? String(hit.id) : null;
  }

  async function createSession(title: string): Promise<string> {
    const body = await postJson("/api/sessions", { title, source: "api_server" });
    return String(body.session.id);
  }

  async function ensureSession(title: string): Promise<string> {
    return (await findSessionByTitle(title)) ?? (await createSession(title));
  }

  async function getMessages(sessionId: string): Promise<ChatMessage[]> {
    const body = await getJson(`/api/sessions/${encodeURIComponent(sessionId)}/messages`);
    const rows: any[] = body.data ?? [];
    return rows
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .map((m): ChatMessage => {
        const hadImage = IMAGE_MARKER.test(m.content);
        IMAGE_MARKER.lastIndex = 0;
        const text = m.content.replace(IMAGE_MARKER, "").trim();
        return {
          id: String(m.id),
          role: m.role,
          text: hadImage ? `${text}\n📷 Foto`.trim() : text,
          images: [],
          at: Math.round(Number(m.timestamp) * 1000),
        };
      })
      .sort((a, b) => a.at - b.at || Number(a.id) - Number(b.id));
  }

  async function startRun(sessionId: string, text: string, images: string[]): Promise<string> {
    const input = images.length
      ? [{ role: "user", content: [
          ...(text ? [{ type: "text", text }] : []),
          ...images.map((url) => ({ type: "image_url", image_url: { url } })),
        ] }]
      : text;
    const body = await postJson("/v1/runs", { session_id: sessionId, input });
    return String(body.run_id);
  }

  async function streamRun(runId: string, lastSeq: number, onEvent: (e: RunEvent) => void, signal?: AbortSignal): Promise<void> {
    const ctrl = new AbortController();
    const onOuterAbort = () => ctrl.abort();
    signal?.addEventListener("abort", onOuterAbort);
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    let idled = false;
    let liveReader: ReadableStreamDefaultReader<string> | null = null;
    const arm = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { idled = true; ctrl.abort(); liveReader?.cancel().catch(() => {}); }, streamIdleMs);
    };
    arm();
    let res: Response;
    try {
      res = await request(`/v1/runs/${encodeURIComponent(runId)}/events?last_seq=${lastSeq}`, { signal: ctrl.signal }, false);
    } catch (e) {
      clearTimeout(idleTimer);
      signal?.removeEventListener("abort", onOuterAbort);
      if (idled) throw new HermesError("network", "O Hermes parou de responder.");
      throw e;
    }
    if (!res.body) { clearTimeout(idleTimer); return; }
    if (!res.body) return;
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    liveReader = reader;
    let carry = "";
    try {
      for (;;) {
        let chunk: ReadableStreamReadResult<string>;
        try {
          chunk = await reader.read();
        } catch (e) {
          if (signal?.aborted) return;
          if (idled) throw new HermesError("network", "O Hermes parou de responder.");
          throw new HermesError("network", e instanceof Error ? e.message : String(e));
        }
        arm();
        if (chunk.done) {
          if (idled) throw new HermesError("network", "O Hermes parou de responder.");
          return;
        }
        const r = parseSse(chunk.value, carry);
        carry = r.carry;
        for (const ev of r.events) {
          onEvent(ev);
          if (TERMINAL.has(ev.event)) return;
        }
      }
    } finally {
      clearTimeout(idleTimer);
      signal?.removeEventListener("abort", onOuterAbort);
      reader.cancel().catch(() => {});
    }
  }

  async function getRun(runId: string): Promise<RunStatus> {
    const b = await getJson(`/v1/runs/${encodeURIComponent(runId)}`);
    return { status: String(b.status), output: b.output ?? undefined, error: b.error ?? undefined };
  }

  async function approve(runId: string, choice: string, requestId?: string): Promise<void> {
    await postJson(`/v1/runs/${encodeURIComponent(runId)}/approval`, requestId ? { choice, request_id: requestId } : { choice });
  }

  async function stopRun(runId: string): Promise<void> {
    await postJson(`/v1/runs/${encodeURIComponent(runId)}/stop`, {});
  }

  async function listModels(): Promise<string[]> {
    const b = await getJson("/v1/models");
    return (b.data ?? []).map((m: { id: string }) => m.id);
  }

  async function listJobs(): Promise<AgentJob[]> {
    const b = await getJson("/api/jobs");
    const when = (v: unknown) => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };
    return (b.jobs ?? []).map((j: any): AgentJob => ({
      id: String(j.id ?? ""),
      name: String(j.name ?? ""),
      schedule: String(j.schedule_display ?? j.schedule?.display ?? ""),
      nextRunAt: when(j.next_run_at),
      lastRunAt: when(j.last_run_at),
      lastStatus: typeof j.last_status === "string" ? j.last_status : null,
      paused: j.enabled === false || j.state === "paused",
    }));
  }

  async function listSkills(): Promise<AgentSkill[]> {
    const b = await getJson("/v1/skills");
    return (b.data ?? []).map((s: any) => ({ name: String(s.name ?? ""), description: String(s.description ?? "") }));
  }

  return { findSessionByTitle, createSession, ensureSession, getMessages, startRun, streamRun, getRun, approve, stopRun, listModels, listJobs, listSkills };
}
