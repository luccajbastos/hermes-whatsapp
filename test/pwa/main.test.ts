// @vitest-environment jsdom
import { startPwa } from "../../src/pwa/app";

const ORIGIN = "https://hermes.tail9f4409.ts.net:10000";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

function fakeFetch(opts: { badKey?: string } = {}) {
  const urls: string[] = [];
  const impl = (async (url: string, init: RequestInit = {}) => {
    urls.push(`${init.method ?? "GET"} ${url}`);
    const auth = new Headers(init.headers).get("Authorization");
    if (opts.badKey && auth === `Bearer ${opts.badKey}`) return json({ error: { message: "Invalid gateway API key" } }, 401);
    if (url.endsWith("/v1/models")) return json({ data: [{ id: "hermes-agent" }] });
    if (url.includes("/api/sessions?title=")) return json({ data: [{ id: "S", title: "Canal WhatsApp" }] });
    if (url.endsWith("/api/sessions/S/messages")) return json({ data: [{ id: 1, role: "assistant", content: "olá", timestamp: 1 }] });
    throw new Error("unexpected " + url);
  }) as unknown as typeof fetch;
  return { impl, urls };
}

beforeEach(() => { document.body.innerHTML = '<div id="app"></div>'; localStorage.clear(); });

test("without a saved key it asks for the key", async () => {
  startPwa(document, { fetch: fakeFetch().impl, origin: ORIGIN, storage: localStorage });
  await flush();
  expect(document.body.textContent).toContain("Cole a chave do Hermes");
});

test("a rejected key shows 'Chave recusada' and is not saved", async () => {
  startPwa(document, { fetch: fakeFetch({ badKey: "ruim" }).impl, origin: ORIGIN, storage: localStorage });
  await flush();
  (document.querySelector("input.hwa-key") as HTMLInputElement).value = "ruim";
  (document.querySelector("button.hwa-login") as HTMLButtonElement).click();
  await flush();
  expect(document.body.textContent).toContain("Chave recusada");
  expect(localStorage.getItem("hwa.apiKey")).toBeNull();
});

test("a valid key is saved, opens the shared session and shows its history", async () => {
  const f = fakeFetch();
  startPwa(document, { fetch: f.impl, origin: ORIGIN, storage: localStorage });
  await flush();
  (document.querySelector("input.hwa-key") as HTMLInputElement).value = "boa";
  (document.querySelector("button.hwa-login") as HTMLButtonElement).click();
  await flush();
  expect(localStorage.getItem("hwa.apiKey")).toBe("boa");
  expect(f.urls).toContain(`GET ${ORIGIN}/p/clipador/api/sessions?title=Canal%20WhatsApp&source=api_server&limit=200`);
  const root = document.querySelector("#app")!.shadowRoot ?? document;
  expect(root.querySelector(".hwa-msg .hwa-text")!.textContent).toBe("olá");
});

test("coming back to the page reloads the history", async () => {
  localStorage.setItem("hwa.apiKey", "boa");
  const f = fakeFetch();
  startPwa(document, { fetch: f.impl, origin: ORIGIN, storage: localStorage });
  await flush();
  const before = f.urls.filter((u) => u.endsWith("/messages")).length;
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  document.dispatchEvent(new Event("visibilitychange"));
  await flush();
  expect(f.urls.filter((u) => u.endsWith("/messages")).length).toBe(before + 1);
});

test("Sair forgets the key and returns to the key screen", async () => {
  localStorage.setItem("hwa.apiKey", "boa");
  startPwa(document, { fetch: fakeFetch().impl, origin: ORIGIN, storage: localStorage });
  await flush();
  (document.querySelector("button.hwa-logout") as HTMLButtonElement).click();
  await flush();
  expect(localStorage.getItem("hwa.apiKey")).toBeNull();
  expect(document.body.textContent).toContain("Cole a chave do Hermes");
});

test("I8: a network failure at startup keeps the key and offers 'Tentar de novo'", async () => {
  localStorage.setItem("hwa.apiKey", "boa");
  let down = true;
  const f = fakeFetch();
  const impl = (async (u: string, i?: RequestInit) => { if (down) throw new TypeError("Failed to fetch"); return f.impl(u, i); }) as unknown as typeof fetch;
  startPwa(document, { fetch: impl, origin: ORIGIN, storage: localStorage });
  await flush();
  expect(localStorage.getItem("hwa.apiKey")).toBe("boa");
  expect(document.body.textContent).toContain("Sem conexão");
  expect(document.querySelector("input.hwa-key")).toBeNull();
  down = false;
  (document.querySelector("button.hwa-retry") as HTMLButtonElement).click();
  await flush();
  expect(document.querySelector(".hwa-msg .hwa-text")!.textContent).toBe("olá");
});
