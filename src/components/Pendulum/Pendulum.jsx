import { useEffect, useRef, useState } from "react";
import "./pendulum.css";
import { THEMES, DEFAULT_THEME } from "./themes.js";

/**
 * <Pendulum /> - a rope swings from above the screen; the rope IS the edge between two worlds.
 * Left of the rope: the dark world (fixed headline). Right of the rope: the bright world (cycling headline).
 * Each swing the bright headline changes while it is hidden behind the far-right extreme, so the copy always changes off-screen.
 * The "Try it for" bar re-colours both worlds and swaps the copy (themes.js).
 *
 * Performance: the two worlds never re-layout. Per frame we only write one clip-path (the half-plane left of the rope), and
 * transforms for the rig (rope + tile) and the shadow. Everything pauses when off-screen / tab hidden.
 */

const MAX_ANGLE = (24 * Math.PI) / 180;   // widest swing on desktop
const PERIOD = 7.2;                       // seconds per full swing there and back
const START_PHASE = Math.asin(0.17);      // start just right of centre, moving right
const FIRST_HEAD = 1;                     // bright headline showing when the section first appears
const CYCLE = 2;

// phones: re-wrap each headline into short lines (greedy, by words)
const wrap = (lines, max = 9) => {
  const out = [];
  lines.join(" ").split(" ").forEach((w) => {
    const last = out[out.length - 1];
    if (last && (last + " " + w).length <= max) out[out.length - 1] = last + " " + w; else out.push(w);
  });
  return out;
};

