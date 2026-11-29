import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { scrub } from "../../lib/perf.js";

gsap.registerPlugin(ScrollTrigger);

/*
  Screen stack: a deck of product screens fanned in 3D that rises, compresses and squares up into one flat screen as you scroll,
  followed by a headline that lights up word by word. Both halves are `position: sticky` stages inside tall wrappers (no ScrollTrigger pin,
  so nothing is re-parented and it behaves under Lenis). Scroll only sets a *target* progress; a ticker eases the value actually drawn toward it.

  Performance rules this file follows (each one removed a source of lag / flicker):
    - Only compositor properties change per frame: transform and opacity. Nothing that forces layout or a repaint of a big layer
      (no gradient re-centering, no border-radius / box-shadow / custom-property-driven paint changes while moving).
    - Every style write is cached: a value that did not change is never written, so the style system is not re-run for nothing.
    - Card images are fetched and fully decoded BEFORE the section scrolls into view, so no card ever pops in or flashes mid-scroll.
    - Easing is frame-rate independent (same feel at 60 / 90 / 120 Hz) and stops completely once it has settled.
    - On phones the browser's address bar growing / shrinking never re-measures the stage (that was a visible jump while scrolling).
*/

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const seg = (p, a, b) => clamp((p - a) / (b - a));
const f3 = (v) => v.toFixed(3);

