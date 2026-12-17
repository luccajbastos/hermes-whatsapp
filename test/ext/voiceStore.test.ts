import { chromeVoiceStore } from "../../src/ext/voiceStore";

test("recordings live in the extension's local storage under their key", async () => {
  const data: Record<string, unknown> = {};
  const area = {
    get: async (k: string) => (k in data ? { [k]: data[k] } : {}),
    set: async (o: Record<string, unknown>) => { Object.assign(data, o); },
  };
  const store = chromeVoiceStore(area as unknown as chrome.storage.StorageArea);
  expect(await store.load("voice:x")).toBeNull();
  await store.save("voice:x", "data:audio/webm;base64,AA");
  expect(data).toEqual({ "voice:x": "data:audio/webm;base64,AA" });
  expect(await store.load("voice:x")).toBe("data:audio/webm;base64,AA");
});
