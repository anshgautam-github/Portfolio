import { useEffect, useRef, useState } from "react";
import { createScene } from "./scene.js";
import "./collab.css";
import { skipFrame, scrub, IS_MOBILE } from "../../lib/perf.js";
import { holdStart, holdLevel, holdStop, clasp } from "./handshakeSound.js";

const EMAIL = "anshgautam1011@gmail.com";

/**
 * <Collab /> — "press and hold to collaborate". An AI hand and a human hand reach for each other while you hold; at 100% the
 * screen flares and they lock into a handshake, then the call-to-action rises in. All drawn in canvas (see scene.js).
 */
export default function Collab() {
  const sec = useRef(null), cv = useRef(null), glc = useRef(null), ring = useRef(null), num = useRef(null), bar = useRef(null), tick = useRef(null);
  const ticks = useRef([]), bars = useRef([]), stat = useRef(null), crd = useRef(null), lnk = useRef(null), lastN = useRef(-1), lastS = useRef(""), lastP = useRef(-1), lastC = useRef("");
  const holding = useRef(false);
  const ptr = useRef(null);
  const api = useRef(null);
  const [done, setDone] = useState(false);
  const [shakes, setShakes] = useState(0);   // successful handshakes this visit: starts at 0, +1 every time the hands lock

  useEffect(() => {
    const canvas = cv.current;
    let sc = null, ro = null;
    let shaking = false, rect = null, rectAt = 0, morphTick = false, vis = false, reel = false, raf = 0, last = performance.now(), alive = true, skipN = 0, wt = 0, it = 0, unhide = false;
    // The pills stage (when we live inside it) tells us when the scene is actually on screen: it stays laid out (so nothing is measured or
    // allocated mid-transition) but hidden, and the loop only runs once the pills start to rise.
    const stage = sec.current.closest(".sr-stage");
    const isReel = () => !stage || stage.classList.contains("is-reel");
    const isFull = () => !stage || stage.classList.contains("is-full");
    const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 700 }) : setTimeout(fn, 120));
    // Pre-warm: finish the shader link, the first draw and the texture uploads one small step at a time while the visitor is still on
    // the capabilities text, so the opening transition has no first-frame hitch.
    const warm = () => { wt = 0; if (!alive || !sc) return; if (!sc.warm()) wt = setTimeout(warm, 70); else if (sec.current && sec.current.classList.contains("is-parked")) unhide = true; };
    const boot = () => {
      if (sc || !alive) return;
      sc = createScene(glc.current, canvas);
      api.current = sc;
      sc.resize();
      sc.st.onDone = () => { setDone(true); setShakes((n) => n + 1); clasp(); try { navigator.vibrate && navigator.vibrate([40, 30, 60, 30, 110, 40, 30]); } catch (e) { /* ignore */ } };
      sc.st.onReset = () => setDone(false);
      ro = new ResizeObserver(() => sc.resize());
      ro.observe(canvas);
      last = performance.now();
      warm();
    };
    // Boot when the whole showreel block comes within ~1.5 screens (not when the pills are already rising), and in an idle slot.
    // Memory: once booted, the scene stays booted while the section is within ~3 screens. Further away it is parked (textures released, canvases
    // shrunk to 1x1) and brought back, in stages, when it is within 1.5 screens again, so a long page never keeps this scene's GPU memory around.
    const parkNow = () => { if (!sc || sc.isParked()) return; sc.park(); clearTimeout(wt); wt = 0; unhide = false; sec.current && sec.current.classList.add("is-parked"); };
    const unparkNow = () => { if (!sc || !sc.isParked()) return; sc.unpark(); last = performance.now(); warm(); };
    const anchor = sec.current.closest(".sr") || sec.current;
    const pre = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; if (!sc) { if (!it) it = idle(() => { it = 0; boot(); }); } else unparkNow(); }, { rootMargin: "150% 0px 150% 0px" });
    pre.observe(anchor);
    const far = new IntersectionObserver(([e]) => { if (!e.isIntersecting) parkNow(); }, { rootMargin: "300% 0px 300% 0px" });
    far.observe(anchor);
    const live = () => { const on = vis && reel; sec.current && sec.current.classList.toggle("is-live", on); if (on) { last = performance.now(); sc && sc.wake(); } };
    const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting; live(); }, { threshold: 0.05 });
    io.observe(sec.current);
    const C = 2 * Math.PI * 62; let fr = 0;
    const loop = (now) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      if (!vis || !sc) return;
      { const r = isReel(); if (r !== reel) { reel = r; live(); } if (!reel) return; }
      if (skipFrame(now, last)) return;
      {
        // While the page is moving (the pills rising, or scrolling past) and nobody is holding, the scene is idle scenery: draw it at a
        // trickle so the compositor and the scroll own the frame budget. Holding / the lock animation always run at full rate.
        const s0 = sc.st, busy = holding.current || (!s0.done && s0.p > 0.001) || s0.flash > 0.01 || s0.shake > 0.01 || (s0.done && s0.hs < 1);
        if (!busy && now < scrub.until) { if (++skipN % (IS_MOBILE ? 6 : 3)) return; }
        else if (!isFull()) { morphTick = !morphTick; if (morphTick) return; }
      }
      if (ptr.current && sec.current) { if (!rect || now - rectAt > 400) { rect = sec.current.getBoundingClientRect(); rectAt = now; } const r = rect; sc.st.mouseT = [((ptr.current[0] - r.left) / r.width - 0.5) * 2, -((ptr.current[1] - r.top) / r.height - 0.5) * 2]; ptr.current = null; }
      const dt = (now - last) / 1000; last = now;
      sc.frame(dt, holding.current);
      if (unhide) { unhide = false; sec.current && sec.current.classList.remove("is-parked"); }
      const p = Math.min(1, sc.st.shown), pct = Math.round(p * 100);
      // screen vibration: a fine tremor that grows while the hands close in, then a damped jolt when they lock
      { const s2 = sc.st, T2 = s2.t, amp = (s2.done ? 0 : Math.pow(p, 2.4) * 2.4) + s2.shake * s2.shake * 14;
        const el1 = glc.current, el2 = cv.current;
        if (amp > 0.05) { const tx = (Math.sin(T2 * 71) + Math.sin(T2 * 113 + 1.3)) * 0.5 * amp, ty = (Math.sin(T2 * 83 + 2) + Math.sin(T2 * 127)) * 0.5 * amp * 0.8, tf = `translate3d(${tx.toFixed(2)}px,${ty.toFixed(2)}px,0) scale(1.035)`; el1.style.transform = tf; el2.style.transform = tf; shaking = true; }
        else if (shaking) { el1.style.transform = ""; el2.style.transform = ""; shaking = false; }
        if (holding.current && !s2.done) holdLevel(p); }
      if (pct !== lastP.current) {
        lastP.current = pct;
        if (ring.current) ring.current.style.strokeDashoffset = String(C * (1 - p));
        if (num.current) num.current.textContent = String(pct).padStart(3, "0");
        if (bar.current) bar.current.style.transform = `scaleX(${p})`;
        if (tick.current) tick.current.style.transform = `translateX(${(p - 0.5) * 100}%)`;
        if (lnk.current) lnk.current.textContent = `${pct}%`;
      }
      const n = Math.floor(p * 72);
      if (n !== lastN.current) { lastN.current = n; for (let i = 0; i < 72; i++) { const el = ticks.current[i]; if (el) el.classList.toggle("on", i < n); } }
      const st = sc.st, label = st.done ? "Connected" : p > 0.85 ? "Almost there" : p > 0.02 ? "Syncing minds" : "Ready when you are";
      if (label !== lastS.current && stat.current) { lastS.current = label; stat.current.textContent = label; }
      const T = st.t, amp = 0.16 + 0.84 * p;
      if ((fr = (fr + 1) % 3) === 0 && !IS_MOBILE) for (let i = 0; i < 40; i++) { const el = bars.current[i]; if (!el) continue; const k = i % 20, env = Math.sin((k / 19) * Math.PI) * 0.8 + 0.2; el.style.transform = `scaleY(${(0.10 + amp * env * (0.5 + 0.5 * Math.sin(T * (3 + p * 6) + i * 0.8)) * (0.6 + 0.4 * Math.sin(T * 1.7 + i * 2.1))).toFixed(3)})`; }
      if (crd.current && fr === 0) { const s = `X ${(st.mouse[0] >= 0 ? "+" : "") + st.mouse[0].toFixed(2)}  Y ${(st.mouse[1] >= 0 ? "+" : "") + st.mouse[1].toFixed(2)}`; if (s !== lastC.current) { lastC.current = s; crd.current.textContent = s; } }
    };
    raf = requestAnimationFrame(loop);
    return () => { alive = false; clearTimeout(wt); window.cancelIdleCallback ? window.cancelIdleCallback(it) : clearTimeout(it); holdStop(true); cancelAnimationFrame(raf); io.disconnect(); pre.disconnect(); far.disconnect(); ro && ro.disconnect(); if (sc) { sc.dispose(); sc = null; } api.current = null; };
  }, []);

  const down = (e) => {
    if (e.target.closest && e.target.closest("a, .cb-again")) return;
    holding.current = true;
    sec.current.classList.add("is-holding");
    holdStart();
    try { navigator.vibrate && navigator.vibrate(12); } catch (err) { /* ignore */ }
  };
  const move = (e) => { ptr.current = [e.clientX, e.clientY]; };
  const up = () => { holding.current = false; holdStop(); sec.current && sec.current.classList.remove("is-holding"); };
  const key = (v) => (e) => {
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (v && e.repeat) return; holding.current = v; sec.current.classList.toggle("is-holding", v); if (v) holdStart(); else holdStop(); }
  };

  return (
    <section ref={sec} className={"cb" + (done ? " is-done" : "")} aria-label="Collaborate with Ansh"
      onPointerDown={down} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} onPointerMove={move}>
      <canvas ref={glc} className="cb-gl" aria-hidden="true" />
      <canvas ref={cv} className="cb-cv" aria-hidden="true" />
      <div className="cb-frame" aria-hidden="true"><i /><i /><i /><i /></div>
      <span className="cb-vert cb-vert--l" aria-hidden="true">Chapter 07 &mdash; Let&rsquo;s collaborate</span>
      <span className="cb-vert cb-vert--r" aria-hidden="true">AI &times; Human &mdash; Handshake protocol</span>

      <div className="cb-top">
        <div className="cb-chip cb-chip--ghost" aria-hidden="true" />
        <div className="cb-meter" aria-hidden="true">
          <div className="cb-ruler"><span ref={tick} className="cb-tick" /></div>
          <div className="cb-sync">SYNC <b ref={num}>000</b>%</div>
        </div>
        <div className="cb-chip cb-chip--r" aria-live="polite"><em key={shakes} className={shakes ? "cb-bump" : ""}>{shakes}</em>&nbsp;{shakes === 1 ? "HANDSHAKE" : "HANDSHAKES"}</div>
      </div>

      <h2 className="cb-title" aria-hidden="true"><span>Two minds,</span><span>one <em>handshake.</em></span></h2>

      <button type="button" className="cb-ring" onKeyDown={key(true)} onKeyUp={key(false)} onBlur={up} aria-label="Press and hold to collaborate">
        <svg className="cb-dial" viewBox="0 0 200 200" aria-hidden="true">
          {Array.from({ length: 72 }, (_, i) => {
            const a = (i / 72) * Math.PI * 2 - Math.PI / 2, r1 = i % 6 === 0 ? 86 : 90, r2 = 96;
            return <line key={i} ref={(el) => (ticks.current[i] = el)} x1={100 + Math.cos(a) * r1} y1={100 + Math.sin(a) * r1} x2={100 + Math.cos(a) * r2} y2={100 + Math.sin(a) * r2} />;
          })}
        </svg>
        <svg className="cb-orbit" viewBox="0 0 200 200" aria-hidden="true">
          <defs><path id="cbOrb" d="M100 100m-107 0a107 107 0 1 1 214 0a107 107 0 1 1-214 0" /></defs>
          <text><textPath href="#cbOrb">PRESS &middot; HOLD &middot; CONNECT &middot; PRESS &middot; HOLD &middot; CONNECT &middot; PRESS &middot; HOLD &middot; CONNECT &middot;</textPath></text>
        </svg>
        <svg viewBox="0 0 140 140" aria-hidden="true">
          <circle className="cb-trk" cx="70" cy="70" r="62" />
          <circle ref={ring} className="cb-arc" cx="70" cy="70" r="62" strokeDasharray={2 * Math.PI * 62} strokeDashoffset={2 * Math.PI * 62} />
        </svg>
        <span className="cb-core" />
        <span className="cb-lbl">TAP<br />HOLD</span>
      </button>
      <p className="cb-stat" aria-hidden="true"><i /><span ref={stat}>Ready when you are</span></p>

      <div className="cb-eq cb-eq--l" aria-hidden="true">{Array.from({ length: 20 }, (_, i) => <i key={i} ref={(el) => (bars.current[i] = el)} />)}</div>
      <div className="cb-eq cb-eq--r" aria-hidden="true">{Array.from({ length: 20 }, (_, i) => <i key={i} ref={(el) => (bars.current[20 + i] = el)} />)}</div>
      <div className="cb-read cb-read--l" aria-hidden="true"><span ref={crd}>X +0.00  Y +0.00</span><span>LIVE &middot; 60 FPS</span></div>
      <div className="cb-read cb-read--r" aria-hidden="true"><span>LINK <b ref={lnk}>0%</b></span><span>AI &#8644; HUMAN</span></div>

      <p className="cb-hint">Hold to bring our ideas together</p>

      <div className="cb-win" aria-live="polite">
        <div className="cb-kicker">COLLABORATION UNLOCKED</div>
        <h2 className="cb-h"><span>Let&rsquo;s build</span><span>something <em>together.</em></span></h2>
        <div className="cb-cta">
          <a className="cb-mail" href={`mailto:${EMAIL}`}>Say hello <b>&rarr;</b></a>
          <button type="button" className="cb-again" onClick={() => api.current && api.current.reset()}>&#8634; shake again</button>
        </div>
      </div>
    </section>
  );
}
