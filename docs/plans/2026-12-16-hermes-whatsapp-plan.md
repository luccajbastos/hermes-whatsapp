# Agente Hermes no WhatsApp Web + chat no celular — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extensão do Chrome que mostra o agente `clipador` do Hermes como um contato no WhatsApp Web, mais uma página de chat (PWA) para o celular, as duas na mesma conversa.

**Architecture:** Um núcleo em TypeScript (cliente da API do Hermes + estado da conversa + interface no visual do WhatsApp) é usado por dois "invólucros": a extensão MV3 (service worker faz as chamadas; content script injeta a UI num Shadow DOM sobre o WhatsApp Web) e a PWA (servida pelo `tailscale serve` na mesma origem da API). O envio usa `/v1/runs` (o run sobrevive à queda da conexão e os eventos podem ser retomados por `last_seq`); o histórico exibido sempre vem de `GET /api/sessions/{id}/messages`.

**Tech Stack:** TypeScript 5, esbuild (bundle), Vitest + jsdom (testes), Chrome Manifest V3, sem framework de UI.

**Spec:** `D:\projects\hermes-whatsapp\docs\2026-12-16-hermes-whatsapp-design.md`

## Global Constraints

- Projeto em `D:\projects\hermes-whatsapp` (git init na Task 1).
- Hermes v1.0.3 na VPS `root@<ip-da-vps>`, container `hermes`; dados do agente em `/root/hermes/instances/hermes/data/profiles/clipador/` (no host).
- API do agente: `https://hermes.tail9f4409.ts.net:10000/p/clipador` (prefixo `/p/clipador` antes de toda rota). Auth: `Authorization: Bearer <chave do clipador>`.
- PWA servida em `https://hermes.tail9f4409.ts.net:10000/app/` (mesma origem da API).
- Não tocar em: `tailscale serve` de `:443` (dashboard) e `:8443` (painel do clipador); plataformas Telegram/Discord; sessões/memória existentes; o `.env` do agente padrão.
- Qualquer mudança na VPS só depois de confirmar com o Lucca, ação por ação. Nunca exibir a chave na conversa nem gravá-la em arquivo versionado.
- Título fixo da sessão: `Canal WhatsApp`. `source` da sessão: `api_server`.
- Toda resposta do agente é renderizada como texto escapado + markdown mínimo (nunca `innerHTML` de conteúdo cru): a UI roda dentro da página do WhatsApp.
- Se os pontos de encaixe do WhatsApp não forem encontrados, a extensão não altera nada na página e só faz `console.warn("[hermes-wa] ...")`.
- Textos da interface em português.

## Review Focus

1. **Resposta do agente com HTML/`<script>`/`<img onerror>`** → aparece como texto, nada executa na página do WhatsApp. (Task 3)
2. **WhatsApp mudou o HTML / seletor não encontrado** → nada é injetado, WhatsApp intacto, aviso no console. (Task 5)
3. **Tailscale desligado, API fora ou chave errada (401)** → aviso visível no topo da conversa com o motivo; nenhum "digitando…" eterno. (Tasks 1, 2)
4. **Service worker reiniciado ou aba fechada no meio de uma resposta longa** → o run continua no Hermes; ao reabrir, a resposta aparece (via `last_seq` ou recarga do histórico). (Tasks 2, 4)
5. **Mensagem mandada pelo celular com o painel aberto no PC** → aparece no PC em até ~30 s, sem duplicar mensagens. (Task 2)

---

### Task 0: Preparar a VPS e capturar o formato real da API

Mudanças na VPS — **pedir confirmação ao Lucca antes dos Steps 2 e 4**.

**Files:**
- Create: `test/fixtures/run-events.sse`, `test/fixtures/session-messages.json`, `test/fixtures/session-create.json`, `test/fixtures/run-accepted.json`, `test/fixtures/approval-request.json` (se ocorrer), `docs/api-notes.md`

