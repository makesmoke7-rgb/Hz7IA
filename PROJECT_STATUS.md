# Hz7IA — status

## Feito (etapa 1: backend)
- worker/providers.ts: Anthropic, OpenAI, Gemini, compatível com OpenAI
- worker/index.ts: GET /api/providers, POST /api/chat (SSE), senha APP_TOKEN, validação, limite de requisições, erros
- test/worker.test.ts: 10 testes com provedor simulado (só no teste); tsc sem erros
- Ainda NÃO testado com API real nem com wrangler

- Tela provisória de teste em GET / (worker/page.ts); deploy pelo painel da Cloudflare (usuário só tem celular); repo makesmoke7-rgb/hz7ia

## Próximos passos
2. Frontend base (Vite + React + TS): chat, streaming, parar, configurações (o botão "testar conexão" envia uma mensagem curta), sidebar (renomear/excluir), localStorage
3. Markdown, copiar código, editar e regenerar
4. Núcleo 3D (React Three Fiber), animações, fallback sem WebGL, reduced-motion, logo e favicon
5. Upload de imagens e documentos (mudar Msg para partes)
6. Supabase com RLS; limite de requisições persistente

## Decisões
- Chaves e COMPATIBLE_BASE_URL só no servidor; APP_TOKEN protege o gasto da sua chave
- Formato do stream: {type:"delta",text} | {type:"done",truncated} | {type:"error",message}
- Body do chat: {provider, model?, messages, system?, temperature?, maxTokens?}
- Gemini usa streamGenerateContent (o Google o marca como legado e recomenda a Interactions API: reavaliar)
- Endpoints OpenAI não foram conferidos na documentação nesta etapa

## Configurar
Local: copiar .dev.vars.example para .dev.vars, preencher, `npx wrangler dev`
Produção: `npx wrangler secret put APP_TOKEN` (e cada *_API_KEY usada), modelos via `secret put` também; `npx wrangler deploy`
Teste: `curl -N http://localhost:8787/api/chat -H "authorization: Bearer SUA_SENHA" -d '{"provider":"anthropic","messages":[{"role":"user","content":"oi"}]}'`
Testes: `tsx --test test/worker.test.ts`

## Para continuar em nova sessão
Abra o repositório hz7ia e peça: "Leia PROJECT_STATUS.md e faça a etapa 2".
