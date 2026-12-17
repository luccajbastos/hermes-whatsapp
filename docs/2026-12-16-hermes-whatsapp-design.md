# Agente Hermes como "contato" no WhatsApp Web + chat no celular — Design

Data: 2026-12-16 · Status: aprovado

## 1. Intenção

O Lucca usa o Hermes (Nous Research) e quer falar com **um agente específico** sem abrir
outra janela: o agente aparece **dentro do WhatsApp Web como se fosse um contato**, com o
mesmo visual do WhatsApp — mas as mensagens vão para o Hermes, não para a rede do WhatsApp.
Quando estiver longe do computador, usa um **segundo canal** (página de chat no celular)
que continua **a mesma conversa**.

Ligação por voz fica para uma conversa futura.

## 2. Objetivos

- Extensão do Chrome (Manifest V3) que, em `web.whatsapp.com`:
  - mostra o agente fixado no topo da lista de conversas (foto, nome, prévia da última
    mensagem, horário, contador de não lidas);
  - ao clicar, abre a conversa com o agente no lugar do painel da direita, no visual do
    WhatsApp (balões, horário, ✓/✓✓, "digitando…", tema claro/escuro igual ao do WhatsApp);
  - mostra em tempo real o que o agente está fazendo ("usando: pesquisa na web…");
  - permite enviar texto e imagem;
  - mostra pedidos de aprovação/esclarecimento do Hermes como mensagens com botões;
  - ao clicar em qualquer contato real, o WhatsApp volta a funcionar normalmente.
- Página de chat (canal 2) acessível pelo celular, com o mesmo visual e **a mesma conversa**.
- Sem servidor próprio: os dois canais falam direto com a API do Hermes na VPS, via Tailscale.

## 3. Não-objetivos (por enquanto)

- Ligação por voz e mensagens de áudio.
- Enviar ou ler qualquer coisa pela rede real do WhatsApp.
- Vários agentes (é um agente só).
- Publicar na Chrome Web Store (instalação "sem compactação", uso pessoal).
- Outros navegadores além do Chrome.

## 4. Anti-objetivos (seria fracasso mesmo "funcionando")

- Mexer no funcionamento interno do WhatsApp (store/módulos internos, estilo WA-JS) ou
  correr qualquer risco de mandar algo para um contato real.
- Atrapalhar o uso normal do WhatsApp: se o encaixe falhar (WhatsApp mudou o HTML), a
  extensão some em silêncio e o WhatsApp segue intacto.
- Expor a API do Hermes na internet pública.
- As duas pontas mostrarem conversas diferentes.

## 5. Restrições e estado atual (verificado em 2026-12-16)

- Hermes **v1.0.3** (release 2026.9.24) roda na VPS `root@<ip-da-vps>`, em Docker:
  container `hermes` (imagem `hermes-agent-local:stable`, compose em
  `/root/hermes/instances/hermes`, dados em `/root/hermes/instances/hermes/data` →
  `/opt/data`). Plataformas conectadas: Telegram e Discord.
- Agentes nessa instância: o **padrão** e um agente nomeado **`clipador`**
  (`data/profiles/clipador`). `multiplex_profiles` não está configurado; `clipador` não
  tem chave própria de API.
- **API Server já ligada**: escuta em `127.0.0.1:8642` (só local), `/health` → 200,
  `Bearer` obrigatório. `/v1/capabilities` confirma: sessões com chat e streaming, runs com
  eventos SSE, stop, steer, aprovação, eventos de ferramenta. `audio_api: false`,
  `realtime_voice: false`.
- `tailscale serve` hoje: `https://hermes.tail9f4409.ts.net` (443) → dashboard
  (`127.0.0.1:9120`, login `basic`); `:8443` → painel do clipador (`127.0.0.1:8769`).
  **A API (8642) não está exposta na tailnet.**