- [ ] **Step 1: Backup do `.env` do clipador** — `cp .env .env.bak-$(date +%Y%m%d-%H%M%S)` em `/root/hermes/instances/hermes/data/profiles/clipador/`, preservando dono `hermes` e modo `600`.
- [ ] **Step 2: Criar a chave do clipador** — acrescentar `API_SERVER_KEY=<openssl rand -hex 32>` ao `.env` do clipador (sem ecoar o valor). O gateway re-lê o `.env` do perfil sozinho (log `[MULTIPLEX] Re-scanned profile 'clipador'`); só se não re-ler, pedir ao Lucca para reiniciar o container `hermes`.
- [ ] **Step 3: Verificar** — na VPS: `curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $K" http://127.0.0.1:8642/p/clipador/v1/models` → `200`; com a chave do agente padrão → `401`.
- [ ] **Step 4: Expor na tailnet** — `tailscale serve --bg --https=10000 http://127.0.0.1:8642` e `mkdir -p /root/hermes-wa-app && tailscale serve --bg --https=10000 --set-path=/app /root/hermes-wa-app`. Conferir `tailscale serve status`: `:443` e `:8443` iguais a antes.
- [ ] **Step 5: Verificar do PC** — `curl -s https://hermes.tail9f4409.ts.net:10000/p/clipador/health` → `{"status": "ok", ...}`.
- [ ] **Step 6: Capturar fixtures reais** — com a chave do clipador: `POST /p/clipador/api/sessions` `{"title":"Canal WhatsApp","source":"api_server"}`; `POST /p/clipador/v1/runs` `{"session_id":"<id>","input":"Teste de integração: responda só 'ok'."}`; `GET /p/clipador/v1/runs/{run_id}/events` (salvar o SSE bruto); `GET /p/clipador/api/sessions/{id}/messages`. Repetir o run com `input` multimodal `[{"type":"text","text":"Descreva a imagem"},{"type":"image_url","image_url":{"url":"data:image/png;base64,..."}}]` para confirmar imagem em `/v1/runs`. Remover a chave/ids pessoais dos fixtures. A sessão `Canal WhatsApp` criada aqui é a definitiva.
- [ ] **Step 7: Anotar em `docs/api-notes.md`** — os campos reais de: mensagem em `/messages` (id, role, content, timestamp), cada evento SSE (`event`, `run_id`, `delta`, `tool`, `preview`, `output`, `error`, `seq`/`id`), `approval.request` (`request_id`, `command`, `description`, `choices`), e se `/v1/runs` aceita imagem. As Tasks 1–2 seguem essas notas onde divergirem deste plano.

Notas da leitura do código v1.0.3 (já verificadas):
- `POST /v1/runs` → `202 {"run_id","status","replayed"}`; body `input` (texto ou multimodal) + `session_id`; o histórico é carregado da sessão e o turno é gravado nela.
- `GET /v1/runs/{id}/events` aceita `Last-Event-ID` ou `?last_seq=N` e reenvia o backlog; keepalive `: keepalive` a cada 10 s.
- Eventos: `run.queued`, `run.started`, `message.delta {delta}`, `tool.started {tool, preview}`, `tool.completed {tool, duration, error, preview}`, `approval.request {choices, request_id?, command?, description?}`, `approval.responded`, `run.completed`, `run.failed`, `run.cancelled`, `run.interrupted`.
- `POST /v1/runs/{id}/approval` `{"choice": "once"|"session"|"always"|"deny", "request_id"?}`; `POST /v1/runs/{id}/stop`.
- Não há evento de "clarify" no stream de runs da v1.0.3 → fora do escopo (o spec citava; fica para quando existir).

---

### Task 1: Projeto + cliente da API do Hermes

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `build.mjs`, `.gitignore`
- Create: `src/core/sse.ts`, `src/core/hermesClient.ts`, `src/core/types.ts`
- Test: `test/core/sse.test.ts`, `test/core/hermesClient.test.ts`

