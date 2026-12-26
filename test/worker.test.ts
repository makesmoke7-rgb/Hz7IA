import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index";

const env = { APP_TOKEN: "t", ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "o", GEMINI_API_KEY: "g", COMPATIBLE_API_KEY: "c", COMPATIBLE_BASE_URL: "https://x.test/v1/" };
const call = (body: object, e: object = env, auth = "Bearer t") =>
  worker.fetch(new Request("http://l/api/chat", { method: "POST", headers: { authorization: auth, "cf-connecting-ip": String(Math.random()) }, body: JSON.stringify(body) }), e);
const msg = { model: "m", messages: [{ role: "user", content: "oi" }] };
/** Simula o provedor apenas no teste, quebrando o stream em pedaços pequenos. */
const fake = (sse: string, status = 200) => {
  const seen: { url: string; body: any }[] = [];
  globalThis.fetch = (async (url: string, init: any) => {
    seen.push({ url, body: JSON.parse(init.body) });
    const bytes = new TextEncoder().encode(sse);
    let i = 0;
    return new Response(new ReadableStream({ pull(c) { if (i >= bytes.length) return c.close(); c.enqueue(bytes.slice(i, (i += 7))); } }), { status });
  }) as any;
  return seen;
};

const cases = {
  anthropic: 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"olá"}}\r\n\r\ndata: {"type":"message_stop"}\n\n',
  openai: 'data: {"choices":[{"delta":{"content":"olá"}}]}\n\ndata: [DONE]\n\n',
  compatible: 'data: {"choices":[{"delta":{"content":"olá"}}]}\n\ndata: [DONE]\n\n',
  gemini: 'data: {"candidates":[{"content":{"parts":[{"text":"olá"}]},"finishReason":"STOP"}]}',
};
for (const [provider, sse] of Object.entries(cases))
  test(`streaming ${provider}`, async () => {
    fake(sse);
    const out = await (await call({ ...msg, provider })).text();
    assert.match(out, /"delta","text":"olá"/);
    assert.match(out, /"type":"done"/);
  });

test("senha errada", async () => assert.equal((await call({ ...msg, provider: "openai" }, env, "Bearer x")).status, 401));
test("chave ausente é informada", async () => {
  const r = await call({ ...msg, provider: "openai" }, { APP_TOKEN: "t" });
  assert.equal(r.status, 503);
  assert.match(await r.text(), /OPENAI_API_KEY/);
});
test("entrada inválida", async () => assert.equal((await call({ provider: "openai", model: "m", messages: [] })).status, 400));
test("429 do provedor", async () => {
  fake('{"error":{"message":"rate"}}', 429);
  assert.equal((await call({ ...msg, provider: "openai" })).status, 429);
});
test("stream cortado vira erro", async () => {
  fake('data: {"choices":[{"delta":{"content":"a"}}]}\n\n');
  assert.match(await (await call({ ...msg, provider: "openai" })).text(), /"type":"error"/);
});
test("repete sem temperature quando o modelo recusa", async () => {
  const seen = fake('{"error":{"message":"temperature is not supported"}}', 400);
  await call({ ...msg, provider: "anthropic", temperature: 0.5 });
  assert.equal(seen.length, 2);
  assert.equal(seen[1].body.temperature, undefined);
});

test("gera imagem pelo binding AI", async () => {
  const req = new Request("http://l/api/image", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ prompt: "gato" }) });
  const r = await worker.fetch(req, { APP_TOKEN: "t", AI: { run: async () => ({ image: "abc" }) } });
  assert.deepEqual(await r.json(), { image: "abc" });
});
