import { readFileSync } from "node:fs";
import { createHermesClient } from "../../src/core/hermesClient";
import { HermesError } from "../../src/core/types";

const fx = (n: string) => readFileSync(new URL(`../fixtures/${n}`, import.meta.url), "utf8");
const BASE = "https://x/p/clipador";

type Call = { url: string; init: RequestInit };
function fakeFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const impl = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const key = `${init.method ?? "GET"} ${url.replace(BASE, "")}`;
    const h = routes[key];
    if (!h) throw new Error(`unexpected ${key}`);
    return h();
  };
  return { impl: impl as unknown as typeof fetch, calls };
}
const json = (body: string | object, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("every call sends the bearer key and the profile prefix", async () => {
  const f = fakeFetch({ "GET /api/sessions?title=Canal%20WhatsApp&source=api_server&limit=200": () => json(fx("session-find.json")) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  await c.findSessionByTitle("Canal WhatsApp");
  expect(f.calls[0].url.startsWith(BASE + "/")).toBe(true);
  expect(new Headers(f.calls[0].init.headers).get("Authorization")).toBe("Bearer k");
});

test("ensureSession reuses an existing session with that title", async () => {
  const f = fakeFetch({ "GET /api/sessions?title=Canal%20WhatsApp&source=api_server&limit=200": () => json(fx("session-find.json")) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  expect(await c.ensureSession("Canal WhatsApp")).toBe("api_1797466521_8019f8b8");
  expect(f.calls.filter((x) => x.init.method === "POST")).toHaveLength(0);
});

test("ensureSession creates the session when none has that title", async () => {
  const f = fakeFetch({
    "GET /api/sessions?title=Canal%20WhatsApp&source=api_server&limit=200": () => json(fx("session-find-empty.json")),
    "GET /api/sessions?source=api_server&limit=200&offset=0": () => json({ object: "list", data: [], has_more: false }),
    "POST /api/sessions": () => json(fx("session-create.json"), 201),
  });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  expect(await c.ensureSession("Canal WhatsApp")).toBe("api_1797466521_8019f8b8");
  expect(JSON.parse(String(f.calls[2].init.body))).toEqual({ title: "Canal WhatsApp", source: "api_server" });
});

test("ensureSession finds a session the title search misses (Hermes only searches a window of recent matches)", async () => {
  const row = (id: string, title: string) => ({ id, title, source: "api_server" });
  const f = fakeFetch({
    "GET /api/sessions?title=Clipador&source=api_server&limit=200": () => json({ object: "list", data: [], has_more: false }),
    "GET /api/sessions?source=api_server&limit=200&offset=0": () => json({ object: "list", data: [row("a", "Outra")], has_more: true }),
    "GET /api/sessions?source=api_server&limit=200&offset=200": () => json({ object: "list", data: [row("api_1797468077_7f75d439", "Clipador")], has_more: false }),
  });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  expect(await c.ensureSession("Clipador")).toBe("api_1797468077_7f75d439");
  expect(f.calls.filter((x) => x.init.method === "POST")).toHaveLength(0);
});

test("getMessages keeps only visible user/assistant text, in order, and marks images", async () => {
  const f = fakeFetch({ "GET /api/sessions/S/messages": () => json(fx("session-messages.json")) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  const msgs = await c.getMessages("S");
  expect(msgs.map((m) => [m.role, m.text])).toEqual([
    ["user", "Teste de integração do canal WhatsApp: responda só 'ok'."],
    ["assistant", "ok"],
    ["user", "Qual a cor desta imagem? Responda numa palavra.\n📷 Foto"],
    ["assistant", "Vermelha"],
    ["user", "Teste de integração: use a ferramenta de terminal para rodar o comando date e me diga só a data."],
    ["assistant", "16/12/2026"],
  ]);
  expect(msgs[0].id).toBe("26989");
  expect(msgs[0].at).toBe(Math.round(1797466521.498466 * 1000));
});

test("startRun with text sends session_id and input string", async () => {
  const f = fakeFetch({ "POST /v1/runs": () => json(fx("run-accepted.json"), 202) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  expect(await c.startRun("S", "oi", [])).toBe("run_a075562259074571bfeafa3b7f7c24b4");
  expect(JSON.parse(String(f.calls[0].init.body))).toEqual({ session_id: "S", input: "oi" });
});

test("startRun with an image sends a user message with image_url parts", async () => {
  const f = fakeFetch({ "POST /v1/runs": () => json(fx("run-accepted.json"), 202) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  await c.startRun("S", "veja", ["data:image/png;base64,AAA"]);
  expect(JSON.parse(String(f.calls[0].init.body)).input).toEqual([
    { role: "user", content: [
      { type: "text", text: "veja" },
      { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } },
    ] },
  ]);
});

test("streamRun delivers events from last_seq and resolves on the terminal event", async () => {
  const f = fakeFetch({ "GET /v1/runs/R/events?last_seq=-1": () => new Response(fx("run-tool-events.sse")) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  const seen: string[] = [];
  await c.streamRun("R", -1, (e) => seen.push(e.event));
  expect(seen[0]).toBe("tool.started");
  expect(seen.at(-1)).toBe("run.completed");
});

test("approve and stopRun post to the run control endpoints", async () => {
  const f = fakeFetch({
    "POST /v1/runs/R/approval": () => json({ ok: true }),
    "POST /v1/runs/R/stop": () => json({ ok: true }),
  });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  await c.approve("R", "deny", "req_1");
  await c.stopRun("R");
  expect(JSON.parse(String(f.calls[0].init.body))).toEqual({ choice: "deny", request_id: "req_1" });
});

test("401 becomes a HermesError of kind auth", async () => {
  const f = fakeFetch({ "GET /v1/models": () => json(fx("unauth.json"), 401) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "bad" }, f.impl);
  await expect(c.listModels()).rejects.toMatchObject({ kind: "auth", status: 401 });
});

test("a rejected fetch becomes a HermesError of kind network", async () => {
  const impl = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, impl);
  const err = await c.listModels().catch((e) => e);
  expect(err).toBeInstanceOf(HermesError);
  expect(err.kind).toBe("network");
});

test("5xx becomes kind server and 404 kind not_found", async () => {
  const f = fakeFetch({
    "GET /v1/models": () => json({ error: "x" }, 502),
    "GET /v1/runs/R": () => json({ error: "x" }, 404),
  });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  await expect(c.listModels()).rejects.toMatchObject({ kind: "server", status: 502 });
  await expect(c.getRun("R")).rejects.toMatchObject({ kind: "not_found" });
});

test("403 becomes kind forbidden (origin blocked), not auth", async () => {
  const f = fakeFetch({ "GET /v1/models": () => new Response("", { status: 403 }) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl);
  await expect(c.listModels()).rejects.toMatchObject({ kind: "forbidden", status: 403 });
});

test("I2: a silent stream is aborted after the idle timeout as a network error", async () => {
  const body = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode(": open\n\n")); /* then silence */ } });
  const f = fakeFetch({ "GET /v1/runs/R/events?last_seq=-1": () => new Response(body) });
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl, { streamIdleMs: 50 });
  await expect(c.streamRun("R", -1, () => {})).rejects.toMatchObject({ kind: "network" });
});

test("I2: plain requests time out as network errors", async () => {
  const impl = ((_u: string, init: RequestInit = {}) => !init.signal ? new Promise(() => {}) : new Promise((_r, rej) => init.signal!.addEventListener("abort", () => rej(new DOMException("timeout", "TimeoutError"))))) as unknown as typeof fetch;
  const c = createHermesClient({ baseUrl: BASE, apiKey: "k" }, impl, { requestTimeoutMs: 50 });
  await expect(c.listModels()).rejects.toMatchObject({ kind: "network" });
});

test("listJobs maps the Hermes job shape (null dates stay null, disabled = paused)", async () => {
  const f = fakeFetch({ "GET /api/jobs": () => json(fx("jobs.json")) });
  const jobs = await createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl).listJobs();
  expect(jobs).toEqual([
    { id: "j2", name: "Relatório semanal", schedule: "toda segunda 09:00", nextRunAt: null, lastRunAt: null, lastStatus: null, paused: true },
    { id: "j1", name: "Cortes do dia", schedule: "todo dia 09:00", nextRunAt: Date.parse("2026-12-17T09:00:00-03:00"), lastRunAt: Date.parse("2026-12-16T09:00:02-03:00"), lastStatus: "ok", paused: false },
  ]);
});

test("listSkills reads data[] as name + description", async () => {
  const f = fakeFetch({ "GET /v1/skills": () => json(fx("skills.json")) });
  expect(await createHermesClient({ baseUrl: BASE, apiKey: "k" }, f.impl).listSkills()).toEqual([
    { name: "clip-cutter", description: "Corta vídeos" },
    { name: "scheduler", description: "Agenda postagens" },
  ]);
});