export default function initScreenStack(root) {
  const q = (s) => root.querySelector(s);
  const wrapA = q("[data-ss-a]");
  const stage = q("[data-ss-stage]");
  const head = q("[data-ss-head]");
  const allCards = [...root.querySelectorAll("[data-ss-card]")];
  const amb = q("[data-ss-amb]"), floor = q("[data-ss-floor]");
  const notes = [...root.querySelectorAll("[data-ss-note]")], lossEl = q("[data-ss-loss]"), spark = q("[data-ss-spark]");
  const ambB = q("[data-ss-amb-b]"), stickyB = q("[data-ss-sb]");
  const stickyA = q(".ss-sticky");
  const margin = [...root.querySelectorAll("[data-ss-mn]")];
  const RGB = { research: [126, 162, 255], engineering: [143, 123, 255], design: [78, 227, 154] };
  const wrapB = q("[data-ss-b]");
  const words = [...root.querySelectorAll("[data-ss-word]")];
  const works = [...root.querySelectorAll("[data-ss-work]")];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!wrapA || !allCards.length) return () => {};

  if (reduce) {
    root.classList.add("is-static");
    return () => root.classList.remove("is-static");
  }

  /* ---------------- images: fetched + decoded ahead of time ---------------- */
  const imgs = [...root.querySelectorAll(".ss-card img")];
  let warmed = false;
  const warm = () => {
    if (warmed) return;
    warmed = true;
    imgs.forEach((img) => {
      if (img.loading === "lazy") img.loading = "eager";
      if (img.decode) img.decode().catch(() => {});   // decoded off the main thread now, not while the card is first painted mid-scroll
    });
  };
  let io = null;
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { warm(); io.disconnect(); } }, { rootMargin: "300% 0px 300% 0px" });
    io.observe(root);
  } else warm();

  /* ---------------- measuring ---------------- */
  let cards = allCards, n = allCards.length;
  let vw = 0, vh = 0, narrow = false, stack = false, cw = 0;
  const cardW = () => (narrow ? 88 * vw : Math.min(66 * vw, 1180));
  const measure = () => {
    vw = window.innerWidth / 100;
    /* the sticky stage is 100vh in CSS: read that, not innerHeight (which shrinks / grows with a phone's address bar and made every card jump) */
    vh = (stickyA ? stickyA.clientHeight : window.innerHeight) / 100;
    narrow = window.innerWidth < 768;
    cards = allCards.filter((c) => getComputedStyle(c).display !== "none");   // phones show fewer cards: keep count + spacing right after a resize
    n = cards.length;
    allCards.forEach((c) => { c._s = null; });   // drop the write caches so everything is redrawn once
    cw = cardW();
    const k = 0.9 * (narrow ? 0.9 : 0.62);   // the finished screen's half width / height, for the notes around it
    root.style.setProperty("--ss-hw", ((cw * k) / 2).toFixed(1) + "px");
    root.style.setProperty("--ss-half", ((cw * 0.625 * k) / 2).toFixed(1) + "px");
    if (floor) floor.style.setProperty("--fw", (cw * 1.18).toFixed(1) + "px");
    stack = window.innerWidth <= 860; // same breakpoint as the CSS: margin notes stack under the headline
  };
  measure();

  // margin notes sit beside the word they annotate (the headline wraps differently at every width, so measure it)
  const kIdx = margin.map((el) => words.findIndex((w) => w.textContent.trim().toLowerCase().startsWith(el.dataset.key)));
  const placeNotes = () => {
    if (!stickyB) return;
    if (stack) { margin.forEach((el) => { el.style.top = el.style.left = el.style.right = ""; }); return; }
    const sr = stickyB.getBoundingClientRect(), gap = clamp(window.innerWidth * 0.03, 28, 56);
    margin.forEach((el, i) => {
      const w = words[kIdx[i]]; if (!w) return;
      const r = w.getBoundingClientRect(), cy = r.top - sr.top + r.height * 0.5;
      // the notes live outside the headline, never on top of it: measure the whole line the word is on and sit beside its outer edge
      const row = words.map((x) => x.getBoundingClientRect()).filter((b) => Math.abs((b.top + b.height / 2) - (r.top + r.height / 2)) < r.height * 0.45);
      const rowL = Math.min(...row.map((b) => b.left)), rowR = Math.max(...row.map((b) => b.right));
      el.style.setProperty("--gap", gap + "px"); el.style.top = (cy - 16).toFixed(1) + "px";
      if (el.classList.contains("ss-mn-r")) { el.style.left = (rowR - sr.left + gap * 0.6).toFixed(1) + "px"; el.style.right = "auto"; }
      else { el.style.right = (sr.right - rowL + gap * 0.6).toFixed(1) + "px"; el.style.left = "auto"; }
    });
  };

  /* ---------------- ambient light: fixed gradients that are only ever MOVED (transform) and faded (opacity) ----------------
     GPU memory: each glow used to be a full-screen CSS gradient layer (112% of the viewport, at 2x ~18-26 MB), four of them across the two stages. They are
     smooth radial falloffs, so they are painted ONCE into a tiny canvas (its texture is just the backing store, ~0.1 MB) and the compositor scales it up
     bilinearly: the same picture, the same transform / opacity animation, a few hundred times less video memory. */
  const paintGlow = (cv) => {
    const ctx = cv.getContext("2d"); if (!ctx) return;
    const w = cv.width, h = cv.height, a = cv.dataset.glow === "a";
    // same shapes as the old CSS: a = radial-gradient(48% 46%, rgba(63,114,238,.34) -> 0 at 72%), b = radial-gradient(30% 30%, rgba(143,123,255,.22) -> 0 at 70%)
    const rx = a ? 0.48 : 0.30, ry = a ? 0.46 : 0.30, stop = a ? 0.72 : 0.70, rgb = a ? "63,114,238" : "143,123,255", alpha = a ? 0.34 : 0.22;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2); ctx.scale(rx * w, ry * h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${rgb},${alpha})`); g.addColorStop(stop, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.fillRect(-w / (2 * rx * w), -h / (2 * ry * h), 1 / rx, 1 / ry);
    ctx.restore();
  };
  root.querySelectorAll("canvas[data-glow]").forEach(paintGlow);

  const ptr = { x: 0, y: 0, cx: 0, cy: 0 };
  const mkAmb = (el) => (el ? { a: el.querySelector(".ss-amb-a"), b: el.querySelector(".ss-amb-b"), ax: 50, ay: 50, ao: 0, ta: "", tb: "", o: "" } : null);
  const AMB_A = mkAmb(amb), AMB_B = mkAmb(ambB);
  const paintAmb = (m) => {
    if (!m) return;
    const px = ptr.cx * 1.6 * vw, py = ptr.cy * 1.2 * vh;
    const ta = `translate3d(${(m.ax - 50).toFixed(2)}%,${(m.ay - 50).toFixed(2)}%,0) translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0)`;
    const tb = `translate3d(${(m.ax + 15 - 50).toFixed(2)}%,${(m.ay - 12 - 50).toFixed(2)}%,0) translate3d(${(-1.5 * px).toFixed(1)}px,${(-1.5 * py).toFixed(1)}px,0)`;
    if (ta !== m.ta) { m.ta = ta; m.a.style.transform = ta; }
    if (tb !== m.tb) { m.tb = tb; m.b.style.transform = tb; }
    const o = f3(m.ao);
    if (o !== m.o) { m.o = o; m.a.style.opacity = o; m.b.style.opacity = o; }
  };

  /* ---------------- part A: the deck ---------------- */
  const A = { target: 0, cur: 0, fl: "", fo: "", hd: "", nt: -1, lp: "" };
  const drawA = (p) => {
    const a = easeInOut(seg(p, 0.0, 0.46));      // the deck rises and the cards draw together
    const b = easeInOut(seg(p, 0.40, 0.92));     // it squares up and folds into one screen
    const sp = (1 - 0.66 * a) * (1 - b);         // spacing between cards

    const fx = lerp(narrow ? -4 * vw : -13 * vw, 0, a) * (1 - b);
    const fy = lerp(narrow ? 48 * vh : 63 * vh, narrow ? 4 * vh : 8 * vh, a) * (1 - b);
    const rx = lerp(60, 44, a) * (1 - b);
    const rz = lerp(8, 4.5, a) * (1 - b);
    const sc = lerp(1, 0.9, a) * lerp(1, narrow ? 0.9 : 0.62, b);
    const dx = (narrow ? 2.4 : 4.4) * vw * sp;
    const dy = -(narrow ? 2.6 : 3.7) * vh * sp;
    const dz = -55 * sp;
    const radius = Math.round(lerp(18, 12, b));   // whole pixels only: a fractional radius changed every frame = a repaint of every card every frame

    for (let i = 0; i < n; i++) {
      const c = cards[i], s = c._s || (c._s = { v: "", o: "", d: "", r: -1, dim: c.querySelector(".ss-dim") });
      const o = i === 0 ? 1 : 1 - easeOut(seg(b, 0.45, 0.95));
      if (o < 0.01) {   // folded away behind the front screen: nothing to draw, nothing to composite
        if (s.v !== "hidden") { s.v = "hidden"; c.style.visibility = "hidden"; c.style.opacity = "0"; s.o = "0.000"; }
        continue;
      }
      if (s.v !== "visible") { s.v = "visible"; c.style.visibility = "visible"; }
      c.style.transform = `translate3d(${(fx + i * dx).toFixed(2)}px,${(fy + i * dy).toFixed(2)}px,${(i * dz).toFixed(1)}px) rotateX(${rx.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
      const os = f3(o);
      if (os !== s.o) { s.o = os; c.style.opacity = os; }
      /* the shade on cards further back is its own layer's opacity: compositor only, the picture underneath is never repainted */
      const ds = f3(Math.min(0.6, i * 0.075) * (1 - b));
      if (s.dim && ds !== s.d) { s.d = ds; s.dim.style.opacity = ds; }
      if (radius !== s.r) { s.r = radius; c.style.setProperty("--r", radius + "px"); }
    }

    // ambient light follows the stack: low and to the right while it is a fan, centred once it is a screen
    if (AMB_A) {
      AMB_A.ax = lerp(60, 50, a); AMB_A.ay = lerp(80, 52, a); AMB_A.ao = lerp(0.45, 1, a);
      paintAmb(AMB_A);
      if (floor) {
        const ch = cw * 0.625;
        const ft = `translate3d(-50%,${(50 * vh + (ch * sc) / 2 + 2.4 * vh).toFixed(1)}px,0) scaleX(${sc.toFixed(4)})`;
        if (ft !== A.fl) { A.fl = ft; floor.style.transform = ft; }
        const fo = f3(easeOut(seg(b, 0.55, 1)));
        if (fo !== A.fo) { A.fo = fo; floor.style.opacity = fo; }
      }
    }

    // notes from the run, once it is one screen
    const nt = seg(b, 0.9, 1);
    if (nt !== A.nt) {
      A.nt = nt;
      for (let i = 0; i < notes.length; i++) {
        const t = easeOut(seg(nt, i * 0.12, 0.5 + i * 0.12)), dir = notes[i].classList.contains("ss-note-l") ? -1 : 1;
        notes[i].style.opacity = f3(t);
        notes[i].style.transform = `translate3d(${(dir * (1 - t) * 18).toFixed(1)}px,0,0)`;
        notes[i].style.setProperty("--ln", f3(t));
      }
    }
    const lp = f3(easeOut(seg(p, 0.9, 1)));
    if (lp !== A.lp) {
      A.lp = lp;
      if (lossEl) lossEl.textContent = lerp(9.781, 5.961, +lp).toFixed(3);
      if (spark) spark.style.strokeDashoffset = (1 - lp).toFixed(3);
    }
    const h = easeOut(seg(p, 0.0, 0.3));
    const hd = `${f3(1 - h)}|${(-9 * vh * h).toFixed(2)}`;
    if (hd !== A.hd) {
      A.hd = hd;
      head.style.opacity = f3(1 - h);
      head.style.transform = `translate3d(0,${(-9 * vh * h).toFixed(2)}px,0)`;
      head.style.pointerEvents = h > 0.6 ? "none" : "";
    }
  };

  /* ---------------- part B: the headline and the cards under it ---------------- */
  const B = { target: 0, cur: 0 };
  const drawB = (p) => {
    const m = words.length;
    for (let i = 0; i < m; i++) {
      const t = seg(p, 0.06 + (i / m) * 0.74, 0.06 + ((i + 1.6) / m) * 0.74);
      const os = f3(lerp(0.16, 1, easeOut(t))), w = words[i];
      if (os !== w._o) { w._o = os; w.style.opacity = os; }
    }
    // the three disciplines: the word takes its colour, a note slides out beside it
    margin.forEach((el, i) => {
      const wi = kIdx[i]; if (wi < 0) return;
      const t = seg(p, 0.06 + (wi / m) * 0.74, 0.06 + ((wi + 1.6) / m) * 0.74), k = easeOut(seg(t, 0.55, 1)), c = RGB[el.dataset.key], dir = el.classList.contains("ss-mn-l") ? -1 : 1;
      const ks = f3(k);
      if (ks === el._k) return;
      el._k = ks;
      words[wi].style.color = `rgb(${lerp(255, c[0], k) | 0},${lerp(255, c[1], k) | 0},${lerp(255, c[2], k) | 0})`;
      el.style.opacity = ks; el.style.transform = stack ? `translate3d(0,${((1 - k) * 12).toFixed(1)}px,0)` : `translate3d(${(dir * (1 - k) * 16).toFixed(1)}px,0,0)`; el.style.setProperty("--ln", ks);
    });
    if (AMB_B) { AMB_B.ax = lerp(30, 70, p); AMB_B.ay = 52 + Math.sin(p * 6.283) * 6; AMB_B.ao = 0.5 + 0.4 * Math.sin(p * 3.1416); paintAmb(AMB_B); }
  };

  /* ---------------- scroll -> targets, ticker -> draw ---------------- */
  let activeA = false, activeB = false;
  const stA = ScrollTrigger.create({
    trigger: wrapA, start: "top top", end: "bottom bottom", invalidateOnRefresh: true,
    onUpdate: (s) => { A.target = s.progress; },
    onToggle: (s) => { activeA = s.isActive; },
    onRefresh: (s) => { measure(); A.target = s.progress; A.cur = s.progress; drawA(A.cur); },
  });
  const stB = ScrollTrigger.create({
    trigger: wrapB, start: "top top", end: "bottom bottom", invalidateOnRefresh: true,
    onUpdate: (s) => { B.target = s.progress; },
    onToggle: (s) => { activeB = s.isActive; },
    onRefresh: (s) => { placeNotes(); B.target = s.progress; B.cur = s.progress; drawB(B.cur); },
  });
  // while any part of the deck is on screen the endless "breathing" glow runs; outside it, it is paused (no work for nothing)
  const stNear = ScrollTrigger.create({
    trigger: wrapA, start: "top bottom", end: "bottom top",
    onToggle: (s) => { stickyA && stickyA.classList.toggle("is-near", s.isActive); },
  });
  const stNearB = ScrollTrigger.create({
    trigger: wrapB, start: "top bottom", end: "bottom top",
    onToggle: (s) => { stickyB && stickyB.classList.toggle("is-near", s.isActive); },
  });

  const onPtr = (e) => { ptr.x = (e.clientX / window.innerWidth) * 2 - 1; ptr.y = (e.clientY / window.innerHeight) * 2 - 1; };
  const finePointer = window.matchMedia("(pointer: fine)").matches;
  if (finePointer) window.addEventListener("pointermove", onPtr, { passive: true });

  /* frame-rate independent easing; Lenis already smooths the wheel on desktop, so it needs a lighter second stage than native phone scrolling */
  const tick = (time, dtMs) => {
    const f = clamp((dtMs || 16.667) / 16.667, 0.25, 4);
    const base = window.__lenis ? 0.24 : 0.17;
    const k = 1 - Math.pow(1 - base, f);

    if (finePointer && (activeA || activeB)) {
      const dx = ptr.x - ptr.cx, dy = ptr.y - ptr.cy;
      if (Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005) {
        const kp = 1 - Math.pow(1 - 0.05, f);
        ptr.cx += dx * kp; ptr.cy += dy * kp;
        paintAmb(activeA ? AMB_A : AMB_B);
      }
    }
    let moving = false;
    const ea = A.target - A.cur;
    if (Math.abs(ea) > 0.00005) { A.cur += ea * k; drawA(A.cur); moving = true; } else if (A.cur !== A.target) { A.cur = A.target; drawA(A.cur); }
    const eb = B.target - B.cur;
    if (Math.abs(eb) > 0.00005) { B.cur += eb * k; drawB(B.cur); moving = true; } else if (B.cur !== B.target) { B.cur = B.target; drawB(B.cur); }
    if (moving) scrub.until = performance.now() + 140;   // heavy decorative scenes elsewhere step back while this section is moving
  };
  gsap.ticker.add(tick);

  /* the three cards under the headline: a small stagger rise as they enter */
  const worksCtx = gsap.context(() => {
    works.forEach((w, i) => {
      gsap.fromTo(w, { y: 70, opacity: 0 }, {
        y: 0, opacity: 1, duration: 1, ease: "power3.out", delay: i * 0.08,
        scrollTrigger: { trigger: w, start: "top 96%", toggleActions: "play none none reverse" },
      });
    });
  }, root);

  /* a phone's address bar sliding in / out fires resize with only the height changed: ignore that, it must never re-lay-out mid-scroll */
  const touch = window.matchMedia("(pointer: coarse)").matches;
  let lastW = window.innerWidth, lastH = window.innerHeight;
  const onResize = () => {
    const w = window.innerWidth, h = window.innerHeight;
    if (touch && w === lastW && Math.abs(h - lastH) < 160) return;
    lastW = w; lastH = h;
    measure(); placeNotes(); drawA(A.cur); drawB(B.cur);
  };
  window.addEventListener("resize", onResize);
  if (spark) { spark.style.strokeDasharray = 1; spark.setAttribute("pathLength", "1"); }
  drawA(0); placeNotes(); drawB(0);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { placeNotes(); drawB(B.cur); });

  return () => {
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pointermove", onPtr);
    gsap.ticker.remove(tick);
    if (io) io.disconnect();
    stA.kill(); stB.kill(); stNear.kill(); stNearB.kill();
    worksCtx.revert();
  };
}
