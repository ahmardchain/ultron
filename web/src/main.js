import MD from "./market-data.json";
import * as C from "./chain.js";
import { chartBlockHTML, drawMatchChart, resetTimelineCache } from "./chart.js";
import { refreshFixtures, LIVE } from "./fixtures-live.js";

const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n, d = 2) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const short = (a, n = 6) => (a ? a.slice(0, n) + "…" + a.slice(-4) : "");
const TEAMS = Object.fromEntries(MD.teams.map((t) => [t.code, t]));
const CODES = MD.teams.map((t) => t.code);
const ID2CODE = Object.fromEntries(Object.entries(C.CLUB_ID).map(([k, v]) => [v, k]));

const S = {
  route: parseRoute(),
  clubs: {},
  config: null,
  blendB: null,
  blendReserve: null,
  chainErr: null,
  kp: null,
  balance: 0n,
  positions: [],
  league: "All",
  ticket: { side: "long", type: "market", amount: 10, lev: 5, slip: 100 },
  range: "m",
  hero: "ARS",
  hrange: "m",
  hz: { zoom: null, level: 1 },
  cz: { zoom: null, level: 1 },
  q: "",
  votes: JSON.parse(localStorage.getItem("ultron-votes") || "{}"),
  replay: null,
  busy: false,
};

function parseRoute() {
  const h = location.hash.replace(/^#\/?/, "");
  const [page, arg] = h.split("/");
  return { page: page || "landing", arg };
}
window.addEventListener("hashchange", () => { stopReplay(); const prev = S.route; S.route = parseRoute(); if (prev.page !== S.route.page || prev.arg !== S.route.arg) { S.cz = { zoom: null, level: 1 }; } render(); window.scrollTo(0, 0); });
const go = (h) => { location.hash = h; };

function loadWallet() {
  const s = localStorage.getItem("ultron-demo-secret");
  if (s) { try { S.kp = C.keypairFromSecret(s); } catch {} }
}
async function createDemoWallet() {
  const kp = C.newKeypair();
  toast("Creating demo wallet and funding it from Friendbot…");
  await C.fundWithFriendbot(kp.publicKey());
  localStorage.setItem("ultron-demo-secret", kp.secret());
  S.kp = kp;
  await refreshWallet();
  toast("Demo wallet funded with testnet XLM");
}
async function refreshWallet() {
  if (!S.kp) { S.balance = 0n; S.positions = []; return; }
  try {
    S.balance = await C.xlmBalance(S.kp.publicKey());
    S.positions = await C.loadTraderPositions(S.kp.publicKey());
  } catch (e) { console.warn(e); }
}

async function refreshChain() {
  try {
    const clubs = await C.read("get_clubs");
    S.clubs = {};
    for (const c of clubs) S.clubs[c.ticker] = c;
    S.config = await C.read("get_config");
    try { S.blendB = await C.blendMarketPosition(); } catch { S.blendB = null; }
    try { S.blendReserve = await C.blendXlmReserve(); } catch { S.blendReserve = null; }
    S.chainErr = null;
  } catch (e) { S.chainErr = String(e.message || e); }
}
const livePrice = (code) => S.clubs[code] ? Number(S.clubs[code].price) / 1e7 : TEAMS[code].price;
const isPaused = (code) => !!(S.clubs[code]?.paused || S.config?.paused);

function seriesOf(code, range) {
  const t = TEAMS[code];
  const s = t.series[range] || t.series.w;
  const p = s.p.slice();
  const live = livePrice(code);
  const last = p[p.length - 1];
  const k = last ? live / last : 1;
  return p.map((v) => v * k);
}
function changePct(code, range = "w") {
  const p = seriesOf(code, range);
  return p.length > 1 ? ((p[p.length - 1] - p[0]) / p[0]) * 100 : 0;
}
function spark(vals, w = 160, h = 44) {
  if (!vals.length) return "";
  const mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn || 1;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * w, h - 4 - ((v - mn) / r) * (h - 8)]);
  const up = vals[vals.length - 1] >= vals[0];
  const col = up ? ("#16A34A") : ("#E11D48");
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline fill="none" stroke="${col}" stroke-width="1.8" points="${pts.map((p) => p.map((x) => x.toFixed(1)).join(",")).join(" ")}"/></svg>`;
}
const pctHTML = (p) => `<span class="${p >= 0 ? "up" : "down"}">${p >= 0 ? "+" : ""}${fmt(p)}%</span>`;
const asset = (src) => (/^(https?:)?\//.test(src) ? src : "/" + src);
const crest = (src, cls = "") => src ? `<img class="crest ${cls}" src="${esc(asset(src))}" alt="" onerror="this.style.visibility='hidden'"/>` : "";
// Kickoff times are shown in the visitor's own timezone, with the zone name (e.g. "Sun 27 Dec · 20:00 WAT").
const tzName = (ms) => { try { const z = new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" }).formatToParts(new Date(ms)).find((p) => p.type === "timeZoneName")?.value || ""; let zone = ""; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch {} return zone === "Africa/Lagos" && /^GMT\+1$/.test(z) ? "WAT" : z; } catch { return ""; } };
const koDay = (ms) => { const d = new Date(ms); return `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${d.getDate()} ${d.toLocaleDateString("en-GB", { month: "short" })}`; };
const koTime = (ms) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
const koWhen = (nx) => !nx || !nx.ko ? "" : nx.timeValid === false ? `${koDay(nx.ko)} · time TBD` : `${koDay(nx.ko)} · ${koTime(nx.ko)} ${tzName(nx.ko)}`.trim();
function koCountdown(nx) {
  if (!nx || !nx.ko) return "";
  if (nx.live) return `LIVE${nx.clock ? " " + nx.clock : ""}${nx.liveScore ? " · " + String(nx.liveScore).replace("\u2013", "-") : ""}`;
  let s = Math.round((nx.ko - Date.now()) / 1000);
  if (s <= 0) return s > -3 * 3600 ? "Kicking off" : "";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return "in " + (d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${s % 60}s`);
}
const koHTML = (nx) => nx && nx.ko ? `${esc(koWhen(nx))}<span class="kocd" data-ko-cd="${esc(nx.espnId || "")}">${koCountdown(nx) ? " · " + esc(koCountdown(nx)) : ""}</span>` : "";
const matchDay = (r) => new Date(r.ko || r.t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });


function renderNav() {
  const pg = S.route.page;
  document.body.classList.toggle("is-landing", pg === "landing");
  if (pg === "landing") {
    $("#nav").innerHTML = `
      <a class="brand" href="#/"><span class="mark">U</span>ULTRON</a>
      <div class="lp-links">
        <a class="navlink" href="#lp-clubs">Clubs</a>
        <a class="navlink" href="#lp-how">How it works</a>
        <a class="navlink" href="#lp-verify">On-chain</a>
        <a class="navlink" href="https://github.com/ahmardchain/ultron" target="_blank" rel="noopener">GitHub</a>
      </div>
      <div class="spacer"></div>
      <button class="btn sm primary" data-go="#/markets">Launch app →</button>
    `;
    $("#tabbar").innerHTML = "";
    $("#tabbar").style.display = "none";
    return;
  }
  $("#tabbar").style.display = "";
  const links = [["markets", "Markets"], ["feed", "Feed"], ["portfolio", "Portfolio"], ["you", "You"]];
  const blend = S.chainErr ? "Blend: RPC error" : "Blend Yield Active";
  $("#nav").innerHTML = `
    <a class="brand" href="#/"><span class="mark">U</span>ULTRON</a>
    <div class="links"><span class="nav-lens" aria-hidden="true"></span>${links.map(([k, l]) => `<button class="navlink ${pg === k || (pg === "club" && k === "markets") ? "on" : ""}" data-go="#/${k}">${l}</button>`).join("")}</div>
    <div class="searchwrap"><label class="search glass-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="clubsearch" placeholder="Find a club" autocomplete="off" value="${esc(S.q)}" aria-label="Find a club"/></label><div class="searchres" id="searchres" hidden></div></div>
    <div class="spacer"></div>
    <a class="chip glass-inner blendchip" href="${C.EXPLORER_CONTRACT(C.BLEND_POOL)}" target="_blank" rel="noopener" title="Blend testnet pool ${C.BLEND_POOL}"><span class="dot"></span><span class="lbl">${blend} · ${short(C.BLEND_POOL, 4)}</span></a>
    ${S.kp
      ? `<button class="btn sm walletbtn" data-go="#/you"><span class="mono">${fmt(C.fromStroops(S.balance))} XLM</span></button>`
      : `<button class="btn sm primary" data-demo>Try demo wallet</button>`}
  `;
  $("#tabbar").innerHTML = `<span class="lens" aria-hidden="true"></span>` + links.map(([k, l]) => `<button class="${pg === k || (pg === "club" && k === "markets") ? "on" : ""}" data-go="#/${k}">${l}</button>`).join("");
}

