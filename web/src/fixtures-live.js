// Live fixture overlay: pulls /api/fixtures (ESPN via our Vercel function) and rewrites each club's
// past-match bands, next fixture and upcoming list in place. market-data.json / inplay.json are only the
// fallback snapshot used until (or if) the live feed answers.
import MD from "./market-data.json";
import INPLAY from "./inplay.json";

const TEAMS = Object.fromEntries(MD.teams.map((t) => [t.code, t]));

// Snapshot of the fallback curves, keyed by ESPN event id, so live matches reuse the modeled minute curve
// that belongs to them (or a same-result curve for a match the snapshot does not have).
const BASE = {};
for (const t of MD.teams) {
  BASE[t.code] = (t.results || []).map((r, i) => ({ r, m: (INPLAY[t.code] || [])[i] })).filter((x) => x.m);
}

export const LIVE = { ok: false, fetchedAt: null, error: null, source: null };

const r3 = (v) => Math.round(v * 1000) / 1000;

function ruleMove(res, score) {
  const [gf, ga] = String(score || "").split(/[\u2013-]/).map(Number);
  if (!Number.isFinite(gf) || !Number.isFinite(ga)) return res === "W" ? 4 : res === "L" ? -4 : -1;
  if (gf > ga) return 4 + (gf - ga - 1);
  if (gf === ga) return res === "L" || res === "W" ? (res === "W" ? 4 : -4) : -1;
  return -(4 + (ga - gf - 1));
}

function applyClub(code, L) {
  const t = TEAMS[code];
  const base = BASE[code] || [];
  if (!t || !L) return;
  const live = Array.isArray(L.results) ? L.results.filter((m) => m && m.res && m.score) : [];
  if (live.length) {
    const n = Math.min(10, Math.max(live.length, 1));
    const oldResults = t.results, oldCurves = INPLAY[code] || [];
    const recs = [], curves = [], isNew = [];
    live.slice(0, n).forEach((m) => {
      const hit = base.find((b) => b.r.espnId && b.r.espnId === m.id) ||
        base.find((b) => b.r.ko && Math.abs(b.r.ko - m.ko) < 36 * 3600e3 && b.r.opp === m.opp);
      const src = hit || base.find((b) => b.r.res === m.res) || base[0];
      const cur = JSON.parse(JSON.stringify(src.m));
      const dur = cur.end - cur.ko;
      const shift = m.ko - cur.ko;
      cur.t0 += shift; cur.ko = m.ko; cur.end = m.ko + dur;
      recs.push({
        t: cur.end, res: m.res, score: m.score, opp: m.opp, oc: m.oppCrest || "", oi: m.oi || "",
        home: m.home, ko: m.ko, comp: m.competition, espnId: m.id, pens: !!m.pens,
        pct: hit ? hit.r.pct : ruleMove(m.res, m.score), pb: hit ? hit.r.pb : null,
      });
      curves.push(cur); isNew.push(!hit);
    });
    // modeled curve levels for matches missing from the snapshot: bridge the neighbouring curves
    recs.forEach((rec, i) => {
      if (!isNew[i]) return;
      let newer = -1, older = -1;
      for (let k = i - 1; k >= 0; k--) if (!isNew[k]) { newer = k; break; }
      for (let k = i + 1; k < recs.length; k++) if (!isNew[k]) { older = k; break; }
      const before = older >= 0 ? curves[older].p[curves[older].p.length - 1] : (newer >= 0 ? curves[newer].p[0] : t.price);
      const after = newer >= 0 ? curves[newer].p[0] : t.price;
      const cur = curves[i], p0 = cur.p[0], p1 = cur.p[cur.p.length - 1], span = p1 - p0, want = after - before;
      if (Math.abs(span) > 1e-9 && Math.sign(span) === Math.sign(want) && Math.abs(want) > 1e-9) {
        const k = want / span;
        cur.p = cur.p.map((v) => r3(before + (v - p0) * k));
      } else {
        const nn = cur.p.length - 1 || 1;
        cur.p = cur.p.map((v, idx) => r3(v - (p0 + (span * idx) / nn) + (before + (want * idx) / nn)));
      }
      rec.pb = r3(before);
    });
    if (recs.length === oldResults.length || recs.length >= 6) {
      t.results = recs;
      INPLAY[code] = curves;
    }
    // replay metadata follows the latest real match
    const rp = MD.replay && MD.replay[code];
    const last = recs[0];
    if (rp && last) {
      const sh = last.ko - rp.ko;
      if (sh) { rp.ko += sh; rp.end += sh; rp.pts = rp.pts.map((p) => [p[0] + sh, p[1]]); }
      rp.opp = last.opp; rp.score = String(last.score).replace("\u2013", "-"); rp.home = last.home;
      rp.res = { W: "Win", D: "Draw", L: "Loss" }[last.res];
    }
  }
  const nx = L.next;
  if (nx && nx.ko) {
    t.next = { ...(t.next || {}), opp: nx.opp, oppCrest: nx.oppCrest || "", oi: nx.oi, ko: nx.ko, kickoffIso: nx.kickoffIso,
      home: nx.home, comp: nx.competition, espnId: nx.id, timeValid: nx.timeValid !== false,
      live: nx.state === "in", clock: nx.clock || "", liveScore: nx.state === "in" ? nx.score : null };
  }
  if (Array.isArray(L.upcoming)) MD.fixtures[code] = L.upcoming.map((u) => ({ opp: u.opp, oc: u.oppCrest || "", oi: u.oi, ko: u.ko, kickoffIso: u.kickoffIso, home: u.home, comp: u.competition }));
}

export async function refreshFixtures() {
  try {
    const res = await fetch("/api/fixtures", { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    let applied = 0;
    for (const code of Object.keys(TEAMS)) {
      if (data.clubs && data.clubs[code]) { applyClub(code, data.clubs[code]); applied++; }
    }
    if (!applied) throw new Error("no clubs in feed");
    LIVE.ok = true; LIVE.fetchedAt = data.fetchedAt || new Date().toISOString(); LIVE.error = null; LIVE.source = data.source;
    return true;
  } catch (e) {
    LIVE.error = String((e && e.message) || e);
    return false;
  }
}
