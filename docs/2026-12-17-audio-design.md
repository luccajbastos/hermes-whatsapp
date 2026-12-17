# Mensagem de voz com cara de áudio — design curto

**Por quê:** o ditado funcionou, mas o Lucca quer que a mensagem falada pareça um áudio do WhatsApp, mesmo que o agente receba texto.

**Restrição:** `/v1/runs` aceita só texto e imagem; a voz continua chegando ao agente como transcrição.

## Abordagens

- **A) Gravação real tocável (escolhida).** Grava o som (MediaRecorder) enquanto o Chrome transcreve; guarda a gravação só neste PC (`chrome.storage.local`); o ▶ toca a voz. Em outro aparelho o balão aparece sem som. Risco: o Chrome pode não deixar gravar e transcrever ao mesmo tempo — se não deixar, cai para B.
- B) Só a aparência, sem som.

## Como fica

- Microfone com a caixa vazia → grava: no lugar da caixa, barra com ✕, ponto vermelho, tempo e a transcrição parcial. Clicar no microfone de novo **envia na hora** (sem passar pela caixa). ✕ cancela tudo.
- Texto enviado ao Hermes: `🎤 0:07 · <transcrição>` (o prefixo marca que foi áudio e sobrevive ao recarregar; o agente lê como texto).
- Transcrição vazia → não envia; aviso "Não ouvi nada. Tente de novo.".
- Balão (de quem mandou, verde): ▶/❚❚, barrinhas da onda (desenho fixo derivado do texto), duração; embaixo, em letra menor, a transcrição. Hora e ticks como hoje.
- ▶ procura a gravação pela chave = texto exato da mensagem. Sem gravação neste aparelho: ▶ desabilitado, dica "Áudio gravado em outro aparelho".
- Prévia do contato na lista: `🎤 0:07`.
- Extensão ganha a permissão `unlimitedStorage` (áudios passam do limite de 10 MB do `storage.local`).

## Deixado ao construtor

Desenho exato do balão e das barrinhas; formato do arquivo (o que o MediaRecorder do Chrome der, webm/opus).
