# Mensagem de voz com cara de áudio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o microfone grava e envia na hora uma mensagem que aparece como áudio do WhatsApp (▶, onda, duração, transcrição), tocável neste PC.

**Architecture:** `src/ui/voice.ts` (formato `🎤 m:ss · texto`, onda), `src/ui/recorder.ts` (MediaRecorder → data URL); `chatView` troca o ditado-na-caixa por gravar-e-enviar e desenha o balão de voz; um `VoiceStore` injetado guarda/acha a gravação (extensão: `chrome.storage.local`).

**Tech Stack:** TypeScript, Vitest + jsdom, Chrome MV3.

**Spec:** `docs/2026-12-17-audio-design.md`

## Global Constraints

- Texto enviado: exatamente `🎤 ${m}:${ss} · ${transcrição}`; regex de leitura `^🎤 (\d+):(\d{2}) · ([\s\S]*)$`.
- Chave da gravação: `voice:` + texto exato da mensagem.
- Transcrição vazia → não envia, erro "Não ouvi nada. Tente de novo.".
- Texto do agente/usuário só por `textContent`.
- Sem `SpeechRecognition` → sem microfone (como hoje). Sem `MediaRecorder`/permissão de gravação → envia mesmo assim, só sem som guardado.

## Review Focus

- Parar: esperar o fim do reconhecimento (texto final) e do gravador antes de enviar; os dois podem terminar em qualquer ordem.
- Chrome encerra o reconhecimento sozinho no silêncio: deve enviar como se tivesse parado.
- Dois ▶ em balões diferentes: tocar um pausa o outro.
- Fechar a view gravando: cancela reconhecimento e gravador, solta o microfone (tracks.stop()).
- Mensagem com o prefixo mas vinda de outro aparelho: balão sem som, sem erro.

---

### Task 1: `voice.ts` e `recorder.ts`

**Files:** Create `src/ui/voice.ts`, `src/ui/recorder.ts`; Test `test/ui/voice.test.ts`, `test/ui/recorder.test.ts`

**Produces:**
```ts
export function formatVoice(seconds: number, transcript: string): string;
export function parseVoice(text: string): { seconds: number; label: string; transcript: string } | null;
export function waveform(seed: string, bars?: number): number[]; // 0.2..1, deterministic, default 28 bars
export type VoiceStore = { save(key: string, dataUrl: string): Promise<void>; load(key: string): Promise<string | null> };
export const voiceKey: (text: string) => string; // "voice:" + text
export type Recording = { stop(): Promise<string | null>; cancel(): void }; // stop → data URL or null
export function startRecording(nav?: Navigator, Rec?: typeof MediaRecorder): Promise<Recording | null>; // null when unavailable/denied
```
- [ ] tests: format 7 s → `🎤 0:07 · oi`, 75 s → `🎤 1:15 · …`; parse round-trip; parse of normal text → null; waveform deterministic, length, range; recorder with fake getUserMedia/MediaRecorder: stop resolves data URL of the chunks and stops tracks; cancel stops tracks and stop-after-cancel → null; getUserMedia rejects → null.
- [ ] run FAIL → implement → PASS → commit.

### Task 2: gravar e enviar + balão de voz no `chatView`

**Files:** Modify `src/ui/chatView.ts`, `src/ext/wa/waSkin.ts`, `src/ui/styles.ts`; Test `test/ui/chatViewContract.ts`

**Consumes:** Task 1, `Dictation`. **Produces:** `ChatViewOptions.voiceStore?: VoiceStore`, `ChatViewOptions.recorder?: () => Promise<Recording | null>`; `.hwa-voice` bubble content (`.hwa-voice-play`, `.hwa-voice-wave`, `.hwa-voice-len`, `.hwa-voice-text`); `.hwa-rec-live` partial transcript.

- [ ] tests (both skins), replacing the dictate-into-box tests:
  - mic → recording UI, input hidden, partial text in `.hwa-rec-live`; mic again → `dictation.stop` + `recording.stop`; after both end → `conv.send("🎤 0:03 · olá mundo", [])` (fake timers 3 s), `voiceStore.save("voice:🎤 0:03 · olá mundo", "data:audio/webm;base64,AA")`, input back.
  - Chrome ends on its own (onEnd without click) → sends too.
  - empty transcript → no send, `.hwa-rec-error` "Não ouvi nada. Tente de novo.".
  - ✕ → `dictation.cancel` + `recording.cancel`, nothing sent.
  - recorder unavailable (null) → still sends, no save.
  - a message `🎤 0:07 · oi` renders `.hwa-voice` with `.hwa-voice-len` "0:07", `.hwa-voice-text` "oi", 28 bars; play with store hit → `Audio` play called with the data URL; store miss → play disabled with title "Áudio gravado em outro aparelho".
  - destroy while recording → both cancelled.
- [ ] FAIL → implement → full suite, tsc, build → commit.

### Task 3: extensão

**Files:** Modify `src/ext/agents.ts`, `src/ext/content.ts`, `src/ext/wa/injector.ts`, `ext/manifest.json`, `README.md`; Test `test/ext/injector.test.ts`, `test/ext/flow.test.ts`

- [ ] tests: contact preview of `🎤 0:07 · oi` is `🎤 0:07`; `startAgents` passes `voiceStore` through to `mount`.
- [ ] `chromeVoiceStore` over `chrome.storage.local`; manifest `unlimitedStorage`, version 0.6.0; README section updated.
- [ ] FAIL → implement → suite, tsc, build → commit. Live check by Lucca.