// drifting motes (deterministic, so server / client / re-renders agree)
const DOTS = Array.from({ length: 14 }, (_, i) => {
  const r = (n) => { const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  return { left: (4 + r(1) * 92).toFixed(1) + "%", width: (3 + r(2) * 7).toFixed(1), animationDuration: (17 + r(3) * 19).toFixed(1) + "s", animationDelay: (-r(4) * 34).toFixed(1) + "s", "--sw": ((r(5) - 0.5) * 70).toFixed(0) + "px" };
});

// the living background of one world: slow colour pools, a parallax grid, the swing's own arc, drifting motes
const Scene = ({ tone, lines, tag, url, anim, par, sw }) => (
  <div className={`pd-scene pd-${tone}${anim ? " pd-anim" : ""}`} aria-hidden="true">
    <div className="pd-fx">
      <i className="pd-blob b1" /><i className="pd-blob b2" /><i className="pd-blob b3" />
      <i className="pd-grid" data-par={par} />
      <svg className="pd-arcs"><path className="pd-arc a1" /><path className="pd-arc a2" /><path className="pd-ticks" /></svg>
      {DOTS.map((d, i) => <i key={i} className="pd-dot" style={{ left: d.left, width: d.width * 2.2, height: d.width * 2.2, animationDuration: d.animationDuration, animationDelay: d.animationDelay, "--sw": d["--sw"] }} />)}
    </div>
    <p key={"h" + sw} className="pd-h">{lines.map((l) => <span className="pd-ln" key={l}>{l}</span>)}</p>
    <div key={"f" + sw} className="pd-foot">
      <p className="pd-tag"><span>{tag}</span></p>
      <p className="pd-url"><span>{url}</span></p>
    </div>
  </div>
);

export default function Pendulum({ fade = "#03050a" }) {   // fade: colour of the section above (the soft entry blends from it)
  const root = useRef(null), darkEl = useRef(null), rig = useRef(null), shadow = useRef(null), glow = useRef(null), probe = useRef(null), tabs = useRef(null);
  const api = useRef({});
  const [mobile, setMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 700px)").matches);
  const [idx, setIdx] = useState(FIRST_HEAD);
  const [themeId, setThemeId] = useState(DEFAULT_THEME);
  const [switched, setSwitched] = useState(0);   // bumps on every user switch: re-runs the headline entrance
  const theme = THEMES.find((t) => t.id === themeId) || THEMES[0];

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const on = () => setMobile(mq.matches);
    mq.addEventListener ? mq.addEventListener("change", on) : mq.addListener(on);
    return () => (mq.removeEventListener ? mq.removeEventListener("change", on) : mq.removeListener(on));
  }, []);

  const m = mobile ? 1 : 0;
  const fit = (a) => (m ? wrap(a) : a);
  const darkLines = fit(theme.copy.fixed);
  const brightLines = fit(theme.copy.cycle[idx]);
  const probeLines = [...darkLines, ...theme.copy.cycle.flatMap((c) => fit(c))];

  // the main loop: depends on the layout (phone / desktop) only, so switching themes never restarts the swing
  useEffect(() => {
    const el = root.current, dark = darkEl.current, rg = rig.current, sh = shadow.current, gl = glow.current;
    if (!el || !dark || !rg || !sh || !gl) return undefined;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0, H = 0, L = 0, P = 0, amp = MAX_ANGLE, tile = 108, cx = 0, grids = [];
    const measure = () => {
      W = el.clientWidth; H = el.clientHeight; cx = W / 2;
      tile = m ? 78 : 108;
      const rest = H * (m ? 0.64 : 0.65);                                   // where the rope's end hangs at rest
      L = m ? H * 0.82 : Math.max(W * 1.03, H * 1.1);                       // rope length
      P = L - rest;                                                         // pivot height above the top edge
      const reach = (W / 2 + tile * (m ? 0.15 : 0.12)) / (L + tile * 0.6);  // how far the tile may travel sideways
      amp = Math.min(MAX_ANGLE, Math.asin(Math.min(0.95, reach)));
      rg.style.setProperty("--L", L + "px");
      rg.style.setProperty("--tile", tile + "px");
      sh.style.setProperty("--tile", tile + "px");
      gl.style.setProperty("--tile", tile + "px");
      // the swing's own path, drawn faintly in both worlds (dashed arc where the tile travels, a second hairline, ticks at both ends and the middle)
      const pt = (r, a) => [cx + r * Math.sin(a), -P + r * Math.cos(a)];
      const arc = (r, a) => { const [x1, y1] = pt(r, -a), [x2, y2] = pt(r, a); return `M${x1.toFixed(1)} ${y1.toFixed(1)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 0 ${x2.toFixed(1)} ${y2.toFixed(1)}`; };
      const r1 = L + tile * 0.55;
      const d1 = arc(r1, amp + 0.1), d2 = arc(L * 0.84, amp + 0.1);
      let dt = "";
      [-amp, 0, amp].forEach((a) => { const [x1, y1] = pt(r1 - 12, a), [x2, y2] = pt(r1 + 12, a); dt += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`; });
      el.querySelectorAll(".pd-arcs").forEach((s) => { s.querySelector(".a1").setAttribute("d", d1); s.querySelector(".a2").setAttribute("d", d2); s.querySelector(".pd-ticks").setAttribute("d", dt); });
      grids = Array.from(el.querySelectorAll(".pd-grid"), (g) => [g, +g.dataset.par || 0]);
      // headline size: the widest line takes a fixed share of the width (same size for every headline)
      const p = probe.current;
      if (p) {
        let w100 = 1;
        p.querySelectorAll("span").forEach((s) => { w100 = Math.max(w100, s.getBoundingClientRect().width); });
        const target = W * (m ? 0.86 : 0.7);
        el.style.setProperty("--fs", Math.min(target / (w100 / 100), H * (m ? 0.2 : 0.24)).toFixed(2) + "px");
      }
    };
    api.current.measure = measure;

    // one place that writes the frame: rope angle th (rad); psi = the tile's trailing tilt (rad)
    let psi = 0, psiV = 0;
    const draw = (th) => {
      const t = Math.tan(th);
      const xt = cx + P * t, xb = cx + (H + P) * t;
      dark.style.clipPath = `polygon(0px 0px,${xt.toFixed(2)}px 0px,${xb.toFixed(2)}px ${H}px,0px ${H}px)`;
      rg.style.transform = `translate3d(${cx}px,${-P}px,0) rotate(${(-th).toFixed(5)}rad)`;
      rg.style.setProperty("--psi", (-psi).toFixed(4) + "rad");
      const d = L + tile * 0.55;
      const x = cx + d * Math.sin(th), y = -P + d * Math.cos(th);
      gl.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%)`;
      for (let i = 0; i < grids.length; i++) grids[i][0].style.transform = `translate3d(${(grids[i][1] * th * -120).toFixed(1)}px,0,0)`;
      sh.style.transform = `translate3d(${(x + tile * 0.3).toFixed(1)}px,${(y + tile * 0.36).toFixed(1)}px,0) translate(-50%,-50%) rotate(${(-th - psi).toFixed(4)}rad)`;
    };

    measure();
    document.fonts && document.fonts.ready.then(() => { measure(); });

    if (reduce) { draw(0.07); return undefined; }

    let ph = START_PHASE, raf = 0, last = 0, visible = false, swapped = false, prevTh = 0;
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      ph += (dt * 2 * Math.PI) / (m ? PERIOD * 1.12 : PERIOD);   // calmer on phones
      const s = Math.sin(ph);
      const th = amp * s;
      // the tile trails the rope a little (damped spring driven by the rope's angular velocity)
      const w = dt ? (th - prevTh) / dt : 0; prevTh = th;
      psiV += (-38 * psi - 5.4 * psiV - w * 0.5) * dt; psi += psiV * dt;
      psi = Math.max(-0.14, Math.min(0.14, psi));
      draw(th);
      // far-right extreme: the bright world is a thin sliver there, so swap its headline unseen
      if (s > 0.992 && !swapped) { swapped = true; setIdx((i) => (i + 1) % CYCLE); }
      else if (s < 0.4) swapped = false;
    };

    draw(amp * Math.sin(ph));
    const start = () => { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const stop = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; el.classList.toggle("is-live", visible); visible ? start() : stop(); }, { rootMargin: "80px 0px" });
    io.observe(el);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    let rt = 0, lastW = W;
    const ro = new ResizeObserver(() => {
      clearTimeout(rt);
      rt = setTimeout(() => { if (Math.abs(el.clientWidth - lastW) > 1 || Math.abs(el.clientHeight - H) > 80) { lastW = el.clientWidth; measure(); draw(amp * Math.sin(ph)); } }, 120);
    });
    ro.observe(el);
    return () => { stop(); io.disconnect(); ro.disconnect(); clearTimeout(rt); document.removeEventListener("visibilitychange", onVis); };
  }, [m]);

  // new copy -> new longest line -> re-fit the headline size
  useEffect(() => { const id = requestAnimationFrame(() => api.current.measure && api.current.measure()); return () => cancelAnimationFrame(id); }, [themeId, m]);

  // phones: the options are a snap-slider. Whatever settles in the centre becomes the theme (like a picker); tapping one slides it to the centre.
  const idRef = useRef(themeId); idRef.current = themeId;
  const settle = useRef(0), pickRef = useRef(null);
  const centre = (el, behavior = "smooth") => {
    const box = tabs.current;
    if (box && el && box.scrollWidth > box.clientWidth + 2) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior });
  };
  const pick = (id, el) => {
    if (id === idRef.current) { centre(el); return; }
    setThemeId(id); setSwitched((n) => n + 1);
    centre(el);
  };
  pickRef.current = pick;
  const onScroll = () => {
    const box = tabs.current;
    if (!box || box.scrollWidth <= box.clientWidth + 2) return;
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const mid = box.scrollLeft + box.clientWidth / 2;
      let best = null, bd = 1e9;
      box.querySelectorAll(".pd-tab").forEach((b) => { const d = Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = b; } });
      if (best && best.dataset.id !== idRef.current) pickRef.current(best.dataset.id, null);
    }, 150);
  };
  // start with the active option in the middle of the slider
  useEffect(() => {
    const box = tabs.current; if (!box) return undefined;
    const go = () => centre(box.querySelector(".pd-tab.on"), "auto");
    go(); document.fonts && document.fonts.ready.then(go);
    return () => clearTimeout(settle.current);
  }, [m]);
  const onKey = (e) => {
    const i = THEMES.findIndex((t) => t.id === themeId);
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const nt = THEMES[(n + THEMES.length) % THEMES.length];
    const btn = tabs.current && tabs.current.querySelector(`[data-id="${nt.id}"]`);
    pick(nt.id, btn); btn && btn.focus();
  };

  const v = theme.vars;
  const style = {
    "--pd-fade": fade,
    "--pd-l1": v.l1, "--pd-l2": v.l2, "--pd-l3": v.l3, "--pd-lt": v.lt,
    "--pd-d1": v.d1, "--pd-d2": v.d2, "--pd-d3": v.d3, "--pd-dt": v.dt,
    "--pd-chipd": v.chipD, "--pd-chipdt": v.chipDt,
    "--pd-tile": v.tile, "--pd-rim": v.rim, "--pd-letter": v.letter, "--pd-bar": v.bar,
  };
  const anim = switched > 0;
  return (
    <section ref={root} className="pd" style={style} aria-label={`${theme.copy.url}: ${theme.copy.tagline}`}>
      <h2 className="a11y-hidden">{theme.copy.fixed[0]} {theme.copy.cycle.map((c) => c.join(" ")).join(" ")}</h2>
      <Scene sw={switched} tone="light" lines={brightLines} tag={theme.copy.tagline} url={theme.copy.url} anim={anim} par={0.7} />
      <div ref={darkEl} className="pd-clip"><Scene sw={switched} tone="dark" lines={darkLines} tag={theme.copy.tagline} url={theme.copy.url} anim={anim} par={-1} /></div>
      <div className="pd-grain" aria-hidden="true" />
      <div ref={glow} className="pd-glow" aria-hidden="true" />
      <div ref={shadow} className="pd-shadow" aria-hidden="true" />
      <div ref={rig} className="pd-rig" aria-hidden="true">
        <i className="pd-rope" />
        <i className="pd-ring" />
        <div className="pd-tile"><b key={theme.copy.letter + themeId}>{theme.copy.letter}</b></div>
      </div>
      <nav className="pd-bar" aria-label="Try it for">
        <span className="pd-bar-l">Try it for</span>
        <div className="pd-tabs" role="tablist" ref={tabs} onKeyDown={onKey} onScroll={onScroll}>
          {THEMES.map((t) => (
            <button key={t.id} type="button" role="tab" data-id={t.id} aria-selected={t.id === themeId} tabIndex={t.id === themeId ? 0 : -1}
              className={"pd-tab" + (t.id === themeId ? " on" : "")} onClick={(e) => pick(t.id, e.currentTarget)}>
              <i style={{ background: t.dot }} />{t.label}
            </button>
          ))}
        </div>
      </nav>
      <div ref={probe} className="pd-probe" aria-hidden="true">{probeLines.map((l, i) => <span key={l + i}>{l}</span>)}</div>
    </section>
  );
}
