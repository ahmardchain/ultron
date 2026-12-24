// Shared ESPN -> Ultron fixture normaliser. Used by the Vercel function web/api/fixtures.js
// and by scripts/oracle-sync.mjs. Plain ESM, no dependencies (Node 18+ fetch).

export const CLUBS = [
  { code: "ARS", name: "Arsenal", id: "359", league: "eng.1", cups: ["eng.fa", "eng.league_cup"] },
  { code: "LIV", name: "Liverpool", id: "364", league: "eng.1", cups: ["eng.fa", "eng.league_cup"] },
  { code: "MCI", name: "Manchester City", id: "382", league: "eng.1", cups: ["eng.fa", "eng.league_cup"] },
  { code: "CHE", name: "Chelsea", id: "363", league: "eng.1", cups: ["eng.fa", "eng.league_cup"] },
  { code: "RMA", name: "Real Madrid", id: "86", league: "esp.1", cups: ["esp.copa_del_rey"] },
  { code: "BAR", name: "Barcelona", id: "83", league: "esp.1", cups: ["esp.copa_del_rey"] },
  { code: "BAY", name: "Bayern Munich", id: "132", league: "ger.1", cups: ["ger.dfb_pokal"] },
  { code: "PSG", name: "Paris Saint-Germain", id: "160", league: "fra.1", cups: ["fra.coupe_de_france"] },
];

const COMP = {
  "eng.1": "Premier League", "esp.1": "La Liga", "ger.1": "Bundesliga", "fra.1": "Ligue 1",
  "uefa.champions": "Champions League", "eng.fa": "FA Cup", "eng.league_cup": "Carabao Cup",
  "esp.copa_del_rey": "Copa del Rey", "ger.dfb_pokal": "DFB-Pokal", "fra.coupe_de_france": "Coupe de France",
  "uefa.europa": "Europa League",
};

// Short display names + local crest files shipped in web/public/c (downloaded from ESPN).
const TEAMS = {
  "359": ["Arsenal", "arsenal"], "364": ["Liverpool", "liverpool"], "382": ["Man City", "manchester-city"],
  "363": ["Chelsea", "chelsea"], "86": ["Real Madrid", "real-madrid"], "83": ["Barcelona", "barcelona"],
  "132": ["Bayern", "bayern-munchen"], "160": ["PSG", "paris-saint-germain"],
  "360": ["Man United", "manchester-united"], "349": ["Bournemouth", "bournemouth"], "367": ["Tottenham", "tottenham"],
  "337": ["Brentford", "brentford"], "361": ["Newcastle", "newcastle"], "124": ["Dortmund", "borussia-dortmund"],
  "306": ["Hull City", "hull-city"], "494": ["Slavia Prague", "slavia-prague"], "357": ["Leeds", "leeds"],
  "368": ["Everton", "everton"], "393": ["Nott'm Forest", "nottingham-forest"], "366": ["Sunderland", "sunderland"],
  "384": ["Crystal Palace", "crystal-palace"], "370": ["Fulham", "fulham"], "373": ["Ipswich", "ipswich"],
  "388": ["Coventry", "coventry"], "362": ["Aston Villa", "aston-villa"], "387": ["Bradford City", "bradford-city"],
  "114": ["Napoli", "napoli"], "11420": ["RB Leipzig", "rb-leipzig"], "437": ["Porto", "porto"],
  "570": ["Club Brugge", "club-brugge"], "436": ["Fenerbahçe", "fenerbahce"], "90": ["Deportivo", "deportivo-la-coruna"],
  "97": ["Osasuna", "osasuna"], "93": ["Athletic", "athletic-club"], "89": ["Real Sociedad", "real-sociedad"],
  "96": ["Alavés", "alaves"], "148": ["PSV", "psv"], "85": ["Celta Vigo", "celta-vigo"], "94": ["Valencia", "valencia"],
  "887": ["AEK Athens", "aek-athens"], "22439": ["Real Ávila", null], "2922": ["Getafe", "getafe"],
  "1538": ["Levante", "levante"], "99": ["Málaga", "malaga"], "4411": ["LASK Linz", "lask-linz"],
  "21290": ["CE Europa", null], "1068": ["Atlético", "atletico-madrid"], "102": ["Villarreal", "villarreal"],
  "21922": ["Sabah FK", "sabah"], "91": ["Real Zaragoza", "real-zaragoza"], "88": ["Espanyol", "espanyol"],
  "3788": ["Sporting Gijón", "sporting-gijon"], "3751": ["Elche", "elche"], "2250": ["Sporting CP", "sporting-cp"],
  "137": ["Werder Bremen", "werder-bremen"], "7911": ["Hoffenheim", "1899-hoffenheim"], "3307": ["SC Paderborn 07", "sc-paderborn-07"],
  "129": ["Hertha Berlin", "hertha-berlin"], "127": ["Hamburg", "hamburger-sv"], "166": ["Lille", "lille"],
  "122": ["1. FC Köln", "1-fc-koln"], "2950": ["FSV Mainz 05", "fsv-mainz-05"], "268": ["Gladbach", "borussia-monchengladbach"],
  "131": ["Leverkusen", "bayer-leverkusen"], "125": ["Eintracht Frankfurt", "eintracht-frankfurt"],
  "6851": ["Paris FC", "paris-fc"], "179": ["Toulouse", "toulouse"], "273": ["Lorient", "lorient"],
  "104": ["Roma", "as-roma"], "2502": ["Nice", "nice"], "170": ["Troyes", "estac-troyes"],
  "3236": ["Le Havre", "le-havre"], "167": ["Lyon", "lyon"], "134087": ["Milizac", null],
  "175": ["Lens", "lens"], "7868": ["Angers", "angers"], "2572": ["Como", "como"], "7718": ["Concarneau", "concarneau"],
};

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";