**Interfaces:**
- Produces (`src/core/types.ts`):
  - `type ChatMessage = { id: string; role: "user" | "assistant"; text: string; images: string[]; at: number }`
  - `type RunEvent = { seq: number; event: string; data: Record<string, unknown> }`
  - `type ApiConfig = { baseUrl: string; apiKey: string }` (baseUrl já inclui `/p/clipador`)
  - `class HermesError extends Error { kind: "auth" | "network" | "server" | "not_found"; status?: number }`
- Produces (`src/core/sse.ts`): `parseSse(chunk: string, carry: string): { events: RunEvent[]; carry: string }` — ignora linhas `: keepalive`; `seq` vem de `id:` ou de `data.seq`.
- Produces (`src/core/hermesClient.ts`), `createHermesClient(cfg: ApiConfig, fetchImpl = fetch)` retornando:
  - `findSessionByTitle(title: string): Promise<string | null>` — `GET /api/sessions?title=<t>`
  - `createSession(title: string): Promise<string>` — `POST /api/sessions`
  - `ensureSession(title: string): Promise<string>` — find ou create
  - `getMessages(sessionId: string): Promise<ChatMessage[]>` — só `user`/`assistant` com texto ou imagem; ordem cronológica
  - `startRun(sessionId: string, text: string, images: string[]): Promise<string>` — retorna `run_id`; com imagens envia `input` multimodal
  - `streamRun(runId: string, lastSeq: number, onEvent: (e: RunEvent) => void, signal?: AbortSignal): Promise<void>` — resolve no evento terminal (`run.completed|failed|cancelled|interrupted`)
  - `getRun(runId: string): Promise<{ status: string; output?: string; error?: string }>`
  - `approve(runId: string, choice: string, requestId?: string): Promise<void>`
  - `stopRun(runId: string): Promise<void>`

- [ ] **Step 1: Scaffold** — `git init`; `npm i -D typescript esbuild vitest jsdom @types/chrome`; scripts `test` = `vitest run`, `build` = `node build.mjs` (bundles `src/ext/background.ts`, `src/ext/content.ts`, `src/ext/options.ts` → `dist/ext/`, `src/pwa/main.ts` → `dist/pwa/`, copia estáticos). `.gitignore`: `node_modules`, `dist`, `*.local.*`.
- [ ] **Step 2: Testes que falham** — `sse.test.ts`: `parseSse` com o fixture `run-events.sse` cortado em pedaços arbitrários (ex.: a cada 7 caracteres) devolve a mesma lista de eventos que inteiro; keepalive não vira evento. `hermesClient.test.ts` (fetch falso): todas as chamadas levam `Authorization: Bearer k` e o prefixo `https://x/p/clipador`; `ensureSession` não cria se o título existe; `getMessages` sobre `session-messages.json` devolve `ChatMessage[]` com os textos esperados e sem mensagens de ferramenta/sistema; `startRun` com imagem manda `input` array com `image_url`; **401 → `HermesError` kind `auth`; fetch rejeitado (TypeError) → kind `network`; 5xx → `server`** (Review Focus 3).
- [ ] **Step 3: Rodar** — `npm test` → FAIL (módulos não existem).
- [ ] **Step 4: Implementar** `sse.ts`, `types.ts`, `hermesClient.ts` conforme as interfaces e `docs/api-notes.md`.
- [ ] **Step 5: Rodar** — `npm test` → PASS.
- [ ] **Step 6: Teste real (manual)** — script `scripts/smoke.ts` (lê `HERMES_URL`/`HERMES_KEY` do ambiente, não versionado) que faz `ensureSession("Canal WhatsApp")` + `getMessages` e imprime a contagem. Esperado: mesma sessão do Task 0.
- [ ] **Step 7: Commit** — `git add -A && git commit -m "core: cliente da API do Hermes e parser SSE"`.

