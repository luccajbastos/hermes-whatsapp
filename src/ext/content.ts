import { mountChatView } from "../ui/chatView";
import { createRemoteConversation, PORT_NAME } from "./bridge";
import { startInjector } from "./wa/injector";
import { findAnchors } from "./wa/selectors";

const WAIT_MS = 60_000;

function waitForWhatsApp(): Promise<boolean> {
  return new Promise((resolve) => {
    if (findAnchors(document)) return resolve(true);
    const obs = new MutationObserver(() => { if (findAnchors(document)) { obs.disconnect(); clearTimeout(t); resolve(true); } });
    obs.observe(document.body, { childList: true, subtree: true });
    const t = setTimeout(() => { obs.disconnect(); resolve(false); }, WAIT_MS);
  });
}

async function main() {
  if (!(await waitForWhatsApp())) {
    console.warn("[hermes-wa] o WhatsApp não carregou a lista de conversas em 60 s; nada foi alterado");
    return;
  }
  const conversation = createRemoteConversation(() => chrome.runtime.connect({ name: PORT_NAME }));
  let started = false; // the worker re-announces the agent on every reconnect
  conversation.onAgent((agent) => {
    if (started) return;
    started = true;
    startInjector(document, {
      mount: mountChatView,
      conversation,
      agentName: agent.agentName,
      avatarUrl: agent.avatarUrl,
      onVisibility: (v) => conversation.setVisible(v),
    });
  });
}

main().catch((e) => console.warn("[hermes-wa] falha ao iniciar", e));
