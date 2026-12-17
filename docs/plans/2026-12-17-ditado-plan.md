# Ditado por voz — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** botão de microfone no chat do agente que dita texto na caixa com o reconhecimento de voz do Chrome.

**Architecture:** um módulo `src/ui/dictation.ts` embrulha `SpeechRecognition` numa interface pequena e testável; `chatView` recebe uma fábrica de ditado por `ChatViewOptions.dictation` (padrão: a do navegador) e cuida dos botões; as skins só posicionam os elementos novos.

**Tech Stack:** TypeScript, Vitest + jsdom, Chrome MV3.

**Spec:** `docs/2026-12-17-ditado-design.md`

## Global Constraints

- Idioma do reconhecimento: `pt-BR`.
- Texto do usuário e do ditado só por `textContent`/`value`, nunca `innerHTML`.
- Não envia sozinho: parar deixa o texto na caixa.
- Sem `SpeechRecognition`: nenhum botão de microfone, enviar como hoje.
- Mensagens de erro exatas: `not-allowed`/`service-not-allowed` → "Sem permissão para usar o microfone."; `audio-capture` → "Nenhum microfone encontrado."; `network` → "Sem internet para transcrever o áudio."; `no-speech` → "Não ouvi nada. Tente de novo."; outros → "O ditado falhou (<código>)."; `aborted` não mostra erro.

## Review Focus

- Chrome encerra o reconhecimento sozinho após silêncio: o estado gravando precisa sair (botão, tempo, ✕) sem clique.
- Clicar no microfone duas vezes rápido não pode deixar dois reconhecimentos rodando.
- Fechar o painel / trocar de conversa durante o ditado: o reconhecimento é cancelado (`destroy` da view).
- Texto que já estava na caixa antes de ditar é mantido e o ditado entra depois dele, separado por espaço.
- Erro do ditado some quando um novo ditado começa ou quando o usuário envia.

---

### Task 1: `browserDictation`

**Files:** Create `src/ui/dictation.ts`; Test `test/ui/dictation.test.ts`

**Interfaces — Produces:**
```ts
export type DictationHandlers = { onText(text: string): void; onEnd(error?: string): void };
export type Dictation = { start(h: DictationHandlers): void; stop(): void; cancel(): void };
export function browserDictation(win?: Window): Dictation | null; // null when no SpeechRecognition/webkitSpeechRecognition
export function dictationError(code: string): string | null;     // the Global Constraints table; null for "aborted"
```

- [ ] Step 1: tests with a fake `SpeechRecognition` class on a fake window: returns null without it; `lang === "pt-BR"`, `continuous` and `interimResults` true; `onresult` with one final + one interim result calls `onText("olá mundo")` (all results joined, trimmed); `stop()` calls `rec.stop()`, `cancel()` calls `rec.abort()` and then no `onText`; `onerror {error:"not-allowed"}` then `onend` → `onEnd("Sem permissão para usar o microfone.")` once; plain `onend` → `onEnd(undefined)`; `dictationError` table.
- [ ] Step 2: run `npx vitest run test/ui/dictation.test.ts` — FAIL (module missing).
- [ ] Step 3: implement.
- [ ] Step 4: same command — PASS.
- [ ] Step 5: commit.

### Task 2: botão de microfone no chat

**Files:** Modify `src/ui/chatView.ts`, `src/ui/styles.ts`, `src/ext/wa/waSkin.ts`; Test `test/ui/chatViewContract.ts`, `test/ext/waSkin.test.ts`

**Interfaces — Consumes:** Task 1. **Produces:** `ChatViewOptions.dictation?: () => Dictation | null` (default `() => browserDictation()`); `SkinParts` gains `micBtn: HTMLButtonElement` (`.hwa-mic`) and `recBox: HTMLElement` (`.hwa-rec`, holds `.hwa-rec-cancel` button and `.hwa-rec-time`); local error `.hwa-rec-error` inside `errorSlot`.

- [ ] Step 1: contract tests (both skins) with a fake dictation that records calls and exposes its handlers:
  - empty box: `.hwa-mic` visible, `.hwa-send` hidden; typing "a" swaps them; with `dictation: () => null` there is no visible mic and send is visible.
  - click mic → `start` called once, `.hwa-mic` has `hwa-recording`, `.hwa-rec` visible with `.hwa-rec-time` "0:00"; second click while recording → `stop` (not a second `start`).
  - box had "veja" → handler `onText("isso aqui")` → value "veja isso aqui"; `onEnd()` → recording UI gone, value kept, send visible.
  - `.hwa-rec-cancel` → `cancel` called, value back to "veja", recording UI gone.
  - `onEnd("Sem permissão para usar o microfone.")` → `.hwa-rec-error` shows it; starting again clears it.
  - after 3 s (fake timers) `.hwa-rec-time` is "0:03".
  - `destroy()` while recording → `cancel` called.
- [ ] Step 2: `npx vitest run test/ui test/ext/waSkin.test.ts` — the new tests FAIL.
- [ ] Step 3: implement in `chatView` (state `recording`, base text, 1 s interval), place `micBtn`/`recBox` in both skins (WA: inside the right group, before send), mic SVG in `waSkin`, CSS (red mic while recording, timer).
- [ ] Step 4: full suite `npx vitest run`, `npx tsc --noEmit`, `node build.mjs` — all pass / "build ok".
- [ ] Step 5: bump `ext/manifest.json` to 0.5.0, commit.

### Task 3: README + checagem ao vivo

- [ ] Seção "Ditado por voz" no README (como usar, privacidade: o áudio vai ao Google pelo Chrome).
- [ ] Ao vivo (Lucca): recarregar a extensão, ditar no Clipador, parar, enviar; cancelar; negar o microfone e ver o erro.
