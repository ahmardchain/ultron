// Original flat editorial geometric SVG monogram shields for Ultron.
// Zero third-party logos or external image assets.

const CLUB_KITS = {
  ARS: { bg: "#C8102E", accent: "#F5F5F4", text: "#FFFFFF", border: "#9B0C23", pattern: "stripe" },
  LIV: { bg: "#B91C1C", accent: "#FDE047", text: "#FFFFFF", border: "#7F1D1D", pattern: "band" },
  MCI: { bg: "#6CABDD", accent: "#1C2C5B", text: "#0F172A", border: "#1C2C5B", pattern: "band" },
  CHE: { bg: "#034694", accent: "#FFFFFF", text: "#FFFFFF", border: "#022C5E", pattern: "stripe" },
  RMA: { bg: "#F8FAFC", accent: "#D4AF37", text: "#111827", border: "#CBD5E1", pattern: "sash" },
  BAR: { bg: "#004D98", accent: "#A50044", text: "#FFFFFF", border: "#003366", pattern: "split" },
  BAY: { bg: "#DC052D", accent: "#0066B2", text: "#FFFFFF", border: "#9E0420", pattern: "band" },
  PSG: { bg: "#004170", accent: "#DA291C", text: "#FFFFFF", border: "#002B4D", pattern: "stripe" },
};

const OPP_PALETTE = [
  { bg: "#1E293B", accent: "#94A3B8", text: "#F8FAFC", border: "#334155" },
  { bg: "#14532D", accent: "#86EFAC", text: "#F0FDF4", border: "#166534" },
  { bg: "#7C2D12", accent: "#FDBA74", text: "#FFF7ED", border: "#9A3412" },
  { bg: "#312E81", accent: "#A5B4FC", text: "#EEF2FF", border: "#3730A3" },
  { bg: "#4C1D95", accent: "#C4B5FD", text: "#F5F3FF", border: "#5B21B6" },
  { bg: "#831843", accent: "#F9A8D4", text: "#FDF2F8", border: "#9D174D" },
  { bg: "#134E4A", accent: "#5EEAD4", text: "#F0FDFA", border: "#115E59" },
  { bg: "#713F12", accent: "#FDE047", text: "#FEFCE8", border: "#854D0E" },
];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function monogramFromName(name, fallback) {
  if (fallback && /^[A-Z0-9]{2,3}$/i.test(fallback.trim())) return fallback.trim().toUpperCase();
  const clean = String(name || "FC").replace(/[^A-Za-z0-9 ]+/g, " ").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1].slice(0, 2)).toUpperCase();
  }
  return clean.slice(0, 3).toUpperCase() || "FC";
}

function renderShieldSVG(label, kit, cls = "") {
  const txt = String(label || "").slice(0, 3).toUpperCase();
  const fz = txt.length <= 2 ? 12.5 : 10.5;
  let accentEl = "";
  if (kit.pattern === "split") {
    accentEl = `<rect x="18" y="2" width="16" height="36" fill="${kit.accent}"/>`;
  } else if (kit.pattern === "sash") {
    accentEl = `<path d="M4 30 L30 4 L34 8 L8 34 Z" fill="${kit.accent}" opacity="0.85"/>`;
  } else if (kit.pattern === "stripe") {
    accentEl = `<rect x="15" y="2" width="6" height="8" fill="${kit.accent}"/>`;
  } else {
    accentEl = `<rect x="2" y="2" width="32" height="7" fill="${kit.accent}"/>`;
  }
  const clipId = "sh-" + hashStr(txt + kit.bg + kit.accent).toString(36);
  return `<span class="crest shield ${cls}" aria-hidden="true"><svg viewBox="0 0 36 40" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><defs><clipPath id="${clipId}"><path d="M3 4 L18 2 L33 4 L33 21 C33 30 25 36 18 38 C11 36 3 30 3 21 Z"/></clipPath></defs><g clip-path="url(#${clipId})"><rect x="0" y="0" width="36" height="40" fill="${kit.bg}"/>${accentEl}</g><path d="M3 4 L18 2 L33 4 L33 21 C33 30 25 36 18 38 C11 36 3 30 3 21 Z" fill="none" stroke="${kit.border}" stroke-width="1.6"/><text x="18" y="25.5" text-anchor="middle" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-weight="800" font-size="${fz}" letter-spacing="0.03em" fill="${kit.text}">${txt}</text></svg></span>`;
}

export function clubShield(code, cls = "") {
  const c = String(code || "").toUpperCase();
  const kit = CLUB_KITS[c] || OPP_PALETTE[hashStr(c) % OPP_PALETTE.length];
  return renderShieldSVG(c, kit, cls);
}

export function opponentShield(name, initials, cls = "") {
  const label = monogramFromName(name, initials);
  if (CLUB_KITS[label]) return renderShieldSVG(label, CLUB_KITS[label], cls);
  const kit = OPP_PALETTE[hashStr(String(name || label)) % OPP_PALETTE.length];
  return renderShieldSVG(label, { ...kit, pattern: "band" }, cls);
}