- A API do Hermes (docs oficiais) oferece o que precisamos:
  - `GET/POST /api/sessions`, `GET /api/sessions/{id}/messages`,
    `POST /api/sessions/{id}/chat/stream` (SSE);
  - `POST /v1/runs`, `GET /v1/runs/{id}/events` (SSE: `tool.started`, `tool.completed`,
    `message.delta`, `run.completed`…), `GET /v1/runs/{id}`, `POST /v1/runs/{id}/approval`,
    `POST /v1/runs/{id}/clarify`, `POST /v1/runs/{id}/stop`;
  - entrada de imagem (`image_url` / `input_image`); **sem áudio e sem arquivos**;
  - uma sessão criada pelo CLI/TUI/mensageria **não** pode ser usada pela API (409) — a
    conversa dos canais novos é própria, separada do Telegram etc. A memória de longo prazo
    do agente continua a mesma.
- Agentes (ex-"profiles") ficam em `~/.hermes/profiles/<nome>/`; um gateway por máquina.
  Para servir um agente nomeado pela API, a doc cita `gateway.multiplex_profiles`
  (rota `/p/<agente>/`, chave própria por agente) — **não verificado na v1.0.3**.
- O WhatsApp Web muda o HTML com frequência: os pontos de encaixe precisam ser poucos e
  fáceis de ajustar.

## 6. Abordagens consideradas

**Encaixe na tela do WhatsApp**

| | Como | Troca | |
|---|---|---|---|
| **A — Painel próprio por cima** | Content script insere um item fixo acima da lista de conversas e, ao clicar, desenha a conversa (Shadow DOM) sobre o painel da direita, copiando o visual do WhatsApp | Não toca no interno do WhatsApp; quebra só em 2 pontos de encaixe, conserto pequeno | **Escolhida** |
| B — Interno do WhatsApp | Criar um chat falso no modelo interno (estilo WA-JS) e deixar o WhatsApp desenhar | Visual 100% nativo, mas quebra a cada atualização, mais detectável, risco de envio real | Descartada |
| C — Painel lateral do Chrome | Side Panel API ao lado do WhatsApp | Estável, mas não parece um contato | Descartada |

**Conexão com o Hermes**

| | Troca | |
|---|---|---|
| **Tailscale** | Hermes fica privado; celular precisa do app Tailscale ligado | **Escolhida** |
| Endereço público HTTPS | Funciona sem VPN, mas expõe a API de um agente com ferramentas na VPS | Descartada |

## 7. Design

### 7.1 Visão geral

```
Chrome (PC, Tailscale)                         Celular (app Tailscale)
 ├─ content script em web.whatsapp.com          └─ página de chat (PWA)
 │    └─ UI do "contato" (Shadow DOM)                 │
 └─ service worker da extensão ──┐                    │
                                 ▼                    ▼
          https://hermes.tail9f4409.ts.net:<porta-api>  (tailscale serve)
                                 │
                       API Server do Hermes (127.0.0.1:8642) → agente X
```

- **Núcleo compartilhado** ("chat core"): cliente da API + modelo da conversa + componentes
  de interface no visual WhatsApp. Usado pela extensão e pela página do celular.

### 7.2 Conversa única

- Uma sessão fixa no Hermes, criada via `POST /api/sessions` com título fixo
  (ex.: `Canal WhatsApp`). Os dois canais a localizam pelo título (`GET /api/sessions`) e
  guardam o id localmente.
- **O servidor é a fonte da verdade**: o histórico exibido vem de
  `GET /api/sessions/{id}/messages`. O streaming serve só para mostrar a resposta ao vivo;
  ao fim de cada resposta (ou ao reabrir/voltar ao foco) o histórico é recarregado.
  Assim, mensagens mandadas pelo celular aparecem no PC e vice-versa, e uma conexão
  derrubada não perde nada.
- Com a conversa aberta e a aba visível, recarregar o histórico a cada ~30 s para pegar o
  que veio do outro canal. *(decisão minha)*

### 7.3 Extensão (Manifest V3)

