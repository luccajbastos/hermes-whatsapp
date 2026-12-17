import { mountChatView } from "../ui/chatView";
import { chromeVoiceStore } from "./voiceStore";
import { portName } from "./bridge";
import { startAgents } from "./agents";
import type { PublicAgent } from "./config";
import { findAnchors } from "./wa/selectors";
import { installKeyShield } from "./keyShield";
import { syncWallpaper, waSkin } from "./wa/waSkin";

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
  const agents: PublicAgent[] = await chrome.runtime.sendMessage({ type: "hwa:agents" }).catch(() => []);
  if (!agents?.length) { console.warn("[hermes-wa] nenhum agente configurado nas opções"); return; }
  const wired = startAgents(document, agents, (id) => chrome.runtime.connect({ name: portName(id) }), {
    mount: mountChatView,
    voiceStore: chromeVoiceStore(),
    skin: waSkin,
    onShow: (panel) => syncWallpaper(document, panel),
  });
  routeEvent = (e) => wired.routeEvent(e);
  document.addEventListener(INSTANCE, () => wired.stop(), { once: true });
}

main().catch((e) => console.warn("[hermes-wa] falha ao iniciar", e));
