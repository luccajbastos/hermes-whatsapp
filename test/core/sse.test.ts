import { readFileSync } from "node:fs";
import { parseSse } from "../../src/core/sse";
import type { RunEvent } from "../../src/core/types";

const raw = readFileSync(new URL("../fixtures/run-tool-events.sse", import.meta.url), "utf8");

function parseAll(text: string, size: number): RunEvent[] {
  let carry = "";
  const out: RunEvent[] = [];
  for (let i = 0; i < text.length; i += size) {
    const r = parseSse(text.slice(i, i + size), carry);
    out.push(...r.events);
    carry = r.carry;
  }
  return out;
}

test("parses the real tool-run stream into ordered events", () => {
  const events = parseAll(raw, raw.length);
  expect(events[0].event).toBe("tool.started");
  expect(events[0].data.tool).toBe("terminal");
  expect(events.at(-1)!.event).toBe("run.completed");
  expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i));
});

test("arbitrary chunking yields the same events", () => {
  expect(parseAll(raw, 7)).toEqual(parseAll(raw, raw.length));
});

test("comment lines (keepalive, open, closed) are not events", () => {
  const r = parseSse(": open\n\n: keepalive\n\n: stream closed\n\n", "");
  expect(r.events).toEqual([]);
});

test("handles CRLF line endings", () => {
  const r = parseSse('id: 3\r\ndata: {"event":"message.delta","delta":"a","seq":3}\r\n\r\n', "");
  expect(r.events).toEqual([{ seq: 3, event: "message.delta", data: { event: "message.delta", delta: "a", seq: 3 } }]);
});