---

### Task 2: Estado da conversa (controlador)

**Files:**
- Create: `src/core/conversation.ts`
- Test: `test/core/conversation.test.ts`

**Interfaces:**
- Consumes: `HermesClient`, `ChatMessage`, `RunEvent`, `HermesError` (Task 1)
- Produces:
  - `type ViewState = { messages: ChatMessage[]; pending: { text: string; images: string[] } | null; streamingText: string; typing: boolean; toolStatus: string | null; approval: { runId: string; requestId?: string; command?: string; description?: string; choices: string[] } | null; error: string | null; activeRunId: string | null; lastSeq: number }`
  - `createConversation(client: HermesClient, sessionId: string, store: { get(k: string): Promise<any>; set(k: string, v: any): Promise<void> })` →
    `{ state(): ViewState; subscribe(fn: (s: ViewState) => void): () => void; refresh(): Promise<void>; send(text: string, images: string[]): Promise<void>; resume(): Promise<void>; answerApproval(choice: string): Promise<void>; stop(): Promise<void> }`
  - Textos de status: `tool.started` → `toolStatus = "usando: <tool>"`; `tool.completed` → `null`; erro `auth` → `"Chave da API recusada pelo Hermes."`; `network` → `"Sem conexão com o Hermes. O Tailscale está ligado?"`; `server` → `"O Hermes respondeu com erro (<status>)."`.

- [ ] **Step 1: Testes que falham** (client falso):
  - `send` mostra a mensagem como `pending` na hora, `typing=true`; `message.delta` acumula em `streamingText`; `run.completed` → chama `refresh()`, `pending=null`, `streamingText=""`, `typing=false`, `activeRunId=null`.
  - `approval.request` → `approval` preenchido; `answerApproval("deny")` chama `client.approve(runId,"deny",requestId)` e limpa `approval`.
  - `run.failed` → `error` com a mensagem do evento, `typing=false`.
  - erro `network` em `startRun` → `error` = texto acima, `typing=false`, `pending` mantido com o texto para reenviar.
  - **Retomada** (Review Focus 4): `store` tem `{activeRunId:"r1", lastSeq:5}` → `resume()` chama `streamRun("r1", 5, …)`; se `streamRun` rejeitar com `not_found`, chama `getRun` e depois `refresh()`, limpando o run salvo.
  - `activeRunId` e `lastSeq` são salvos no `store` a cada evento.
  - **Sem duplicar** (Review Focus 5): `refresh()` duas vezes com o mesmo histórico mais uma mensagem nova (vinda do "celular") → `messages` tem cada id uma vez, na ordem.
- [ ] **Step 2: Rodar** — `npm test test/core/conversation.test.ts` → FAIL.
- [ ] **Step 3: Implementar** `createConversation` (estado imutável + `subscribe`; `messages` sempre substituído pelo resultado de `getMessages`).
- [ ] **Step 4: Rodar** — PASS.
- [ ] **Step 5: Commit** — `git commit -am "core: controlador da conversa com retomada de run"` (incluir arquivos novos com `git add`).

---

### Task 3: Interface da conversa no visual do WhatsApp

**Files:**
- Create: `src/ui/markdown.ts`, `src/ui/chatView.ts`, `src/ui/styles.css` (importado como texto pelo esbuild), `src/ui/avatar.ts`
- Test: `test/ui/markdown.test.ts`, `test/ui/chatView.test.ts`

