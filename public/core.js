// Núcleo 3D em canvas 2D (projeção em perspectiva), sem bibliotecas nem WebGL.
(() => {
  const canvas = document.getElementById("core"), ctx = canvas.getContext("2d");
  if (!ctx) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const N = innerWidth < 760 ? 260 : 520;
  const points = Array.from({ length: N }, (_, i) => {
    const y = 1 - (2 * i) / (N - 1), r = Math.sqrt(1 - y * y), a = i * 2.39996;
    const k = i % 6 ? 1 : 1.3 + Math.random() * 0.6; // parte vira partícula flutuante
    return [Math.cos(a) * r * k, y * k, Math.sin(a) * r * k];
  });
  let angle = 0, energy = 0, last = 0;
  window.core = { busy: false };
  function draw(t) {
    if (!still) requestAnimationFrame(draw);
    if (t - last < 30 || document.hidden) return; // ~30 fps poupa bateria
    last = t;
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * d)) { canvas.width = w * d; canvas.height = h * d; }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, h);
    energy += ((window.core.busy ? 1 : 0) - energy) * 0.06;
    angle += 0.006 + energy * 0.03;
    const R = Math.min(w, h) * 0.32 * (1 + energy * 0.08 * Math.sin(t / 140));
    const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, R * 1.5);
    glow.addColorStop(0, `rgba(168,85,247,${0.35 + energy * 0.25})`);
    glow.addColorStop(1, "rgba(168,85,247,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    const c = Math.cos(angle), s = Math.sin(angle);
    for (const [x, y, z] of points) {
      const X = x * c - z * s, Z = x * s + z * c, p = 2.8 / (2.8 - Z * 0.8);
      ctx.fillStyle = `rgba(216,180,254,${Math.max(0.12, 0.55 + Z * 0.4)})`;
      ctx.beginPath();
      ctx.arc(w / 2 + X * R * p, h / 2 + (y * 0.94 + Z * 0.2) * R * p, 1.3 * p, 0, 7);
      ctx.fill();
    }
  }
  requestAnimationFrame(draw);
})();
