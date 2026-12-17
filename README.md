# Hermes no WhatsApp

O agente `clipador` do Hermes aparece como um contato no WhatsApp Web (extensão do Chrome), e há uma página de chat para o celular. As duas usam **a mesma conversa** ("Canal WhatsApp") no Hermes. Nada passa pela rede do WhatsApp.

Para usar, o PC e o celular precisam estar na Tailscale.

## Extensão (PC)

1. `npm install && npm run build`
2. Abra `chrome://extensions`, ligue o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e escolha a pasta `dist/ext`.
3. A tela de opções abre sozinha. Cole a chave do clipador e clique em **Testar conexão** e depois em **Salvar**.
4. Recarregue o WhatsApp Web. O contato "Clipador" aparece no topo da lista.

### Encaminhar mensagens ao agente

Numa conversa real, passe o mouse sobre uma mensagem de texto. Aparecem dois botões:

- **↪ Clipador**: encaminha a mensagem na hora, com quem mandou, a conversa e a hora.
- **💬 Comentar**: abre o painel com a mensagem citada acima do campo. Escreva o comentário e envie; os dois vão juntos. O ✕ cancela.

Só texto por enquanto (figurinhas, fotos e áudios não aparecem com os botões).

Para ler a chave na VPS:
```
ssh root@<ip-da-vps> "grep ^API_SERVER_KEY= /root/hermes/instances/hermes/data/profiles/clipador/.env | cut -d= -f2-"
```

Depois de mudar o código, rode `npm run build`, clique em ↻ na extensão e recarregue a aba do WhatsApp.

## Celular

Com a Tailscale ligada, abra `https://hermes.tail9f4409.ts.net:10000/app/`, cole a mesma chave e use **Adicionar à tela inicial**.

Para publicar uma versão nova: `npm run build && scp -r dist/pwa/* root@<ip-da-vps>:/root/hermes-wa-app/`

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
