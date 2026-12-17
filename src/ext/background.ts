import { createConversation } from "../core/conversation";
import { createHermesClient } from "../core/hermesClient";
import { PORT_NAME } from "./bridge";
import { loadConfig } from "./config";
import { handleConnection } from "./worker";
import { ORIGIN_RULE_ID, originRule } from "./originRule";

/** Make sure the Origin-stripping rule matches the configured API host before any request. */
async function ensureOriginRule(baseUrl: string) {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [ORIGIN_RULE_ID],
    addRules: [originRule(chrome.runtime.id, baseUrl)],
  });
}
const ruleReady = loadConfig().then((c) => ensureOriginRule(c.baseUrl)).catch((e) => console.warn("[hermes-wa] regra de Origin", e));
chrome.storage.onChanged.addListener((ch) => {
  const url = (ch.config?.newValue as { baseUrl?: string } | undefined)?.baseUrl;
  if (url) void ensureOriginRule(url);
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PORT_NAME) return;
  handleConnection(port, {
    getConfig: loadConfig,
    store: {
      get: async (k) => (await chrome.storage.local.get(k))[k],
      set: async (k, v) => { await chrome.storage.local.set({ [k]: v }); },
    },
    createClient: (cfg) => createHermesClient(cfg, async (input, init) => { await ruleReady; return fetch(input, init); }),
    createConversation,
    every: (ms, fn) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
  });
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== "install") return;
  const cfg = await loadConfig();
  if (!cfg.apiKey) await chrome.runtime.openOptionsPage();
});
