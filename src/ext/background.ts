import { createConversation } from "../core/conversation";
import { createHermesClient } from "../core/hermesClient";
import { PORT_NAME } from "./bridge";
import { loadConfig } from "./config";
import { handleConnection } from "./worker";

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PORT_NAME) return;
  handleConnection(port, {
    getConfig: loadConfig,
    store: {
      get: async (k) => (await chrome.storage.local.get(k))[k],
      set: async (k, v) => { await chrome.storage.local.set({ [k]: v }); },
    },
    createClient: (cfg) => createHermesClient(cfg, (input, init) => fetch(input, init)),
    createConversation,
    every: (ms, fn) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
  });
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== "install") return;
  const cfg = await loadConfig();
  if (!cfg.apiKey) await chrome.runtime.openOptionsPage();
});
