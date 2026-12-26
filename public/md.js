// Markdown mínimo e seguro: todo o HTML é escapado ANTES de formatar.
function md(src) {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const inline = (s) => s.split(/(`[^`\n]+`)/).map((p, i) => i % 2 ? `<code>${esc(p.slice(1, -1))}</code>`
    : esc(p).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')).join("");
  let out = "", list = "", code = null, lang = "";
  const close = () => { if (list) out += `</${list}>`; list = ""; };
  const isPage = () => /^(html|svg)$/i.test(lang) || /^\s*(<!doctype html|<html)/i.test(code.join("\n"));
  const block = () => `<pre>${isPage() ? '<button type="button" data-preview>▶ Visualizar</button>' : ""}<button type="button" data-copy>Copiar</button><code>${esc(code.join("\n"))}</code></pre>`;
  for (const line of src.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      if (code) { out += block(); code = null; } else { close(); code = []; lang = line.trim().slice(3).trim(); }
      continue;
    }
    if (code) { code.push(line); continue; }
    const item = line.match(/^\s*([-*]|\d+\.)\s+(.*)/), head = line.match(/^(#{1,6})\s+(.*)/);
    if (item) {
      const type = /\d/.test(item[1]) ? "ol" : "ul";
      if (list !== type) { close(); out += `<${type}>`; list = type; }
      out += `<li>${inline(item[2])}</li>`;
      continue;
    }
    close();
    if (head) out += head[1].length < 3 ? `<h3>${inline(head[2])}</h3>` : `<h4>${inline(head[2])}</h4>`;
    else if (line.trim()) out += `<p>${inline(line)}</p>`;
  }
  close();
  if (code) out += block();
  return out;
}