**Interfaces:**
- Consumes: `ViewState`, controlador da Task 2
- Produces:
  - `renderMarkdown(text: string): DocumentFragment` — escapa tudo e só então aplica `*negrito*`, `_itálico_`, `~riscado~`, `` `código` ``, blocos ```` ``` ````, listas `- `/`1. `, links `http(s)://` (`<a target="_blank" rel="noopener noreferrer">`). Constrói nós DOM (`textContent`), nunca `innerHTML` com texto do agente.
  - `mountChatView(root: ShadowRoot | HTMLElement, conv: Conversation, opts: { agentName: string; avatarUrl?: string; theme: "light" | "dark" }): { setTheme(t: "light" | "dark"): void; destroy(): void }`
  - Cabeçalho: avatar, nome, subtítulo `online` / `digitando…` / `toolStatus`.
  - Balões: usuário à direita (verde), agente à esquerda; horário `HH:mm`; ✓✓ nas do usuário já no histórico, ✓ no `pending`.
  - Banner de erro no topo quando `state.error`.
  - Aprovação: balão do agente com `command`/`description` e um botão por `choice` (`once`→"Aprovar uma vez", `session`→"Aprovar nesta conversa", `always`→"Sempre aprovar", `deny`→"Negar").
  - Composer: textarea (Enter envia, Shift+Enter quebra), botão anexar imagem, colar imagem, prévia da imagem antes de enviar, botão parar quando `typing`.
  - Cores por variáveis CSS próprias (`--hwa-*`) com valores do WhatsApp claro/escuro.

- [ ] **Step 1: Testes que falham** — `markdown.test.ts`: `renderMarkdown('<img src=x onerror=alert(1)>')` não gera nenhum elemento `img` e o texto aparece literal; `<script>` idem; `*a*` → `<strong>a</strong>`; link `javascript:` não vira `<a>` (Review Focus 1). `chatView.test.ts` (jsdom, controlador falso): renderiza 2 mensagens nos lados certos; `typing` mostra `digitando…`; `toolStatus` aparece no subtítulo; Enter chama `send`, Shift+Enter não; botão "Negar" chama `answerApproval("deny")`; `error` mostra o banner; mensagem do agente com `<b>x</b>` aparece literal.
- [ ] **Step 2: Rodar** — FAIL.
- [ ] **Step 3: Implementar** `markdown.ts`, `chatView.ts`, `styles.css`, `avatar.ts` (iniciais sobre cor fixa quando não houver `avatarUrl`).
- [ ] **Step 4: Rodar** — PASS.
- [ ] **Step 5: Ver no navegador** — `dev/preview.html` (não vai para o build) monta a view com um controlador falso; abrir e comparar lado a lado com o WhatsApp Web nos temas claro e escuro.
- [ ] **Step 6: Commit**.

---

### Task 4: Extensão — service worker, mensagens e opções

**Files:**
- Create: `ext/manifest.json`, `src/ext/background.ts`, `src/ext/bridge.ts`, `src/ext/options.ts`, `ext/options.html`, `ext/icons/*`
- Test: `test/ext/bridge.test.ts`, `test/ext/background.test.ts`

**Interfaces:**
- Consumes: `createHermesClient`, `createConversation` (Tasks 1–2)
- Produces:
  - `manifest.json`: MV3; `host_permissions: ["https://hermes.tail9f4409.ts.net:10000/*"]`; `permissions: ["storage"]`; content script `content.js` em `https://web.whatsapp.com/*` (`run_at: document_idle`); `options_page: options.html`; `background.service_worker: background.js` (`type: module`).
  - Opções em `chrome.storage.local` chave `config`: `{ baseUrl: string; apiKey: string; agentName: string; avatarUrl?: string; sessionTitle: string }`. Padrões: `baseUrl="https://hermes.tail9f4409.ts.net:10000/p/clipador"`, `agentName="Clipador"`, `sessionTitle="Canal WhatsApp"`.
  - `bridge.ts`: `createRemoteConversation(port: chrome.runtime.Port): Conversation` — mesma interface da Task 2, do lado do content script; o service worker roda o controlador real e envia `ViewState` a cada mudança. Mensagens: `{type:"call", method, args, id}` → `{type:"result", id, ok, value|error}`; `{type:"state", state}`. Porta `"hwa"`. Content script envia `{type:"ping"}` a cada 20 s enquanto `typing` (mantém o service worker vivo).
  - `background.ts`: ao conectar a porta, lê `config`, `ensureSession(sessionTitle)`, cria o controlador (store = `chrome.storage.local` com prefixo `run:`), chama `resume()` e `refresh()`; atualiza a cada 30 s enquanto houver porta conectada e o content script disser que o painel está visível (`{type:"visibility", visible}`).
  - A chave nunca sai do service worker (o `ViewState` não a contém).

