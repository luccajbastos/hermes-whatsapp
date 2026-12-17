import { createHermesClient } from "../src/core/hermesClient";
const baseUrl = process.env.HERMES_URL ?? "https://hermes.tail9f4409.ts.net:10000/p/clipador";
const apiKey = process.env.HERMES_KEY;
if (!apiKey) throw new Error("defina HERMES_KEY");
const c = createHermesClient({ baseUrl, apiKey });
const id = await c.ensureSession("Canal WhatsApp");
const msgs = await c.getMessages(id);
console.log(`sessão ${id}: ${msgs.length} mensagens visíveis`);
