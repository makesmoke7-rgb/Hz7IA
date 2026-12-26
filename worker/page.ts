// Tela PROVISÓRIA para testar pelo celular (será substituída pelo app React na etapa 2).
export const page = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Hz7IA - teste</title>
<style>body{margin:0;padding:16px;background:#07040d;color:#eee;font-family:system-ui}h1{color:#a855f7}
input,select,textarea,button{width:100%;box-sizing:border-box;margin:4px 0;padding:12px;border-radius:10px;border:1px solid #3b1d63;background:#120a1f;color:#eee;font-size:16px}
button{background:#7e22ce}#log{white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body>
<h1>Hz7IA</h1>
<input id="pw" type="password" placeholder="Senha (APP_TOKEN)">
<select id="pv"><option value="compatible">OpenRouter / compatível</option><option value="anthropic">Claude</option><option value="openai">OpenAI</option><option value="gemini">Gemini</option></select>
<input id="md" placeholder="Modelo (vazio = o da Cloudflare)">
<div id="log"></div>
<textarea id="tx" rows="3" placeholder="Sua mensagem"></textarea>
<button id="go">Enviar</button>
<script>
const $ = (i) => document.getElementById(i), history = [];
$("go").onclick = async () => {
  const content = $("tx").value.trim();
  if (!content) return;
  $("go").disabled = true;
  const messages = [...history, { role: "user", content }];
  const out = document.createElement("p");
  out.textContent = "Você: " + content + "\\n\\nHz7IA: ";
  $("log").append(out);
  let answer = "", ok = false, buf = "";
  try {
    const r = await fetch("/api/chat", { method: "POST", headers: { authorization: "Bearer " + $("pw").value },
      body: JSON.stringify({ provider: $("pv").value, model: $("md").value.trim(), messages, system: "Você é a Hz7IA. Responda sempre em português do Brasil, a menos que peçam outro idioma." }) });
    if (!r.ok) throw new Error((await r.json()).error);
    const reader = r.body.getReader(), dec = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split("\\n\\n");
      buf = parts.pop();
      for (const p of parts) {
        if (!p.startsWith("data: ")) continue;
        const e = JSON.parse(p.slice(6));
        if (e.type === "delta") { answer += e.text; out.append(e.text); }
        if (e.type === "error") throw new Error(e.message);
        if (e.type === "done") ok = true;
      }
    }
  } catch (e) { out.append(" [Erro: " + e.message + "]"); }
  if (ok && answer) { history.push(messages.at(-1), { role: "assistant", content: answer }); $("tx").value = ""; }
  $("go").disabled = false;
};
</script></body></html>`;
