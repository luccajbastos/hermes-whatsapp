import type { VoiceStore } from "../ui/voice";

/** Voice recordings stay on this PC, in the extension's own storage (manifest: unlimitedStorage). */
export function chromeVoiceStore(area: chrome.storage.StorageArea = chrome.storage.local): VoiceStore {
  return {
    async save(key, dataUrl) { await area.set({ [key]: dataUrl }); },
    async load(key) {
      const got = await area.get(key);
      return typeof got[key] === "string" ? (got[key] as string) : null;
    },
  };
}
