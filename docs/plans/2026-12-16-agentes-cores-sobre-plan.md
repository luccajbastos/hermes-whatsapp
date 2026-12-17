# Vários agentes, cor por agente e Sobre — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A extensão passa a ter N agentes do Hermes (um contato cada, com a sua cor), configurados numa página de opções, e um painel "Sobre" com modelo, agendamentos e habilidades do agente.

**Architecture:** Um injetor por agente (abordagem A do desenho): contato e painel ganham id de agente; o service worker abre uma conversa por porta `hwa:<id>` e responde a lista pública de agentes (sem chave) por mensagem. O Sobre é buscado pelo worker (a chave nunca sai de lá) e desenhado por um módulo próprio dentro do painel do agente.

**Tech Stack:** TypeScript, Chrome MV3, vitest + jsdom, esbuild (`node build.mjs`).

**Spec:** `docs/2026-12-16-agentes-cores-sobre-design.md`

## Global Constraints

- A chave de API nunca chega ao content script; a lista enviada à aba é `PublicAgent` (sem `apiKey`).
- Texto vindo do Hermes ou da configuração só por `textContent`, nunca `innerHTML`.
- Um agente com erro (sem chave, 401, rede) não impede os outros de aparecer.
- Nenhuma mudança na VPS.
- Faltando âncora do WhatsApp: não mexer em nada e `console.warn("[hermes-wa] …")`.
- A configuração antiga (`config`) vira o agente `agente-1` sem perder campos; `config` fica intocada no storage.
- Commits com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; push em `feat/hermes-whatsapp` (repo privado).

## Review Focus

1. Dois agentes no mesmo host com chaves diferentes: cada porta usa a sua chave; a sessão/run salva de um não vaza para o outro (prefixo `run:<sessionId>:` já separa — teste no worker).
2. Agente removido das configurações com a aba aberta: após recarregar, o contato some e nada quebra (teste no content wiring via `listAgents`).
3. WhatsApp re-renderiza a lista: os contatos voltam na ordem das configurações (teste no injector com dois agentes).
4. Cor muito clara ou muito escura: texto do balão legível (`textOn`), teste com `#ffffff` e `#000000`.
5. `/api/jobs` com campos nulos (`next_run_at`/`last_run_at`/`last_status` null) e lista vazia: Sobre mostra "—" e "Nenhum agendamento" (teste no aboutPanel).

---

### Task 1: Configuração com vários agentes

**Files:**
- Modify: `src/ext/config.ts`
- Test: `test/ext/config.test.ts` (novo; `chrome.storage.local` falso em memória)

**Interfaces:**
- Produces:
  - `type AgentConfig = { id: string; name: string; baseUrl: string; apiKey: string; avatarUrl?: string; description?: string; sessionTitle: string; color?: string }` (`color` = `#rrggbb`; ausente = padrão do WhatsApp)
  - `type PublicAgent = Omit<AgentConfig, "apiKey" | "baseUrl" | "sessionTitle">`
  - `loadAgents(): Promise<AgentConfig[]>`, `saveAgents(list: AgentConfig[]): Promise<void>`, `newAgentId(list: AgentConfig[]): string` (`agente-<n>` livre), `toPublic(a: AgentConfig): PublicAgent`
  - `validateAgent(a: AgentConfig): string | null` (mensagem em pt-BR ou null)
  - `PALETTE: string[]` (8 tons) e `textOn(hex: string): "#111b21" | "#ffffff"` (luminância relativa > 0.5 → escuro)
  - `loadConfig` e `ExtConfig` saem; quem usava passa a usar `AgentConfig`.

