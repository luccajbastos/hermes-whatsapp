import { originRule, ORIGIN_RULE_ID } from "../../src/ext/originRule";

test("the rule strips Origin only from this extension's requests to the Hermes host", () => {
  const r = originRule("abcdef", ["https://hermes.tail9f4409.ts.net:10000/p/clipador"]);
  expect(r.id).toBe(ORIGIN_RULE_ID);
  expect(r.action).toEqual({ type: "modifyHeaders", requestHeaders: [{ header: "origin", operation: "remove" }] });
  expect(r.condition.initiatorDomains).toEqual(["abcdef"]);
  expect(r.condition.requestDomains).toEqual(["hermes.tail9f4409.ts.net"]);
});

test("several agents: every host once, bad addresses ignored", () => {
  const r = originRule("x", ["https://a.ts.net:10000/p/um", "https://b.ts.net/p/dois", "https://a.ts.net:10000/p/tres", "lixo"]);
  expect(r.condition.requestDomains).toEqual(["a.ts.net", "b.ts.net"]);
});
