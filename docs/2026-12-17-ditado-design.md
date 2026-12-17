# Ditado por voz no chat do agente — design curto

**Por quê:** o Lucca quer falar com o agente em vez de digitar, como manda áudio no WhatsApp.

**Restrição encontrada:** o endpoint `/v1/runs` do Hermes só aceita texto e imagem (`_normalize_multimodal_content` recusa `file`/`input_file` e data URLs que não sejam de imagem). A voz precisa virar texto antes de chegar ao agente.

## Abordagens

- **A) Reconhecimento de voz do Chrome (`SpeechRecognition`) — escolhida pelo Lucca.** Sem chave, sem mexer na VPS, texto aparece ao vivo. Custo: o Chrome manda o som ao Google; precisa de internet.
- B) Whisper da OpenAI com chave nas opções. Melhor com nomes; cobra por minuto; áudio vai à OpenAI.
- C) Transcrição do próprio Hermes (`/api/audio/transcribe` do painel). Exige login do painel na extensão; fora do combinado.

## Como fica

- Com a caixa vazia (sem texto nem imagem), o botão de enviar dá lugar a um botão de microfone, como no WhatsApp. Com texto, volta o enviar.
- Clicar no microfone começa o ditado: o botão fica vermelho, aparece o tempo (`0:07`) e um ✕; o texto vai surgindo na caixa (resultados parciais incluídos).
- Clicar de novo para. O texto fica na caixa para revisar e enviar (decisão: não envia sozinho).
- ✕ cancela: a caixa volta ao que tinha antes.
- Se o Chrome encerrar sozinho (silêncio longo), conta como parar.
- Erros viram uma linha em português acima da caixa: sem permissão de microfone, nenhum microfone, sem internet, não ouvi nada.
- Sem `SpeechRecognition` no navegador: nada muda, sem botão de microfone.
- Idioma: `pt-BR`.
- No chat a mensagem é texto (é o que o Hermes guarda). Não há balão de áudio.

## Deixado ao construtor

Ícone do microfone (desenho próprio), cores do estado gravando, formato do erro.
