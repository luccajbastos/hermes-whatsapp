/** One Hermes agent shown as a WhatsApp contact. `color` is #rrggbb; absent = WhatsApp's default. */
export type AgentConfig = {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  avatarUrl?: string;
  description?: string;
  sessionTitle: string;
  color?: string;
};

/** What a WhatsApp tab may know about an agent: never the key (nor where/how to call it). */
export type PublicAgent = Omit<AgentConfig, "apiKey" | "baseUrl" | "sessionTitle">;

/** Before multi-agent: a single `config` object in storage. */
type LegacyConfig = { baseUrl?: string; apiKey?: string; agentName?: string; avatarUrl?: string; sessionTitle?: string };

// `npm run pacote` builds a client's copy with its own agent as the default (esbuild define).
declare const __HWA_DEFAULT_URL__: string | undefined;
declare const __HWA_DEFAULT_NAME__: string | undefined;

export const DEFAULT_AGENT: AgentConfig = {
  id: "agente-1",
  name: typeof __HWA_DEFAULT_NAME__ === "string" ? __HWA_DEFAULT_NAME__ : "Clipador",
  baseUrl: typeof __HWA_DEFAULT_URL__ === "string" ? __HWA_DEFAULT_URL__ : "https://hermes.tail9f4409.ts.net:10000/p/clipador",
  apiKey: "",
  avatarUrl: "",
  sessionTitle: "Canal WhatsApp",
};

/** Muted tones that read well in WhatsApp's light and dark themes (all take white text). */
export const PALETTE = ["#2b5278", "#5b3f86", "#8a3c5c", "#2e6b5e", "#7a5a2b", "#475569", "#9a4b2f", "#3d6b2f"];

export async function loadAgents(): Promise<AgentConfig[]> {
  const { agents } = await chrome.storage.local.get("agents");
  if (Array.isArray(agents) && agents.length) return agents as AgentConfig[];
  const { config } = await chrome.storage.local.get("config");
  const old = (config ?? null) as LegacyConfig | null;
  const first: AgentConfig = old
    ? {
        ...DEFAULT_AGENT,
        name: old.agentName || DEFAULT_AGENT.name,
        baseUrl: old.baseUrl || DEFAULT_AGENT.baseUrl,
        apiKey: old.apiKey ?? "",
        avatarUrl: old.avatarUrl ?? "",
        sessionTitle: old.sessionTitle || DEFAULT_AGENT.sessionTitle,
      }
    : { ...DEFAULT_AGENT };
  if (old) await saveAgents([first]); // migrate once; the old `config` stays where it was
  return [first];
}

export async function saveAgents(list: AgentConfig[]): Promise<void> {
  await chrome.storage.local.set({ agents: list });
}

export function newAgentId(list: AgentConfig[]): string {
  const taken = new Set(list.map((a) => a.id));
  let n = 1;
  while (taken.has(`agente-${n}`)) n++;
  return `agente-${n}`;
}

export function toPublic(a: AgentConfig): PublicAgent {
  const p: PublicAgent = { id: a.id, name: a.name };
  if (a.avatarUrl) p.avatarUrl = a.avatarUrl;
  if (a.description) p.description = a.description;
  if (a.color) p.color = a.color;
  return p;
}

export function validateAgent(a: AgentConfig): string | null {
  if (!a.name.trim()) return "Dê um nome ao agente.";
  let ok = false;
  try {
    const u = new URL(a.baseUrl);
    ok = u.protocol === "https:" && /\/p\/[^/]+\/?$/.test(u.pathname);
  } catch { /* invalid */ }
  if (!ok) return "Endereço inválido: use https://…/p/<perfil>.";
  if (!a.apiKey.trim()) return "Cole a chave da API do agente.";
  return null;
}

const DARK_TEXT = "#111b21";
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Text color with the better contrast on `hex` (WCAG relative luminance). */
export function textOn(hex: string): "#111b21" | "#ffffff" {
  const l = lum(hex);
  return (l + 0.05) / (lum(DARK_TEXT) + 0.05) > 1.05 / (l + 0.05) ? DARK_TEXT : "#ffffff";
}
