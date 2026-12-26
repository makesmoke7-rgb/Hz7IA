import { providers, type ChatInput, type Env, type Msg, type ProviderId } from "./providers";

const MAX_BODY = 400_000;
const LIMIT = 20; // requisições por minuto por IP
const hits = new Map<string, { n: number; reset: number }>();

const reply = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const fail = (status: number, message: string) => reply(status, { error: message });

// Limite em memória: vale por instância do Worker (proteção básica, não absoluta).
function limited(ip: string) {
  const now = Date.now();
  if (hits.size > 1000) hits.clear();
  const h = hits.get(ip);
  if (!h || h.reset < now) { hits.set(ip, { n: 1, reset: now + 60_000 }); return false; }
  return ++h.n > LIMIT;
}

async function sameSecret(a: string, b: string) {
  const [x, y] = await Promise.all([a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))));
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
}

const missing = (env: Env, id: ProviderId) => {
  const p = providers[id];
  return [p.keyVar, ...(p.extraVars ?? [])].filter((v) => !env[v]);
};

export function validate(body: any, env: Env): { id: ProviderId; input: ChatInput } | string {
  const id = body?.provider as ProviderId;
  if (!Object.hasOwn(providers, id)) return "Provedor inválido.";
  const model = String(body.model || env[providers[id].modelVar] || "").trim();
  if (!/^[\w.\-:/@]{1,120}$/.test(model)) return `Informe o modelo (ou defina ${providers[id].modelVar}).`;
  const messages: Msg[] = body.messages;
  if (!Array.isArray(messages) || !messages.length || messages.length > 200) return "Envie de 1 a 200 mensagens.";
  if (!messages.every((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim()))
    return "Mensagem em formato inválido.";
  if (messages.at(-1)!.role !== "user") return "A última mensagem precisa ser do usuário.";
  const t = body.temperature;
  if (t !== undefined && !(typeof t === "number" && t >= 0 && t <= (id === "anthropic" ? 1 : 2))) return "Temperatura fora do intervalo.";
  const maxTokens = body.maxTokens ?? 4096;
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 64_000) return "Limite de tokens inválido.";
  const system = typeof body.system === "string" && body.system.trim() ? body.system.slice(0, 20_000) : undefined;
  return { id, input: { model, messages: messages.map(({ role, content }) => ({ role, content })), system, temperature: t, maxTokens } };
}

/** Converte o SSE de qualquer provedor em um formato único: delta | done | error. */
function normalize(upstream: ReadableStream<Uint8Array>, parse: (d: string) => ReturnType<typeof providers.openai.parse>) {
  const reader = upstream.getReader();
  const dec = new TextDecoder(), enc = new TextEncoder();
  let buffer = "", truncated = false, finished = false;
  return new ReadableStream<Uint8Array>({
    async pull(ctl) {
      const send = (o: object) => ctl.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      const end = (o: object) => { finished = true; send(o); ctl.close(); reader.cancel().catch(() => {}); };
      try {
        const { done, value } = await reader.read();
        buffer += done ? dec.decode() + "\n" : dec.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const c = parse(line.slice(5).trim());
          if (c.truncated) truncated = true;
          if (c.text) send({ type: "delta", text: c.text });
          if (c.error) return end({ type: "error", message: c.error });
          if (c.done) return end({ type: "done", truncated });
        }
        if (done) return end(truncated ? { type: "done", truncated } : { type: "error", message: "A conexão com o provedor terminou antes da resposta completa." });
        // evita que o stream pare quando o trecho não gera saída (ex.: modelo "pensando")
        if (!finished) ctl.enqueue(enc.encode(": ping\n\n"));
      } catch {
        end({ type: "error", message: "A conexão com o provedor foi interrompida." });
      }
    },
    cancel() { reader.cancel().catch(() => {}); },
  });
}

