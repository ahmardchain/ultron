// Real football club crests, served from web/public/c/.
// Restored from the crest set removed in d7237f3 (Dec 24, 2026). Opponents without a stored crest
// (Milizac, CE Europa) fall back to their initials.

const CLUB_CRESTS = {
  ARS: "c/arsenal.png",
  LIV: "c/liverpool.png",
  MCI: "c/manchester-city.png",
  CHE: "c/chelsea.png",
  RMA: "c/real-madrid.png",
  BAR: "c/barcelona.png",
  BAY: "c/bayern-munchen.png",
  PSG: "c/paris-saint-germain.png",
};

const OPP_CRESTS = {
  "1. FC Köln": "c/1-fc-koln.png",
  "Alavés": "c/alaves.png",
  "Angers": "c/angers.png",
  "Arsenal": "c/arsenal.png",
  "Aston Villa": "c/aston-villa.png",
  "Athletic": "c/athletic-club.png",
  "Atlético": "c/atletico-madrid.png",
  "Barcelona": "c/barcelona.png",
  "Bayern": "c/bayern-munchen.png",
  "Bournemouth": "c/bournemouth.png",
  "Bradford City": "c/bradford-city.png",
  "Brentford": "c/brentford.png",
  "Celta Vigo": "c/celta-vigo.png",
  "Chelsea": "c/chelsea.png",
  "Club Brugge": "c/club-brugge.png",
  "Como": "c/como.png",
  "Concarneau": "c/concarneau.png",
  "Coventry": "c/coventry.png",
  "Crystal Palace": "c/crystal-palace.png",
  "Deportivo": "c/deportivo-la-coruna.png",
  "Dortmund": "c/borussia-dortmund.png",
  "Eintracht Frankfurt": "c/eintracht-frankfurt.png",
  "Elche": "c/elche.png",
  "Espanyol": "c/espanyol.png",
  "Everton": "c/everton.png",
  "FSV Mainz 05": "c/fsv-mainz-05.png",
  "Fulham": "c/fulham.png",
  "Getafe": "c/getafe.png",
  "Gladbach": "c/borussia-monchengladbach.png",
  "Hamburg": "c/hamburger-sv.png",
  "Hertha Berlin": "c/hertha-berlin.png",
  "Hoffenheim": "c/1899-hoffenheim.png",
  "Hull City": "c/hull-city.png",
  "Ipswich": "c/ipswich.png",
  "LASK Linz": "c/lask-linz.png",
  "Le Havre": "c/le-havre.png",
  "Leeds": "c/leeds.png",
  "Lens": "c/lens.png",
  "Levante": "c/levante.png",
  "Leverkusen": "c/bayer-leverkusen.png",
  "Lille": "c/lille.png",
  "Liverpool": "c/liverpool.png",
  "Lorient": "c/lorient.png",
  "Man City": "c/manchester-city.png",
  "Man United": "c/manchester-united.png",
  "Málaga": "c/malaga.png",
  "Napoli": "c/napoli.png",
  "Newcastle": "c/newcastle.png",
  "Nice": "c/nice.png",
  "Nott'm Forest": "c/nottingham-forest.png",
  "Osasuna": "c/osasuna.png",
  "PSG": "c/paris-saint-germain.png",
  "PSV": "c/psv.png",
  "Paris FC": "c/paris-fc.png",
  "Porto": "c/porto.png",
  "Real Madrid": "c/real-madrid.png",
  "Real Sociedad": "c/real-sociedad.png",
  "Real Zaragoza": "c/real-zaragoza.png",
  "Roma": "c/as-roma.png",
  "SC Paderborn 07": "c/sc-paderborn-07.png",
  "Sabah FK": "c/sabah.png",
  "Slavia Prague": "c/slavia-prague.png",
  "Sporting CP": "c/sporting-cp.png",
  "Sporting Gijón": "c/sporting-gijon.png",
  "Sunderland": "c/sunderland.png",
  "Tottenham": "c/tottenham.png",
  "Toulouse": "c/toulouse.png",
  "Troyes": "c/estac-troyes.png",
  "Valencia": "c/valencia.png",
  "Villarreal": "c/villarreal.png",
  "Werder Bremen": "c/werder-bremen.png",
  "Auxerre": "c/auxerre.png",
  "Galatasaray": "c/galatasaray.png",
  "Exeter": "c/exeter.png",
  "Stuttgart": "c/stuttgart.png",
  "Betis": "c/betis.png",
  "Real Ávila": "c/real-avila.png",
  "AEK Athens": "c/aek-athens.png",
  "Fenerbahçe": "c/fenerbahce.png",
  "Manchester City": "c/manchester-city.png",
  "Manchester United": "c/manchester-united.png",
  "Bayern München": "c/bayern-munchen.png",
  "Paris Saint-Germain": "c/paris-saint-germain.png",
  "Borussia Dortmund": "c/borussia-dortmund.png",
  "Nottingham Forest": "c/nottingham-forest.png",
  "Atlético Madrid": "c/atletico-madrid.png",
  "Athletic Club": "c/athletic-club.png",
  "AS Roma": "c/as-roma.png",
  "Borussia Mönchengladbach": "c/borussia-monchengladbach.png",
  "Bayer Leverkusen": "c/bayer-leverkusen.png",
  "Real Betis": "c/betis.png",
  "VfB Stuttgart": "c/stuttgart.png",
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function crestImg(src, cls) {
  return `<img class="crest ${cls}" src="/${esc(src)}" alt="" decoding="async" onerror="this.style.visibility='hidden'"/>`;
}

function initials(name, fallback) {
  if (fallback && /^[A-Z0-9]{2,3}$/i.test(String(fallback).trim())) return String(fallback).trim().toUpperCase();
  const clean = String(name || "FC").replace(/[^A-Za-z0-9 ]+/g, " ").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1].slice(0, 2)).toUpperCase();
  return clean.slice(0, 3).toUpperCase() || "FC";
}

export function clubShield(code, cls = "") {
  const c = String(code || "").toUpperCase();
  const src = CLUB_CRESTS[c];
  if (src) return crestImg(src, cls);
  return `<span class="crest oinit ${cls}" aria-hidden="true">${esc(c.slice(0, 3))}</span>`;
}

export function opponentShield(name, oi, cls = "") {
  const n = String(name || "").trim();
  const src = OPP_CRESTS[n] || CLUB_CRESTS[n.toUpperCase()];
  if (src) return crestImg(src, cls);
  return `<span class="crest oinit ${cls}" aria-hidden="true">${esc(initials(n, oi))}</span>`;
}
