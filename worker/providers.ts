export type ProviderId = "anthropic" | "openai" | "gemini" | "compatible";
export interface Msg { role: "user" | "assistant"; content: string }
export interface ChatInput { model: string; messages: Msg[]; system?: string; temperature?: number; maxTokens: number }
export interface Env {
  APP_TOKEN?: string;
  AI?: { run(model: string, input: object): Promise<{ image?: string }> };
  ANTHROPIC_API_KEY?: string; ANTHROPIC_MODEL?: string;
  OPENAI_API_KEY?: string; OPENAI_MODEL?: string;
  GEMINI_API_KEY?: string; GEMINI_MODEL?: string;
  COMPATIBLE_API_KEY?: string; COMPATIBLE_MODEL?: string; COMPATIBLE_BASE_URL?: string;
}
/** O que um evento SSE do provedor significa. */
export interface Chunk { text?: string; done?: boolean; error?: string; truncated?: boolean }
export interface Provider {
  label: string;
  keyVar: keyof Env;
  modelVar: keyof Env;
  extraVars?: (keyof Env)[];
  request(env: Env, i: ChatInput): { url: string; headers: Record<string, string>; body: Record<string, unknown> };
  parse(data: string): Chunk;
}

const json = (s: string): any => { try { return JSON.parse(s); } catch { return {}; } };

const anthropic: Provider = {
  label: "Anthropic Claude", keyVar: "ANTHROPIC_API_KEY", modelVar: "ANTHROPIC_MODEL",
  request: (env, i) => ({
    url: "https://api.anthropic.com/v1/messages",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
    body: { model: i.model, messages: i.messages, system: i.system, temperature: i.temperature, max_tokens: i.maxTokens, stream: true },
  }),
  parse(data) {
    const e = json(data);
    if (e.type === "content_block_delta" && e.delta?.type === "text_delta") return { text: e.delta.text };
    if (e.type === "message_delta" && e.delta?.stop_reason === "max_tokens") return { truncated: true };
    if (e.type === "message_stop") return { done: true };
    if (e.type === "error") return { error: e.error?.message ?? "Erro da Anthropic" };
    return {};
  },
};

function openaiStyle(label: string, keyVar: keyof Env, modelVar: keyof Env, base: (e: Env) => string, tokenField: string, extraVars?: (keyof Env)[]): Provider {
  return {
    label, keyVar, modelVar, extraVars,
    request(env, i) {
      const system = i.system ? [{ role: "system", content: i.system }] : [];
      return {
        url: `${base(env).replace(/\/+$/, "")}/chat/completions`,
        headers: { authorization: `Bearer ${env[keyVar]}` },
        body: { model: i.model, messages: [...system, ...i.messages], temperature: i.temperature, [tokenField]: i.maxTokens, stream: true },
      };
    },
    parse(data) {
      if (data === "[DONE]") return { done: true };
      const e = json(data);
      if (e.error) return { error: e.error.message ?? "Erro do provedor" };
      const c = e.choices?.[0];
      return { text: c?.delta?.content || undefined, truncated: c?.finish_reason === "length" || undefined };
    },
  };
}

const gemini: Provider = {
  label: "Google Gemini", keyVar: "GEMINI_API_KEY", modelVar: "GEMINI_MODEL",
  request: (env, i) => ({
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(i.model)}:streamGenerateContent?alt=sse`,
    headers: { "x-goog-api-key": env.GEMINI_API_KEY! },
    body: {
      contents: i.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      systemInstruction: i.system ? { parts: [{ text: i.system }] } : undefined,
      generationConfig: { temperature: i.temperature, maxOutputTokens: i.maxTokens },
    },
  }),
  parse(data) {
    const e = json(data);
    if (e.error) return { error: e.error.message ?? "Erro do Gemini" };
    if (e.promptFeedback?.blockReason) return { error: `Mensagem bloqueada pelo Gemini (${e.promptFeedback.blockReason})` };
    const c = e.candidates?.[0];
    const text = c?.content?.parts?.filter((p: any) => !p.thought).map((p: any) => p.text ?? "").join("");
    const r = c?.finishReason;
    if (r && r !== "STOP" && r !== "MAX_TOKENS") return { text, error: `Resposta interrompida pelo Gemini (${r})` };
    return { text: text || undefined, done: !!r, truncated: r === "MAX_TOKENS" || undefined };
  },
};

// Para adicionar um provedor: implemente Provider e registre aqui.
export const providers: Record<ProviderId, Provider> = {
  anthropic,
  openai: openaiStyle("OpenAI", "OPENAI_API_KEY", "OPENAI_MODEL", () => "https://api.openai.com/v1", "max_completion_tokens"),
  gemini,
  compatible: openaiStyle("Compatível com OpenAI", "COMPATIBLE_API_KEY", "COMPATIBLE_MODEL", (e) => e.COMPATIBLE_BASE_URL!, "max_tokens", ["COMPATIBLE_BASE_URL"]),
};
