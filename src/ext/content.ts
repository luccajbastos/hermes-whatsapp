import { mountChatView } from "../ui/chatView";
import { createRemoteConversation, PORT_NAME } from "./bridge";
import { startInjector } from "./wa/injector";
import { findAnchors } from "./wa/selectors";
import { installKeyShield } from "./keyShield";
import { startForwardBar } from "./wa/forwardBar";

// document_start: must be registered before WhatsApp's own key listeners (see keyShield.ts)
let routeEvent: ((e: Event) => void) | null = null;
const shield = installKeyShield(window, (e) => routeEvent?.(e));

// A copy left over from before an extension reload would keep catching keys first: tell it to go.
const INSTANCE = "hwa:instance";
const me = Math.random().toString(36).slice(2);
document.addEventListener(INSTANCE, (e) => {
  if ((e as CustomEvent<string>).detail !== me) { shield.uninstall(); routeEvent = null; }
});
document.dispatchEvent(new CustomEvent(INSTANCE, { detail: me }));

const WAIT_MS = 180_000; // QR-code login or slow loads

function waitForWhatsApp(): Promise<boolean> {
  return new Promise((resolve) => {
    if (document.body && findAnchors(document)) return resolve(true);
    const obs = new MutationObserver(() => { if (document.body && findAnchors(document)) { obs.disconnect(); clearTimeout(t); resolve(true); } });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    const t = setTimeout(() => { obs.disconnect(); resolve(false); }, WAIT_MS);
  });
}

async function main() {
  if (!(await waitForWhatsApp())) {
    console.warn("[hermes-wa] o WhatsApp não carregou a lista de conversas em 3 min; nada foi alterado");
    return;
  }
  const conversation = createRemoteConversation(() => chrome.runtime.connect({ name: PORT_NAME }));
  let started = false; // the worker re-announces the agent on every reconnect
  conversation.onAgent((agent) => {
    if (started) return;
    started = true;
    const injector = startInjector(document, {
      mount: mountChatView,
      conversation,
      agentName: agent.agentName,
      avatarUrl: agent.avatarUrl,
      onVisibility: (v) => conversation.setVisible(v),
    });
    routeEvent = (e) => injector.routeEvent(e);
    try {
      const bar = startForwardBar(document, { onForward: (m, mode) => injector.forward(m, mode), isPanelOpen: () => injector.isOpen() }, agent.agentName);
      document.addEventListener("hwa:instance", () => bar.stop(), { once: true });
    } catch (e) {
      console.warn("[hermes-wa] não consegui ligar o botão de encaminhar", e);
    }
  });
}

main().catch((e) => console.warn("[hermes-wa] falha ao iniciar", e));
