// Pendulum themes: the "Try it for" options. Each one re-colours both worlds (left = dark, right = bright) and swaps the copy.
// Each theme is a hand-picked pair: a deep shade (left) and a bright shade (right) that sit well together.
// vars: l1-l3 = bright world gradient (centre -> edge), lt = text on it | d1-d3 = dark world gradient, dt = text on it
//       chipD/chipDt = pill on the dark world | tile/rim/letter = the weight | bar = the options bar
// copy: fixed = headline on the dark side; cycle = the two headlines that alternate on the bright side (desktop line breaks; phones re-wrap automatically)
const T = (id, label, dot, vars, copy) => ({ id, label, dot, vars, copy });

export const THEMES = [
  T("agency", "Agency", "#e8723f",
    { l1: "#f58a55", l2: "#ef7a46", l3: "#e66a35", lt: "#fff6ee", d1: "#1d2f78", d2: "#101c4a", d3: "#050a1f", dt: "#fff1e6", chipD: "#ef7a46", chipDt: "#ffffff", tile: "#0c1438", rim: "#ff9d6e", letter: "#f58a55", bar: "#0d1740" },
    { letter: "O", tagline: "One workspace for creative studios · Free for 14 days", url: "orbit.studio", fixed: ["TRY ORBIT."], cycle: [["NEED SHARPER", "BRIEFS?"], ["WANT CLIENTS", "SAYING YES?"]] }),
  T("coffee", "Coffee", "#efe3d3",
    { l1: "#f6eadb", l2: "#f0e3cf", l3: "#e6d5bd", lt: "#2f1b10", d1: "#5a3622", d2: "#3a2216", d3: "#150a05", dt: "#f7ecdd", chipD: "#f0e3cf", chipDt: "#2f1b10", tile: "#22130b", rim: "#e8cfa9", letter: "#f0e3cf", bar: "#2c1a10" },
    { letter: "B", tagline: "One system for independent cafés · Free for 14 days", url: "brewly.cafe", fixed: ["TRY BREWLY."], cycle: [["QUEUE OUT", "THE DOOR?"], ["WANT REGULARS", "COMING BACK?"]] }),
  T("fashion", "Fashion", "#101211",
    { l1: "#f6ece5", l2: "#efe3da", l3: "#e4d4c8", lt: "#2c0a16", d1: "#5e1531", d2: "#3a0c1f", d3: "#12030a", dt: "#faeee8", chipD: "#f3e6dc", chipDt: "#3a0c1f", tile: "#26060f", rim: "#ecd6ca", letter: "#f3e6dc", bar: "#2e0a18" },
    { letter: "A", tagline: "One storefront for independent labels · Free for 14 days", url: "atelier.store", fixed: ["TRY ATELIER."], cycle: [["NEED MORE", "DROPS SOLD?"], ["WANT A STORE", "THAT FITS?"]] }),
  T("gifts", "Gifts", "#e8559a",
    { l1: "#f673af", l2: "#ee5a9f", l3: "#e24a92", lt: "#ffffff", d1: "#4a1a80", d2: "#2b0e50", d3: "#0f0420", dt: "#fff0f8", chipD: "#ee5a9f", chipDt: "#ffffff", tile: "#1c0a35", rim: "#ff93c7", letter: "#ff74b3", bar: "#25103f" },
    { letter: "G", tagline: "One place to send something thoughtful · Free for 14 days", url: "giftly.shop", fixed: ["TRY GIFTLY."], cycle: [["NEED A GIFT", "BY FRIDAY?"], ["WANT IT TO", "ARRIVE ON TIME?"]] }),
  T("fitness", "Fitness", "#c9f55a",
    { l1: "#d9fb78", l2: "#cdf65e", l3: "#bfeb49", lt: "#0d1a05", d1: "#0f5640", d2: "#083a2b", d3: "#021510", dt: "#effff0", chipD: "#cdf65e", chipDt: "#0d1a05", tile: "#06241b", rim: "#d9ff80", letter: "#cdf65e", bar: "#073323" },
    { letter: "P", tagline: "One app for studios and coaches · Free for 14 days", url: "pulse.fit", fixed: ["TRY PULSE."], cycle: [["NEED MORE", "MEMBERS?"], ["WANT EVERY", "CLASS FULL?"]] }),
  T("bakery", "Bakery", "#f3d3b0",
    { l1: "#faead2", l2: "#f5d9b6", l3: "#ecc79f", lt: "#3c2214", d1: "#17606a", d2: "#0e3f46", d3: "#041a1d", dt: "#fdf1e0", chipD: "#f5d9b6", chipDt: "#3c2214", tile: "#082a2e", rim: "#f7ddc0", letter: "#f5d9b6", bar: "#0b3a40" },
    { letter: "C", tagline: "One system for neighbourhood bakeries · Free for 14 days", url: "crumb.bakery", fixed: ["TRY CRUMB."], cycle: [["NEED FEWER", "SOLD-OUTS?"], ["PRE-ORDERS", "ON AUTOPILOT?"]] }),
  T("software", "Software", "#3a5af0",
    { l1: "#5876f7", l2: "#4262f3", l3: "#3a5af0", lt: "#f3f6ff", d1: "#14246b", d2: "#0a1244", d3: "#03051a", dt: "#f3f6ff", chipD: "#3a5af0", chipDt: "#ffffff", tile: "#050d3d", rim: "#5b7bff", letter: "#4a6cf5", bar: "#0b1340" },
    { letter: "S", tagline: "One workspace for small teams · Free for 14 days", url: "stackly.app", fixed: ["TRY STACKLY."], cycle: [["NEED FASTER", "INVOICES?"], ["WANT IT TO", "JUST WORK?"]] }),
  T("pets", "Pets", "#f2c75a",
    { l1: "#fadb7c", l2: "#f4c95b", l3: "#ebba43", lt: "#1c1740", d1: "#34308a", d2: "#1e1b5c", d3: "#08082a", dt: "#fff6dc", chipD: "#f4c95b", chipDt: "#1c1740", tile: "#131245", rim: "#f8dc80", letter: "#f4c95b", bar: "#1c1a58" },
    { letter: "P", tagline: "One home for clinics, groomers and sitters · Free for 14 days", url: "pawly.pet", fixed: ["TRY PAWLY."], cycle: [["NEED FEWER", "NO-SHOWS?"], ["WANT HAPPIER", "PET PARENTS?"]] }),
];

export const DEFAULT_THEME = "software";