- [ ] **Step 1: Testes que falham** — `bridge.test.ts` (porta falsa em par): `send` no lado remoto chega como `call` e resolve com o `result`; `state` atualiza os assinantes; erro do lado do worker vira rejeição. `background.test.ts` (`chrome` falso): sem `apiKey` → estado com `error = "Configure a chave do Hermes nas opções da extensão."`; com config → `ensureSession("Canal WhatsApp")` chamado uma vez por porta; o `ViewState` enviado não contém a chave; reconectar com run salvo chama `resume()`.
- [ ] **Step 2: Rodar** — FAIL.
- [ ] **Step 3: Implementar** manifest, bridge, background, página de opções (campos acima + botão "Testar conexão" que chama `GET /v1/models` e mostra OK/erro).
- [ ] **Step 4: Rodar** — PASS.
- [ ] **Step 5: Carregar no Chrome** — `npm run build`; `chrome://extensions` → modo desenvolvedor → "Carregar sem compactação" em `dist/ext`; opções → colar a chave → "Testar conexão" → OK.
- [ ] **Step 6: Commit**.

---

### Task 5: Injeção no WhatsApp Web

**Files:**
- Create: `src/ext/content.ts`, `src/ext/wa/selectors.ts`, `src/ext/wa/injector.ts`
- Test: `test/ext/injector.test.ts`, `test/fixtures/wa-dom.html`

**Interfaces:**
- Consumes: `mountChatView` (Task 3), `createRemoteConversation` (Task 4)
- Produces:
  - `selectors.ts`: único lugar com seletores. `findAnchors(doc: Document): { sidePane: HTMLElement; mainHost: HTMLElement } | null` — `sidePane` = `#pane-side` (lista); `mainHost` = o contêiner do painel da direita (pai de `#main` ou da tela inicial quando nenhuma conversa está aberta). Descobrir no WhatsApp real e documentar no arquivo a data em que foi verificado.
  - `detectTheme(doc: Document): "light" | "dark"` — `body.classList.contains("dark")` ou cor de fundo calculada.
  - `injector.ts`: `startInjector(doc: Document, deps: { mount: typeof mountChatView; conversation: () => Conversation; agentName: string; avatarUrl?: string }): { stop(): void }`
    - Insere `<div id="hwa-contact">` **imediatamente antes** de `#pane-side` (fora da lista virtualizada): avatar, nome, prévia da última mensagem, horário, contador de não lidas.
    - Clique no contato: cria (uma vez) `<div id="hwa-panel">` com Shadow DOM posicionado sobre `mainHost` (`position:absolute; inset:0` dentro de `mainHost`) e o mostra; avisa `visibility=true`.
    - Clique em qualquer item da lista do WhatsApp (`#pane-side` delegação) ou `Esc`: esconde o painel; `visibility=false`.
    - Não lidas: incrementa quando chega uma mensagem nova do agente com o painel escondido; zera ao abrir.
    - `MutationObserver` em `document.body`: se `#hwa-contact` sumir (o WhatsApp redesenhou), reinsere; se `findAnchors` voltar `null`, remove o que inseriu e espera.
    - Tudo dentro de `try/catch`: qualquer falha → remove o que inseriu + `console.warn("[hermes-wa] ...")`.
  - `content.ts`: espera `findAnchors` (até 60 s, via observer), conecta a porta `"hwa"`, chama `startInjector`.

