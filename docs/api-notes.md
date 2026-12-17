# Notas da API do Hermes v1.0.3 (capturadas em 2026-12-17 contra o agente `clipador`)

Base: `https://hermes.tail9f4409.ts.net:10000/p/clipador` · `Authorization: Bearer <chave do clipador>`.
Fixtures reais em `test/fixtures/` (exceto `approval-request.sse`, sintético a partir do código).

## Sessões
- `GET /api/sessions?title=Canal%20WhatsApp` → `{"object":"list","data":[{id,title,...}]}` (filtro exato de título).
- `POST /api/sessions` `{"title","source":"api_server"}` → `201 {"object":"hermes.session","session":{id,...}}`.
- Sessão definitiva: `Canal WhatsApp` (id `api_1797466521_8019f8b8`).
- `GET /api/sessions/{id}/messages` → `{"data":[{id:number, role, content:string|null, tool_calls, timestamp:number(s), display_kind}], "pagination":{order:"latest", limit:500,...}}`.
  - Papéis vistos: `user`, `assistant`, `tool`, `session_meta`. Exibir só `user`/`assistant` com `content` não vazio (assistant com `tool_calls` e content `""` é passo intermediário).
  - `user` vem com `display_kind: "internal_notification"` mesmo sendo mensagem do usuário — ignorar `display_kind`.
  - Imagem enviada aparece no texto do usuário como `\n\n[Image attached at: <caminho>]` — remover o marcador e mostrar "📷 Foto".
  - Ordem: o array veio cronológico (ids crescentes); ordenar por `timestamp`/`id` por segurança.

## Runs
- `POST /v1/runs` `{"session_id", "input": "texto"}` → `202 {"run_id","status":"started","replayed":false}`.
- Com imagem: `input` precisa ser **lista de mensagens**: `[{"role":"user","content":[{"type":"text","text":...},{"type":"image_url","image_url":{"url":"data:image/png;base64,..."}}]}]`. Um array de partes solto dá `400 "No user message found in input"`.
- `GET /v1/runs/{id}/events` (SSE): linhas `: open`, `: keepalive`, `: stream closed` (comentários); cada evento `id: <seq>` + `data: {json}` com `event`, `run_id`, `timestamp`, `seq`.
  - `message.delta {delta}`; `tool.started {tool, preview, tool_call_id}`; `tool.completed {tool, duration, error, preview}`; `run.completed {output, usage, completed, partial, interrupted}`; também `run.failed {error}`, `run.cancelled`, `run.interrupted`, `approval.request {request_id?, command?, description?, choices[]}`, `approval.responded`.
  - O stream fecha sozinho após o evento terminal.
  - `?last_seq=N` depois do run terminado devolve stream vazio (`: open` / `: stream closed`) → nesse caso usar `GET /v1/runs/{id}` + recarregar histórico.
- `GET /v1/runs/{id}` → `{status:"completed"|..., output, session_id, ...}`.
- `POST /v1/runs/{id}/approval` `{"choice":"once|session|always|deny","request_id"?}`; `POST /v1/runs/{id}/stop`.
- Chave errada → `401 {"error":{"code":"gateway_auth_failed",...}}`.
