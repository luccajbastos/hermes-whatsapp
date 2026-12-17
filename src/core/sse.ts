import type { RunEvent } from "./types";

/** Incremental SSE parser. Feed chunks with the previous `carry`; complete events come out. */
export function parseSse(chunk: string, carry: string): { events: RunEvent[]; carry: string } {
  const buf = (carry + chunk).replace(/\r\n/g, "\n");
  const blocks = buf.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: RunEvent[] = [];
  for (const block of blocks) {
    let id: string | undefined;
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (!line || line.startsWith(":")) continue;
      const i = line.indexOf(":");
      const field = i < 0 ? line : line.slice(0, i);
      const value = i < 0 ? "" : line.slice(i + 1).replace(/^ /, "");
      if (field === "id") id = value;
      else if (field === "data") data.push(value);
    }
    if (!data.length) continue;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(data.join("\n"));
    } catch {
      continue;
    }
    const seqRaw = id ?? payload.seq;
    const seq = Number(seqRaw);
    events.push({ seq: Number.isFinite(seq) ? seq : -1, event: String(payload.event ?? ""), data: payload });
  }
  return { events, carry: rest };
}
