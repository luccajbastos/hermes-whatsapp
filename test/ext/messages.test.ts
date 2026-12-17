// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { chatName, formatForward, readMessage } from "../../src/ext/wa/messages";

beforeEach(() => { document.body.innerHTML = readFileSync("test/fixtures/wa-chat.html", "utf8"); });
const row = (id: string) => document.querySelector(`[data-id="${id}"]`)!.closest('[role="row"]')!;

test("reads author, time, chat and text (emoji kept) from a real-shaped WhatsApp message row", () => {
  expect(readMessage(row("3EB0AAA"))).toEqual({
    author: "Ana Souza", when: "12/16/2026 9:50 PM", chat: "Grupo Cortes",
    text: "Viu o corte do Podpah? 😂\nFicou ótimo",
  });
});

test("an unsaved contact (phone number) uses the name WhatsApp shows next to the message, when there is one", () => {
  const r = row("3EB0BBB");
  expect(readMessage(r)!.author).toBe("+55 69 9999-0000");
  r.querySelector('[data-testid="msg-container"]')!.insertAdjacentHTML("afterbegin", '<span data-testid="author">~ Bruno</span>');
  expect(readMessage(r)!.author).toBe("Bruno (+55 69 9999-0000)");
});

test("works from any element inside the message too", () => {
  expect(readMessage(row("3EB0AAA").querySelector("img")!)!.author).toBe("Ana Souza");
});

test("messages without text (stickers, media) are not forwardable", () => {
  expect(readMessage(row("3EB0CCC"))).toBeNull();
  expect(readMessage(document.querySelector("header")!)).toBeNull();
});

test("chat name comes from the open chat header", () => {
  expect(chatName(document)).toBe("Grupo Cortes");
});

test("a forward is quoted with its origin; a comment goes after the quote", () => {
  const f = { author: "Ana Souza", when: "16/12/2026 21:50", chat: "Grupo Cortes", text: "linha 1\nlinha 2" };
  expect(formatForward(f)).toBe("Mensagem encaminhada de Ana Souza (conversa \"Grupo Cortes\", 16/12/2026 21:50):\n> linha 1\n> linha 2");
  expect(formatForward(f, "  o que acha?  ")).toBe("Mensagem encaminhada de Ana Souza (conversa \"Grupo Cortes\", 16/12/2026 21:50):\n> linha 1\n> linha 2\n\nMeu comentário: o que acha?");
  expect(formatForward({ ...f, chat: "Ana Souza" })).toBe("Mensagem encaminhada de Ana Souza (16/12/2026 21:50):\n> linha 1\n> linha 2");
});
