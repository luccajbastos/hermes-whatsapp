import { createConversation } from "../core/conversation";
import { createHermesClient } from "../core/hermesClient";
import { agentIdFrom } from "./bridge";
import { loadAgents, toPublic, type AgentConfig } from "./config";
import { handleConnection } from "./worker";
import { ORIGIN_RULE_ID, originRule } from "./originRule";

/** Make sure the Origin-stripping rule covers every agent's API host before any request. */
async function ensureOriginRule(agents: AgentConfig[]) {
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [ORIGIN_RULE_ID],
    addRules: [originRule(chrome.runtime.id, agents.map((a) => a.baseUrl))],
  });
}
const ruleReady = loadAgents().then(ensureOriginRule).catch((e) => console.warn("[hermes-wa] regra de Origin", e));
chrome.storage.onChanged.addListener((ch) => {
  const list = ch.agents?.newValue;
  if (Array.isArray(list)) void ensureOriginRule(list as AgentConfig[]);
});

// The WhatsApp tab asks which agents to show: names, photos and colors only, never keys.
chrome.runtime.onMessage.addListener((m, _sender, reply) => {
  if (m?.type !== "hwa:agents") return;
  loadAgents().then((list) => reply(list.map(toPublic)), () => reply([]));
  return true; // async reply
});

chrome.runtime.onConnect.addListener((port) => {
  const agentId = agentIdFrom(port.name);
  if (!agentId) return;
  handleConnection(port, {
    getAgent: async (id) => (await loadAgents()).find((a) => a.id === id),
    store: {
      get: async (k) => (await chrome.storage.local.get(k))[k],
      set: async (k, v) => { await chrome.storage.local.set({ [k]: v }); },
    },
    createClient: (cfg) => createHermesClient(cfg, async (input, init) => { await ruleReady; return fetch(input, init); }),
    createConversation,
    every: (ms, fn) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
  }, agentId);
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== "install") return;
  const [first] = await loadAgents();
  if (!first?.apiKey) await chrome.runtime.openOptionsPage();
});
