import { createHermesClient } from "../core/hermesClient";
import { errorText } from "../core/conversation";
import { loadConfig, type ExtConfig } from "./config";
import { ORIGIN_RULE_ID, originRule } from "./originRule";

const FIELDS = ["baseUrl", "apiKey", "agentName", "avatarUrl", "sessionTitle"] as const;
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const status = (text: string, ok: boolean) => { const s = $("status"); s.textContent = text; s.className = ok ? "ok" : "err"; };

function read(): ExtConfig {
  const v = Object.fromEntries(FIELDS.map((f) => [f, $(f).value.trim()])) as ExtConfig;
  v.baseUrl = v.baseUrl.replace(/\/+$/, "");
  return v;
}

async function init() {
  const cfg = await loadConfig();
  for (const f of FIELDS) $(f).value = cfg[f] ?? "";
  $("save").onclick = async () => {
    await chrome.storage.local.set({ config: read() });
    status("Salvo. Recarregue a aba do WhatsApp Web.", true);
  };
  $("test").onclick = async () => {
    status("Testando…", true);
    const cfg = read();
    try {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [ORIGIN_RULE_ID], addRules: [originRule(chrome.runtime.id, cfg.baseUrl)] });
      const models = await createHermesClient({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey }).listModels();
      status(`Conectado. Modelo: ${models.join(", ") || "—"}`, true);
    } catch (e) {
      status(errorText(e), false);
    }
  };
}
void init();
