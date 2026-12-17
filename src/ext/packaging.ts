// Pieces of `npm run pacote` (scripts/pacote.ts): a copy of the extension for one client,
// pointed at that client's Hermes, zipped with an installer and a read-me. No key goes in it.

export function agentUrl(raw: string): { url: string; origin: string; perfil: string } {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new Error(`Endereço inválido: ${raw}`); }
  if (u.protocol !== "https:") throw new Error("O endereço do agente precisa ser https://");
  const m = /^\/p\/([^/]+)\/?$/.exec(u.pathname);
  if (!m) throw new Error("O endereço do agente precisa terminar em /p/<perfil>");
  return { url: `${u.origin}/p/${m[1]}`, origin: u.origin, perfil: m[1] };
}

export function clientManifest<M extends { host_permissions?: string[] }>(manifest: M, origin: string): M {
  return { ...manifest, host_permissions: [`${origin}/*`] };
}

const slug = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const zipName = (cliente: string, versao: string) => `hermes-whatsapp-${slug(cliente)}-${versao}.zip`;

export const INSTALL_DIR = "%LOCALAPPDATA%\\HermesWhatsApp\\extensao";

export function leiaMe(o: { cliente: string; agente: string; url: string; versao: string }): string {
  const tailscale = /\.ts\.net(:\d+)?\//.test(`${new URL(o.url).host}/`);
  return `Hermes no WhatsApp — instalação
Cliente: ${o.cliente} · versão ${o.versao}

O agente "${o.agente}" aparece como um contato no WhatsApp Web deste computador.
As mensagens vão só para o agente, nunca para o WhatsApp.

ANTES DE COMEÇAR
1. Google Chrome instalado e o WhatsApp Web conectado (https://web.whatsapp.com).
2. ${tailscale
    ? `Tailscale instalado e conectado com a conta que recebeu o convite (https://tailscale.com/download).
   Teste: abra no Chrome ${o.url}/v1/models
   Deve aparecer uma mensagem de erro de autorização — isso é normal, quer dizer que o agente
   está ao alcance. Se a página não abrir, a Tailscale não está conectada.`
    : `Acesso ao endereço do agente: abra no Chrome ${o.url}/v1/models
   Deve aparecer uma mensagem de erro de autorização — isso é normal.`}
3. A chave do agente, que você recebeu separadamente (não está neste arquivo).

INSTALAR
1. Extraia este .zip (botão direito > Extrair tudo).
2. Dê dois cliques em instalar.cmd. Ele copia a extensão para uma pasta fixa
   (${INSTALL_DIR}) e abre a página de extensões do Chrome.
   Se o Windows avisar sobre o arquivo: "Mais informações" > "Executar assim mesmo".
3. Em chrome://extensions (se não abrir sozinha, digite esse endereço na barra do Chrome):
   a. Ligue "Modo do desenvolvedor" (canto superior direito).
   b. Clique em "Carregar sem compactação" e escolha a pasta
      ${INSTALL_DIR}
      (o instalador mostra o caminho completo e já deixa copiado: é só colar).
4. A página de configurações da extensão abre sozinha. Confira:
   - Nome do contato: ${o.agente}
   - Endereço da API do agente: ${o.url}
   Cole a chave em "Chave da API", clique em "Testar conexão" e depois em "Salvar".
5. Recarregue a aba do WhatsApp Web. "${o.agente}" aparece na lista de conversas.

ATUALIZAR
Extraia o .zip novo, rode instalar.cmd de novo e, em chrome://extensions, clique em ↻ na
extensão "Hermes no WhatsApp". As configurações e a chave continuam.

PROBLEMAS COMUNS
- "Sem conexão com o Hermes": a Tailscale está desligada ou sem acesso ao agente.
- "Chave da API recusada pelo Hermes": confira a chave colada nas configurações.
- O agente não aparece: recarregue a aba do WhatsApp Web.
- Para falar por voz, o Chrome pede permissão de microfone para o WhatsApp Web: aceite.
  O áudio é transcrito pelo reconhecimento de voz do Chrome (Google).
`;
}
