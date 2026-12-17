import { createConversation, errorText, type KeyValueStore } from "../core/conversation";
import { createHermesClient } from "../core/hermesClient";
import { HermesError } from "../core/types";
import { mountChatView } from "../ui/chatView";

export const KEY_ITEM = "hwa.apiKey";
const PROFILE_PATH = "/p/clipador";
const SESSION_TITLE = "Canal WhatsApp";
const AGENT_NAME = "Clipador";
const REFRESH_MS = 30_000;

export type PwaDeps = { fetch: typeof fetch; origin: string; storage: Storage };

const LOGIN_CSS = `
.hwa-login-box { max-width: 360px; margin: 18vh auto 0; padding: 24px; font: 15px "Segoe UI", Roboto, Arial, sans-serif; color: #111b21; text-align: center; }
.hwa-login-box h1 { font-size: 20px; font-weight: 500; }
.hwa-login-box input { width: 100%; box-sizing: border-box; padding: 12px; border: 1px solid #d1d7db; border-radius: 8px; font: inherit; margin: 16px 0 12px; }
.hwa-login-box button { width: 100%; margin-top: 12px; padding: 12px; border: 0; border-radius: 22px; background: #00a884; color: #fff; font: inherit; }
.hwa-login-msg { color: #c0392b; min-height: 20px; margin-top: 10px; }
.hwa-logout { background: none; border: 0; color: inherit; opacity: .7; font: 13px inherit; cursor: pointer; padding: 8px; }
@media (prefers-color-scheme: dark) { .hwa-login-box { color: #e9edef; } .hwa-login-box input { background: #2a3942; color: #e9edef; border-color: #2a3942; } body { background: #111b21; } }
`;

export function startPwa(doc: Document, deps: PwaDeps) {
  const host = doc.getElementById("app")!;
  const style = doc.createElement("style");
  style.textContent = LOGIN_CSS;
  doc.head.append(style);
  const baseUrl = deps.origin + PROFILE_PATH;
  let cleanup: (() => void) | null = null;

  const theme = () => (doc.defaultView?.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  function showLogin(message = "") {
    cleanup?.();
    cleanup = null;
    host.replaceChildren();
    const box = doc.createElement("div");
    box.className = "hwa-login-box";
    box.innerHTML = `<h1>Cole a chave do Hermes</h1><input class="hwa-key" type="password" autocomplete="off" placeholder="API_SERVER_KEY do agente"><button class="hwa-login">Entrar</button><div class="hwa-login-msg"></div>`;
    box.querySelector(".hwa-login-msg")!.textContent = message;
    const input = box.querySelector<HTMLInputElement>(".hwa-key")!;
    const btn = box.querySelector<HTMLButtonElement>(".hwa-login")!;
    btn.onclick = async () => {
      const key = input.value.trim();
      if (!key) return;
      btn.disabled = true;
      try {
        await createHermesClient({ baseUrl, apiKey: key }, deps.fetch).listModels();
        deps.storage.setItem(KEY_ITEM, key);
        await showChat(key);
      } catch (e) {
        box.querySelector(".hwa-login-msg")!.textContent =
          e instanceof HermesError && e.kind === "auth" ? "Chave recusada pelo Hermes." : errorText(e);
        btn.disabled = false;
      }
    };
    input.onkeydown = (e) => { if (e.key === "Enter") btn.click(); };
    host.append(box);
  }

  function showRetry(apiKey: string, message: string) {
    host.replaceChildren();
    const box = doc.createElement("div");
    box.className = "hwa-login-box";
    box.innerHTML = `<h1>Não deu para abrir a conversa</h1><div class="hwa-login-msg"></div><button class="hwa-retry">Tentar de novo</button>`;
    box.querySelector(".hwa-login-msg")!.textContent = message;
    box.querySelector<HTMLButtonElement>(".hwa-retry")!.onclick = () => void showChat(apiKey);
    host.append(box);
  }

  async function showChat(apiKey: string) {
    host.replaceChildren();
    const client = createHermesClient({ baseUrl, apiKey }, deps.fetch);
    let sessionId: string;
    try {
      sessionId = await client.ensureSession(SESSION_TITLE);
    } catch (e) {
      if (e instanceof HermesError && e.kind === "auth") { deps.storage.removeItem(KEY_ITEM); return showLogin("Chave recusada pelo Hermes."); }
      return showRetry(apiKey, errorText(e)); // keep the saved key: Tailscale may still be connecting
    }
    const prefix = `hwa.run:${sessionId}:`;
    const store: KeyValueStore = {
      get: async (k) => { const v = deps.storage.getItem(prefix + k); return v ? JSON.parse(v) : null; },
      set: async (k, v) => { deps.storage.setItem(prefix + k, JSON.stringify(v)); },
    };
    const conv = createConversation(client, sessionId, store);
    const logout = doc.createElement("button");
    logout.className = "hwa-logout";
    logout.textContent = "Sair";
    logout.onclick = () => { deps.storage.removeItem(KEY_ITEM); showLogin(); };
    const container = doc.createElement("div");
    container.style.cssText = "position:fixed;inset:0;";
    host.append(container);
    const view = mountChatView(container, conv, { agentName: AGENT_NAME, theme: theme(), headerActions: [logout] });

    const onVisible = () => { if (doc.visibilityState === "visible") { void conv.refresh(); void conv.resume(); } };
    doc.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => { if (doc.visibilityState !== "hidden") void conv.refresh(); }, REFRESH_MS);
    cleanup = () => { clearInterval(timer); doc.removeEventListener("visibilitychange", onVisible); view.destroy(); };
    await conv.refresh();
    void conv.resume();
  }

  const saved = deps.storage.getItem(KEY_ITEM);
  if (saved) void showChat(saved);
  else showLogin();
}