- [ ] **Step 1: Testes que falham** (jsdom com `wa-dom.html`, cópia simplificada da estrutura real): contato inserido antes de `#pane-side`; clique abre o painel e chama `mount` uma vez; segundo clique não monta de novo; clique num item da lista esconde o painel; remover `#hwa-contact` da DOM → reinserido após o observer; **documento sem `#pane-side` → nada inserido, sem exceção, `console.warn` chamado** (Review Focus 2); nova mensagem do agente com painel escondido → contador `1`; abrir → `0`.
- [ ] **Step 2: Rodar** — FAIL.
- [ ] **Step 3: Implementar** com os seletores reais (inspecionar o WhatsApp Web no Chrome antes; atualizar `wa-dom.html` para refletir a estrutura atual).
- [ ] **Step 4: Rodar** — PASS.
- [ ] **Step 5: Teste real** — recarregar a extensão e o WhatsApp Web; verificar: contato no topo; abrir; mandar "oi" → "digitando…" → resposta; clicar num contato real → WhatsApp normal; voltar → conversa intacta; tema escuro do WhatsApp → painel escuro; pedir algo que use ferramenta → status "usando: …".
- [ ] **Step 6: Teste de resistência** — mandar uma tarefa longa e fechar a aba no meio; reabrir após terminar → a resposta aparece (Review Focus 4).
- [ ] **Step 7: Commit**.

---

### Task 6: PWA do celular

**Files:**
- Create: `pwa/index.html`, `pwa/manifest.webmanifest`, `pwa/sw.js` (cache só do shell estático), `pwa/icons/*`, `src/pwa/main.ts`
- Test: `test/pwa/main.test.ts`

**Interfaces:**
- Consumes: `createHermesClient`, `createConversation`, `mountChatView`
- Produces:
  - `main.ts`: `baseUrl = location.origin + "/p/clipador"`; chave em `localStorage["hwa.apiKey"]` — sem chave, mostra tela "Cole a chave do Hermes" (campo + botão "Entrar", valida com `GET /v1/models`); store do controlador = `localStorage` com prefixo `hwa.run:`; `refresh()` ao abrir, ao voltar ao foco (`visibilitychange`) e a cada 30 s visível; layout tela cheia no estilo da conversa do WhatsApp no celular.
  - Botão "Sair" no menu do cabeçalho apaga a chave.

- [ ] **Step 1: Testes que falham** (jsdom): sem chave → tela de chave; chave inválida (401) → "Chave recusada"; chave válida → monta a conversa e chama `ensureSession("Canal WhatsApp")`; `visibilitychange` para visível → `refresh()`.
- [ ] **Step 2: Rodar** — FAIL.
- [ ] **Step 3: Implementar**.
- [ ] **Step 4: Rodar** — PASS.
- [ ] **Step 5: Publicar na VPS** (confirmar com o Lucca) — `npm run build` e `scp -r dist/pwa/* root@<ip-da-vps>:/root/hermes-wa-app/`.
- [ ] **Step 6: Teste real** — no celular com Tailscale: abrir `https://hermes.tail9f4409.ts.net:10000/app/`, colar a chave, ver o mesmo histórico do PC; mandar mensagem → aparece no PC em até 30 s (Review Focus 5); "Adicionar à tela inicial".
- [ ] **Step 7: Commit**.

---

### Task 7: Fechamento

- [ ] **Step 1:** `npm test` → tudo PASS; `npm run build` sem erros.
- [ ] **Step 2:** `README.md` curto: instalar a extensão, onde pôr a chave, URL da PWA, como reverter na VPS (`tailscale serve --https=10000 off`; remover `API_SERVER_KEY` do `.env` do clipador / restaurar o backup).
- [ ] **Step 3:** Conferir na VPS que `:443`, `:8443`, Telegram e Discord seguem como antes (`tailscale serve status`, `/api/status` do dashboard com `platforms.connected: 2`).
- [ ] **Step 4: Commit**.
