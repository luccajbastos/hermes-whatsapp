// @vitest-environment jsdom
import { renderMarkdown } from "../../src/ui/markdown";

const html = (t: string) => { const d = document.createElement("div"); d.append(renderMarkdown(t)); return d; };

test("HTML in agent text is shown literally, never as elements", () => {
  const d = html('<img src=x onerror=alert(1)> <script>alert(2)</script> <b>x</b>');
  expect(d.querySelector("img, script, b")).toBeNull();
  expect(d.textContent).toBe('<img src=x onerror=alert(1)> <script>alert(2)</script> <b>x</b>');
});

test("WhatsApp-style bold, italic, strike and inline code", () => {
  const d = html("*negrito* _itálico_ ~riscado~ `code`");
  expect(d.querySelector("strong")!.textContent).toBe("negrito");
  expect(d.querySelector("em")!.textContent).toBe("itálico");
  expect(d.querySelector("s")!.textContent).toBe("riscado");
  expect(d.querySelector("code")!.textContent).toBe("code");
});

test("markdown double-asterisk bold also works", () => {
  expect(html("**forte**").querySelector("strong")!.textContent).toBe("forte");
});

test("fenced code block keeps content literally", () => {
  const d = html("antes\n```\n<b>x</b> *y*\n```\ndepois");
  expect(d.querySelector("pre")!.textContent).toBe("<b>x</b> *y*");
  expect(d.querySelector("pre strong, pre b")).toBeNull();
});

test("lists become ul/ol", () => {
  const d = html("- um\n- dois\n\n1. a\n2. b");
  expect([...d.querySelectorAll("ul li")].map((l) => l.textContent)).toEqual(["um", "dois"]);
  expect([...d.querySelectorAll("ol li")].map((l) => l.textContent)).toEqual(["a", "b"]);
});

test("http links become safe anchors; javascript: does not", () => {
  const d = html("veja https://ex.com/a?b=1 e javascript:alert(1)");
  const a = d.querySelectorAll("a");
  expect(a).toHaveLength(1);
  expect(a[0].getAttribute("href")).toBe("https://ex.com/a?b=1");
  expect(a[0].getAttribute("target")).toBe("_blank");
  expect(a[0].getAttribute("rel")).toBe("noopener noreferrer");
});

test("line breaks are preserved", () => {
  expect(html("a\nb").querySelectorAll("br")).toHaveLength(1);
});

test("blank lines between sections are kept as an empty line, like WhatsApp", () => {
  const d = html("Fala, Lucca!\n\n📊 Desempenho\nYouTube: 7.456\n\n\nFim");
  expect(d.querySelectorAll("br")).toHaveLength(6); // 1+1 (blank) + 1 + 1+2 (two blanks)
  expect(d.textContent).toBe("Fala, Lucca!📊 DesempenhoYouTube: 7.456Fim");
});

test("blank lines around a list do not pile up breaks", () => {
  const d = html("Itens:\n\n- a\n- b\n\nfim");
  expect(d.querySelector("ul")).not.toBeNull();
  expect(d.querySelectorAll("br")).toHaveLength(0);
});
