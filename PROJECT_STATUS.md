# Hz7IA — status

## Feito
- Backend: worker/ (Anthropic, OpenAI, Gemini, compatível), senha APP_TOKEN, limite em memória
- Interface: public/ em HTML/CSS/JS puro (sem React/Three.js: sem instalação de pacotes); núcleo 3D em canvas, conversas, renomear/excluir, parar, editar, regenerar, copiar, Markdown, anexo de texto, configurações e teste de conexão
- Testes: tsx --test test/worker.test.ts; interface conferida no Chromium com API simulada (390px)
- Chat real confirmado com Groq (openai/gpt-oss-120b) na etapa 1; interface nova ainda não confirmada em produção

## Falta
- Upload de imagens e PDF
- Sincronizar conversas (Supabase + RLS); hoje ficam no localStorage
- Limite de requisições persistente
- Vários provedores compatíveis ao mesmo tempo
- Migrar para React/R3F, se desejado

## Configuração
Ver README.md. Deploy automático pela Cloudflare a cada push na main.