// Sliding glass lenses: remember each lens position before a re-render, then glide from it.
const lensPrev = {};
const LENS_SEL = ".links, .filters.lensbar, .ranges.lensbar, .tabbar";
function lensKey(c) { return c.classList.contains("links") ? "nav" : c.classList.contains("filters") ? "filters" : c.classList.contains("ranges") ? "ranges" : "tabbar"; }
function captureLenses() {
  document.querySelectorAll(LENS_SEL).forEach((c) => {
    const lens = c.querySelector(":scope > .nav-lens, :scope > .lens");
    if (lens && lens.dataset.placed) lensPrev[lensKey(c)] = { x: lens.offsetLeft, y: lens.offsetTop, w: lens.offsetWidth, h: lens.offsetHeight };
  });
}
function placeLenses() {
  document.querySelectorAll(LENS_SEL).forEach((c) => {
    const lens = c.querySelector(":scope > .nav-lens, :scope > .lens");
    const act = c.querySelector(":scope > .on");
    if (!lens) return;
    if (!act || !act.offsetWidth) { lens.style.opacity = "0"; return; }
    const t = { x: act.offsetLeft, y: act.offsetTop, w: act.offsetWidth, h: act.offsetHeight };
    const p = lensPrev[lensKey(c)];
    const set = (g) => { lens.style.width = g.w + "px"; lens.style.height = g.h + "px"; lens.style.transform = `translate(${g.x}px, ${g.y}px)`; };
    lens.style.transition = "none";
    if (p) set(p); else set(t);
    lens.style.opacity = "1";
    void lens.offsetWidth;
    lens.style.transition = "";
    set(t);
    lens.dataset.placed = "1";
    lensPrev[lensKey(c)] = t;
  });
  document.querySelectorAll(".seg").forEach((s, i) => {
    const th = s.querySelector(".thumb");
    if (!th) return;
    const cur = Number(s.style.getPropertyValue("--i") || 0);
    const k = "seg" + i + "-" + S.route.page + "-" + (S.route.arg || "");
    const prev = lensPrev[k];
    if (prev !== undefined && prev !== cur) {
      th.style.transition = "none";
      th.style.transform = `translateX(${prev * 100}%)`;
      void th.offsetWidth;
      th.style.transition = "";
      th.style.transform = "";
    }
    lensPrev[k] = cur;
  });
}
window.addEventListener("resize", () => placeLenses());
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeLenses());

function render() {
  captureLenses();
  renderNav();
  const { page, arg } = S.route;
  if (page === "landing") renderLanding();
  else if (page === "club" && TEAMS[arg]) renderClub(arg);
  else if (page === "portfolio") renderPortfolio();
  else if (page === "feed") renderFeed();
  else if (page === "you") renderYou();
  else renderMarkets();
  placeLenses();
}

function clubCard(code) {
  const t = TEAMS[code];
  const nx = t.next || {};
  const ch = changePct(code, "w");
  return `<div class="clubcard glass" data-go="#/club/${code}">
    <div class="clubhead">${crest(t.crest)}<div><div class="ticker">$${code}</div><div class="muted" style="font-size:12px">${esc(t.name)}</div></div>
      <div style="margin-left:auto">${isPaused(code) ? '<span class="tag D">PAUSED</span>' : ""}</div></div>
    <div class="clubprice">${fmt(livePrice(code))}</div>
    <div style="font-size:13px">${pctHTML(ch)} <span class="muted">this week</span></div>
    ${spark(seriesOf(code, "w"))}
    <div class="muted" style="font-size:12.5px">${nx.home === false ? "at" : "v"} ${esc(nx.opp || "—")}${nx.ko ? " · " + esc(koWhen(nx)) : ""}</div>
    <div class="row-actions"><button class="btn sm long" data-trade="${code}:long">Long</button><button class="btn sm short" data-trade="${code}:short">Short</button></div>
  </div>`;
}

