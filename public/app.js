const $ = (id) => document.getElementById(id);
const FIELDS = ["provider", "model", "persona", "custom", "temperature", "maxTokens"];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
let chats = load("hz7.chats", []), current = null, running = null, attached = null, editing = null;

const save = () => {
  try { localStorage.setItem("hz7.chats", JSON.stringify(chats, (k, v) => (k === "image" ? undefined : v))); }
  catch { $("status").textContent = "Memória cheia: apague conversas antigas"; }
};
const cfg = load("hz7.cfg", {});
for (const f of FIELDS) if (cfg[f] !== undefined) $(f).value = cfg[f];
try { $("token").value = sessionStorage.getItem("hz7.token") || ""; } catch {}
function saveCfg() {
  try {
    localStorage.setItem("hz7.cfg", JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, $(f).value]))));
    sessionStorage.setItem("hz7.token", $("token").value);
  } catch {}
}

function button(label, fn) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = label; b.onclick = fn;
  return b;
}

function renderList() {
  $("list").replaceChildren(...chats.map((c) => {
    const row = document.createElement("div");
    row.className = "chat" + (c === current ? " on" : "");
    row.append(
      button(c.title, () => open(c)),
      button("✎", () => { const n = prompt("Novo nome", c.title); if (n?.trim()) { c.title = n.trim().slice(0, 80); save(); render(); } }),
      button("✕", () => {
        if (!confirm(`Excluir "${c.title}"?`)) return;
        if (c === current) { running?.abort(); current = null; }
        chats = chats.filter((x) => x !== c); save(); render();
      }),
    );
    return row;
  }));
}

function bubble(m, i) {
  const el = document.createElement("article"), body = document.createElement("div"), tools = document.createElement("div");
  el.className = "msg " + m.role; body.className = "body"; tools.className = "tools";
  if (m.role === "user") body.textContent = m.content;
  else body.innerHTML = md(m.content);
  if (m.image) {
    const img = document.createElement("img"), link = document.createElement("a");
    img.src = link.href = "data:image/jpeg;base64," + m.image; img.alt = m.content;
    link.download = "hz7ia.jpg"; link.textContent = "⬇ Baixar imagem";
    body.append(img, link);
  }
  if (m.note) { const n = document.createElement("p"); n.className = "err"; n.textContent = m.note; body.append(n); }
  if (m.content) tools.append(button("Copiar", (e) => copy(m.content, e.target)));
  if (m.role === "user") tools.append(button("Editar", () => { if (running) return; editing = i; $("input").value = m.content; grow(); $("input").focus(); $("status").textContent = "Editando mensagem"; }));
  else if (i === current.messages.length - 1) tools.append(button("Regenerar", () => { if (running) return; const old = current.messages.pop(); old.prompt ? draw(current, old.prompt) : generate(current); }));
  el.append(body, tools);
  return el;
}

function render() {
  renderList();
  const msgs = current?.messages ?? [];
  document.body.classList.toggle("talking", msgs.length > 0);
  $("title").textContent = current?.title ?? "Hz7IA";
  $("log").replaceChildren(...msgs.map(bubble));
  $("log").scrollTop = $("log").scrollHeight;
}

function open(c) {
  running?.abort();
  current = c; editing = null; $("status").textContent = "";
  document.body.classList.remove("open");
  render();
}

async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copiado"; } catch { btn.textContent = "Não copiou"; }
}

const system = () => `Você é a Hz7IA. Responda em português do Brasil, a menos que peçam outro idioma. Se não puder ajudar com algo, explique o motivo em uma frase e sugira uma alternativa permitida. ${$("persona").value} ${$("custom").value}`.trim();

