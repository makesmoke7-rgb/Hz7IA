# Hz7IA

## Publicar pelo celular
1. dash.cloudflare.com > Workers & Pages > Create > Import a repository > hz7ia. Nome: `hz7ia`. Deploy.
2. No Worker: Settings > Variables and Secrets. Adicione tudo como tipo **Secret**:
   - `APP_TOKEN`: uma senha longa criada por você
   - `COMPATIBLE_BASE_URL`: `https://openrouter.ai/api/v1`
   - `COMPATIBLE_API_KEY`: sua chave
   - `COMPATIBLE_MODEL`: o nome do modelo
3. Abra o endereço do Worker, digite a senha e envie uma mensagem.

Outros provedores: `ANTHROPIC_API_KEY`/`ANTHROPIC_MODEL`, `OPENAI_API_KEY`/`OPENAI_MODEL`, `GEMINI_API_KEY`/`GEMINI_MODEL`.

Nunca grave chaves no GitHub.