function openPositionsOn(code) {
  return S.positions.filter((p) => p.open && ID2CODE[p.club_id] === code);
}
function posPill(code) {
  const open = openPositionsOn(code);
  if (!open.length) return `<span class="chip glass-inner pospill"><span class="dot"></span>On-chain · Blend yield</span>`;
  const pnl = open.reduce((a, p) => a + pnlEstimate(p).pnl, 0);
  const sh = pnlEstimate(open[0]).shortSide;
  return `<span class="chip glass-inner pospill">Your ${sh ? "short" : "long"} <b class="mono ${pnl >= 0 ? "up" : "down"}">${pnl >= 0 ? "+" : "−"}${fmt(Math.abs(pnl))} XLM</b></span>`;
}
function chartState(code, z, range) {
  return { range, zoom: z.zoom, level: z.level || 1, pos: openPositionsOn(code).map((p) => ({ entry: Number(p.entry_price) / 1e7, short: pnlEstimate(p).shortSide })) };
}
function rangeControls(scope, range, z) {
  const zoomed = z.zoom != null || (z.level || 1) !== 1;
  return `<div class="ranges lensbar hrange" data-scope="${scope}"><span class="lens" aria-hidden="true"></span>${[["w", "1W"], ["m", "1M"], ["a", "3M"]].map(([k, l]) => `<button class="fchip ${range === k ? "on" : ""}" data-hrange="${k}" data-scope="${scope}">${l}</button>`).join("")}</div>
    <div class="zoombtns"><button class="btn sm zb" data-zlvl="out" data-scope="${scope}" aria-label="Zoom out">−</button><button class="btn sm zb" data-zlvl="in" data-scope="${scope}" aria-label="Zoom in">+</button></div>
    ${zoomed ? `<button class="btn sm resetview" data-reset="${scope}">Reset view</button>` : ""}`;
}
function heroHead(code, scope) {
  const t = TEAMS[code];
  const range = scope === "hero" ? S.hrange : S.range;
  const z = scope === "hero" ? S.hz : S.cz;
  const ch = changePct(code, range);
  const rl = { w: "this week", m: "this month", a: "in 3 months" }[range];
  return `<div class="hhead">
    <div class="hleft">
      ${crest(t.crest, "lg")}
      <div class="hid"><div class="ticker">$${code}${isPaused(code) ? ' <span class="tag D">PAUSED</span>' : ""}</div><div class="muted hname">${esc(t.name)}</div></div>
      <div class="hprice mono">${fmt(livePrice(code))}</div>
      <div class="hchg"><div class="mono ${ch >= 0 ? "up" : "down"}">${ch >= 0 ? "▲" : "▼"} ${fmt(Math.abs(livePrice(code) - livePrice(code) / (1 + ch / 100)))} (${ch >= 0 ? "+" : "−"}${fmt(Math.abs(ch))}%)</div><div class="muted" style="font-size:12px">${rl}</div></div>
      ${posPill(code)}
    </div>
    <div class="hright">${rangeControls(scope, range, z)}</div>
  </div>
  ${scope === "hero" ? `<div class="clubswitch" role="group" aria-label="Switch club">${CODES.map((c) => `<button class="csw ${c === code ? "on" : ""}" data-hero="${c}">${crest(TEAMS[c].crest, "xs")}<span>$${c}</span></button>`).join("")}</div>` : ""}`;
}
function voteHTML(code) {
  const t = TEAMS[code], nx = t.next || {};
  const base = { W: Math.round((nx.pw || 0.5) * 100), D: Math.round((nx.pd || 0.25) * 100) };
  base.L = 100 - base.W - base.D;
  const v = S.votes[code];
  const cnt = { ...base };
  if (v) cnt[v] += 1;
  const tot = cnt.W + cnt.D + cnt.L;
  const pct = (k) => Math.round((cnt[k] / tot) * 100);
  const word = { W: "win", D: "draw", L: "lose" };
  const top = ["W", "D", "L"].sort((a, b) => base[b] - base[a])[0];
  const say = v
    ? `You said <b class="r${v}">${word[v]}</b>. <b class="mono">${pct(v)}%</b> of ${esc(t.name)} fans agree`
    : `<b class="mono">${base[top]}%</b> of ${esc(t.name)} fans say ${word[top]}. <b>You?</b>`;
  return `<div class="fanvote"><p>${say}</p><div class="votebtns">${["W", "D", "L"].map((k) => `<button class="btn sm vote r${k} ${v === k ? "on" : ""}" data-vote="${code}:${k}" aria-pressed="${v === k}">${word[k].toUpperCase()}${v ? ` <span class="mono vp">${pct(k)}%</span>` : ""}</button>`).join("")}</div></div>`;
}
function actionStrip(code) {
  const t = TEAMS[code];
  return `<div class="actionstrip">${voteHTML(code)}<div class="lsbtns"><button class="btn long big" data-trade="${code}:long">LONG ${esc(t.name).toUpperCase()}</button><button class="btn short big" data-trade="${code}:short">SHORT</button></div></div>`;
}
function fixtureChip(code) {
  const t = TEAMS[code], nx = t.next || {};
  const paused = isPaused(code);
  const when = koWhen(nx);
  const ch = changePct(code, "m");
  return `<button class="fxcard" data-go="#/club/${code}">
    <span class="fxl">${crest(t.crest, "sm")}<span><b>$${code}</b><small class="muted">${nx.home === false ? "at" : "v"} ${esc(nx.opp || "—")}</small></span></span>
    <span class="fxr">${paused ? '<span class="tag D">PAUSED</span>' : ""}<span class="fxwhen">${esc(when)}</span>${koCountdown(nx) ? `<span class="fxcd">${esc(koCountdown(nx))}</span>` : ""}<span class="mono fxpx">${fmt(livePrice(code))}</span><span class="mono ${ch >= 0 ? "up" : "down"}" style="font-size:12px">${ch >= 0 ? "+" : ""}${fmt(ch)}%</span></span>
  </button>`;
}

function renderLanding() {
  const hero = "ARS";
  const ht = TEAMS[hero];
  const nx = ht.next || {};
  const lp = livePrice(hero);
  const wPx = lp * (1 + (nx.win || 1.98) / 100);
  const dPx = lp * (1 + (nx.draw || -2.33) / 100);
  const lPx = lp * (1 + (nx.lose || -6.45) / 100);
  app.innerHTML = `
  <section class="lp-hero">
    <div class="lp-left">
      <div class="lp-kicker"><span class="dot"></span>Built on Stellar Protocol 30 · Blend v2</div>
      <h1 class="lp-h1">Every football club has a price.<br/>Go long or short.</h1>
      <p class="lp-sub muted">A continuous football club market on Stellar. Back clubs you think will win, short clubs you think will slip, and earn live Blend v2 yield on idle XLM margin between matchdays.</p>
      <div class="lp-ctas">
        <button class="btn primary lp-cta-main" data-go="#/markets">Launch app →</button>
        <a class="btn" href="${C.EXPLORER_CONTRACT(C.CONTRACT)}" target="_blank" rel="noopener">View contract</a>
      </div>
      <div class="lp-metrics">
        <div><b>8</b><span class="muted">Top European clubs</span></div>
        <div><b>30×</b><span class="muted">Max leverage</span></div>
        <div><b>CAP-84</b><span class="muted">W… club addresses</span></div>
        <div><b>Blend v2</b><span class="muted">Idle margin yield</span></div>
      </div>
    </div>
    <div class="lp-preview panel glass" data-go="#/club/${hero}" style="cursor:pointer">
      <div class="lp-prev-top">
        <div class="clubhead">${crest(ht.crest)}<div><div class="ticker">$${hero}</div><div class="muted" style="font-size:12px">${esc(ht.name)} · ${esc(ht.league)}</div></div></div>
        <div style="text-align:right"><div class="mono" style="font-size:26px;font-weight:700;letter-spacing:-.02em">${fmt(lp)}</div><div style="font-size:12px">${pctHTML(changePct(hero, "w"))} <span class="muted">this week</span></div></div>
      </div>
      ${spark(seriesOf(hero, "m"), 460, 128)}
      <div class="lp-fork-row">
        <span class="muted" style="font-size:12px">Next: ${nx.home === false ? "at" : "v"} ${esc(nx.opp || "—")}${nx.ko ? " · " + esc(koWhen(nx)) : ""}</span>
        <div class="lp-outcomes">
          <span class="mono up">WIN ${fmt(wPx)}</span>
          <span class="mono" style="color:#F59E0B">DRAW ${fmt(dPx)}</span>
          <span class="mono down">LOSE ${fmt(lPx)}</span>
        </div>
      </div>
      <div class="row-actions" style="margin-top:14px">
        <button class="btn long" data-trade="${hero}:long">Long $${hero}</button>
        <button class="btn short" data-trade="${hero}:short">Short $${hero}</button>
      </div>
    </div>
  </section>

  <section class="lp-sec" id="lp-clubs">
    <div class="lp-sechead">
      <div><div class="kicker">Live Stellar testnet prices</div><h2>Eight clubs, continuously priced</h2></div>
      <button class="btn sm" data-go="#/markets">Open full chart →</button>
    </div>
    <div class="lp-clubstrip">${CODES.map((c) => {
      const tm = TEAMS[c];
      const ch = changePct(c, "w");
      return `<button class="lp-club" data-go="#/club/${c}">
        <span class="lt-top">${crest(tm.crest, "sm")}<b>$${c}</b>${isPaused(c) ? "<span class=\"tag D\">PAUSED</span>" : ""}</span>
        <span class="muted" style="font-size:12px">${esc(tm.name)}</span>
        <span class="mono" style="font-size:18px;font-weight:700;margin-top:6px">${fmt(livePrice(c))}</span>
        <span class="mono ${ch >= 0 ? "up" : "down"}" style="font-size:12px">${ch >= 0 ? "+" : ""}${fmt(ch)}% this week</span>
      </button>`;
    }).join("")}</div>
  </section>

  <section class="lp-sec" id="lp-how">
    <div class="lp-sechead">
      <div><div class="kicker">Under the hood</div><h2>Why Ultron only works on Stellar</h2></div>
    </div>
    <div class="lsteps">
      <div class="panel glass">
        <div class="kicker">01 · Protocol 30 (CAP-84)</div>
        <h3>One W… address per club</h3>
        <p class="muted">Each club has its own muxed Soroban contract address. Deposits route directly to that club market without extra routing hops.</p>
      </div>
      <div class="panel glass">
        <div class="kicker">02 · Blend v2 live pool</div>
        <h3>Idle margin earns yield</h3>
        <p class="muted">Between matchdays, XLM collateral supplies the live Blend v2 testnet pool (${short(C.BLEND_POOL, 4)}) and unwinds automatically when you close.</p>
      </div>
      <div class="panel glass">
        <div class="kicker">03 · Dual-oracle guard</div>
        <h3>Disagreement pauses the club</h3>
        <p class="muted">The contract requires two separate oracle keys to agree before settlement. A conflicting score auto-pauses that club on-chain (live on $MCI right now); testnet demo keys read ESPN.</p>
      </div>
    </div>
  </section>

  <section class="lp-sec lp-verify panel glass" id="lp-verify">
    <div>
      <div class="kicker">Verified on Stellar Testnet</div>
      <h2 style="margin:6px 0 8px">Every price and trade settles on-chain.</h2>
      <p class="muted" style="margin:0;max-width:560px;line-height:1.5">Contract <a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.CONTRACT)}">${C.CONTRACT}</a> · Blend pool <a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.BLEND_POOL)}">${short(C.BLEND_POOL, 6)}</a></p>
    </div>
    <button class="btn primary lp-cta-main" data-go="#/markets">Launch Ultron →</button>
  </section>`;
}