- [ ] **Step 1: Testes que falham**
  - `migrates the old single config into agente-1`: storage `{config:{baseUrl:"https://h:10000/p/clipador",apiKey:"k",agentName:"Clipador",avatarUrl:"",sessionTitle:"Canal WhatsApp"}}` → `loadAgents()` devolve `[{id:"agente-1",name:"Clipador",baseUrl:…,apiKey:"k",sessionTitle:"Canal WhatsApp"}]`, grava `agents` e mantém `config`.
  - `no config at all gives one default agent without key` (`apiKey:""`, nome "Clipador").
  - `saved agents win over the old config`.
  - `newAgentId skips taken ids` (`["agente-1","agente-3"]` → `"agente-2"`).
  - `validateAgent`: sem nome → `"Dê um nome ao agente."`; URL sem `https://` ou sem `/p/` → `"Endereço inválido: use https://…/p/<perfil>."`; sem chave → `"Cole a chave da API do agente."`; válido → `null`.
  - `textOn("#ffffff") === "#111b21"`, `textOn("#000000") === "#ffffff"`, `textOn("#1f6feb") === "#ffffff"`.
  - `toPublic` não tem `apiKey`, `baseUrl` nem `sessionTitle`.
- [ ] **Step 2:** `npx vitest run test/ext/config.test.ts` → FAIL (exports ausentes).
- [ ] **Step 3:** Implementar em `config.ts`.
- [ ] **Step 4:** Mesmo comando → PASS; `npx tsc --noEmit` vai acusar os usos antigos de `loadConfig` (corrigidos na Task 2).
- [ ] **Step 5:** Commit junto com a Task 2 (a árvore só compila com as duas).

### Task 2: Service worker e ponte por agente; cliente com agendamentos e habilidades

**Files:**
- Modify: `src/core/types.ts`, `src/core/hermesClient.ts`, `src/ext/worker.ts`, `src/ext/bridge.ts`, `src/ext/background.ts`, `src/ext/originRule.ts`
- Test: `test/core/hermesClient.test.ts`, `test/ext/worker.test.ts`, `test/ext/bridge.test.ts`, `test/ext/originRule.test.ts`; fixture nova `test/fixtures/jobs.json` (2 jobs: um ativo, um com `enabled:false` e campos de data `null`) e `test/fixtures/skills.json`

**Interfaces:**
- Consumes: `AgentConfig`, `PublicAgent`, `toPublic`, `loadAgents` (Task 1).
- Produces:
  - `types.ts`: `type AgentJob = { id: string; name: string; schedule: string; nextRunAt: number | null; lastRunAt: number | null; lastStatus: string | null; paused: boolean }`, `type AgentSkill = { name: string; description: string }`, `type AgentAbout = { model: string | null; jobs: AgentJob[]; skills: AgentSkill[] }`
  - `HermesClient.listJobs(): Promise<AgentJob[]>` (GET `/api/jobs`; `schedule` = `schedule_display` ?? `schedule.display` ?? `""`; `paused` = `enabled === false || state === "paused"`), `HermesClient.listSkills(): Promise<AgentSkill[]>` (GET `/v1/skills`, `data[]`)
  - `bridge.ts`: `portName(agentId: string): string` → `"hwa:" + id`; `agentIdFrom(portName: string): string | null`; `AgentInfo` passa a ser `PublicAgent`; `ToWorker` ganha `{ type: "about"; id: number }`; `RemoteConversation.about(): Promise<AgentAbout>`
  - `worker.ts`: `WorkerDeps.getAgent(id: string): Promise<AgentConfig | undefined>`; agente inexistente → posta estado com erro `"Agente removido das opções. Recarregue a aba."`; `about` → `Promise.all([listModels, listJobs, listSkills])` com `model = models[0] ?? null`; jobs ordenados: não pausados primeiro, depois por `nextRunAt` (null por último)
  - `background.ts`: `chrome.runtime.onMessage` `{type:"hwa:agents"}` → responde `PublicAgent[]`; `onConnect` aceita portas `hwa:*`
  - `originRule(extensionId: string, baseUrls: string[])` → `requestDomains` = hostnames únicos; reaplicada quando `agents` muda no storage