async function image(req: Request, env: Env) {
  if (!env.AI) return fail(503, "Geração de imagens não configurada (binding AI ausente).");
  let prompt = "";
  try { prompt = String(((await req.json()) as any).prompt ?? "").trim(); } catch {}
  if (!prompt || prompt.length > 2048) return fail(400, "Descreva a imagem com até 2048 caracteres.");
  try {
    const form = new FormData();
    form.append("prompt", prompt);
    form.append("width", "1024");
    form.append("height", "1024");
    const encoded = new Response(form); // serializa o multipart e gera o content-type
    const out = await env.AI.run("@cf/black-forest-labs/flux-2-klein-4b", {
      multipart: { body: encoded.body, contentType: encoded.headers.get("content-type") },
    });
    if (!out.image) return fail(502, "O gerador não devolveu imagem.");
    return reply(200, { image: out.image });
  } catch (e) {
    console.error("image_error");
    return fail(502, `Não foi possível gerar a imagem. ${e instanceof Error ? e.message.slice(0, 200) : ""}`.trim());
  }
}

async function chat(req: Request, env: Env) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return fail(413, "Conversa grande demais. Comece um novo chat.");
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail(400, "JSON inválido."); }
  const v = validate(body, env);
  if (typeof v === "string") return fail(400, v);
  const provider = providers[v.id];
  const absent = missing(env, v.id);
  if (absent.length) return fail(503, `${provider.label} não configurado. Falta definir: ${absent.join(", ")}.`);

  const r = provider.request(env, v.input);
  const call = () => fetch(r.url, { method: "POST", headers: { "content-type": "application/json", ...r.headers }, body: JSON.stringify(r.body), signal: req.signal });
  let res: Response, detail = "";
  try {
    res = await call();
    if (!res.ok) detail = await res.text();
    // Alguns modelos recusam "temperature": tenta de novo sem ela.
    if (res.status === 400 && v.input.temperature !== undefined && /temperature/i.test(detail)) {
      delete r.body.temperature;
      delete (r.body.generationConfig as any)?.temperature;
      res = await call();
      detail = res.ok ? "" : await res.text();
    }
  } catch {
    return fail(502, `Não foi possível conectar a ${provider.label}.`);
  }
  if (!res.ok || !res.body) {
    console.error("provider_error", v.id, res.status); // sem corpo, mensagens ou chaves
    let msg = "";
    try { msg = JSON.parse(detail).error?.message ?? ""; } catch {}
    msg = msg.replaceAll(String(env[provider.keyVar]), "***").slice(0, 300);
    const hint = ({ 401: "Chave de API inválida.", 403: "Acesso negado pela API.", 404: "Modelo ou endpoint não encontrado.", 429: "Limite de requisições ou de créditos atingido." } as Record<number, string>)[res.status] ?? "O provedor retornou um erro.";
    return fail(res.status === 429 ? 429 : 502, `${hint} ${msg}`.trim());
  }
  return new Response(normalize(res.body, provider.parse), { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith("/api/")) return fail(404, "Não encontrado.");
    if (limited(req.headers.get("cf-connecting-ip") ?? "local")) return fail(429, "Muitas requisições. Aguarde um minuto.");
    if (!env.APP_TOKEN) return fail(503, "Falta definir APP_TOKEN (sua senha de acesso).");
    if (!(await sameSecret(req.headers.get("authorization") ?? "", `Bearer ${env.APP_TOKEN}`))) return fail(401, "Senha de acesso incorreta.");

    if (pathname === "/api/providers" && req.method === "GET")
      return reply(200, (Object.keys(providers) as ProviderId[]).map((id) => ({
        id, label: providers[id].label, missing: missing(env, id), model: env[providers[id].modelVar] ?? "",
      })));
    if (pathname === "/api/image" && req.method === "POST") return image(req, env);
    if (pathname === "/api/chat" && req.method === "POST") return chat(req, env);
    return fail(404, "Não encontrado.");
  },
};