function renderMarkets() {
  const hero = TEAMS[S.hero] ? S.hero : "ARS";
  const leagues = ["All", ...new Set(MD.teams.map((x) => x.league))];
  const list = CODES.filter((c) => S.league === "All" || TEAMS[c].league === S.league);
  const fx = [...CODES].sort((a, b) => (TEAMS[a].next?.ko || 0) - (TEAMS[b].next?.ko || 0));
  app.innerHTML = `
  <section class="herochart">
    ${heroHead(hero, "hero")}
    ${chartBlockHTML("hero-chart", 400)}
    ${actionStrip(hero)}
  </section>
  <div class="section-title livenext"><h2 class="disp">LIVE AND NEXT.</h2><span class="muted" style="font-size:13px">${LIVE.ok ? "Live fixtures from ESPN" : "ESPN fixture snapshot"} · kickoffs in your time (${esc(tzName(Date.now()))})</span></div>
  <div class="fxstrip">${fx.map(fixtureChip).join("")}</div>
  <div class="section-title"><h2>Markets</h2><div class="filters lensbar"><span class="lens" aria-hidden="true"></span>${leagues.map((l) => `<button class="fchip ${S.league === l ? "on" : ""}" data-league="${esc(l)}">${esc(l)}</button>`).join("")}</div></div>
  <p class="muted" style="margin:4px">Prices are read live from the Ultron contract <a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.CONTRACT)}">${short(C.CONTRACT, 5)}</a> on Stellar testnet. Match results, dates and next kickoffs are ${LIVE.ok ? "live from ESPN" : "from the saved ESPN snapshot"}; the minute-by-minute price curves are modeled and anchored to the live price.${S.chainErr ? " <b class=down>Chain read failed: " + esc(S.chainErr) + "</b>" : ""}</p>
  <section class="clubgrid">${list.map(clubCard).join("")}</section>`;
  drawMatchChart("hero-chart", hero, chartState(hero, S.hz, S.hrange), livePrice(hero));
}