- [ ] **Step 1: Testes que falham**
  - hermesClient: `listJobs maps the Hermes job shape` (fixture → `[{name, schedule:"todo dia 09:00", nextRunAt:Date.parse(...), lastStatus:"ok", paused:false}, {…, nextRunAt:null, lastRunAt:null, lastStatus:null, paused:true}]`); `listSkills reads data[]`.
  - worker: `two ports for two agents use each agent's own key` (createClient chamado com `apiKey` "k1" e "k2"); `unknown agent id posts the removed-agent error`; `about returns model, sorted jobs and skills`; `the agent message carries no apiKey`.
  - bridge: `about() round-trips through the port`; `portName/agentIdFrom` ida e volta, `agentIdFrom("outra") === null`.
  - originRule: dois agentes em hosts diferentes → `requestDomains` com os dois; mesmo host repetido → um só.
- [ ] **Step 2:** `npx vitest run test/core test/ext/worker.test.ts test/ext/bridge.test.ts test/ext/originRule.test.ts` → FAIL.
- [ ] **Step 3:** Implementar. O PWA (`src/pwa`) não muda além de compilar.
- [ ] **Step 4:** Mesmo comando → PASS; `npx tsc --noEmit` limpo exceto `content.ts`/`options.ts`/injetor (Tasks 3–6). Se o tsc bloquear o commit, adaptar `content.ts` ao mínimo (primeiro agente) agora e ledger o ruling.
- [ ] **Step 5:** Commit `feat: configuração e worker com vários agentes; cliente lê agendamentos e habilidades`.

### Task 3: Injetor por agente

**Files:**
- Modify: `src/ext/wa/injector.ts`, `src/ext/wa/waSkin.ts` (escopo CSS `#hwa-panel` → `.hwa-panel`), `src/ext/keyShield.ts` (`closest(".hwa-panel")`), `src/ext/wa/waSkin.ts#syncWallpaper` (sem mudança de assinatura)
- Test: `test/ext/injector.test.ts`, `test/ext/keyShield.test.ts`, `test/ext/waSkin.test.ts`, `test/ext/flow.test.ts`

**Interfaces:**
- Produces: `InjectorDeps` ganha `agentId: string`, `order: number`, `color?: string`, `description?: string`, `loadAbout(): Promise<AgentAbout>`; elementos: contato `div.hwa-contact#hwa-contact-<id>[data-hwa-agent][data-hwa-order]`, painel `div.hwa-panel#hwa-panel-<id>`; `TAKEOVER` leva `detail: agentId` e só para o injetor do mesmo agente.

- [ ] **Step 1: Testes que falham** (helpers de teste passam a criar injetores com `agentId`)
  - `two agents get two contacts above the chat list, in settings order` (ordem 0 e 1, independentemente de qual começou primeiro).
  - `after WhatsApp re-renders the list, contacts come back in order`.
  - `opening agent B closes agent A's panel` (click em `#hwa-contact-b` → painel A oculto, B visível).
  - `takeover of agent A leaves agent B running`.
  - `the key shield routes keys from any agent panel`.
  - Testes antigos com `#hwa-contact`/`#hwa-panel` trocados para os ids novos.
