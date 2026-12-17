export type ExtConfig = { baseUrl: string; apiKey: string; agentName: string; avatarUrl?: string; sessionTitle: string };

export const DEFAULT_CONFIG: ExtConfig = {
  baseUrl: "https://hermes.tail9f4409.ts.net:10000/p/clipador",
  apiKey: "",
  agentName: "Clipador",
  avatarUrl: "",
  sessionTitle: "Canal WhatsApp",
};

export async function loadConfig(): Promise<ExtConfig> {
  const { config } = await chrome.storage.local.get("config");
  return { ...DEFAULT_CONFIG, ...(config ?? {}) };
}