function ticketHTML(code) {
  const t = TEAMS[code];
  const tk = S.ticket;
  const price = livePrice(code);
  const side = tk.side;
  const amt = Number(tk.amount) || 0;
  const move = (pct) => amt * tk.lev * (pct / 100) * (side === "long" ? 1 : -1);
  const nx = t.next || {};
  const club = S.clubs[code];
  const paused = isPaused(code);
  return `<aside class="ticket panel glass" id="ticket">
    <div class="seg ${side}" style="--n:2;--i:${side === "long" ? 0 : 1}"><div class="thumb"></div>
      <button class="${side === "long" ? "on" : ""}" data-side="long">LONG ↑</button>
      <button class="${side === "short" ? "on" : ""}" data-side="short">SHORT ↓</button></div>
    <div class="seg" style="--n:2;--i:${tk.type === "market" ? 0 : 1};margin-top:10px"><div class="thumb"></div>
      <button class="${tk.type === "market" ? "on" : ""}" data-otype="market">Market</button>
      <button class="${tk.type === "limit" ? "on" : ""}" data-otype="limit">Limit</button></div>
    ${tk.type === "limit" ? `<p class="notice">Limit orders aren't on the contract yet. Market orders are live on testnet.</p>` : ""}
    <div class="field"><label><span>Amount</span><span>Cash ${S.kp ? fmt(C.fromStroops(S.balance)) : "—"} XLM</span></label>
      <div class="amount glass-inner"><input id="amt" type="number" min="0" step="1" value="${esc(tk.amount)}" inputmode="decimal"/><span class="mono muted">XLM</span></div>
      <div class="quick">${[10, 25, 50].map((v) => `<button class="btn sm" data-amt="${v}">${v}</button>`).join("")}<button class="btn sm" data-amt="max">Max</button></div></div>
    <div class="field"><label><span>Multiplier</span><span class="mono" id="levlbl">${tk.lev}×</span></label>
      <input type="range" id="lev" min="1" max="30" value="${tk.lev}"/></div>
    <div class="field glass-inner" style="padding:8px 14px">
      <div class="kv"><span>Entry price</span><span class="mono">${fmt(price)}</span></div>
      <div class="kv"><span>Position size</span><span class="mono">${fmt(amt * tk.lev)} XLM</span></div>
      <div class="kv"><span>If they win</span><span class="mono ${move(nx.win || 0) >= 0 ? "up" : "down"}">${move(nx.win || 0) >= 0 ? "+" : ""}${fmt(move(nx.win || 0))} XLM</span></div>
      <div class="kv"><span>If they lose</span><span class="mono ${move(nx.lose || 0) >= 0 ? "up" : "down"}">${move(nx.lose || 0) >= 0 ? "+" : ""}${fmt(move(nx.lose || 0))} XLM</span></div>
      <div class="kv"><span>Max slippage</span><span class="mono">${(tk.slip / 100).toFixed(1)}%</span></div>
    </div>
    <div class="field"><button class="btn block ${side}" id="place" ${paused || tk.type === "limit" ? "disabled" : ""}>${paused ? "Trading is paused" : `${side === "long" ? "Long" : "Short"} ${esc(t.name)} · ${fmt(amt, 0)} XLM`}</button></div>
    <div class="field"><div class="muted" style="font-size:12px;margin-bottom:3px">$${code} deposit address · Protocol 30 muxed</div><div class="waddr">${esc(C.CLUB_W[code])}</div></div>
    ${club ? `<div class="notice">Open interest ${fmt(Number(club.open_interest) / 1e7, 0)} / ${fmt(Number(club.max_oi) / 1e7, 0)} XLM${club.paused ? " · paused by oracle guard" : ""}</div>` : ""}
    <div class="field"><div class="muted" style="font-size:12px;margin-bottom:6px">Guard checks · real calls simulated against the live contract</div>
      <div class="quick" style="flex-wrap:wrap"><button class="btn sm" data-guard="price">Price moved</button><button class="btn sm" data-guard="full">Club is full</button><button class="btn sm" data-guard="paused">Paused</button><button class="btn sm" data-guard="max">Eight clubs</button></div></div>
    ${!S.kp ? `<div class="notice">No wallet yet. Placing an order creates a Friendbot-funded demo wallet for you.</div>` : ""}
  </aside>`;
}

function renderClub(code) {
  const t = TEAMS[code];
  const nx = t.next || {};
  app.innerHTML = `
  <button class="back" data-go="#/markets">← Markets</button>
  <div class="clubpage2">
    <div class="clubmain">
      <section class="herochart clubchart">
        ${heroHead(code, "club")}
        ${chartBlockHTML("club-chart", 380)}
        ${actionStripClub(code)}
      </section>
      <div class="clubinfo">
        <div class="panel glass">
          <div class="kicker">Next game</div>
          <div class="clubhead" style="margin-top:8px">${nx.oppCrest ? crest(nx.oppCrest, "sm") : `<span class="crest sm oinit">${esc(nx.oi || "")}</span>`}<b>${nx.home === false ? "at" : "v"} ${esc(nx.opp || "—")}</b></div>
          <div class="muted" style="font-size:12.5px;margin-top:4px">${nx.comp ? esc(nx.comp) + " · " : ""}${koHTML(nx)}</div>
          <div class="prob">
            <div style="background:var(--long-tint)"><span class="muted">Win</span><b class="up">${Math.round((nx.pw || 0) * 100)}%</b><span class="mono" style="font-size:11px">${nx.win > 0 ? "+" : ""}${fmt(nx.win || 0)}%</span></div>
            <div style="background:rgba(255,255,255,.06)"><span class="muted">Draw</span><b style="color:#F59E0B">${Math.round((nx.pd || 0) * 100)}%</b><span class="mono" style="font-size:11px">${nx.draw > 0 ? "+" : ""}${fmt(nx.draw || 0)}%</span></div>
            <div style="background:var(--short-tint)"><span class="muted">Lose</span><b class="down">${Math.round((nx.pl || 0) * 100)}%</b><span class="mono" style="font-size:11px">${fmt(nx.lose || 0)}%</span></div>
          </div>
        </div>
        <div class="panel glass">
          <div class="kicker">Previous games</div>
          <div class="list" style="margin-top:8px">${(t.results || []).slice(0, 6).map((r) => `<div class="li glass-inner"><span class="tag ${r.res}">${r.res}</span>${r.oc ? crest(r.oc, "sm") : `<span class="crest sm oinit">${esc(r.oi || "")}</span>`}<div class="grow"><div style="font-size:13.5px">${esc(r.opp)}</div><div class="muted mono" style="font-size:11px">${esc(r.score)}${r.pens ? " pens" : ""} · ${esc(matchDay(r))}</div></div><span class="mono ${r.pct >= 0 ? "up" : "down"}" style="font-size:12px">${r.pct > 0 ? "+" : ""}${fmt(r.pct)}%</span></div>`).join("")}</div>
        </div>
      </div>
      <div class="panel glass" style="margin-top:16px">
        <div class="section-title" style="margin-top:0"><h2 style="font-size:17px">Your positions on $${code}</h2></div>
        ${positionsTable(S.positions.filter((p) => ID2CODE[p.club_id] === code))}
      </div>
    </div>
    ${ticketHTML(code)}
  </div>`;
  drawMatchChart("club-chart", code, chartState(code, S.cz, S.range), livePrice(code));
}
function actionStripClub(code) {
  return `<div class="actionstrip club">${voteHTML(code)}<div class="muted" style="font-size:12.5px">${isPaused(code) ? "Trading is paused on this club" : "Pick Long or Short in the trade ticket"}</div></div>`;
}

function isShort(p) {
  const s = p.side;
  if (typeof s === "number") return s === 1;
  if (typeof s === "string") return s === "Short";
  if (Array.isArray(s)) return s[0] === "Short";
  if (s && typeof s === "object") return "Short" in s;
  return false;
}
function pnlEstimate(p) {
  const code = ID2CODE[p.club_id];
  const entry = Number(p.entry_price), cur = Number(S.clubs[code]?.price || entry);
  let pnl = (Number(p.collateral) * Number(p.leverage_x) * (cur - entry)) / entry;
  const shortSide = isShort(p);
  if (shortSide) pnl = -pnl;
  if (pnl < -Number(p.collateral)) pnl = -Number(p.collateral);
  return { pnl: pnl / 1e7, shortSide };
}

function positionsTable(list, all = false) {
  if (!list.length) return `<div class="empty glass-inner">No positions yet.</div>`;
  return `<div style="overflow-x:auto"><table class="table"><thead><tr><th>#</th>${all ? "<th>Club</th>" : ""}<th>Side</th><th>Margin</th><th>Entry</th><th>Now</th><th>Est. PnL</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map((p) => { const code = ID2CODE[p.club_id]; const e = pnlEstimate(p); return `<tr>
    <td class="num">${p.id}</td>${all ? `<td><a href="#/club/${code}"><b>$${code}</b></a></td>` : ""}
    <td><span class="tag ${e.shortSide ? "L" : "W"}">${e.shortSide ? "SHORT" : "LONG"} ${p.leverage_x}×</span></td>
    <td class="num">${fmt(Number(p.collateral) / 1e7)} XLM</td>
    <td class="num">${fmt(Number(p.entry_price) / 1e7)}</td>
    <td class="num">${fmt(livePrice(code))}</td>
    <td class="num ${p.open ? (e.pnl >= 0 ? "up" : "down") : "muted"}">${p.open ? (e.pnl >= 0 ? "+" : "") + fmt(e.pnl) : "—"}</td>
    <td>${p.open ? "Open · in Blend" : "Closed"}</td>
    <td>${p.open ? `<button class="btn sm" data-close="${p.id}">Close</button>` : ""}</td></tr>`; }).join("")}
  </tbody></table></div>`;
}

function renderPortfolio() {
  const open = S.positions.filter((p) => p.open);
  const margin = open.reduce((a, p) => a + Number(p.collateral) / 1e7, 0);
  const pnl = open.reduce((a, p) => a + pnlEstimate(p).pnl, 0);
  app.innerHTML = `
  <div class="section-title" style="margin-top:0"><h2>Portfolio</h2>${S.kp ? `<span class="chip glass-inner mono">${short(S.kp.publicKey(), 6)}</span>` : `<button class="btn sm primary" data-demo>Try demo wallet</button>`}</div>
  <section class="stats" style="grid-template-columns:repeat(4,1fr)">
    <div class="stat glass panel"><span class="muted" style="font-size:12px">Cash to trade</span><b>${fmt(C.fromStroops(S.balance))} XLM</b></div>
    <div class="stat glass panel"><span class="muted" style="font-size:12px">In open trades</span><b>${fmt(margin)} XLM</b></div>
    <div class="stat glass panel"><span class="muted" style="font-size:12px">Est. open PnL</span><b class="${pnl >= 0 ? "up" : "down"}">${pnl >= 0 ? "+" : ""}${fmt(pnl)} XLM</b></div>
    <div class="stat glass panel"><span class="muted" style="font-size:12px">Open positions</span><b>${open.length} / 8 clubs</b></div>
  </section>
  <div class="panel glass" style="margin-top:16px"><div class="kicker">Positions · read from contract</div><div style="margin-top:8px">${S.kp ? positionsTable([...S.positions].reverse(), true) : `<div class="empty glass-inner">Create a demo wallet to trade.</div>`}</div></div>
  <div class="panel glass" style="margin-top:16px"><div class="kicker">Blend yield</div>
    <p style="margin:8px 0 4px"><span class="chip glass-inner"><span class="dot"></span>Blend Yield Active</span></p>
    <p class="muted" style="font-size:13.5px;line-height:1.5">Open-position margin is supplied to the Blend testnet pool <a class="mono" href="${C.EXPLORER_CONTRACT(C.BLEND_POOL)}" target="_blank" rel="noopener">${C.BLEND_POOL}</a> and withdrawn with accrued interest when you close. The market currently holds <b class="mono">${S.blendB === null ? "—" : fmt(Number(S.blendB) / 1e7, 4)}</b> Blend bTokens for all traders.${S.blendReserve ? ` XLM supply rate (b_rate): <span class="mono">${(Number(S.blendReserve.data.b_rate) / 1e12).toFixed(7)}</span>.` : ""}</p></div>`;
}

