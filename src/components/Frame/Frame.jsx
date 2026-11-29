import { useEffect, useRef } from "react";
import { landingContent } from "../Landing/landingContent.js";
import { smoothScrollTo, onScrollFrame } from "../../lib/smooth.js";
import "./frame.css";

/**
 * The whole site lives inside one rounded frame.
 * It is a fixed, click-through overlay: a white ring (outer rect minus a rounded inner window) with a curved tab around the
 * brand at top-centre. The page keeps scrolling normally underneath, so Lenis / ScrollTrigger / pinned sections are untouched.
 * Sizes are CSS variables (see frame.css) so margins, radius and notch scale per breakpoint.
 */
function read(el) {
  const cs = getComputedStyle(el);
  const n = (v, d) => { const x = parseFloat(cs.getPropertyValue(v)); return Number.isNaN(x) ? d : x; };   // 0 is a valid value (phones: no side margins)
  return { m: n("--fr-m", 14), r: n("--fr-r", 30), nw: n("--fr-nw", 340), nh: n("--fr-nh", 50), nr: n("--fr-nr", 26) };
}

function build(W, H, { m, r, nw, nh, nr, bleed = 0 }) {
  // bleed: once the frame is full-bleed its window edge would sit exactly on the screen edge; the two coincident edges antialias into a faint
  // light hairline along the top and bottom that flickers as the page moves under it. Pushing the window edge past the screen removes the seam.
  nh += bleed;
  const x0 = m - bleed, y0 = m - bleed, x1 = W - m + bleed, y1 = H - m + bleed;
  r = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);   // simple rounded corners
  nr = Math.max(nr, 0);
  const cx = W / 2;
  nw = Math.min(nw, W - 2 * (m + r + Math.max(nr, nh)) - 8);
  const hw = nw / 2;
  const d = Math.min(nh, 120);
  const k = Math.min(nr, d * 0.9);
  const b = Math.min(k, hw);
  const sh = Math.min(nr, d * 0.6);          // vertical drop of the shoulder (45deg when nr == sh)
  const ch = Math.min(Math.max(d * 0.28, 0), hw);   // bottom chamfer
  if (d < 1) return { ring: `M0 0H${W}V${H}H0Z${`M${x0} ${y0}H${x1}V${y1}H${x0}Z`}`, edge: `M${x0} ${y0}H${x1}V${y1}H${x0}Z` };               // rounded bottom corners of the tab
  const outer = `M0 0H${W}V${H}H0Z`;
  const q = Math.min(12, d * 0.45), qd = q * 0.7071;   // softness of the notch shoulders
  const inner = [
    `M${x0 + r} ${y0}`,
    `H${cx - hw - d - q}`,
    // tab notch: 45deg slant with softly rounded shoulders
    `Q${cx - hw - d} ${y0} ${cx - hw - d + qd} ${y0 + qd}`,
    `L${cx - hw - qd} ${y0 + d - qd}`,
    `Q${cx - hw} ${y0 + d} ${cx - hw + q} ${y0 + d}`,
    `H${cx + hw - q}`,
    `Q${cx + hw} ${y0 + d} ${cx + hw + qd} ${y0 + d - qd}`,
    `L${cx + hw + d - qd} ${y0 + qd}`,
    `Q${cx + hw + d} ${y0} ${cx + hw + d + q} ${y0}`,
    `H${x1 - r}`,
    `A${r} ${r} 0 0 1 ${x1} ${y0 + r}`,
    `V${y1 - r}`,
    `A${r} ${r} 0 0 1 ${x1 - r} ${y1}`,
    `H${x0 + r}`,
    `A${r} ${r} 0 0 1 ${x0} ${y1 - r}`,
    `V${y0 + r}`,
    `A${r} ${r} 0 0 1 ${x0 + r} ${y0}Z`,
  ].join("");
  return { ring: `${outer}${inner}`, edge: inner };
}

export default function Frame() {
  const ref = useRef(null);
  const ringRef = useRef(null);
  const edgeRef = useRef(null);
  const shadeRef = useRef(null);
  const brandRef = useRef(null);

  useEffect(() => {
    const el = ref.current;
    let base = read(el), raf = 0;
    // H is cached: reading clientHeight on every scroll frame forces a full style + layout flush, even once the frame is long gone
    let H = el.clientHeight || window.innerHeight, W = el.clientWidth;   // W is cached too: reading clientWidth right after the style writes below forced a layout on every scroll frame
    // scrolling out of the hero: the margins and rounded corners melt away so the page runs full-bleed, but the brand notch stays pinned at top-centre
    let lastT = -1, lastTop = "";                        // last drawn state: identical frames write nothing (no path re-parse, no style invalidation)
    let settled = false;                                // fully scrolled: the path is final, so skip all writes until a resize
    const draw = () => {
      raf = 0;
      // quantised to 1/240: a step moves the corner radius by ~0.1px, invisible, but it stops every sub-pixel scroll tick from re-rasterising the full-screen ring
      const t = Math.round(Math.min(1, Math.max(0, (window.scrollY || 0) / (H * 0.75))) * 240) / 240;
      if (t >= 1 && settled) return;
      if (t === lastT) return;
      lastT = t;
      const e = t * t * (3 - 2 * t);
      const k = 1 - e;
      settled = t >= 1;
      const d = build(W, H, { m: base.m * k, r: base.r * k, nw: base.nw, nh: base.nh, nr: base.nr, bleed: base.m * k < 0.5 ? 3 : 0 });
      ringRef.current?.setAttribute("d", d.ring);
      shadeRef.current?.setAttribute("d", d.ring);
      edgeRef.current?.setAttribute("d", d.edge);
      const top = `${(base.m * k).toFixed(2)}px`;
      if (top !== lastTop) { lastTop = top; el.style.setProperty("--fr-top", top); }   // brand text + blur halo ride up with the shrinking margin (via transform: no layout)
      if (edgeRef.current) edgeRef.current.style.opacity = String(k);   // no hairline around the screen edge once it is full-bleed
    };
    const req = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const resize = () => { lastT = -1; base = read(el); H = el.clientHeight || window.innerHeight; W = el.clientWidth; settled = false; req(); };
    draw();
    const offScroll = onScrollFrame(draw);              // same tick as ScrollTrigger, not a frame behind it
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    window.addEventListener("orientationchange", resize);
    return () => {
      cancelAnimationFrame(raf);
      offScroll();
      window.removeEventListener("orientationchange", resize);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="fr" ref={ref}>
      <div className="fr-halo" aria-hidden="true"><i /><i /><i /><b /></div>
      <svg className="fr-svg" width="100%" height="100%" aria-hidden="true">
        <path className="fr-shade" ref={shadeRef} fillRule="evenodd" />
        <path className="fr-ring" ref={ringRef} fillRule="evenodd" />
        <path className="fr-edge" ref={edgeRef} />
      </svg>
      <button ref={brandRef} type="button" className="fr-brand" onClick={() => smoothScrollTo?.(0)} aria-label={`${landingContent.logo} – back to top`}>
        {landingContent.logo}
        {landingContent.logoTag && <span className="fr-tag">{landingContent.logoTag}</span>}
      </button>
    </div>
  );
}

// the Freefall loader draws the very same curvy window (so the loader reads as the site's own frame, then lifts onto the real one)
export { read as readFrameVars, build as buildFramePath };
