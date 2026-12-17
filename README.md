# Hermes no WhatsApp

O agente `clipador` do Hermes aparece como um contato no WhatsApp Web (extensão do Chrome), e há uma página de chat para o celular. As duas usam **a mesma conversa** ("Canal WhatsApp") no Hermes. Nada passa pela rede do WhatsApp.

Para usar, o PC e o celular precisam estar na Tailscale.

## Extensão (PC)

1. `npm install && npm run build`
2. Abra `chrome://extensions`, ligue o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e escolha a pasta `dist/ext`.
3. A tela de opções abre sozinha. Cole a chave do clipador e clique em **Testar conexão** e depois em **Salvar**.
4. Recarregue o WhatsApp Web. O contato "Clipador" aparece no topo da lista.

### Comentar mensagens com o agente

Numa conversa real, abra o menu ∨ de uma mensagem de texto (ou clique com o botão direito) e escolha **Comentar com o Clipador** (há um item por agente; com mais de três, **Comentar com…** mostra a lista). A conversa do agente abre com a mensagem citada acima do campo; escreva o comentário e envie, os dois vão juntos. O ✕ cancela. Só texto por enquanto.

### Vários agentes e cores

Nas configurações da extensão (botão direito no ícone → **Opções**), **+ Adicionar agente** cria outro contato: nome, endereço `https://…:10000/p/<perfil>`, chave do perfil (`API_SERVER_KEY` do `.env` dele), foto, descrição e cor. A cor pinta os balões do agente, a foto e a etiqueta IA; os seus balões continuam verdes. Clique em **Salvar** e recarregue o WhatsApp. Remover um agente não apaga a conversa dele no Hermes. Os agentes precisam estar no mesmo Hermes (`hermes.tail9f4409.ts.net:10000`, mudando só o `/p/<perfil>`): é o único endereço que a extensão tem permissão para acessar.

### Sobre o agente

Clique no nome ou na foto no topo da conversa do agente: abre à direita o modelo, a descrição, os agendamentos (quando rodam, próxima e última execução com ✓/✗, pausados) e as habilidades. Só leitura. O primeiro Esc fecha o Sobre, o segundo a conversa.

### Mensagem de voz

Com a caixa de mensagem vazia, o botão de enviar vira microfone (verde). Clique para gravar: no lugar da caixa aparecem ✕, o tempo e as palavras reconhecidas até ali. Clique de novo no microfone para **enviar na hora**; o ✕ descarta. Na primeira vez o Chrome pede permissão de microfone para o WhatsApp Web.

A mensagem aparece como um áudio do WhatsApp: ▶, onda, duração e, embaixo, a transcrição. O ▶ toca a sua gravação, que fica guardada **só neste PC**, dentro da extensão; em outro aparelho o balão aparece sem som.

Por baixo é texto: o Hermes não recebe áudio pela API (`/v1/runs` aceita só texto e imagem). O agente recebe `🎤 0:07 · <transcrição>`. Quem transcreve é o reconhecimento de voz do próprio Chrome, que **envia o som ao Google** e precisa de internet. Se nada for reconhecido, nada é enviado.

Enquanto o agente trabalha, um balão dele mostra o que está fazendo: "Pensando…", "Usando <ferramenta>…" ou "Digitando…".

Para ler a chave na VPS:
```
ssh root@<ip-da-vps> "grep ^API_SERVER_KEY= /root/hermes/instances/hermes/data/profiles/clipador/.env | cut -d= -f2-"
```

Depois de mudar o código, rode `npm run build`, clique em ↻ na extensão e recarregue a aba do WhatsApp.

## Celular

Com a Tailscale ligada, abra `https://hermes.tail9f4409.ts.net:10000/app/`, cole a mesma chave e use **Adicionar à tela inicial**.

Para publicar uma versão nova: `npm run build && scp -r dist/pwa/* root@<ip-da-vps>:/root/hermes-wa-app/`

## Instalar num cliente

Passo a passo e script (`npm run pacote`) em [INSTALACAO.md](INSTALACAO.md).

## Desenvolvimento

- `npm test` roda os testes (Vitest). `npm run typecheck` confere os tipos.
- Os seletores do WhatsApp Web ficam todos em `src/ext/wa/selectors.ts`. Quando o WhatsApp mudar o HTML, o conserto é nesse arquivo.
- As notas da API do Hermes estão em `docs/api-notes.md`. Os dados reais usados nos testes ficam em `test/fixtures/`.

## O que foi mudado na VPS e como desfazer

| Mudança | Como desfazer |
|---|---|
| `API_SERVER_KEY` adicionada em `/root/hermes/instances/hermes/data/profiles/clipador/.env` (backup em `.env.bak-20261217-001436`) | Restaurar o backup (`cp -p .env.bak-20261217-001436 .env`) |
| `tailscale serve` na porta 10000: `/` → API do Hermes (`127.0.0.1:8642`), `/app/` → `/root/hermes-wa-app` | `tailscale serve --https=10000 off` e `rm -rf /root/hermes-wa-app` |
| Conversa "Canal WhatsApp" criada no clipador | Apagar pelo dashboard do Hermes, se quiser |

O dashboard (porta 443), o painel do clipador (8443), o Telegram e o Discord não foram tocados.