function renderFeed() {
  const items = [];
  for (const code of CODES) for (const r of TEAMS[code].results.slice(0, 3)) items.push({ code, ...r });
  items.sort((a, b) => b.t - a.t);
  app.innerHTML = `<div class="section-title" style="margin-top:0"><h2>Feed</h2><span class="muted" style="font-size:13px">Results and how they moved each club</span></div>
  <div class="feed"><div>${items.slice(0, 18).map((r) => { const t = TEAMS[r.code]; return `<article class="post glass">
    <div class="who">${crest(t.crest, "sm")}<b>$${r.code}</b><span class="muted" style="font-size:12.5px">${esc(matchDay(r))}</span><span class="tag ${r.res}" style="margin-left:auto">${r.res === "W" ? "WIN" : r.res === "L" ? "LOSS" : "DRAW"}</span></div>
    <p style="margin:10px 0 4px;font-size:16px">${esc(t.name)} ${esc(r.score)} ${esc(r.opp)}${r.pens ? " (pens)" : ""}</p>${r.comp ? `<div class="muted" style="font-size:12px">${esc(r.comp)} · ${r.home === false ? "away" : "home"}</div>` : ""}
    <div class="mono ${r.pct >= 0 ? "up" : "down"}">${r.pct > 0 ? "+" : ""}${fmt(r.pct)}% price move</div></article>`; }).join("")}</div>
  <aside class="panel glass" style="align-self:start"><div class="kicker">On-chain club status</div><div class="list" style="margin-top:8px">${CODES.map((c) => `<div class="li glass-inner"><b>$${c}</b><span class="mono" style="margin-left:auto">${fmt(livePrice(c))}</span>${S.clubs[c]?.paused ? '<span class="tag L">PAUSED</span>' : ""}<span class="muted" style="font-size:11px">${S.clubs[c]?.matches_settled ?? 0} settled</span></div>`).join("")}</div>
  <p class="notice">${LIVE.ok ? "Results, dates and opponents come live from ESPN's public football API (via /api/fixtures)." : "Results are the saved ESPN snapshot of real 2026-27 matches (live feed unavailable right now)."} Price moves are the prototype's modeled reactions. Prices and paused states are live from the contract.</p></aside></div>`;
}

function renderYou() {
  const p = C.PROOF;
  app.innerHTML = `<div class="section-title" style="margin-top:0"><h2>You</h2></div>
  <div class="panel glass">
    ${S.kp ? `<div class="kicker">Demo wallet · Stellar testnet</div><div class="mono" style="margin:8px 0;word-break:break-all">${S.kp.publicKey()}</div>
      <div class="pricebig" style="font-size:32px">${fmt(C.fromStroops(S.balance))} <span style="font-size:16px" class="muted">XLM</span></div>
      <div class="row-actions"><button class="btn sm" id="refund">Top up from Friendbot</button><button class="btn sm" id="newwallet">New demo wallet</button><a class="btn sm" target="_blank" rel="noopener" href="https://stellar.expert/explorer/testnet/account/${S.kp.publicKey()}">View on explorer</a></div>
      <p class="notice">The demo key stays in this browser only. It is a testnet account with no real value.</p>`
    : `<div class="kicker">Judge / demo mode</div><h3 style="margin:8px 0">One click gives you a funded testnet wallet.</h3><p class="muted">Ultron creates a key in your browser and funds it with Friendbot XLM. No extension, no faucet form.</p><button class="btn primary" data-demo>Create funded demo wallet</button>`}
  </div>
  <div class="panel glass" style="margin-top:16px"><div class="kicker">Deployed contracts</div>
    <div class="kv"><span>Ultron market</span><a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.CONTRACT)}">${short(C.CONTRACT, 8)}</a></div>
    <div class="kv"><span>Blend pool</span><a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.BLEND_POOL)}">${short(C.BLEND_POOL, 8)}</a></div>
    <div class="kv"><span>Collateral (XLM SAC)</span><span class="mono">${short(C.XLM_SAC, 8)}</span></div>
    <div class="kv"><span>Wasm hash</span><span class="mono">${short(p.wasm_hash, 8)}</span></div>
    <div class="kicker" style="margin-top:14px">Club addresses (CAP-84)</div>
    ${CODES.map((c) => `<div class="kv"><span>$${c}</span><span class="mono" style="font-size:11px">${C.CLUB_W[c]}</span></div>`).join("")}
  </div>
  <div class="panel glass" style="margin-top:16px"><div class="kicker">Proof transactions</div>
    ${p.transactions.filter((t) => !t.step.includes("superseded")).map((t) => `<div class="kv"><span>${esc(t.step)}</span><a class="mono" style="font-size:11px" target="_blank" rel="noopener" href="${C.EXPLORER_TX(t.hash)}">${short(t.hash, 8)} · ${t.status}</a></div>`).join("")}</div>
  <div class="panel glass" style="margin-top:16px"><div class="kicker">Limits</div><p class="muted" style="font-size:13.5px;line-height:1.5">Testnet only. Match results are submitted by two demo oracle accounts, not live football feeds. Profit on a winning position is paid from net losses of other traders held by the market, so it can be capped. Limit orders are not on-chain yet. Collateral is testnet XLM so every judge can self-fund with Friendbot.</p></div>`;
}

function drawChart(code, override) {
  const cv = $("#chart");
  if (!cv) return;
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext("2d");
  ctx.scale(dpr, dpr);
  const vals = override || seriesOf(code, S.range);
  if (vals.length < 2) return;
  const mn = Math.min(...vals), mx = Math.max(...vals), r = mx - mn || 1;
  const padL = 8, padR = 64, padT = 14, padB = 16;
  const X = (i) => padL + (i / (vals.length - 1)) * (w - padL - padR);
  const Y = (v) => padT + (1 - (v - mn) / r) * (h - padT - padB);
  const dk = true;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = dk ? "rgba(255,255,255,.09)" : "rgba(17,19,21,.07)"; ctx.lineWidth = 1;
  ctx.font = "11px 'Space Mono', monospace"; ctx.fillStyle = dk ? "#98A0AB" : "#68707A";
  for (let k = 0; k <= 3; k++) {
    const v = mn + (r * k) / 3, y = Y(v);
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR + 6, y); ctx.stroke();
    ctx.fillText(fmt(v, 1), w - padR + 10, y + 4);
  }
  const up = vals[vals.length - 1] >= vals[0];
  const col = up ? (dk ? "#16A34A" : "#0D7A43") : (dk ? "#E11D48" : "#C81E3A");
  const grad = ctx.createLinearGradient(0, padT, 0, h - padB);
  grad.addColorStop(0, up ? (dk ? "rgba(22,163,74,.26)" : "rgba(13,122,67,.16)") : (dk ? "rgba(225,29,72,.24)" : "rgba(200,30,58,.14)"));
  grad.addColorStop(1, dk ? "rgba(22,24,28,0)" : "rgba(255,255,255,0)");
  ctx.beginPath(); vals.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
  ctx.lineTo(X(vals.length - 1), h - padB); ctx.lineTo(X(0), h - padB); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath(); vals.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
  ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.stroke();
  const lx = X(vals.length - 1), ly = Y(vals[vals.length - 1]);
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(lx, ly, 4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dk ? "#16181C" : "#fff"; ctx.lineWidth = 2; ctx.stroke();
  for (const p of S.positions.filter((p) => p.open && ID2CODE[p.club_id] === code)) {
    const e = Number(p.entry_price) / 1e7;
    if (e < mn || e > mx) continue;
    ctx.setLineDash([4, 4]); ctx.strokeStyle = isShort(p) ? (dk ? "#E11D48" : "#C81E3A") : (dk ? "#16A34A" : "#0D7A43"); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, Y(e)); ctx.lineTo(w - padR, Y(e)); ctx.stroke(); ctx.setLineDash([]);
  }
}
window.addEventListener("resize", () => redrawCharts());

