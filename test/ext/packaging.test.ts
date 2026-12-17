import { agentUrl, clientManifest, zipName, leiaMe } from "../../src/ext/packaging";

test("the agent address must be https and end in /p/<perfil>", () => {
  expect(agentUrl("https://hermes.exemplo.ts.net:10000/p/vendas/")).toEqual({
    url: "https://hermes.exemplo.ts.net:10000/p/vendas", origin: "https://hermes.exemplo.ts.net:10000", perfil: "vendas",
  });
  expect(() => agentUrl("http://h:10000/p/x")).toThrow(/https/);
  expect(() => agentUrl("https://h:10000/vendas")).toThrow(/\/p\/<perfil>/);
  expect(() => agentUrl("nada")).toThrow();
});

test("the client's manifest only reaches the client's Hermes", () => {
  const m = { name: "Hermes no WhatsApp", version: "0.6.0", host_permissions: ["https://old:10000/*"], permissions: ["storage"] };
  expect(clientManifest(m, "https://novo.ts.net:10000")).toEqual({ ...m, host_permissions: ["https://novo.ts.net:10000/*"] });
  expect(m.host_permissions).toEqual(["https://old:10000/*"]);
});

test("the zip is named after the client and the version", () => {
  expect(zipName("Padaria São João", "0.6.0")).toBe("hermes-whatsapp-padaria-sao-joao-0.6.0.zip");
});

test("the client's read-me has the address, the agent name and the steps, and never a key", () => {
  const t = leiaMe({ cliente: "Padaria", agente: "Atendente", url: "https://h.ts.net:10000/p/padaria", versao: "0.6.0" });
  expect(t).toContain("https://h.ts.net:10000/p/padaria");
  expect(t).toContain("Atendente");
  expect(t).toContain("instalar.cmd");
  expect(t).toContain("chrome://extensions");
  expect(t).toContain("Carregar sem compactação");
  expect(t).toMatch(/Tailscale/);
  expect(t).not.toMatch(/API_SERVER_KEY=|Bearer /);
});
