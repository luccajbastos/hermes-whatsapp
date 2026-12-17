# Instalar num cliente

A extensão não está na Chrome Web Store: ela é instalada como "extensão sem compactação" (modo do desenvolvedor). O script `npm run pacote` gera um `.zip` por cliente com a extensão já apontada para o agente dele, um instalador de dois cliques (Windows) e um `LEIA-ME.txt` com o passo a passo para quem vai instalar.

## 1. Do nosso lado

1. **O agente do cliente no Hermes.** Um perfil (por exemplo `padaria`) servido em `https://<host>:10000/p/<perfil>`. Confira que `/v1/models` responde com a chave do perfil.
2. **A chave do perfil** (fica no `.env` do perfil, na VPS):
   ```
   ssh root@<ip-da-vps> "docker exec hermes grep ^API_SERVER_KEY= /opt/data/profiles/<perfil>/.env | cut -d= -f2-"
   ```
   Não cole a chave em chat, e-mail ou no repositório. Mande por um canal seguro (gerenciador de senhas, mensagem temporária).
3. **Acesso de rede.** Se o Hermes só existe na nossa Tailscale, o computador do cliente precisa enxergá-lo: no painel da Tailscale, compartilhe a máquina do Hermes com o e-mail do cliente (Machines › hermes › Share). Ele instala a Tailscale, entra com esse e-mail e aceita o convite; só essa máquina fica visível para ele.
4. **Gerar o pacote** (na pasta do projeto, com `npm install` feito):
   ```
   npm run pacote -- --cliente "Padaria São João" --agente "Atendente" --url https://<host>:10000/p/padaria
   ```
   Sai em `dist/pacotes/hermes-whatsapp-padaria-sao-joao-<versão>.zip`. O script refaz o build normal no fim, então o `dist/ext` continua sendo o nosso.
5. Mande o `.zip` ao cliente e, **por outro canal**, a chave.

## 2. No computador do cliente (Windows)

Está no `LEIA-ME.txt` do pacote, com o endereço e o nome do agente já preenchidos. Em resumo:

1. Chrome com o WhatsApp Web conectado; Tailscale conectada (teste: abrir `<url>/v1/models` mostra um erro de autorização, o que é normal).
2. Extrair o `.zip` e dar dois cliques em `instalar.cmd`: copia a extensão para `%LOCALAPPDATA%\HermesWhatsApp\extensao` (pasta fixa — a extensão para de funcionar se a pasta sumir), deixa o caminho copiado e abre `chrome://extensions`.
3. Em `chrome://extensions`: ligar **Modo do desenvolvedor** › **Carregar sem compactação** › colar o caminho.
4. As configurações abrem sozinhas: conferir nome e endereço, colar a chave, **Testar conexão**, **Salvar**.
5. Recarregar a aba do WhatsApp Web: o agente aparece na lista de conversas.

Em Mac ou Linux não há instalador: extraia o `.zip`, copie a pasta `extensao` para um lugar fixo e siga do passo 3.

## 3. Atualizar

Gere um pacote novo com o mesmo comando (a versão vem do `ext/manifest.json`), mande ao cliente, ele roda `instalar.cmd` de novo e clica em ↻ na extensão em `chrome://extensions`. Configurações e chave continuam (a pasta é a mesma, então o Chrome trata como a mesma extensão).

## Bom saber

- **Um Hermes por pacote.** A extensão só tem permissão para o endereço do `--url`. Mais agentes no mesmo endereço (outros `/p/<perfil>`) podem ser adicionados nas configurações; em outro endereço, gere outro pacote.
- **A chave fica no Chrome do cliente**, no armazenamento da extensão, sem criptografia: quem usa aquele perfil do Chrome consegue lê-la. Use uma chave por cliente, para poder trocar só a dele.
- **Voz:** o reconhecimento de voz do Chrome envia o som ao Google para transcrever; as gravações ficam só naquele computador.
- O pacote não leva nenhuma chave, nem a nossa configuração.
