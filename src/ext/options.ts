import { createHermesClient } from "../core/hermesClient";
import { errorText } from "../core/conversation";
import { loadAgents, saveAgents, type AgentConfig } from "./config";
import { ORIGIN_RULE_ID, originRule } from "./originRule";

// Interim (multi-agent page comes next): edits the first agent only.
const FIELDS = ["baseUrl", "apiKey", "agentName", "avatarUrl", "sessionTitle"] as const;
type Form = Record<(typeof FIELDS)[number], string>;
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const status = (text: string, ok: boolean) => { const s = $("status"); s.textContent = text; s.className = ok ? "ok" : "err"; };

function read(): Form {
  const v = Object.fromEntries(FIELDS.map((f) => [f, $(f).value.trim()])) as Form;
  v.baseUrl = v.baseUrl.replace(/\/+$/, "");
  return v;
}

async function init() {
  const agents = await loadAgents();
  const a = agents[0];
  const form: Form = { baseUrl: a.baseUrl, apiKey: a.apiKey, agentName: a.name, avatarUrl: a.avatarUrl ?? "", sessionTitle: a.sessionTitle };
  for (const f of FIELDS) $(f).value = form[f];
  $("save").onclick = async () => {
    const v = read();
    const next: AgentConfig = { ...a, baseUrl: v.baseUrl, apiKey: v.apiKey, name: v.agentName, avatarUrl: v.avatarUrl, sessionTitle: v.sessionTitle };
    await saveAgents([next, ...agents.slice(1)]);
    status("Salvo. Recarregue a aba do WhatsApp Web.", true);
  };
  $("test").onclick = async () => {
    status("Testando…", true);
    const cfg = read();
    try {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [ORIGIN_RULE_ID], addRules: [originRule(chrome.runtime.id, [cfg.baseUrl])] });
      const models = await createHermesClient({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey }).listModels();
      status(`Conectado. Modelo: ${models.join(", ") || "—"}`, true);
    } catch (e) {
      status(errorText(e), false);
    }
  };
}
void init();