function stopReplay() { if (S.replay) { clearInterval(S.replay); S.replay = null; } }
function startReplay(code) {
  const rp = MD.replay[code];
  if (!rp) return;
  const pts = rp.pts.map((p) => p[1]);
  let i = 2;
  const btn = $("#replay"); if (btn) btn.textContent = "Stop replay";
  S.replay = setInterval(() => {
    i++;
    const slice = pts.slice(0, Math.max(2, i));
    drawChart(code, slice);
    const t = rp.pts[Math.min(i, rp.pts.length) - 1][0];
    const min = Math.max(0, Math.min(90, Math.round((t - rp.ko) / 60000)));
    const m = $("#replaymin"); if (m) m.textContent = i >= pts.length ? "FT" : min + "′";
    const bp = $("#bigprice"); if (bp) bp.textContent = fmt(slice[slice.length - 1]);
    if (i >= pts.length) { stopReplay(); const b = $("#replay"); if (b) b.textContent = "Replay last game"; }
  }, 220);
}

async function ensureWallet() {
  if (S.kp) return true;
  try { await createDemoWallet(); renderNav(); return true; } catch (e) { toast("Could not create demo wallet: " + e.message); return false; }
}

async function placeOrder(code) {
  if (S.busy) return;
  const tk = S.ticket;
  const amt = Number(tk.amount);
  if (!(amt > 0)) return toast("Enter an amount");
  if (!(await ensureWallet())) return;
  if (C.fromStroops(S.balance) < amt + 1) return sheet({ icon: "info", title: "Add cash to trade", body: `Your demo wallet has ${fmt(C.fromStroops(S.balance))} XLM. Top it up from Friendbot on the You page.`, actions: [["Got it", "close"]] });
  S.busy = true;
  const btn = $("#place"); if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spin"></span>Sending to Stellar testnet…`; }
  const price = livePrice(code);
  try {
    const r = await C.sendWrite(S.kp, "open_position", C.argsOpen(S.kp.publicKey(), code, tk.side, C.toStroops(amt), tk.lev, C.priceTo1e7(price), tk.slip));
    await Promise.all([refreshChain(), refreshWallet()]);
    const t = TEAMS[code];
    sheet({ icon: "good", title: `You're ${tk.side} ${esc(t.name)}`, body: `${fmt(amt)} XLM at ${tk.lev}× · entry ${fmt(price)}. Your margin was supplied to Blend in the same transaction.`, kv: [["Position", "#" + r.result], ["Side", tk.side.toUpperCase()], ["Club address", C.CLUB_W[code]]], tx: r.hash, actions: [["Done", "close"], ["See portfolio", "#/portfolio"]] });
  } catch (e) {
    guardSheet(e, code);
  } finally {
    S.busy = false;
    render();
  }
}

function guardSheet(e, code) {
  const nothing = " Nothing was taken from your cash.";
  switch (e.code) {
    case 3: return sheet({ icon: "bad", title: "The price moved", body: "It changed while your order was going in." + nothing, code: e, actions: [["Try again", "close"]] });
    case 4: return sheet({ icon: "bad", title: "Club is full", body: `There's no room for this much on $${code} right now. A smaller amount may fit.` + nothing, code: e, actions: [["Change the amount", "close"]] });
    case 5: return sheet({ icon: "bad", title: "Trading is paused", body: `$${code} stops for a moment when its price can't be trusted.` + nothing, code: e, actions: [["Got it", "close"]] });
    case 6: return sheet({ icon: "bad", title: "Eight clubs is the most", body: "Close one to open another." + nothing, code: e, actions: [["See my trades", "#/portfolio"]] });
    default: return sheet({ icon: "bad", title: "Order not placed", body: esc(String(e.message || e)).slice(0, 240) + nothing, code: e, actions: [["Got it", "close"]] });
  }
}

async function closePosition(id) {
  if (S.busy || !S.kp) return;
  S.busy = true;
  toast("Closing position on testnet…");
  try {
    const r = await C.sendWrite(S.kp, "close_position", C.argsClose(S.kp.publicKey(), id));
    await Promise.all([refreshChain(), refreshWallet()]);
    const x = r.result;
    const pnl = Number(x.pnl) / 1e7;
    sheet({ icon: pnl >= 0 ? "good" : "bad", title: "Position closed", body: "Margin was withdrawn from Blend with accrued interest and paid to your wallet.",
      kv: [["Withdrawn from Blend", fmt(Number(x.withdrawn_from_blend) / 1e7, 7) + " XLM"], ["Blend interest", "+" + fmt(Number(x.blend_yield) / 1e7, 7) + " XLM"], ["PnL", (pnl >= 0 ? "+" : "") + fmt(pnl) + " XLM"], ["Payout", fmt(Number(x.payout) / 1e7, 7) + " XLM"], ["Exit price", fmt(Number(x.exit_price) / 1e7)]],
      tx: r.hash, actions: [["Done", "close"]] });
  } catch (e) { sheet({ icon: "bad", title: "Could not close", body: esc(String(e.message || e)).slice(0, 240), actions: [["Got it", "close"]] }); }
  finally { S.busy = false; render(); }
}


async function guardCheck(kind) {
  if (!(await ensureWallet())) return;
  const me = S.kp.publicKey();
  const code = kind === "paused" ? "MCI" : S.route.page === "club" && TEAMS[S.route.arg] ? S.route.arg : "ARS";
  const price = C.priceTo1e7(livePrice(code));
  let args;
  if (kind === "price") args = C.argsOpen(me, code, "long", C.toStroops(10), 5, (price * 80n) / 100n, 50);
  else if (kind === "full") args = C.argsOpen(me, code, "long", C.toStroops(100000), 30, price, 100);
  else args = C.argsOpen(me, code, "long", C.toStroops(10), 2, price, 100);
  const r = await C.simulateWrite(S.kp, "open_position", args);
  if (r.ok) return toast("The contract accepted this check");
  if (kind === "max" && r.code !== 6) {
    return sheet({ icon: "info", title: "Eight clubs is the most", body: BT + "This guard fires when one trader holds open positions in 8 clubs and opens a 9th. Your demo wallet holds \${S.positions.filter((p) => p.open).length} open position(s), so the live contract answered with \${r.code ? 'error #' + r.code + ' ' + (C.ERRORS[r.code] || '') : 'success'} instead. It is covered by the unit test guard_max_clubs_reached." + BT, actions: [["Got it", "close"]] });
  }
  guardSheet({ code: r.code, message: r.error }, code);
}