async function getJSON(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(url + " -> HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

function scoreOf(c) {
  const s = c && c.score;
  if (s == null) return null;
  const v = typeof s === "object" ? (s.displayValue ?? s.value) : s;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function teamInfo(c) {
  const t = c.team || {};
  const known = TEAMS[String(t.id)];
  const name = known ? known[0] : (t.shortDisplayName || t.displayName || "Opponent");
  const crest = known && known[1] ? "c/" + known[1] + ".png" : "";
  const abbr = t.abbreviation || name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
  return { id: String(t.id), name, fullName: t.displayName || name, crest, abbr, logo: (t.logos && t.logos[0] && t.logos[0].href) || null };
}

function normalise(ev, club, comp) {
  const c = ev.competitions && ev.competitions[0];
  if (!c) return null;
  const home = c.competitors.find((x) => x.homeAway === "home");
  const away = c.competitors.find((x) => x.homeAway === "away");
  if (!home || !away) return null;
  const isHome = String(home.team.id) === club.id;
  const me = isHome ? home : away, op = isHome ? away : home;
  if (String(me.team.id) !== club.id) return null;
  const st = (c.status && c.status.type) || {};
  const ko = Date.parse(ev.date);
  const gf = scoreOf(me), ga = scoreOf(op);
  const pens = st.name === "STATUS_FINAL_PEN" || /pens/i.test(st.detail || "");
  let res = null;
  if (st.state === "post" && gf != null && ga != null) {
    res = gf > ga ? "W" : gf < ga ? "L" : "D";
    if (pens && gf === ga && typeof me.winner === "boolean") res = me.winner ? "W" : "L";
  }
  const o = teamInfo(op);
  return {
    id: String(ev.id),
    comp, competition: COMP[comp] || comp,
    kickoffIso: new Date(ko).toISOString(),
    ko,
    state: st.state || "pre",
    status: st.name || "",
    statusDetail: st.shortDetail || st.detail || "",
    clock: st.state === "in" ? (c.status.displayClock || "") : "",
    completed: !!st.completed,
    home: isHome,
    opp: o.name, oppFull: o.fullName, oppId: o.id, oppCrest: o.crest, oppLogo: o.logo, oi: o.abbr,
    gf, ga,
    score: gf != null && ga != null ? gf + "\u2013" + ga : null,
    pens,
    shootout: pens ? [me.score && me.score.shootoutScore, op.score && op.score.shootoutScore] : null,
    res,
    timeValid: ev.timeValid !== false && !/TBD/i.test(st.detail || ""),
  };
}

async function clubMatches(club) {
  const comps = [club.league, "uefa.champions", ...club.cups];
  const urls = [];
  for (const comp of comps) {
    urls.push([comp, ESPN + "/" + comp + "/teams/" + club.id + "/schedule"]);
    urls.push([comp, ESPN + "/" + comp + "/teams/" + club.id + "/schedule?fixture=true"]);
  }
  const settled = await Promise.allSettled(urls.map(([, u]) => getJSON(u)));
  const byId = new Map();
  let okCount = 0;
  settled.forEach((s, i) => {
    if (s.status !== "fulfilled") return;
    okCount++;
    for (const ev of s.value.events || []) {
      const m = normalise(ev, club, urls[i][0]);
      if (m) byId.set(m.id, m);
    }
  });
  if (!okCount) throw new Error("ESPN unreachable for " + club.code);
  return [...byId.values()].sort((a, b) => a.ko - b.ko);
}

/** Live snapshot for all 8 clubs. */
export async function loadFixtures(now = Date.now()) {
  const out = { source: "ESPN public soccer API (site.api.espn.com)", fetchedAt: new Date(now).toISOString(), clubs: {}, errors: {} };
  await Promise.all(CLUBS.map(async (club) => {
    try {
      const all = await clubMatches(club);
      const results = all.filter((m) => m.state === "post" && m.completed && m.res).sort((a, b) => b.ko - a.ko).slice(0, 10);
      const live = all.filter((m) => m.state === "in");
      const upcoming = all.filter((m) => m.state === "pre" && m.ko > now - 3 * 3600e3).slice(0, 6);
      const next = live[0] || upcoming[0] || null;
      out.clubs[club.code] = {
        code: club.code, name: club.name, espnId: club.id,
        results, live, upcoming, next,
      };
    } catch (e) {
      out.errors[club.code] = String(e && e.message || e);
    }
  }));
  return out;
}
