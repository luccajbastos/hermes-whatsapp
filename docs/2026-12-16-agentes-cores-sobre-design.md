# Vários agentes, uma cor por agente e "Sobre" do agente — Design

Data: 2026-12-16 · Status: aprovado na conversa ("cada agente com sua cor, pode seguir")

## 1. Intenção

Hoje a extensão põe **um** agente do Hermes (o Clipador) como contato no WhatsApp Web. O Lucca
quer:

1. **Página de configuração** onde adiciona mais agentes do Hermes, cada um virando um contato.
2. **Uma cor por agente**, para distinguir de relance com quem está falando.
3. **"Sobre" do agente**: clicar no nome/foto no topo da conversa abre os dados do agente,
   com os agendamentos (schedules), como o "Dados do contato" do WhatsApp.

## 2. Objetivos

- **Configurações** (página de opções da extensão):
  - lista de agentes; cada um tem nome, endereço da API (`…/p/<perfil>`), chave, foto (URL),
    descrição curta, título da conversa no Hermes e cor;
  - adicionar, editar, remover, "Testar conexão" por agente;
  - cor: paleta pronta, cor livre (seletor) ou "Padrão do WhatsApp";
  - a configuração atual (um agente) vira o primeiro agente da lista, sem perder nada.
- **No WhatsApp**:
  - um contato por agente, no topo da lista, na ordem das configurações; cada um com a sua
    conversa, prévia, hora e não lidas;
  - abrir um agente fecha o painel de outro; clicar numa conversa real fecha qualquer um;
  - a cor do agente pinta os balões dele (e o rabinho), a foto sem imagem e a etiqueta "IA";
    o texto do balão fica claro ou escuro conforme a cor; os balões do Lucca continuam verdes;
  - menu ∨ das mensagens: um "Comentar com o <agente>" por agente; com mais de três agentes,
    um item só, "Comentar com…", que troca o conteúdo do mesmo menu pela lista dos agentes.
- **Sobre** (clicar no nome ou na foto do cabeçalho da conversa do agente):
  - abre à direita, dentro do painel do agente, uma coluna no estilo "Dados do contato";
  - mostra foto, nome, modelo (`/v1/models`), descrição (da configuração);
  - **Agendamentos** (`GET /api/jobs`): nome, quando roda (`schedule_display`), próxima
    execução, última execução com ✓/✗ (`last_status`), "pausado" quando `enabled=false` ou
    `state` pausado; ativos primeiro, por próxima execução;
  - **Habilidades** (`/v1/skills`): contagem, lista recolhível (nome + descrição);
  - busca os dados a cada abertura; erro de rede vira uma linha "Não consegui carregar…"
    com "Tentar de novo";
  - fecha no ✕, no Esc (o primeiro Esc fecha o Sobre, o segundo a conversa) e ao fechar o painel.

## 3. Não-objetivos

- Pausar, disparar ou editar agendamentos pelo Sobre (só leitura nesta versão).
- Vários agentes na página do celular (continua com um).
- Descobrir sozinho os agentes do Hermes (cada um é adicionado com a sua chave).
- Apagar no Hermes a conversa de um agente removido das configurações.

## 4. Anti-objetivos

- Chave de API saindo do service worker / página de opções (o content script nunca a vê).
- Texto vindo do Hermes (nomes, descrições de agendamentos e habilidades) via innerHTML.
- Um agente quebrado (chave errada, fora do ar) derrubar os outros contatos.
- Mexer na VPS (nenhuma mudança no Hermes é necessária: tudo usa a chave de cada perfil).

## 5. Restrições

- Mesmas da extensão atual: MV3, sem servidor próprio, Tailscale, light DOM com as classes do
  WhatsApp (`waClasses.ts`), `console.warn("[hermes-wa] …")` quando algo do WhatsApp sumir.
- A regra que remove o `Origin` precisa cobrir os hosts de todos os agentes.
- Confirmado ao vivo em 2026-12-16 com a chave do clipador, porta 10000: `/api/jobs` (28
  agendamentos com os campos acima), `/v1/skills` (41, com name/description/category),
  `/v1/models` (1).

## 6. Abordagens

- **A — um injetor por agente (escolhida).** O injetor atual ganha um id de agente: contato,
  painel e eventos passam a ser por agente; o service worker abre uma conversa por agente
  (uma porta por agente). Reaproveita quase tudo e mantém os testes; custo: listeners globais
  repetidos por agente (poucos agentes, irrelevante).
- **B — um injetor que gerencia N agentes.** Um painel só, trocando de conversa. Menos
  listeners, mas reescreve o injetor e seus testes inteiros.
- **C — só o primeiro agente no WhatsApp, os outros num seletor dentro do painel.** Mais
  barato, mas não é "cada agente um contato", que é o que foi pedido.

## 7. Decidido na conversa

- Cada agente com a sua cor; os balões do Lucca não mudam.
- Sobre só para ver; ações sobre agendamentos ficam para depois.
- Comentar continua sendo o único item do menu (sem encaminhar direto).

## 8. Deixado para quem constrói (minhas decisões, marcadas)

- Paleta pronta: 8 tons que funcionam no claro e no escuro, mais "Padrão do WhatsApp".
- A cor entra sobrescrevendo, no painel do agente, as variáveis CSS do WhatsApp para o balão
  recebido (`--WDS-systems-bubble-surface-incoming` e a do texto, a confirmar ao vivo).
- Id do agente: gerado na criação, estável; o agente migrado recebe o id `agente-1`.
- O Sobre usa as variáveis de cor do WhatsApp (`--WDS-…`) com CSS próprio escopado no painel,
  porque não há um "Dados do contato" aberto para copiar as classes.