- [ ] **Step 2:** `npx vitest run test/ext` → FAIL nos novos.
- [ ] **Step 3:** Implementar: inserir antes do primeiro `.hwa-contact` irmão com `data-hwa-order` maior, senão antes de `#pane-side`; no `onListPress`, clique em `.hwa-contact` de outro agente → `hide()`; CSS de contato por classe (um `<style>` compartilhado, removido só quando não restar contato).
- [ ] **Step 4:** `npx vitest run` → tudo PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat: um contato e um painel por agente`.

### Task 4: Cor por agente

**Files:**
- Modify: `src/ext/wa/injector.ts`, `src/ext/wa/waSkin.ts`, `src/ui/avatar.ts`
- Test: `test/ext/waSkin.test.ts`, `test/ext/injector.test.ts`

**Interfaces:**
- Consumes: `textOn` (Task 1), `InjectorDeps.color` (Task 3).
- Produces: `makeAvatar(name, url?, color?)`; painel com `data-hwa-color` e, no `style`, `--WDS-systems-bubble-surface-incoming: <cor>` e `--hwa-in-text: textOn(cor)`; regra escopada `.hwa-panel[data-hwa-color] .hwa-in .selectable-text, … .hwa-in .hwa-time { color: var(--hwa-in-text) }`.

- [ ] **Step 0 (ao vivo, só leitura):** confirmar que a classe do balão recebido e o rabinho usam `var(--WDS-systems-bubble-surface-incoming)` (regra CSS da classe `x1ew7x2d`/tail). Se o rabinho usar outra variável, sobrescrever as duas; ledger o que foi achado.
- [ ] **Step 1: Testes que falham**
  - `an agent color paints its incoming bubbles and keeps the user's green` (variável no painel; nada em `.hwa-out`).
  - `light color gets dark text` (`#f5e6a8` → `--hwa-in-text: #111b21`).
  - `no color leaves WhatsApp's default` (sem `data-hwa-color`, sem variável).
  - `contact avatar and IA tag use the agent color`.