- **Content script** (`web.whatsapp.com`):
  - insere o item do agente **acima** da lista virtualizada (não dentro dela), para não
    brigar com a rolagem do WhatsApp; `MutationObserver` reinsere se o WhatsApp redesenhar;
  - ao clicar: esconde o painel da direita do WhatsApp e mostra o painel do agente (Shadow
    DOM, para o CSS do WhatsApp não vazar e vice-versa); ao clicar em qualquer conversa
    real, esconde o painel do agente e devolve o do WhatsApp;
  - segue o tema do WhatsApp (claro/escuro) lendo a classe/variáveis do `body`;
  - **seletores centralizados em um único arquivo**, com fallback: se não achar os pontos
    de encaixe, não faz nada e registra no console.
- **Service worker**: faz todas as chamadas à API (permissão de host para o endereço da
  tailnet ⇒ sem problema de CORS e sem conteúdo misto), mantém o stream, guarda a chave.
- **Página de opções**: endereço da API, chave (`API_SERVER_KEY` do agente), nome e foto
  do agente, título da sessão. Guardado em `chrome.storage.local`. *(decisão minha: é uso
  pessoal numa máquina sua; a chave nunca vai para o content script nem para a página do
  WhatsApp)*

### 7.4 Comportamento da conversa

- Enviar texto (Enter envia, Shift+Enter quebra linha) e imagem (anexo ou colar).
- Enquanto o agente trabalha: "digitando…" no cabeçalho + linha de status com a ferramenta
  em uso (eventos `tool.started` / `tool.completed`).
- Resposta chega em streaming no balão.
- **Aprovação** (`/approval`) e **esclarecimento** (`/clarify`): aparecem como mensagem do
  agente com botões ("Aprovar" / "Negar", ou campo de resposta).
- Botão para interromper a resposta (`/stop`).
- Markdown básico nas respostas (negrito, itálico, código, listas, links), no estilo do
  WhatsApp.
- Contador de não lidas no item do agente quando uma resposta termina e a conversa não
  está aberta. *(decisão minha: sem notificação do sistema por ora)*
- Erros (API fora, chave errada, Tailscale desligado) aparecem como aviso no topo da
  conversa, com o motivo.

### 7.5 Canal 2 — página no celular

- Página estática (PWA, "adicionar à tela inicial") usando o mesmo núcleo de chat.
- Servida pelo próprio `tailscale serve` na VPS **na mesma origem da API** (ex.: API em
  `/`, página em `/app/`), o que evita CORS. *(decisão minha)*
- Chave digitada uma vez e guardada no aparelho (`localStorage`). *(decisão minha: só é
  acessível dentro da tailnet)*
- Mesmo comportamento da seção 7.4.

### 7.6 Mudanças necessárias na VPS (pedir confirmação antes de executar)

1. Expor a API pela tailnet com `tailscale serve` numa porta HTTPS livre (443 e 8443 já
   estão em uso): `/` → `http://127.0.0.1:8642` e `/app/` → arquivos da página do canal 2.
2. Só se o agente escolhido for o `clipador`: ligar `multiplex_profiles` e criar a chave
   de API própria dele (exige reiniciar o container `hermes` — afeta Telegram/Discord por
   alguns segundos).
3. Não alterar o dashboard, o painel do clipador, as plataformas conectadas nem
   memória/sessões existentes.

## 8. Deixado para quem construir

- Estrutura de pastas, ferramenta de build e testes.
- Seletores exatos do WhatsApp Web (descobrir na hora, isolar num arquivo).
- ~~Escolha entre `chat/stream` e `/v1/runs`~~ → **`/v1/runs` + `session_id`** (decidido no
  plano): no `chat/stream` a queda da conexão interrompe o agente; em `/v1/runs` o run
  continua e os eventos são retomados por `last_seq`.
- ~~Porta do `tailscale serve`~~ → **10000**.
- Esclarecimento (`clarify`): a v1.0.3 não emite esse evento no stream de runs → fica de
  fora até existir. Aprovação continua.

## 9. Decisões do Lucca

- Agente do teste: **`clipador`** (2026-12-16). Logo, os itens 1 e 2 da seção 7.6 se
  aplicam.
- Design aprovado em 2026-12-16.