async function stream(messages, maxTokens, signal, onText, sys = system()) {
  const t = $("temperature").value;
  const r = await fetch("/api/chat", {
    method: "POST", signal,
    headers: { authorization: "Bearer " + $("token").value },
    body: JSON.stringify({ provider: $("provider").value, model: $("model").value.trim(), system: sys, messages, maxTokens, temperature: t === "" ? undefined : Number(t) }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erro ${r.status}`);
  const reader = r.body.getReader(), dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new Error("Resposta incompleta.");
    buf += dec.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop();
    for (const p of parts) {
      if (!p.startsWith("data: ")) continue;
      const e = JSON.parse(p.slice(6));
      if (e.type === "delta") onText(e.text);
      if (e.type === "error") throw new Error(e.message);
      if (e.type === "done") return e;
    }
  }
}

function busy(on) {
  window.core && (window.core.busy = on);
  $("send").textContent = on ? "■" : "↑";
  $("send").setAttribute("aria-label", on ? "Parar" : "Enviar");
  $("status").textContent = on ? "Gerando..." : "";
}

async function generate(chat) {
  const history = chat.messages.filter((m) => m.content.trim()).slice(-199).map(({ role, content }) => ({ role, content }));
  while (history.length > 1 && JSON.stringify(history).length > 300_000) history.shift();
  const reply = { role: "assistant", content: "" };
  chat.messages.push(reply);
  const abort = (running = new AbortController());
  render(); busy(true);
  const body = $("log").lastElementChild.firstElementChild;
  body.innerHTML = '<p class="typing">● ● ●</p>';
  let frame = 0;
  try {
    const end = await stream(history, Number($("maxTokens").value) || undefined, abort.signal, (text) => {
      reply.content += text;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const log = $("log"), near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
        body.innerHTML = md(reply.content);
        if (near) log.scrollTop = log.scrollHeight;
      });
    });
    if (end.truncated) reply.note = "Resposta cortada pelo limite de tokens.";
    else if (!reply.content) reply.note = "O modelo não devolveu texto. Aumente o limite de tokens.";
  } catch (e) {
    reply.note = abort.signal.aborted ? "Geração interrompida." : e.message;
  }
  cancelAnimationFrame(frame);
  save();
  if (running === abort) { running = null; busy(false); }
  render();
}

async function draw(chat, prompt) {
  const reply = { role: "assistant", content: "", prompt };
  chat.messages.push(reply);
  const abort = (running = new AbortController());
  render(); busy(true);
  $("log").lastElementChild.firstElementChild.innerHTML = '<p class="typing">Criando imagem...</p>';
  try {
    // O gerador entende melhor inglês: traduz com o modelo de chat; se falhar, usa o texto original.
    let english = "";
    try {
      await stream([{ role: "user", content: prompt }], 2048, abort.signal, (t) => (english += t),
        "Translate the user's image request into one English image-generation prompt. Keep every requested subject, color, style and detail, and do not add new subjects. Add fitting composition, camera framing, lighting, depth of field and natural poses. Never add nudity or sexual content; people are clothed. If the request is sexual, reply only with: a calm abstract purple neon landscape. Reply with the prompt only.");
    } catch (e) {
      if (abort.signal.aborted) throw e;
      english = "";
    }
    const r = await fetch("/api/image", { method: "POST", signal: abort.signal, headers: { authorization: "Bearer " + $("token").value }, body: JSON.stringify({ prompt: (english.trim() || prompt).slice(0, 2048) }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `Erro ${r.status}`);
    reply.image = data.image;
    reply.content = `Imagem criada: ${prompt}`;
  } catch (e) {
    reply.note = abort.signal.aborted ? "Geração interrompida." : e.message;
  }
  save();
  if (running === abort) { running = null; busy(false); }
  render();
}

let imageMode = false;
function setImageMode(on) {
  imageMode = on;
  $("img").classList.toggle("primary", on);
  $("img").setAttribute("aria-pressed", on);
  $("input").placeholder = on ? "Descreva a imagem" : "Mensagem para a Hz7IA";
}
$("img").onclick = () => setImageMode(!imageMode);

function grow() { const t = $("input"); t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; }

$("form").onsubmit = (e) => {
  e.preventDefault();
  if (running) return running.abort();
  let text = $("input").value.trim();
  if (attached) text = `${text}\n\nArquivo ${attached.name}:\n\`\`\`\n${attached.text}\n\`\`\``.trim();
  if (!text) return;
  if (!$("token").value) return $("cfg").showModal();
  if (!current) { current = { id: Date.now(), title: text.slice(0, 40), messages: [] }; chats.unshift(current); }
  if (editing !== null) current.messages.length = editing;
  editing = null; attached = null;
  $("input").value = ""; $("files").textContent = ""; grow();
  current.messages.push({ role: "user", content: text });
  save();
  imageMode ? draw(current, text.slice(0, 2048)) : generate(current);
};

$("file").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  if (f.size > 100_000) return void ($("files").textContent = "Arquivo grande demais (máximo 100 KB).");
  attached = { name: f.name, text: await f.text() };
  $("files").replaceChildren(`📎 ${f.name} `, button("✕", () => { attached = null; $("files").textContent = ""; }));
};

$("test").onclick = async () => {
  saveCfg();
  $("testOut").textContent = "Testando...";
  try {
    await stream([{ role: "user", content: "Responda apenas: ok" }], 2048, AbortSignal.timeout(30_000), () => {});
    $("testOut").textContent = "✅ Conexão funcionando.";
  } catch (e) { $("testOut").textContent = "❌ " + e.message; }
};

$("closePreview").onclick = () => $("preview").close();
$("preview").onclose = () => { $("frame").srcdoc = ""; };
$("log").onclick = (e) => {
  if (e.target.dataset.preview !== undefined) { $("frame").srcdoc = e.target.parentElement.querySelector("code").textContent; $("preview").showModal(); }
  if (e.target.dataset.copy !== undefined) copy(e.target.nextElementSibling.textContent, e.target);
};
$("input").oninput = grow;
$("input").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(pointer:fine)").matches) { e.preventDefault(); $("form").requestSubmit(); } };
$("new").onclick = () => open(null);
$("menu").onclick = () => document.body.classList.add("open");
$("shade").onclick = () => document.body.classList.remove("open");
$("openCfg").onclick = () => { document.body.classList.remove("open"); $("testOut").textContent = ""; $("cfg").showModal(); };
$("cfg").onclose = saveCfg;
render();