- [ ] **Step 2:** `npx vitest run test/ext/waSkin.test.ts test/ext/injector.test.ts` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npx vitest run` → PASS.
- [ ] **Step 5:** Commit `feat: cada agente com a sua cor`.

### Task 5: Sobre do agente

**Files:**
- Create: `src/ext/wa/aboutPanel.ts`
- Modify: `src/ui/chatView.ts` (`ChatViewOptions.onHeaderClick?: () => void`; avatar+nome do cabeçalho clicáveis nas duas peles), `src/ext/wa/injector.ts`
- Test: `test/ext/aboutPanel.test.ts` (novo), `test/ui/chatViewContract.ts`, `test/ext/injector.test.ts`

**Interfaces:**
- Consumes: `AgentAbout`, `InjectorDeps.loadAbout/description/color` (Tasks 2–3).
- Produces: `mountAbout(host: HTMLElement, info: { name: string; avatarUrl?: string; color?: string; description?: string }, load: () => Promise<AgentAbout>, now?: () => number): { open(): void; close(): boolean; isOpen(): boolean; destroy(): void }` (`close()` devolve se estava aberto). Painel com classe `hwa-about-open` divide a área: conversa à esquerda, Sobre à direita (`min(420px, 40%)`).
- Formato de data: hoje → `hoje 14:05`; amanhã/ontem → `amanhã 09:00`/`ontem 22:10`; senão `dd/mm hh:mm`.

- [ ] **Step 1: Testes que falham**
  - contract: `clicking the header name or avatar calls onHeaderClick` (nas duas peles).
  - aboutPanel: `shows name, model, description and a loading line, then the data`; `jobs list: name, schedule, next run, last run with ✓/✗, paused tag; active first`; `null dates show —`; `empty jobs shows Nenhum agendamento`; `skills collapsed with count, expand on click`; `load error shows Não consegui carregar… and Tentar de novo reloads`; `text from Hermes is not parsed as HTML` (nome `<img src=x onerror=…>` vira texto); `reopening fetches again`.
  - injector: `header click opens About; first Esc closes About, second closes the panel`; `hiding the panel closes About`.
- [ ] **Step 2:** `npx vitest run test/ext/aboutPanel.test.ts test/ui test/ext/injector.test.ts` → FAIL.
- [ ] **Step 3:** Implementar com CSS escopado em `.hwa-panel .hwa-about`, cores via `--WDS-…` do WhatsApp (fundo, texto secundário, divisores), ✕ no topo.
- [ ] **Step 4:** `npx vitest run` → PASS; `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat: Sobre do agente com modelo, agendamentos e habilidades`.

### Task 6: Página de configurações

**Files:**
- Modify: `ext/options.html`, `src/ext/options.ts`
- Test: `test/ext/options.test.ts` (novo, jsdom carregando o corpo de `options.html`; `chrome.storage`, `declarativeNetRequest` e `fetch` falsos)

**Interfaces:**
- Consumes: `loadAgents`, `saveAgents`, `newAgentId`, `validateAgent`, `PALETTE`, `textOn`, `originRule` (Tasks 1–2), `createHermesClient`.
- Produces: tela com lista de agentes (foto/cor, nome, endereço) + formulário do agente escolhido (nome, endereço, chave, foto, descrição, título da conversa, cor: 8 amostras + "Padrão do WhatsApp" + `<input type="color">`), botões "Adicionar agente", "Remover", "Salvar", "Testar conexão"; prévia de um balão na cor escolhida.

- [ ] **Step 1: Testes que falham**
  - `lists the migrated agent`; `Adicionar agente creates agente-2 and selects it`; `Salvar with an invalid agent shows the validation message and saves nothing`; `Salvar writes agents and says to reload WhatsApp`; `Remover asks inline (Remover de vez?) and only then removes`; `picking a swatch sets the color and the preview text color`; `the key field is a password input and is never rendered into the list`; `Testar conexão reports the model or the error text`.
- [ ] **Step 2:** `npx vitest run test/ext/options.test.ts` → FAIL.
- [ ] **Step 3:** Implementar (DOM com `textContent`; mesmo visual atual da página).
- [ ] **Step 4:** `npx vitest run` → PASS.
- [ ] **Step 5:** Commit `feat: página de configurações com vários agentes e cores`.

### Task 7: Menu ∨ por agente e ligação na aba

**Files:**
- Modify: `src/ext/wa/messageMenu.ts`, `src/ext/content.ts`, `ext/manifest.json` (versão 0.4.0), `README.md`
- Test: `test/ext/messageMenu.test.ts`, `test/ext/flow.test.ts`

**Interfaces:**
- Consumes: `portName`, `PublicAgent` (Task 2), injetor por agente (Tasks 3–5).
- Produces: `startMessageMenu(doc, { agents: { id: string; name: string }[]; onComment(agentId: string, m: ForwardedMessage): void })`; `content.ts`: `chrome.runtime.sendMessage({type:"hwa:agents"})` → para cada agente, uma `createRemoteConversation(() => chrome.runtime.connect({ name: portName(id) }))` e um injetor com `order` = índice; `Injector.forward(m, "comment")` continua.

- [ ] **Step 1: Testes que falham**
  - `one Comentar item per agent, in order, right after Forward` (2 agentes).
  - `more than three agents: one Comentar com… item that swaps the menu to the agent list; choosing one calls onComment with that id`.
  - flow: `two agents end to end: each contact opens its own conversation and sends with its own key`.
- [ ] **Step 2:** `npx vitest run test/ext/messageMenu.test.ts test/ext/flow.test.ts` → FAIL.
- [ ] **Step 3:** Implementar; README: seções "Vários agentes", "Cores", "Sobre".
- [ ] **Step 4:** `npx vitest run` → PASS; `npx tsc --noEmit`; `node build.mjs` → `build ok`.
- [ ] **Step 5:** Commit `feat: comentar com qualquer agente; aba liga um contato por agente` e push.

### Task 8: Verificação ao vivo

- [ ] Pedir ao Lucca ↻ na extensão; abrir as opções e conferir a migração do Clipador (sem mostrar a chave).
- [ ] Com o Lucca: adicionar um segundo agente só se ele indicar qual (perfil + chave); senão verificar com um agente só e dizer isso.
- [ ] Na aba do WhatsApp (só conversas sem não lidas): cor do Clipador nos balões, Sobre abrindo/fechando, agendamentos listados, Esc em dois tempos, menu ∨ com o item por agente.
- [ ] Console sem `[hermes-wa]` de erro. Commit de ajustes e push.
