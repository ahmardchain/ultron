// Ultron match-band + forecast-fork chart (SVG), modelled on the TAIL.TRADE prototype layout.
import MD from "./market-data.json";
import INPLAY from "./inplay.json";

const TEAMS = Object.fromEntries(MD.teams.map((t) => [t.code, t]));
const RES = { W: "#16A34A", D: "#F59E0B", L: "#E11D48" };
const TINT = { W: "rgba(22,163,74,.10)", D: "rgba(245,158,11,.09)", L: "rgba(225,29,72,.10)" };
const fmt = (n, d = 2) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dmy = (ms) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const asset = (src) => (/^(https?:)?\//.test(src) ? src : "/" + src);
export function resetTimelineCache() { for (const k of Object.keys(TLC)) delete TLC[k]; }
const STEP = 120000;

export const RANGE_LABEL = { w: "1W", m: "1M", a: "3M" };

export function chartBlockHTML(id, h = 400) {
  return '<div class="mbc" id="' + id + '" data-h="' + h + '"><svg class="mbc-svg" width="100%" height="' + h + '"></svg><div class="mbc-tip" hidden></div></div>' +
    '<div class="mbrail" id="' + id + '-rail"></div>';
}

/* one timeline per club + range: candle closes between games, minute prices inside each game */
const TLC = {};
function timeline(code, rk) {
  const key = code + rk;
  if (TLC[key]) return TLC[key];
  const t = TEAMS[code], s = t.series[rk] || t.series.m, n = s.p.length;
  const t0 = s.t0, t1 = Math.max(MD.asOf, s.t0 + (n - 1) * s.step);
  const wins = [];
  (INPLAY[code] || []).forEach((m, i) => {
    if (!m || !t.results[i]) return;
    const a = Math.max(m.ko, t0), b = Math.min(m.end, t1);
    if (b - a < 6e4) return;
    wins.push({ i, r: t.results[i], ko: m.ko, end: m.end, a, b, m });
  });
  wins.sort((x, y) => x.a - y.a);
  const inWin = (ms) => wins.some((w) => ms > w.a && ms < w.b);
  let pts = [[t0, s.p[0], 0]];
  s.p.forEach((p, i) => { const ms = Math.min(s.t0 + (i + 1) * s.step, t1); if (ms > t0 && !inWin(ms)) pts.push([ms, p, 0]); });
  wins.forEach((w) => { const m = w.m; for (let k = 0; k < m.n; k++) { const ms = Math.min(m.t0 + k * STEP, m.end + 180000); if (ms >= w.a && ms <= w.b) pts.push([ms, m.p[k], 1, (ms - m.ko) / 60000]); } });
  pts.sort((x, y) => x[0] - y[0]);
  // every game gets the same width; quiet days between are squeezed
  const nw = wins.length, q = nw ? (1.5 * (t1 - wins[0].a)) / (t1 - t0) : 0, M = nw ? q / (1 + q) / nw : 0, gaps = [];
  let prev = t0;
  wins.forEach((w) => { gaps.push(Math.max(0, w.a - prev)); prev = w.b; });
  gaps.push(Math.max(0, t1 - prev));
  const tot = gaps.reduce((a, b) => a + b, 0) || 1, G1 = 1 - nw * M, bp = [[t0, 0]];
  let x = 0;
  wins.forEach((w, i) => { x += (G1 * gaps[i]) / tot; bp.push([w.a, x]); x += M; bp.push([w.b, x]); });
  bp.push([t1, 1]);
  const map = (v, a, b) => { let i = 1; while (i < bp.length - 1 && v > bp[i][a]) i++; const p = bp[i - 1], c = bp[i]; return c[a] === p[a] ? c[b] : p[b] + ((c[b] - p[b]) * (v - p[a])) / (c[a] - p[a]); };
  return (TLC[key] = { pts, wins, t0, t1, u: (ms) => map(ms, 0, 1), inv: (u) => map(Math.max(0, Math.min(1, u)), 1, 0) });
}

function priceStep(span, px, gap) { const r = (span * gap) / px, m = Math.pow(10, Math.floor(Math.log10(r))), q = r / m; return [1, 2, 5, 10].find((s) => q <= s * 1.0001) * m; }

export function targets(code, live) {
  const n = TEAMS[code].next || {};
  return [["win", "WIN", n.pw || 0, n.win || 0, RES.W], ["draw", "DRAW", n.pd || 0, n.draw || 0, RES.D], ["lose", "LOSE", n.pl || 0, n.lose || 0, RES.L]]
    .map(([k, l, p, mv, c]) => ({ k, l, p, mv, c, price: live * (1 + mv / 100) }));
}

const AX = (x, y, w, l, o) => '<g><rect x="' + x + '" y="' + (y - 9).toFixed(1) + '" width="' + w + '" height="18" rx="4" fill="' + o.bg + '"' + (o.st ? ' stroke="' + o.st + '" stroke-opacity=".7"' : '') + '/><text x="' + (x + w / 2) + '" y="' + (y + 3.8).toFixed(1) + '" text-anchor="middle" fill="' + o.c + '" font-family="Space Mono" font-weight="700" font-size="11">' + l + '</text></g>';

const easeOut = (p) => 1 - Math.pow(1 - p, 3);

/**
 * st: { range, zoom: null | matchIndex, level: 1.., pos: [{entry, short}] }
 * live: live on-chain price; the last point of the line is pinned to it.
 */
export function drawMatchChart(id, code, st, live) {
  const el = document.getElementById(id);
  if (!el) return;
  const rail = document.getElementById(id + "-rail");
  const t = TEAMS[code];
  const W = el.clientWidth;
  if (!W) return;
  const H = W < 560 ? Math.min(+el.dataset.h, 220) : +el.dataset.h;
  const svg = el.querySelector("svg");
  svg.setAttribute("height", H);
  const L = timeline(code, st.range);
  const k = live / (L.pts[L.pts.length - 1][1] || live);
  const pts = L.pts.map((p) => [p[0], p[1] * k, p[2], p[3]]);
  pts[pts.length - 1][1] = live;
  const ph = W < 560;
  const axisW = ph ? 50 : 64, plotW = W - axisW;
  const zw = st.zoom != null ? L.wins.find((w) => w.i === st.zoom) : null;
  const z = zw ? 1 : 0;
  const FZ = zw ? 0 : Math.round(Math.max(plotW * (ph ? 0.27 : 0.17), ph ? 84 : 150));
  const RE = plotW;
  const r1 = plotW - FZ;
  const lvl = st.level || 1;
  const h = 1 / lvl;
  const X0 = (ms) => r1 - ((1 - L.u(ms)) / h) * r1;
  let X = X0;
  if (zw) {
    const pd = (zw.end - zw.ko) * 0.06, za = zw.ko - pd, zb = zw.end + pd;
    X = (ms) => ((ms - za) / (zb - za)) * (plotW - 8) + 4;
  }
  // visible index range
  let i0 = 0, i1 = pts.length - 1;
  while (i0 < i1 && X(pts[i0 + 1][0]) < -2) i0++;
  while (i1 > i0 && X(pts[i1 - 1][0]) > plotW + 2) i1--;
  let lo = Infinity, hi = -Infinity;
  for (let i = i0; i <= i1; i++) { lo = Math.min(lo, pts[i][1]); hi = Math.max(hi, pts[i][1]); }
  const tg = zw ? [] : targets(code, live);
  tg.forEach((g) => { lo = Math.min(lo, g.price); hi = Math.max(hi, g.price); });
  const pad = (hi - lo) * 0.08 || hi * 0.01;
  lo -= pad; hi += pad * 1.3;
  const base = H - (zw ? 30 : 44), top = 12;
  const Y = (v) => top + (1 - (v - lo) / (hi - lo)) * (base - top - 6);
  const PX = pts.map((p) => X(p[0]));
  const last = pts[pts.length - 1];
  const lx = PX[pts.length - 1], ly = Y(last[1]);
  const chg = last[1] / pts[i0][1] - 1;
  let col = chg >= 0 ? RES.W : RES.L;
  if (zw) col = zw.r.pct >= 0 ? RES.W : RES.L;

  // line path: step lines between games, straight minute-by-minute inside games
  let d = "";
  for (let i = i0; i <= i1; i++) {
    const px = PX[i].toFixed(1), py = Y(pts[i][1]).toFixed(1);
    if (i === i0) d += "M" + px + " " + py;
    else if (pts[i][2] && pts[i - 1][2]) d += " L" + px + " " + py;
    else d += " H" + px + " V" + py;
  }
  const area = d + " L" + PX[i1].toFixed(1) + " " + base + " L" + PX[i0].toFixed(1) + " " + base + " Z";

  // match bands
  let bands = "", bscore = "", ends = "";
  const vis = [];
  L.wins.forEach((w) => {
    const xa = X(w.a), xb = X(w.b);
    if (xb < -30 || xa > plotW + 30) return;
    vis.push(w);
    const c = RES[w.r.res];
    const ca = Math.max(-40, xa), cb = Math.min(plotW + 40, xb);
    bands += '<rect x="' + ca.toFixed(1) + '" y="4" width="' + Math.max(1, cb - ca).toFixed(1) + '" height="' + (base - 4) + '" fill="' + TINT[w.r.res] + '"/>';
    [xa, xb].forEach((x) => { if (x > -2 && x < plotW + 2) bands += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="4" y2="' + base + '" stroke="#6E7480" stroke-opacity=".5" stroke-dasharray="2 3"/>'; });
    const va = Math.max(xa, 0), vb = Math.min(xb, plotW);
    const score = String(w.r.score).replace("–", "-");
    if (zw) {
      bands += '<text x="' + ((va + vb) / 2).toFixed(1) + '" y="22" text-anchor="middle" fill="#98A0AB" font-family="Space Grotesk" font-size="12">' + esc((w.r.home === false ? "at " : "vs ") + w.r.opp) + ' · <tspan fill="' + c + '" font-family="Space Mono" font-weight="700">' + esc(score) + '</tspan> · ' + dmy(w.ko) + '</text>';
    } else if (vb - va > 30) {
      bscore += '<text x="' + ((va + vb) / 2).toFixed(1) + '" y="' + (base - 8) + '" text-anchor="middle" fill="' + c + '" fill-opacity=".95" font-family="Space Mono" font-weight="700" font-size="11">' + esc(score) + '</text>';
      bscore += '<text x="' + ((va + vb) / 2).toFixed(1) + '" y="' + (base + 18) + '" text-anchor="middle" fill="#7E8590" font-family="Space Grotesk" font-size="11">' + dmy(w.ko) + '</text>';
    }
    const pe = pts.filter((p) => p[0] <= w.b).pop();
    if (pe && xb <= plotW + 6 && xb >= -6 && !zw) ends += '<circle cx="' + xb.toFixed(1) + '" cy="' + Y(pe[1]).toFixed(1) + '" r="4" fill="' + c + '" stroke="#0E1012" stroke-width="2.5"/>';
  });

  // zoomed match: minute axis
  let mins = "";
  if (zw) {
    [0, 15, 45, 75, 90].forEach((mn) => {
      const x = X(zw.ko + (mn / 90) * (zw.end - zw.ko));
      mins += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + base + '" y2="' + (base + 5) + '" stroke="#6E7480" stroke-opacity=".6"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (base + 19) + '" text-anchor="middle" fill="#98A0AB" font-family="Space Mono" font-size="11">' + mn + "'</text>";
    });
  }

  // forecast fork
  const flow = 'animation-delay:-' + Math.round(performance.now() % 900) + 'ms';
  let next = "", flabels = "";
  const nx = t.next || {};
  if (!zw && lx < plotW + 4) {
    const z0 = lx, z1 = RE - 3, mid = z0 + (z1 - z0) * 0.3;
    next += '<rect x="' + z0.toFixed(1) + '" y="2" width="' + Math.max(0, RE - z0).toFixed(1) + '" height="' + (base - 2) + '" fill="#fff" fill-opacity=".022"/>';
    next += '<line x1="' + z0.toFixed(1) + '" x2="' + z0.toFixed(1) + '" y1="2" y2="' + base + '" stroke="#6E7480" stroke-opacity=".35" stroke-dasharray="2 3"/>';
    next += '<line x1="' + RE + '" x2="' + RE + '" y1="2" y2="' + base + '" stroke="#6E7480" stroke-opacity=".25" stroke-dasharray="2 3"/>';
    const lab = RE - z0 > 130 ? "Next · " + (nx.home === false ? "at " : "vs ") + esc(nx.opp || "") : "Next";
    next += '<text x="' + (z0 + 8).toFixed(1) + '" y="18" fill="#98A0AB" font-family="Space Grotesk" font-size="11">' + lab + '</text>';
    if (nx.ko && RE - z0 > 130) bscore += '<text x="' + ((z0 + RE) / 2).toFixed(1) + '" y="' + (base + 18) + '" text-anchor="middle" fill="#7E8590" font-family="Space Grotesk" font-size="11">' + dmy(nx.ko) + '</text>';
    next += '<path class="flow" style="' + flow + '" d="M' + lx.toFixed(1) + ' ' + ly.toFixed(1) + ' H' + mid.toFixed(1) + '" stroke="' + col + '" stroke-opacity=".7" stroke-width="1.6" stroke-dasharray="4 4" fill="none"/>';
    tg.forEach((g) => {
      const y = Y(g.price), op = 0.3 + 0.7 * g.p;
      g.y = y;
      next += '<path class="flow" style="' + flow + '" d="M' + mid.toFixed(1) + ' ' + ly.toFixed(1) + ' V' + y.toFixed(1) + ' H' + z1.toFixed(1) + '" fill="none" stroke="' + g.c + '" stroke-opacity="' + op.toFixed(2) + '" stroke-width="1.6" stroke-dasharray="4 4"/>';
      next += '<circle cx="' + z1.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.5" fill="' + g.c + '" fill-opacity="' + op.toFixed(2) + '"/>';
    });
    const shown = tg.slice().sort((p, q) => p.y - q.y), hh = 18, ys = [];
    shown.forEach((g, i) => { ys[i] = i ? Math.max(g.y, ys[i - 1] + hh + 2) : g.y < hh + 22 ? g.y + hh + 9 : g.y; });
    for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i === ys.length - 1 ? base - 2 : ys[i + 1] - hh - 2);
    shown.forEach((g, i) => {
      flabels += '<text x="' + (z1 - 9).toFixed(1) + '" y="' + (ys[i] - 7).toFixed(1) + '" text-anchor="end" fill="' + g.c + '" font-family="Space Mono" font-weight="700" font-size="' + (ph ? 10 : 12) + '" stroke="#0E1012" stroke-width="4" stroke-linejoin="round" paint-order="stroke">' + g.l + (ph ? " " : " ") + Math.round(g.p * 100) + '%</text>';
    });
  }

  // grid + right axis
  let grid = "", ax = "";
  const st_ = priceStep(hi - lo, base - top, ph ? 31 : 38), dp = st_ >= 1 ? 0 : st_ >= 0.1 ? 1 : 2, aw = axisW - 6, axx = plotW + 4;
  const T = [];
  if (!zw) {
    T.push({ y: ly, k: "now" });
    const R = tg.map((g) => ({ y: g.y, g })).sort((a, b) => a.y - b.y), A = R.filter((q) => q.y <= ly), B = R.filter((q) => q.y > ly);
    let kk = ly; for (let i = A.length - 1; i >= 0; i--) { A[i].y = Math.min(A[i].y, kk - 19); kk = A[i].y; }
    kk = ly; B.forEach((q) => { q.y = Math.max(q.y, kk + 19); kk = q.y; });
    T.push(...A, ...B);
  } else { const lv = pts[i1]; T.push({ y: Y(lv[1]), k: "now", v: lv[1] }); }
  for (let v = Math.ceil(lo / st_) * st_; v <= hi; v += st_) {
    const y = Y(v); if (y < 9 || y > base - 3) continue;
    grid += '<line x1="0" x2="' + plotW + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#fff" stroke-opacity=".04"/>';
    grid += '<line x1="' + plotW + '" x2="' + (plotW + 3) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#fff" stroke-opacity=".10"/>';
    if (!T.some((q) => Math.abs(q.y - y) < 15)) ax += '<text x="' + (axx + aw / 2) + '" y="' + (y + 3.8).toFixed(1) + '" text-anchor="middle" fill="#868C96" font-family="Space Mono" font-size="11">' + fmt(v, dp) + '</text>';
  }
  grid += '<line x1="' + plotW + '" x2="' + plotW + '" y1="2" y2="' + base + '" stroke="#fff" stroke-opacity=".05"/>';
  T.forEach((q) => {
    if (q.k) ax += AX(axx, q.y, aw, fmt(q.v ?? last[1]), { bg: col, c: "#0B0D0F" });
    else ax += AX(axx, q.y, aw, fmt(q.g.price), { bg: "#14181E", c: q.g.c, st: q.g.c });
  });

  // open positions: entry lines
  let posL = "";
  (st.pos || []).forEach((p) => {
    if (p.entry < lo || p.entry > hi) return;
    const y = Y(p.entry).toFixed(1), c = p.short ? RES.L : RES.W;
    posL += '<line x1="0" x2="' + plotW + '" y1="' + y + '" y2="' + y + '" stroke="' + c + '" stroke-opacity=".55" stroke-dasharray="4 4"/>' +
      '<text x="6" y="' + (y - 5) + '" fill="' + c + '" font-family="Space Mono" font-size="10">Your ' + (p.short ? "short" : "long") + " · entry " + fmt(p.entry) + "</text>";
  });

  const gid = id + "-g";
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);
  svg.innerHTML =
    '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + col + '" stop-opacity=".20"/><stop offset="1" stop-color="' + col + '" stop-opacity="0"/></linearGradient>' +
    '<clipPath id="' + id + '-c"><rect x="0" y="0" width="' + plotW + '" height="' + H + '"/></clipPath></defs>' +
    grid + '<g clip-path="url(#' + id + '-c)">' + bands +
    '<path d="' + area + '" fill="url(#' + gid + ')"/>' +
    '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="1.8" stroke-linejoin="round"/>' +
    ends + posL + "</g>" + next + flabels + bscore + mins + ax +
    (!zw ? '<g class="pulse"><circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="9" fill="' + col + '" fill-opacity=".18"/></g><circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="4" fill="' + col + '" stroke="#0E1012" stroke-width="2"/>' : '<circle cx="' + lx.toFixed(1) + '" cy="' + ly.toFixed(1) + '" r="0" fill="none"/>') +
    '<g class="xh" style="display:none"><line class="xh-l" y1="4" y2="' + base + '" stroke="#98A0AB" stroke-opacity=".6" stroke-dasharray="3 3"/><circle class="xh-d" r="4" fill="' + col + '" stroke="#0E1012" stroke-width="2"/></g>';

  el._geo = { wins: L.wins, pts, PX, Y, i0, i1, plotW, base, zw, X };

  // rail
  if (rail) {
    if (zw) {
      rail.innerHTML = '<div class="railzoom"><span class="muted">' + esc(t.name) + " " + esc(String(zw.r.score).replace("–", "-")) + " " + esc(zw.r.opp) + ' · minute by minute</span><button class="btn sm" data-unzoom="' + id + '">← Back to full view</button></div>';
    } else {
      const cs = ph ? 30 : 36;
      const mids0 = vis.map((w) => (Math.max(0, X(w.a)) + Math.min(plotW, X(w.b))) / 2).sort((a, b) => a - b);
      const gap = mids0.length > 1 ? Math.min(...mids0.slice(1).map((x, i) => x - mids0[i])) : 1e9;
      const names = gap >= 76;
      let html = "", lastX = 1e9;
      const mids = (w) => (Math.max(0, X(w.a)) + Math.min(plotW, X(w.b))) / 2;
      vis.slice().sort((a, b) => b.a - a.a).forEach((w) => {
        const x = Math.max(cs / 2, Math.min(plotW - cs / 2, mids(w)));
        if (lastX - x < cs + 10) return;
        lastX = x;
        const r = w.r;
        const inner = r.oc ? '<img src="' + esc(asset(r.oc)) + '" alt="" onerror="this.replaceWith(document.createTextNode(\'' + esc(r.oi || "") + '\'))"/>' : esc(r.oi || "");
        html += '<button class="game" style="left:' + x.toFixed(1) + 'px" data-zoomgame="' + w.i + '" data-chart="' + id + '" title="' + esc(r.opp + " " + r.score) + ' · click to zoom"><span class="cr" style="width:' + cs + "px;height:" + cs + "px;box-shadow:0 0 0 2px " + RES[r.res] + '">' + inner + '</span>' + (names ? '<span class="nm">' + esc(r.opp.length > 12 ? r.opp.slice(0, 11) + "…" : r.opp) + "</span>" : "") + "</button>";
      });
      const nxc = (lx + RE) / 2;
      if (!ph || RE - lx > 60) html += '<span class="game next" style="left:' + Math.min(plotW - cs / 2, nxc).toFixed(1) + 'px"><span class="cr" style="width:' + cs + "px;height:" + cs + 'px;box-shadow:0 0 0 2px #4A515C">' + (nx.oppCrest ? '<img src="' + esc(asset(nx.oppCrest)) + '" alt="" onerror="this.replaceWith(document.createTextNode(\'' + esc(nx.oi || "") + '\'))"/>' : "") + '</span>' + (names ? '<span class="nm">next</span>' : "") + "</span>";
      rail.innerHTML = html;
    }
  }
}

// hover crosshair + tooltip
document.addEventListener("mousemove", (ev) => {
  const el = ev.target.closest && ev.target.closest(".mbc");
  if (!el || !el._geo) return;
  const g = el._geo, rc = el.getBoundingClientRect();
  const mx = ev.clientX - rc.left, my = ev.clientY - rc.top;
  const xh = el.querySelector(".xh"), tip = el.querySelector(".mbc-tip");
  if (mx > g.plotW || my > g.base) { if (xh) xh.style.display = "none"; if (tip) tip.hidden = true; return; }
  let bi = g.i0, bd = Infinity;
  for (let i = g.i0; i <= g.i1; i++) { const dd = Math.abs(g.PX[i] - mx); if (dd < bd) { bd = dd; bi = i; } }
  const p = g.pts[bi], x = g.PX[bi], y = g.Y(p[1]);
  xh.style.display = "";
  const l = xh.querySelector(".xh-l"); l.setAttribute("x1", x); l.setAttribute("x2", x);
  const c = xh.querySelector(".xh-d"); c.setAttribute("cx", x); c.setAttribute("cy", y);
  let label;
  if (g.zw) { const mn = Math.max(0, Math.round((p[0] - g.zw.ko) / 60000)); label = Math.min(mn, 120) + "' · vs " + g.zw.r.opp; }
  else {
    const w = (el._geo.wins || []).find((q) => p[0] >= q.ko && p[0] <= q.end + 180000);
    if (w) { tip.dataset.m = w.r.opp; }
    label = (w ? "vs " + w.r.opp + " " + String(w.r.score).replace("–", "-") + " · " : "") + new Date(p[0]).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }
  tip.hidden = false;
  tip.innerHTML = '<span class="muted">' + esc(label) + '</span> <b class="mono">' + fmt(p[1]) + "</b>";
  tip.style.left = Math.max(4, Math.min(g.plotW - tip.offsetWidth - 4, x - tip.offsetWidth / 2)) + "px";
  tip.style.top = Math.max(2, y - 38) + "px";
});
document.addEventListener("mouseleave", (ev) => {
  const el = ev.target.closest && ev.target.closest(".mbc");
  if (!el) return;
  const xh = el.querySelector(".xh"); if (xh) xh.style.display = "none";
  const tip = el.querySelector(".mbc-tip"); if (tip) tip.hidden = true;
}, true);
