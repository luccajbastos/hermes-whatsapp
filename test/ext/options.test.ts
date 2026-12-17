// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { startOptions } from "../../src/ext/optionsPage";
import { DEFAULT_AGENT, PALETTE, type AgentConfig } from "../../src/ext/config";

const HTML = readFileSync("ext/options.html", "utf8");
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };
let data: Record<string, unknown>;
let rules: unknown[];

beforeEach(() => {
  document.documentElement.innerHTML = HTML.replace(/<script[^>]*><\/script>/g, "");
  data = { agents: [{ ...DEFAULT_AGENT, apiKey: "segredo-1" }] };
  rules = [];
  (globalThis as any).chrome = {
    runtime: { id: "ext" },
    storage: { local: {
      get: async (k: string) => (k in data ? { [k]: structuredClone(data[k]) } : {}),
      set: async (o: Record<string, unknown>) => { Object.assign(data, structuredClone(o)); },
    } },
    declarativeNetRequest: { updateDynamicRules: async (r: unknown) => { rules.push(r); } },
  };
});

const $ = <T extends HTMLElement = HTMLInputElement>(s: string) => document.querySelector(s) as T;
const items = () => [...document.querySelectorAll<HTMLElement>("#agents .hwa-agent-item")];
const type = (sel: string, v: string) => { const i = $(sel); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); };
const saved = () => data.agents as AgentConfig[];

test("lists the agents and fills the form with the first one", async () => {
  await startOptions(document);
  expect(items().map((i) => i.textContent)).toEqual([expect.stringContaining("Clipador")]);
  expect($("#name").value).toBe("Clipador");
  expect($("#baseUrl").value).toBe(DEFAULT_AGENT.baseUrl);
});

test("the key field is a password input and the key never shows in the list", async () => {
  await startOptions(document);
  expect($("#apiKey").type).toBe("password");
  expect($("#agents").textContent).not.toContain("segredo-1");
});

test("Adicionar agente creates agente-2, selects it and empties the form", async () => {
  await startOptions(document);
  $<HTMLButtonElement>("#add").click();
  expect(items()).toHaveLength(2);
  expect(items()[1].classList.contains("selected")).toBe(true);
  expect($("#name").value).toBe("");
  expect($("#apiKey").value).toBe("");
});

test("Salvar with an invalid agent shows why, selects it and saves nothing", async () => {
  await startOptions(document);
  $<HTMLButtonElement>("#add").click();
  type("#name", "Bravo");
  $<HTMLButtonElement>("#save").click();
  await flush();
  expect($("#status").textContent).toBe("Bravo: Endereço inválido: use https://…/p/<perfil>.");
  expect(saved()).toHaveLength(1);
});

test("Salvar writes every agent (edits included) and says to reload WhatsApp", async () => {
  await startOptions(document);
  type("#description", "Corta vídeos");
  $<HTMLButtonElement>("#add").click();
  type("#name", "Bravo");
  type("#baseUrl", "https://h.ts.net:10000/p/bravo/");
  type("#apiKey", "k2");
  $<HTMLButtonElement>("#save").click();
  await flush();
  expect(saved().map((a) => [a.id, a.name, a.baseUrl, a.apiKey])).toEqual([
    ["agente-1", "Clipador", DEFAULT_AGENT.baseUrl, "segredo-1"],
    ["agente-2", "Bravo", "https://h.ts.net:10000/p/bravo", "k2"],
  ]);
  expect(saved()[0].description).toBe("Corta vídeos");
  expect(saved()[1].sessionTitle).toBe("Canal WhatsApp");
  expect($("#status").textContent).toBe("Salvo. Recarregue a aba do WhatsApp Web.");
});

test("Remover asks first (Remover de vez?) and only removes on confirm; the last agent cannot be removed", async () => {
  await startOptions(document);
  expect($<HTMLButtonElement>("#remove").disabled).toBe(true);
  $<HTMLButtonElement>("#add").click();
  type("#name", "Bravo");
  $<HTMLButtonElement>("#remove").click();
  expect($("#confirm").hidden).toBe(false);
  expect($("#confirm").textContent).toContain("Remover de vez?");
  expect(items()).toHaveLength(2);
  $<HTMLButtonElement>("#cancelRemove").click();
  expect($("#confirm").hidden).toBe(true);
  $<HTMLButtonElement>("#remove").click();
  $<HTMLButtonElement>("#confirmRemove").click();
  expect(items()).toHaveLength(1);
  expect($("#name").value).toBe("Clipador");
});

test("picking a swatch sets the color and the preview; Padrão do WhatsApp clears it", async () => {
  await startOptions(document);
  const sw = $<HTMLButtonElement>(`.swatch[data-color="${PALETTE[0]}"]`);
  sw.click();
  expect(sw.classList.contains("selected")).toBe(true);
  const bubble = $<HTMLElement>("#preview");
  expect(bubble.style.background).toContain("rgb(43, 82, 120)");
  expect(bubble.style.color).toBe("rgb(255, 255, 255)");
  type("#customColor", "#f5e6a8");
  expect(bubble.style.color).toBe("rgb(17, 27, 33)");
  $<HTMLButtonElement>('.swatch[data-color=""]').click();
  $<HTMLButtonElement>("#save").click();
  await flush();
  expect(saved()[0].color).toBeUndefined();
});

test("Testar conexão reports the model, or the error text", async () => {
  await startOptions(document);
  (globalThis as any).fetch = async () => new Response(JSON.stringify({ data: [{ id: "hermes-4" }] }), { status: 200 });
  $<HTMLButtonElement>("#test").click();
  await flush();
  expect($("#status").textContent).toBe("Conectado. Modelo: hermes-4");
  expect(rules.length).toBeGreaterThan(0);
  (globalThis as any).fetch = async () => new Response(JSON.stringify({ error: { message: "bad" } }), { status: 401 });
  $<HTMLButtonElement>("#test").click();
  await flush();
  expect($("#status").className).toBe("err");
});
