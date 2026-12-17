import { beforeEach, expect, test } from "vitest";
import { loadAgents, newAgentId, PALETTE, saveAgents, textOn, toPublic, validateAgent, type AgentConfig } from "../../src/ext/config";

let data: Record<string, unknown>;
beforeEach(() => {
  data = {};
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: async (k: string) => (k in data ? { [k]: structuredClone(data[k]) } : {}),
        set: async (o: Record<string, unknown>) => { Object.assign(data, structuredClone(o)); },
      },
    },
  };
});

const OLD = { baseUrl: "https://h:10000/p/clipador", apiKey: "k", agentName: "Clipador", avatarUrl: "", sessionTitle: "Canal WhatsApp" };
const agent = (o: Partial<AgentConfig> = {}): AgentConfig => ({ id: "agente-1", name: "Clipador", baseUrl: "https://h:10000/p/clipador", apiKey: "k", sessionTitle: "Canal WhatsApp", ...o });

test("migrates the old single config into agente-1 and keeps the old key in storage", async () => {
  data.config = OLD;
  const list = await loadAgents();
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ id: "agente-1", name: "Clipador", baseUrl: OLD.baseUrl, apiKey: "k", sessionTitle: "Canal WhatsApp" });
  expect(data.agents).toEqual(list);
  expect(data.config).toEqual(OLD);
});

test("no config at all gives one default agent without key", async () => {
  const [a, ...rest] = await loadAgents();
  expect(rest).toHaveLength(0);
  expect(a).toMatchObject({ id: "agente-1", name: "Clipador", apiKey: "" });
});

test("saved agents win over the old config", async () => {
  data.config = OLD;
  await saveAgents([agent({ id: "agente-2", name: "Outro" })]);
  expect((await loadAgents()).map((a) => a.name)).toEqual(["Outro"]);
});

test("newAgentId skips taken ids", () => {
  expect(newAgentId([agent({ id: "agente-1" }), agent({ id: "agente-3" })])).toBe("agente-2");
  expect(newAgentId([])).toBe("agente-1");
});

test("validateAgent explains what is missing", () => {
  expect(validateAgent(agent({ name: " " }))).toBe("Dê um nome ao agente.");
  expect(validateAgent(agent({ baseUrl: "http://h/p/x" }))).toBe("Endereço inválido: use https://…/p/<perfil>.");
  expect(validateAgent(agent({ baseUrl: "https://h:10000/" }))).toBe("Endereço inválido: use https://…/p/<perfil>.");
  expect(validateAgent(agent({ apiKey: "" }))).toBe("Cole a chave da API do agente.");
  expect(validateAgent(agent())).toBeNull();
});

test("textOn keeps bubble text readable on any color", () => {
  expect(textOn("#ffffff")).toBe("#111b21");
  expect(textOn("#000000")).toBe("#ffffff");
  expect(textOn("#1f6feb")).toBe("#ffffff");
  expect(textOn("#f5e6a8")).toBe("#111b21");
});

test("the palette has 8 distinct hex colors", () => {
  expect(PALETTE).toHaveLength(8);
  expect(new Set(PALETTE).size).toBe(8);
  PALETTE.forEach((c) => expect(c).toMatch(/^#[0-9a-f]{6}$/));
});

test("toPublic drops the key, the address and the session title", () => {
  const p = toPublic(agent({ color: "#123456", description: "d" })) as Record<string, unknown>;
  expect(p).toEqual({ id: "agente-1", name: "Clipador", color: "#123456", description: "d" });
});