function sheet({ icon = "info", title, body, kv = [], tx, code, actions = [] }) {
  const root = $("#sheet-root");
  root.innerHTML = `<div class="scrim" data-close-sheet><div class="sheet glass" role="dialog" aria-modal="true">
    <div class="icon ${icon}">${icon === "good" ? "✓" : icon === "bad" ? "!" : "i"}</div>
    <h3>${title}</h3><p>${body}</p>
    ${kv.length ? `<div class="glass-inner" style="padding:6px 14px">${kv.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><span class="mono" style="font-size:12px;word-break:break-all;text-align:right;max-width:62%">${esc(v)}</span></div>`).join("")}</div>` : ""}
    ${code?.code ? `<p class="notice">Contract error #${code.code} · ${esc(C.ERRORS[code.code] || "")} · rejected by the contract in simulation, nothing sent</p>` : ""}
    ${tx ? `<p class="txlink" style="margin-top:10px"><a target="_blank" rel="noopener" href="${C.EXPLORER_TX(tx)}">Tx ${tx}</a></p>` : ""}
    <div class="actions">${actions.map(([l, a], i) => `<button class="btn ${i === actions.length - 1 ? "primary" : ""}" data-sheet-action="${esc(a)}">${esc(l)}</button>`).join("")}</div>
  </div></div>`;
}
function closeSheet() { $("#sheet-root").innerHTML = ""; }
function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast glass"; el.textContent = msg;
  $("#toast-root").appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function zoomState(scope) { return scope === "club" ? S.cz : S.hz; }
function redrawCharts() {
  if (S.route.page === "club" && TEAMS[S.route.arg]) drawMatchChart("club-chart", S.route.arg, chartState(S.route.arg, S.cz, S.range), livePrice(S.route.arg));
  else if ($("#hero-chart")) drawMatchChart("hero-chart", S.hero, chartState(S.hero, S.hz, S.hrange), livePrice(S.hero));
}
function searchResults() {
  const box = $("#searchres"); if (!box) return;
  const q = S.q.trim().toLowerCase();
  const hits = CODES.filter((c) => !q || c.toLowerCase().includes(q) || TEAMS[c].name.toLowerCase().includes(q) || TEAMS[c].league.toLowerCase().includes(q));
  box.innerHTML = hits.length ? hits.map((c) => `<button data-go="#/club/${c}">${crest(TEAMS[c].crest, "xs")}<span><b>$${c}</b> <span class="muted">${esc(TEAMS[c].name)}</span></span><span class="mono" style="margin-left:auto">${fmt(livePrice(c))}</span></button>`).join("") : `<div class="muted" style="padding:10px 12px;font-size:13px">No club found</div>`;
}
document.addEventListener("focusin", (ev) => { if (ev.target.id === "clubsearch") { searchResults(); const b = $("#searchres"); if (b) b.hidden = false; } });
document.addEventListener("click", (ev) => { if (!ev.target.closest(".searchwrap")) { const b = $("#searchres"); if (b) b.hidden = true; } });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { const b = $("#searchres"); if (b) b.hidden = true; } if (ev.key === "Enter" && ev.target.id === "clubsearch") { const first = $("#searchres [data-go]"); if (first) { S.q = ""; go(first.dataset.go); } } });

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-go],[data-demo],[data-hero],[data-hrange],[data-zlvl],[data-reset],[data-zoomgame],[data-unzoom],[data-vote],[data-trade],[data-league],[data-side],[data-otype],[data-amt],[data-range],[data-close],[data-guard],[data-sheet-action],[data-close-sheet],#place,#replay,#refund,#newwallet");
  if (!el) return;
  if (el.hasAttribute("data-close-sheet") && ev.target === el) return closeSheet();
  if (el.dataset.sheetAction !== undefined) { const a = el.dataset.sheetAction; closeSheet(); if (a !== "close") go(a); return; }
  if (el.dataset.hero) { if (S.hero !== el.dataset.hero) { S.hero = el.dataset.hero; S.hz = { zoom: null, level: 1 }; } return render(); }
  if (el.dataset.hrange) { const sc = el.dataset.scope; if (sc === "club") S.range = el.dataset.hrange; else S.hrange = el.dataset.hrange; const z = zoomState(sc); z.zoom = null; z.level = 1; return render(); }
  if (el.dataset.zlvl) { const z = zoomState(el.dataset.scope); if (z.zoom != null) { if (el.dataset.zlvl === "out") z.zoom = null; return render(); } const lv = z.level || 1; z.level = el.dataset.zlvl === "in" ? Math.min(4, lv * 1.5) : Math.max(1, lv / 1.5); if (z.level < 1.01) z.level = 1; return render(); }
  if (el.dataset.reset) { const z = zoomState(el.dataset.reset); z.zoom = null; z.level = 1; return render(); }
  if (el.dataset.zoomgame !== undefined) { const z = zoomState(el.dataset.chart === "club-chart" ? "club" : "hero"); const i = Number(el.dataset.zoomgame); z.zoom = z.zoom === i ? null : i; return render(); }
  if (el.dataset.unzoom) { const z = zoomState(el.dataset.unzoom === "club-chart" ? "club" : "hero"); z.zoom = null; return render(); }
  if (el.dataset.vote) { const [code, k] = el.dataset.vote.split(":"); if (S.votes[code] === k) delete S.votes[code]; else S.votes[code] = k; localStorage.setItem("ultron-votes", JSON.stringify(S.votes)); return render(); }
  if (el.dataset.trade) { ev.stopPropagation(); const [code, side] = el.dataset.trade.split(":"); S.ticket.side = side; go("#/club/" + code); return; }
  if (el.dataset.go) return go(el.dataset.go);
  if (el.hasAttribute("data-demo")) { el.disabled = true; try { await createDemoWallet(); } catch (e) { toast(e.message); } render(); return; }
  if (el.dataset.league) { S.league = el.dataset.league; return render(); }
  if (el.dataset.side) { S.ticket.side = el.dataset.side; return render(); }
  if (el.dataset.otype) { S.ticket.type = el.dataset.otype; return render(); }
  if (el.dataset.amt) { const v = el.dataset.amt; S.ticket.amount = v === "max" ? Math.max(0, Math.floor(C.fromStroops(S.balance) - 2)) : Number(v); return render(); }
  if (el.dataset.range) { S.range = el.dataset.range; return render(); }
  if (el.dataset.guard) return guardCheck(el.dataset.guard);
  if (el.dataset.guard) return guardCheck(el.dataset.guard);
  if (el.dataset.close) return closePosition(el.dataset.close);
  if (el.id === "place") return placeOrder(S.route.arg);
  if (el.id === "replay") { if (S.replay) { stopReplay(); render(); } else startReplay(S.route.arg); return; }
  if (el.id === "refund" && S.kp) { await C.fundWithFriendbot(S.kp.publicKey()); await refreshWallet(); toast("Topped up"); return render(); }
  if (el.id === "newwallet") { localStorage.removeItem("ultron-demo-secret"); S.kp = null; try { await createDemoWallet(); } catch (e) { toast(e.message); } return render(); }
});
document.addEventListener("input", (ev) => {
  if (ev.target.id === "clubsearch") { S.q = ev.target.value; searchResults(); const b = $("#searchres"); if (b) b.hidden = false; return; }
  if (ev.target.id === "amt") { S.ticket.amount = ev.target.value; updateTicketNumbers(); }
  if (ev.target.id === "lev") { S.ticket.lev = Number(ev.target.value); const l = $("#levlbl"); if (l) l.textContent = S.ticket.lev + "×"; updateTicketNumbers(); }
});
function updateTicketNumbers() {
  if (S.route.page !== "club") return;
  const code = S.route.arg, tk = S.ticket, t = TEAMS[code];
  const btn = $("#place");
  if (btn && !isPaused(code) && tk.type !== "limit") btn.textContent = `${tk.side === "long" ? "Long" : "Short"} ${t.name} · ${fmt(Number(tk.amount) || 0, 0)} XLM`;
}

(async function boot() {
  loadWallet();
  render();
  await Promise.all([refreshChain(), refreshWallet(), refreshFixtures().then((ok) => { if (ok) resetTimelineCache(); })]);
  render();
  setInterval(() => { refreshFixtures().then((ok) => { if (ok && !S.replay) { resetTimelineCache(); const keep = $("#amt") === document.activeElement || $("#clubsearch") === document.activeElement; if (!keep) render(); } }); }, 60000);
  setInterval(() => { document.querySelectorAll(".fxcd").forEach((el) => { const card = el.closest("[data-go]"); const c = card && (card.dataset.go || "").split("/")[2]; if (c && TEAMS[c]) el.textContent = koCountdown(TEAMS[c].next); }); }, 1000);
  setInterval(async () => { if (S.busy) return; await refreshChain(); if (!S.replay) { const keep = $("#amt") === document.activeElement || $("#clubsearch") === document.activeElement; if (!keep) render(); } }, 20000);
})();
