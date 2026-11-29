// "Hold to collaborate" — state machine + effects. The 3D world (landscape + hands) is drawn by gl3d.js on one canvas; sparks, petals,
// shock rings and the flash are drawn here on a transparent 2D canvas on top.
import { createGL3D } from "./gl3d.js";
import { capDpr, perf, IS_MOBILE, IS_LOW_END } from "../../lib/perf.js";
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

export function createScene(glCanvas, fxCanvas) {
  let gl3 = null;
  try { gl3 = createGL3D(glCanvas); } catch (e) { console.warn("[collab] WebGL scene unavailable", e); }
  const ctx = fxCanvas.getContext("2d");
  let W = 0, H = 0, gw = 2, gh = 2, dpr = 1, parked = false, dead = false, scrim = null, S = 1, scale = IS_MOBILE ? 0.46 : IS_LOW_END ? 0.52 : 0.6, maxScale = IS_MOBILE ? 0.56 : 0.7, raisedAt = 0, last = 0, acc = 0, nfr = 0, cool = 0;
  const st = { p: 0, shown: 0, done: false, hs: 0, flash: 0, shake: 0, t: 0, since: 0, onDone: null, onReset: null, mouse: [0, 0], mouseT: [0, 0] };
  const rings = [], parts = [], petals = [];
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < (IS_MOBILE ? 8 : 16); i++) petals.push(newPetal(true));
  const birds = Array.from({ length: IS_MOBILE ? 4 : 7 }, (_, i) => ({ x: rnd() * 1.2 - 0.1, y: 0.10 + rnd() * 0.30, s: 0.6 + rnd() * 0.9, v: 0.012 + rnd() * 0.018, ph: rnd() * TAU, fl: 5 + rnd() * 3, dy: rnd() * TAU }));
  const seeds = Array.from({ length: IS_MOBILE ? 12 : 26 }, () => ({ x: rnd(), y: 0.35 + rnd() * 0.65, z: 0.3 + rnd() * 1.1, ph: rnd() * TAU, r: rnd() * TAU }));
  function newPetal(init) { return { x: rnd(), y: init ? rnd() : -0.1, z: 0.35 + rnd() * 1.0, r: rnd() * TAU, vr: (rnd() - 0.5) * 1.6, ph: rnd() * TAU, c: rnd() }; }

  // Hard ceilings on backing-store pixels (4 bytes each, and the GPU keeps more than one copy): ordinary laptop / 1080p windows are untouched,
  // only very large windows (4K / ultrawide) are rendered a little below native and stretched by CSS.
  const FX_MAX_PX = 2.4e6, GL_MAX_PX = 1.5e6;
  function resize() {
    if (parked || dead) return;
    const r = fxCanvas.getBoundingClientRect();
    dpr = capDpr(1, 1);   // soft sparks / petals do not need retina pixels
    const area = r.width * r.height * dpr * dpr;
    if (area > FX_MAX_PX) dpr *= Math.sqrt(FX_MAX_PX / area);
    W = Math.max(2, Math.round(r.width * dpr)); H = Math.max(2, Math.round(r.height * dpr));
    if (fxCanvas.width !== W || fxCanvas.height !== H) { fxCanvas.width = W; fxCanvas.height = H; }
    S = Math.max(W / 1750, H / 1050);
    // the top / bottom darkening that used to be a full-screen CSS layer (a whole extra compositor surface at retina size) now lives in this canvas
    scrim = ctx.createLinearGradient(0, 0, 0, H);
    scrim.addColorStop(0, "rgba(14,34,78,.10)"); scrim.addColorStop(0.18, "rgba(14,34,78,0)"); scrim.addColorStop(0.78, "rgba(14,34,78,0)"); scrim.addColorStop(1, "rgba(10,28,50,.18)");
    sizeGL();
  }
  function sizeGL() {
    if (parked || dead) return;
    let k = Math.min(dpr, 1.25) / dpr * scale; gw = Math.max(2, Math.round(W * k)); gh = Math.max(2, Math.round(H * k));
    if (gw * gh > GL_MAX_PX) { const q = Math.sqrt(GL_MAX_PX / (gw * gh)); gw = Math.max(2, Math.round(gw * q)); gh = Math.max(2, Math.round(gh * q)); }
    if (glCanvas.width !== gw || glCanvas.height !== gh) { glCanvas.width = gw; glCanvas.height = gh; }
    if (gl3 && gl3.setView) { const km = Math.min(dpr, 1.25) / dpr * maxScale; gl3.setView(Math.max(W * km, H * km * 1.445)); }
  }

  function burst(cx, cy, n) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, v = (80 + rnd() * 1000) * S;
      parts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.9 + rnd() * 1.6, s: (1 + rnd() * 2.6) * dpr, c: rnd(), petal: rnd() < 0.12, r: rnd() * TAU });
    }
    rings.push({ x: cx, y: cy, t: 0, k: 1 }, { x: cx, y: cy, t: -0.16, k: 0.45 });   // one clean shockwave + a faint echo
  }
  const col = (c, a) => (c > 0.66 ? `rgba(255,200,130,${a})` : c > 0.33 ? `rgba(255,255,255,${a})` : `rgba(255,150,190,${a})`);

  // two pre-rendered petal sprites: drawing one is a single drawImage (no per-frame gradients, no shadowBlur)
  const sprites = [0, 1].map((k) => {
    const c = document.createElement("canvas"); c.width = 64; c.height = 64; const g = c.getContext("2d"); g.translate(32, 32); const size = 28;
    const gr = g.createLinearGradient(-size, 0, size, 0);
    gr.addColorStop(0, k ? "#ff7fb0" : "#ff9cc2"); gr.addColorStop(0.55, "#ffc4da"); gr.addColorStop(1, k ? "#e0457f" : "#f06a9c");
    g.fillStyle = gr; g.beginPath(); g.moveTo(-size, 0); g.bezierCurveTo(-size * 0.5, -size * 0.95, size * 0.8, -size * 0.8, size, 0); g.bezierCurveTo(size * 0.7, size * 0.7, -size * 0.55, size * 0.85, -size, 0); g.fill();
    return c;
  });
  function petal(x, y, size, rot, c, alpha) {
    const k = size / 28, cs = Math.cos(rot) * k, sn = Math.sin(rot) * k;
    ctx.setTransform(cs, sn, -sn, cs, x, y); ctx.globalAlpha = alpha;
    ctx.drawImage(sprites[c > 0.5 ? 1 : 0], -32, -32);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  }

  function frame(dt, holding) {
    if (parked || dead) return;
    dt = Math.max(0, Math.min(dt, 0.05)); st.t += dt; st.since += dt;
    if (!st.done) {
      if (holding) st.p = Math.min(1, st.p + dt / 2.8); else st.p = Math.max(0, st.p - dt / 1.1);
      st.shown += (st.p - st.shown) * (1 - Math.pow(0.0005, dt));
      if (st.p >= 1) { st.done = true; st.since = 0; st.hs = 0; st.flash = 1; st.shake = 1; burst(W / 2, H * 0.5, 300); st.onDone && st.onDone(); }
    } else {
      st.hs = Math.min(1, st.hs + dt / 1.25);
      st.shown += (1 - st.shown) * (1 - Math.pow(0.0001, dt));
    }
    st.flash = Math.max(0, st.flash - dt * 1.5);
    st.shake = Math.max(0, st.shake - dt * 1.3);
    st.mouse[0] += (st.mouseT[0] - st.mouse[0]) * (1 - Math.pow(0.02, dt)); st.mouse[1] += (st.mouseT[1] - st.mouse[1]) * (1 - Math.pow(0.02, dt));

    const p = st.shown, T = st.t, cx = W / 2, cy = H * 0.5;
    const tension = Math.pow(p, 2.2) * (st.done ? 0 : 1);
    const calm = st.done ? clamp((st.hs - 0.2) / 0.8) : 0;

    // ---- adaptive resolution of the 3D pass (steady: ignores gaps/hitches, slow to change, never thrashes)
    const now = performance.now();
    const gap = last ? now - last : 0; last = now;
    if (gap > 0 && gap < 90 && now > cool) {
      acc += gap; nfr++;
      if (nfr >= 16) {
        // judge against the frame budget we are actually running at (the loop may be capped to 30 fps on phones)
        const ms = acc / nfr, budget = Math.max(16.7, perf.frameMs || 0); acc = 0; nfr = 0;
        if (ms > budget * 1.22 && scale > 0.32) {
          if (raisedAt && now - raisedAt < 6000) maxScale = Math.max(0.32, scale);   // the last step up did not hold: stop going back there
          scale = Math.max(0.32, scale - 0.07); sizeGL(); cool = now + 900;
        } else if (ms < budget * 1.08 && scale < maxScale - 0.001) { scale = Math.min(maxScale, scale + 0.05); raisedAt = now; sizeGL(); cool = now + 3500; }
      }
    } else { acc = 0; nfr = 0; }

    if (gl3) gl3.draw(gw, gh, { t: T, p, tension, calm, hs: st.hs, shake: st.shake, mouse: st.mouse });

    // ---- 2D overlay
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!gl3) { const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * 0.6); g.addColorStop(0, "#1a2f66"); g.addColorStop(1, "#02040a"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    // petals drifting through the light; they get pulled to the middle as the hold builds
    for (const q of petals) {
      q.y += dt * 0.045 * q.z; q.x += Math.sin(T * 0.7 + q.ph) * dt * 0.02 + dt * 0.012; q.r += q.vr * dt;
      if (q.y > 1.1) { Object.assign(q, newPetal(false)); q.x = rnd(); }
      const pull = (tension * 0.5 + p * 0.1) * q.z;
      const x = lerp(q.x * W, cx, pull), y = lerp(q.y * H, cy, pull);
      const sz = (3 + 6.5 * q.z * q.z) * dpr * (S * 0.8 + 0.2);
      petal(x, y, sz, q.r + T * 0.3, q.c, 0.5 + 0.35 * (q.z - 0.35), 0);
    }
    // drifting dandelion seeds (parallax: nearer ones are bigger, faster and sharper)
    ctx.save(); ctx.lineCap = "round";
    for (const q of seeds) {
      q.x += (0.010 + 0.006 * Math.sin(T * 0.5 + q.ph)) * dt * q.z; q.y -= (0.004 + 0.012 * Math.max(0, Math.sin(T * 0.7 + q.ph))) * dt * q.z; q.r += dt * 0.4 * q.z;
      if (q.x > 1.06 || q.y < -0.05) { q.x = -0.04; q.y = 0.45 + rnd() * 0.55; }
      const pull = (tension * 0.35) * q.z;
      const x = lerp(q.x * W, cx, pull) + Math.sin(T * 0.9 + q.ph) * 8 * dpr * q.z, y = lerp(q.y * H, cy, pull) + Math.cos(T * 0.7 + q.ph) * 6 * dpr * q.z;
      const rr = (3 + 5 * q.z) * dpr * (S * 0.7 + 0.3), al = 0.35 + 0.4 * q.z * 0.6;
      ctx.strokeStyle = `rgba(255,255,255,${(al * 0.8).toFixed(3)})`; ctx.lineWidth = Math.max(1, 0.7 * dpr);
      ctx.beginPath();
      for (let k = 0; k < 9; k++) { const a = q.r + (k / 9) * TAU; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      ctx.stroke();
      ctx.fillStyle = `rgba(255,255,255,${al.toFixed(3)})`; ctx.beginPath(); ctx.arc(x, y, Math.max(1.2, 1.3 * dpr * q.z), 0, TAU); ctx.fill();
    }
    ctx.restore();
    // a few far-off birds crossing the sky
    ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const b of birds) {
      b.x += b.v * dt * (1 - 0.7 * p); if (b.x > 1.12) { b.x = -0.1; b.y = 0.10 + rnd() * 0.30; }
      const bx = b.x * W, by = (b.y + Math.sin(T * 0.4 + b.dy) * 0.012) * H, sz = 13 * b.s * dpr * (S * 0.7 + 0.3);
      const fl = Math.sin(T * b.fl + b.ph), glide = Math.sin(T * 0.3 + b.ph) > 0.55 ? 0.15 : 1;
      const w = fl * glide;
      ctx.strokeStyle = `rgba(36,52,84,${(0.50 * (1 - p * 0.6)).toFixed(3)})`; ctx.lineWidth = Math.max(1, 1.4 * dpr * b.s);
      ctx.beginPath(); ctx.moveTo(bx - sz, by - sz * 0.15 * w - sz * 0.15); ctx.quadraticCurveTo(bx - sz * 0.45, by - sz * (0.55 * w + 0.2), bx, by);
      ctx.quadraticCurveTo(bx + sz * 0.45, by - sz * (0.55 * w + 0.2), bx + sz, by - sz * 0.15 * w - sz * 0.15); ctx.stroke();
    }
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i]; q.life += dt;
      if (q.life > q.max) { parts.splice(i, 1); continue; }
      q.vx *= Math.pow(0.18, dt); q.vy = q.vy * Math.pow(0.18, dt) + 60 * S * dt;
      q.x += q.vx * dt; q.y += q.vy * dt;
      const a = 1 - q.life / q.max;
      if (q.petal) { ctx.globalCompositeOperation = "source-over"; petal(q.x, q.y, q.s * 2.0, q.r + q.life * 3, q.c, a, 0); ctx.globalCompositeOperation = "lighter"; continue; }
      ctx.fillStyle = col(q.c, (a * a).toFixed(3));
      ctx.beginPath(); ctx.arc(q.x, q.y, q.s * (0.6 + a), 0, TAU); ctx.fill();
    }
    // shockwave: a soft pressure halo that trails a crisp hairline front; it decelerates and fades like a real blast ripple
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.t += dt * 0.55;
      if (r.t > 1) { rings.splice(i, 1); continue; }
      if (r.t < 0) continue;
      const e = 1 - Math.pow(1 - r.t, 4), rr = Math.max(4, e * Math.hypot(W, H) * 0.36);
      const fade = Math.pow(1 - r.t, 1.6) * r.k, band = rr * 0.22 + 10 * dpr;
      const g = ctx.createRadialGradient(r.x, r.y, Math.max(0, rr - band), r.x, r.y, rr + band * 0.18);
      g.addColorStop(0, "rgba(255,214,160,0)");
      g.addColorStop(0.8, `rgba(255,226,186,${(fade * 0.16).toFixed(3)})`);
      g.addColorStop(1, "rgba(255,238,210,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(r.x, r.y, rr + band * 0.18, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,244,226,${(fade * 0.55).toFixed(3)})`; ctx.lineWidth = Math.max(1, (1.6 - r.t) * dpr);
      ctx.beginPath(); ctx.arc(r.x, r.y, rr, 0, TAU); ctx.stroke();
    }
    if (st.flash > 0.001) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * 0.7);
      g.addColorStop(0, `rgba(255,250,236,${st.flash.toFixed(3)})`); g.addColorStop(0.45, `rgba(255,200,130,${(st.flash * 0.7).toFixed(3)})`); g.addColorStop(1, "rgba(255,170,90,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const fh = Math.max(2, H * 0.014 * st.flash);
      const fg = ctx.createLinearGradient(0, 0, W, 0); fg.addColorStop(0, "rgba(140,190,255,0)"); fg.addColorStop(0.5, `rgba(255,244,222,${st.flash.toFixed(3)})`); fg.addColorStop(1, "rgba(140,190,255,0)");
      ctx.fillStyle = fg; ctx.fillRect(0, cy - fh / 2, W, fh);
    }
    ctx.restore();
    if (scrim) { ctx.fillStyle = scrim; ctx.fillRect(0, 0, W, H); }
  }

  function reset() { st.p = 0; st.done = false; st.hs = 0; st.since = 0; parts.length = 0; rings.length = 0; st.onReset && st.onReset(); }
  // Park: the section is several screens away. Shrink both canvases to 1x1 and hand the textures back so the GPU holds almost nothing for it;
  // unpark() re-allocates everything (textures are re-uploaded in stages by warm()). Scene state (hand pose, counters) is kept.
  function park() { if (parked || dead) return; parked = true; if (gl3 && gl3.release) gl3.release(); glCanvas.width = 1; glCanvas.height = 1; fxCanvas.width = 1; fxCanvas.height = 1; }
  function unpark() { if (!parked || dead) return; parked = false; if (gl3 && gl3.restore) gl3.restore(); resize(); last = 0; acc = 0; nfr = 0; cool = performance.now() + 600; }
  // Free the WebGL context, textures and both canvases (React unmount / hot reload): browsers cap live contexts, and leaked ones eat GPU memory.
  function dispose() { if (dead) return; dead = true; if (gl3 && gl3.dispose) gl3.dispose(); glCanvas.width = 1; glCanvas.height = 1; fxCanvas.width = 1; fxCanvas.height = 1; parts.length = 0; rings.length = 0; }
  function wake() { last = 0; acc = 0; nfr = 0; cool = performance.now() + 600; }
  return { st, frame, resize, reset, wake, park, unpark, dispose, isParked: () => parked, warm: () => (gl3 ? gl3.warm() : true) };
}
