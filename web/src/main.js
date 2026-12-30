import MD from "./market-data.json";
import * as C from "./chain.js";
import { chartBlockHTML, drawMatchChart, resetTimelineCache } from "./chart.js";
import { refreshFixtures, LIVE } from "./fixtures-live.js";
import { refreshNews, NEWS } from "./news-live.js";
import { clubShield, opponentShield } from "./shields.js";

const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Signed PnL text: values that round to zero (including -0) render as "+0.00", never "+-0.00" or "-0.00".
const fmtPnl = (n, d = 2) => { const v = Number(n) || 0; const z = Math.abs(v) < 0.5 * 10 ** -d; return (z || v > 0 ? "+" : "") + fmt(z ? 0 : v, d); };
const fmt = (n, d = 2) => Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const short = (a, n = 6) => (a ? a.slice(0, n) + "…" + a.slice(-4) : "");
const TEAMS = Object.fromEntries(MD.teams.map((t) => [t.code, t]));
// Modeled Win/Draw/Lose moves from market-data.json, kept as the fallback when the contract has no scheduled odds.
const MODEL_MOVES = Object.fromEntries(MD.teams.map((t) => [t.code, { win: t.next?.win, draw: t.next?.draw, lose: t.next?.lose }]));
// Show the price moves the contract will actually settle at: on-chain schedule_match odds when set.
function syncOutcomeMoves() {
  for (const [code, t] of Object.entries(TEAMS)) {
    if (!t.next) continue;
    const o = C.outcomeBps(S.clubs?.[code], MODEL_MOVES[code]);
    t.next.win = Number(o.win) / 100;
    t.next.draw = Number(o.draw) / 100;
    t.next.lose = Number(o.lose) / 100;
    t.next.oddsSource = o.source;
  }
}
// Ticket preview PnL (USDC) for a new position opened now at the live price, using the contract's exact integer math and ±margin cap.
function ticketOutcomePnl(code, bps) {
  const tk = S.ticket;
  const coll = BigInt(Math.round((Number(tk.amount) || 0) * 1e7));
  const entry = S.clubs[code]?.price ? BigInt(S.clubs[code].price) : BigInt(Math.round(livePrice(code) * 1e7));
  return Number(C.pnlForMove(coll, tk.lev, entry, bps, tk.side === "short")) / 1e7;
}
function ticketOutcomes(code) {
  return C.outcomeBps(S.clubs[code], MODEL_MOVES[code]);
}
const CODES = MD.teams.map((t) => t.code);
const ID2CODE = Object.fromEntries(Object.entries(C.CLUB_ID).map(([k, v]) => [v, k]));

const LANDING_ANCHORS = { "lp-clubs": "lp-clubs", "lp-how": "lp-how", "lp-verify": "lp-verify", "lp-proof": "lp-verify" };
function landingAnchor() {
  const h = location.hash.replace(/^#/, "");
  return LANDING_ANCHORS[h] || null;
}
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, "");
  if (landingAnchor()) return { page: "landing", arg: undefined };
  const [page, arg] = h.split("/");
  return { page: page || "landing", arg };
}
function scrollToAnchor(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const nav = document.getElementById("nav");
  const off = (nav ? nav.getBoundingClientRect().height : 0) + 12;
  window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - off, behavior: "smooth" });
}
window.addEventListener("hashchange", () => {
  const anchor = landingAnchor();
  const prev = S.route;
  S.route = parseRoute();
  if (anchor) { if (prev.page !== "landing") render(); scrollToAnchor(anchor); return; }
  if (prev.page !== S.route.page || prev.arg !== S.route.arg) { S.cz = { zoom: null, level: 1 }; }
  render(); window.scrollTo(0, 0);
});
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
  newsClub: "All",
  busy: false,
};

const go = (h) => { location.hash = h; };

function loadWallet() {
  const s = localStorage.getItem("ultron-demo-secret");
  if (s) { try { S.kp = C.keypairFromSecret(s); } catch {} }
}
async function createDemoWallet() {
  const kp = C.newKeypair();
  toast("Creating demo wallet: Friendbot XLM for fees, then Blend testnet USDC…");
  const f = await C.fundDemoWalletUsdc(kp, (m) => toast(m + "…"));
  localStorage.setItem("ultron-demo-secret", kp.secret());
  S.kp = kp;
  await refreshWallet();
  toast(`Demo wallet funded with ${fmt(C.fromStroops(S.balance))} testnet USDC`);
  return f;
}
// Returning visitors may hold an older demo wallet created before the USDC switch: top it up once.
let toppedUp = false;
async function ensureUsdc() {
  if (!S.kp || toppedUp || S.balance > 0n) return;
  toppedUp = true;
  try { await C.fundDemoWalletUsdc(S.kp); await refreshWallet(); } catch (e) { console.warn(e); }
}
async function refreshWallet() {
  if (!S.kp) { S.balance = 0n; S.positions = []; return; }
  try {
    S.balance = await C.usdcBalance(S.kp.publicKey());
    S.positions = await C.loadTraderPositions(S.kp.publicKey());
  } catch (e) { console.warn(e); }
  syncHeaderBalance();
}

async function refreshChain() {
  try {
    const clubs = await C.read("get_clubs");
    S.clubs = {};
    for (const c of clubs) S.clubs[c.ticker] = c;
    S.config = await C.read("get_config");
    try { S.blendB = await C.blendMarketPosition(); } catch { S.blendB = null; }
    try { S.blendReserve = await C.blendUsdcReserve(); } catch { S.blendReserve = null; }
    S.chainErr = null;
  } catch (e) { S.chainErr = String(e.message || e); }
  syncOutcomeMoves();
}
const livePrice = (code) => S.clubs[code] ? Number(S.clubs[code].price) / 1e7 : TEAMS[code].price;
const isPaused = (code) => !!(S.clubs[code]?.paused || S.config?.paused);
const nextKickoffTs = (code) => Number(S.clubs[code]?.next_kickoff_ts || 0);
const isKickoffLocked = (code) => { const ts = nextKickoffTs(code); return ts > 0 && Math.floor(Date.now() / 1000) >= ts; };
const isTradeBlocked = (code) => isPaused(code) || isKickoffLocked(code);
const clubStatusTag = (code) => isPaused(code) ? '<span class="tag D">PAUSED</span>' : isKickoffLocked(code) ? '<span class="tag D">MATCH IN PROGRESS</span>' : "";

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
const crest = (code, cls = "") => clubShield(code, cls);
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


const DEMO_TIP = "Create a demo wallet in one click: 1,000 testnet USDC from the Blend testnet faucet, plus Friendbot XLM for fees";

// Header balance: always mirrors S.balance, even when a full render is skipped (e.g. while typing in the ticket).
function syncHeaderBalance() {
  const el = document.querySelector("#nav .walletbtn .mono");
  if (el && S.kp) el.textContent = `${fmt(C.fromStroops(S.balance))} USDC`;
}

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
      ${menuBtnHTML()}
    `;
    $("#tabbar").innerHTML = "";
    $("#tabbar").style.display = "none";
    syncMobDrawer();
    return;
  }
  $("#tabbar").style.display = "";
  const links = [["markets", "Markets"], ["feed", "Feed"], ["news", "News"], ["portfolio", "Portfolio"]]; // "You" removed from nav: #/you stays reachable via the header wallet button
  const blend = S.chainErr ? "Blend: RPC error" : "Blend Yield Active";
  $("#nav").innerHTML = `
    <a class="brand" href="#/"><span class="mark">U</span>ULTRON</a>
    <div class="links"><span class="nav-lens" aria-hidden="true"></span>${links.map(([k, l]) => `<button class="navlink ${pg === k || (pg === "club" && k === "markets") ? "on" : ""}" data-go="#/${k}">${l}</button>`).join("")}</div>
    <div class="searchwrap"><label class="search glass-inner"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="clubsearch" placeholder="Find a club" autocomplete="off" value="${esc(S.q)}" aria-label="Find a club"/></label><div class="searchres" id="searchres" hidden></div></div>
    <div class="spacer"></div>
    <a class="chip glass-inner blendchip" href="${C.EXPLORER_CONTRACT(C.BLEND_POOL)}" target="_blank" rel="noopener" title="Blend testnet pool ${C.BLEND_POOL}"><span class="dot"></span><span class="lbl">${blend} · ${short(C.BLEND_POOL, 4)}</span></a>
    ${S.kp
      ? `<button class="btn sm walletbtn" data-go="#/you"><span class="mono">${fmt(C.fromStroops(S.balance))} USDC</span></button>`
      : `<button class="btn sm primary" data-demo title="${DEMO_TIP}">Try demo wallet</button>`}
    ${menuBtnHTML()}
  `;
  $("#tabbar").innerHTML = `<span class="lens" aria-hidden="true"></span>` + links.map(([k, l]) => {
    const on = pg === k || (pg === "club" && k === "markets");
    return `<button class="${on ? "on" : ""}" data-go="#/${k}"${on ? ' aria-current="page"' : ""}><span class="tabico" aria-hidden="true">${TAB_ICONS[k]}</span><span class="tablbl">${l}</span></button>`;
  }).join("");
  syncMobDrawer();
}

// ---------- Mobile menu: top-bar hamburger (#menubtn) + slide-down drawer (#mobdrawer) ----------
const svgIcon = (paths) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const TAB_ICONS = {
  markets: svgIcon('<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M3 20h18"/>'),
  feed: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  news: svgIcon('<path d="M4 5h13v14H5a1 1 0 0 1-1-1V5Z"/><path d="M17 9h3v9a1 1 0 0 1-3 0"/><path d="M7 9h7"/><path d="M7 12.5h7"/><path d="M7 16h4"/>'),
  portfolio: svgIcon('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>'),
  you: svgIcon('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>'),
};
const MOB = { open: false, q: "" };
function menuBtnHTML() {
  return `<button type="button" class="menubtn" id="menubtn" aria-label="${MOB.open ? "Close menu" : "Open menu"}" aria-expanded="${MOB.open ? "true" : "false"}" aria-controls="mobdrawer"><svg class="mi-open" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg><svg class="mi-close" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg></button>`;
}
function mobClubHits() {
  const q = MOB.q.trim().toLowerCase();
  return CODES.filter((c) => !q || c.toLowerCase().includes(q) || TEAMS[c].name.toLowerCase().includes(q) || (TEAMS[c].league || "").toLowerCase().includes(q));
}
function mobClubRowsHTML() {
  const hits = mobClubHits();
  const cur = S.route.page === "club" ? S.route.arg : null;
  return hits.length
    ? hits.map((c) => `<button type="button" class="mobclub ${cur === c ? "on" : ""}" data-go="#/club/${c}">${clubShield(c, "xs")}<span class="mobclub-name"><b>$${c}</b> <span class="muted">${esc(TEAMS[c].name)}</span></span><span class="mono mobclub-px">${fmt(livePrice(c))}</span></button>`).join("")
    : `<div class="muted mobnone">No club found</div>`;
}
function mobDrawerHTML() {
  const pg = S.route.page;
  const head = (title) => `<div class="mobhead"><span class="mobtitle">${title}</span><button type="button" class="mobclose" data-mobclose aria-label="Close menu"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg></button></div>`;
  const ext = `<svg class="mobext" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>`;
  const chev = `<svg class="mobchev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;
  if (pg === "landing") {
    return `<div class="mobbackdrop" data-mobclose aria-hidden="true"></div>
    <div class="mobpanel" role="dialog" aria-modal="true" aria-label="Menu">
      ${head("Menu")}
      <nav class="mobnav" aria-label="Landing">
        <a class="mobrow" href="#lp-clubs"><span>Clubs</span>${chev}</a>
        <a class="mobrow" href="#lp-how"><span>How it works</span>${chev}</a>
        <a class="mobrow" href="#lp-verify"><span>On-chain</span>${chev}</a>
        <a class="mobrow" href="https://github.com/ahmardchain/ultron" target="_blank" rel="noopener"><span>GitHub</span>${ext}</a>
      </nav>
      <button type="button" class="btn primary block moblaunch" data-go="#/markets">Launch app →</button>
    </div>`;
  }
  const links = [["markets", "Markets"], ["feed", "Feed"], ["news", "News"], ["portfolio", "Portfolio"]]; // "You" removed from nav: #/you stays reachable via the header wallet button
  const blend = S.chainErr ? "Blend: RPC error" : "Blend Yield Active";
  return `<div class="mobbackdrop" data-mobclose aria-hidden="true"></div>
  <div class="mobpanel" role="dialog" aria-modal="true" aria-label="Menu">
    ${head("Menu")}
    <label class="mobsearch"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="mobsearch" type="search" placeholder="Find a club" autocomplete="off" enterkeyhint="go" value="${esc(MOB.q)}" aria-label="Find a club"/></label>
    <div class="mobclubs" id="mobclubs">${mobClubRowsHTML()}</div>
    <nav class="mobnav" aria-label="App">
      ${links.map(([k, l]) => { const on = pg === k || (pg === "club" && k === "markets"); return `<button type="button" class="mobrow ${on ? "on" : ""}" data-go="#/${k}"${on ? ' aria-current="page"' : ""}><span class="mobico">${TAB_ICONS[k]}</span><span>${l}</span>${chev}</button>`; }).join("")}
    </nav>
    <div class="mobfoot">
      <a class="mobrow mobblend" href="${C.EXPLORER_CONTRACT(C.BLEND_POOL)}" target="_blank" rel="noopener" title="Blend testnet pool ${C.BLEND_POOL}"><span class="dot"></span><span>${blend} · <span class="mono">${short(C.BLEND_POOL, 4)}</span></span>${ext}</a>
      ${S.kp
        ? `<button type="button" class="mobrow mobwallet" data-go="#/you"><span class="mobico">${TAB_ICONS.you}</span><span>Wallet</span><span class="mono mobwallet-bal">${fmt(C.fromStroops(S.balance))} USDC</span></button>`
        : `<button type="button" class="mobrow mobwallet" data-demo title="${DEMO_TIP}"><span class="mobico">${TAB_ICONS.you}</span><span>Try demo wallet</span>${chev}</button>`}
    </div>
  </div>`;
}
function syncMobBtn() {
  const b = $("#menubtn"); if (!b) return;
  b.setAttribute("aria-expanded", MOB.open ? "true" : "false");
  b.setAttribute("aria-label", MOB.open ? "Close menu" : "Open menu");
  b.classList.toggle("open", MOB.open);
}
function syncMobDrawer() {
  const d = $("#mobdrawer"); if (!d) return;
  if (!MOB.open) { d.hidden = true; d.innerHTML = ""; document.body.classList.remove("menu-open"); syncMobBtn(); return; }
  const ae = document.activeElement;
  const keepFocus = ae && ae.id === "mobsearch";
  const caret = keepFocus ? ae.selectionStart : null;
  d.hidden = false;
  d.dataset.mode = S.route.page === "landing" ? "landing" : "app";
  d.innerHTML = mobDrawerHTML();
  document.body.classList.add("menu-open");
  if (keepFocus) { const i = $("#mobsearch"); if (i) { i.focus({ preventScroll: true }); try { i.setSelectionRange(caret, caret); } catch {} } }
  syncMobBtn();
}
function openMobDrawer() {
  MOB.open = true; MOB.q = "";
  syncMobDrawer();
  const c = $("#mobdrawer .mobclose"); if (c) c.focus({ preventScroll: true });
}
function closeMobDrawer(refocus = false) {
  if (!MOB.open) return;
  MOB.open = false; MOB.q = "";
  syncMobDrawer();
  if (refocus) { const b = $("#menubtn"); if (b) b.focus({ preventScroll: true }); }
}
document.addEventListener("click", (ev) => {
  if (ev.target.closest("#menubtn")) { if (MOB.open) closeMobDrawer(true); else openMobDrawer(); return; }
  if (!MOB.open) return;
  if (ev.target.closest("[data-mobclose]")) { closeMobDrawer(true); return; }
  // Any menu row, club result, link or demo-wallet action closes the drawer.
  if (ev.target.closest("#mobdrawer a, #mobdrawer button")) closeMobDrawer(false);
});
document.addEventListener("input", (ev) => {
  if (ev.target.id !== "mobsearch") return;
  MOB.q = ev.target.value;
  const box = $("#mobclubs"); if (box) box.innerHTML = mobClubRowsHTML();
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && MOB.open) { closeMobDrawer(true); return; }
  if (ev.key === "Enter" && ev.target.id === "mobsearch") {
    const first = $("#mobclubs [data-go]");
    if (first) { closeMobDrawer(false); go(first.dataset.go); }
  }
});
window.addEventListener("hashchange", () => closeMobDrawer(false));
window.addEventListener("resize", () => {
  if (!MOB.open) return;
  const b = $("#menubtn");
  if (!b || getComputedStyle(b).display === "none") closeMobDrawer(false);
});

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
  else if (page === "news") renderNews();
  else if (page === "you") renderYou();
  else renderMarkets();
  placeLenses();
}

function clubCard(code) {
  const t = TEAMS[code];
  const nx = t.next || {};
  const ch = changePct(code, "w");
  return `<div class="clubcard glass" data-go="#/club/${code}">
    <div class="clubhead">${clubShield(code)}<div><div class="ticker">$${code}</div><div class="muted" style="font-size:12px">${esc(t.name)}</div></div>
      <div style="margin-left:auto">${clubStatusTag(code)}</div></div>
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
  return `<span class="chip glass-inner pospill">Your ${sh ? "short" : "long"} <b class="mono ${pnl >= 0 ? "up" : "down"}">${fmtPnl(pnl).replace("-", "−")} USDC</b></span>`;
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
      ${clubShield(code, "lg")}
      <div class="hid"><div class="ticker">${code}${clubStatusTag(code) ? " " + clubStatusTag(code) : ""}</div><div class="muted hname">${esc(t.name)}</div></div>
      <div class="hprice mono">${fmt(livePrice(code))}</div>
      <div class="hchg"><div class="mono ${ch >= 0 ? "up" : "down"}">${ch >= 0 ? "▲" : "▼"} ${fmt(Math.abs(livePrice(code) - livePrice(code) / (1 + ch / 100)))} (${ch >= 0 ? "+" : "−"}${fmt(Math.abs(ch))}%)</div><div class="muted" style="font-size:12px">${rl}</div></div>
      ${posPill(code)}
    </div>
    <div class="hright">${rangeControls(scope, range, z)}</div>
  </div>
  ${scope === "hero" ? `<div class="clubswitch" role="group" aria-label="Switch club">${CODES.map((c) => `<button class="csw ${c === code ? "on" : ""}" data-hero="${c}">${clubShield(c, "xs")}<span>$${c}</span></button>`).join("")}</div>` : ""}`;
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
    ? `Your call: <b class="r${v}">${word[v]}</b> · model lean <b class="mono">${base[top]}%</b> ${word[top]} <span class="muted">(saved locally)</span>`
    : `Model lean: <b class="mono">${base[top]}%</b> ${word[top]} · <b>Pick your call</b> <span class="muted">(saved locally)</span>`;
  return `<div class="fanvote"><p>${say}</p><div class="votebtns">${["W", "D", "L"].map((k) => `<button class="btn sm vote r${k} ${v === k ? "on" : ""}" data-vote="${code}:${k}" aria-pressed="${v === k}">${word[k].toUpperCase()}${v ? ` <span class="mono vp">${pct(k)}%</span>` : ""}</button>`).join("")}</div></div>`;
}
function actionStrip(code) {
  const t = TEAMS[code];
  return `<div class="actionstrip">${voteHTML(code)}<div class="lsbtns"><button class="btn long big" data-trade="${code}:long">LONG ${esc(t.name).toUpperCase()}</button><button class="btn short big" data-trade="${code}:short">SHORT</button></div></div>`;
}
function fixtureChip(code) {
  const t = TEAMS[code], nx = t.next || {};
  const paused = isPaused(code);
  const locked = isKickoffLocked(code);
  const blocked = paused || locked;
  const when = koWhen(nx);
  const ch = changePct(code, "m");
  return `<button class="fxcard" data-go="#/club/${code}">
    <span class="fxl">${clubShield(code, "sm")}<span><b>$${code}</b><small class="muted">${nx.home === false ? "at" : "v"} ${esc(nx.opp || "—")}</small></span></span>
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
      <p class="lp-sub muted">A continuous football club market on Stellar. Back clubs you think will win, short clubs you think will slip, and earn live Blend v2 yield on idle USDC margin between matchdays.</p>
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
        <div class="clubhead">${clubShield(hero)}<div><div class="ticker">$${hero}</div><div class="muted" style="font-size:12px">${esc(ht.name)} · ${esc(ht.league)}</div></div></div>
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
        <span class="lt-top">${clubShield(c, "sm")}<b>$${c}</b>${clubStatusTag(c)}</span>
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
        <p class="muted">Each club has its own CAP-84 muxed address (the contract's C-address plus a club id 1–8). <span class="mono">open_position</span> takes that W… address and routes the order to the club named by its id.</p>
      </div>
      <div class="panel glass">
        <div class="kicker">02 · Blend v2 live pool</div>
        <h3>Idle margin earns yield</h3>
        <p class="muted">Between matchdays, USDC collateral supplies the live Blend v2 testnet pool (${short(C.BLEND_POOL, 4)}) and unwinds automatically when you close.</p>
      </div>
      <div class="panel glass">
        <div class="kicker">03 · Dual-oracle guard</div>
        <h3>Disagreement pauses the club</h3>
        <p class="muted">The contract requires two separate oracle keys to agree before settlement. A conflicting score auto-pauses that club on-chain, and the admin can pause or unpause any club with set_paused. Each club also has a 10,000 USDC max open-interest cap, enforced on-chain. All 8 clubs, including $MCI, are live and tradeable right now; testnet demo keys read ESPN.</p>
      </div>
    </div>
  </section>

  <section class="lp-sec lp-verify panel glass" id="lp-verify">
    <div>
      <div class="kicker">Verified on Stellar Testnet</div>
      <h2 style="margin:6px 0 8px">Club prices, positions, and Blend yield settle on-chain.</h2>
      <p class="muted" style="margin:0;max-width:560px;line-height:1.5">Contract <a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.CONTRACT)}">${C.CONTRACT}</a> · Blend pool <a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.BLEND_POOL)}">${short(C.BLEND_POOL, 6)}</a></p>
    </div>
    <button class="btn primary lp-cta-main" data-go="#/markets">Launch Ultron →</button>
  </section>`;
}


// ---------- Markets bottom sections (tail-simple layout): EVERY CLUB HAS A PRICE + ON THE FEED ----------
const mkShortDay = (ms) => { const d = new Date(ms); return `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${koTime(ms)}`; };
function mkClubRow(code) {
  const t = TEAMS[code];
  const nx = t.next || {};
  const ch = changePct(code, "m");
  const series = seriesOf(code, "m");
  const when = !nx.ko ? "" : nx.timeValid === false ? koDay(nx.ko) : mkShortDay(nx.ko);
  const status = clubStatusTag(code);
  return `<div class="mk-row">
    <a class="mk-club" href="#/club/${code}">${clubShield(code, "sm")}<span class="mk-club-t"><b>$${code}</b><small>${esc(t.name)}</small></span></a>
    <div class="mk-next"><span>${nx.opp ? `${nx.home === false ? "at" : "v"} ${esc(nx.opp)}` : "No match scheduled"}</span>${when ? `<small>${esc(when)}</small>` : ""}</div>
    <div class="mk-spark">${spark(series, 150, 40)}</div>
    <div class="mk-price"><b class="mono">$${fmt(livePrice(code))}</b><span class="mono ${ch >= 0 ? "up" : "down"}">${ch >= 0 ? "+" : ""}${fmt(ch)}%</span></div>
    <div class="mk-acts">${status && /paused|locked|live/i.test(status) ? `<span class="mk-status">${status}</span>` : ""}<button type="button" class="mk-ls long" data-trade="${code}:long">Long</button><button type="button" class="mk-ls short" data-trade="${code}:short">Short</button></div>
  </div>`;
}
function marketsClubsSection() {
  const leagues = ["All", ...new Set(MD.teams.map((x) => x.league))];
  const league = leagues.includes(S.league) ? S.league : "All";
  const list = CODES.filter((c) => league === "All" || TEAMS[c].league === league);
  const count = (l) => (l === "All" ? CODES.length : CODES.filter((c) => TEAMS[c].league === l).length);
  return `<section class="mk-sec" id="mk-clubs">
    <div class="mk-head">
      <div><h2 class="mk-title disp">EVERY CLUB HAS A PRICE.</h2><p class="mk-sub">Results move it. Think they'll do well, go long. Think they won't, go short.</p></div>
      <span class="mk-aside">Change over the past month</span>
    </div>
    <div class="mk-filters" role="group" aria-label="Filter clubs by league">${leagues.map((l) => `<button type="button" class="mk-pill ${league === l ? "on" : ""}" data-league="${esc(l)}" aria-pressed="${league === l}">${l === "All" ? "All clubs" : esc(l)} <span>${count(l)}</span></button>`).join("")}</div>
    <div class="mk-grid">${list.map(mkClubRow).join("")}</div>
    <p class="mk-foot">Prices are read live from the Ultron contract <a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.CONTRACT)}">${short(C.CONTRACT, 5)}</a> on Stellar testnet. Next matches are ${LIVE.ok ? "live from ESPN" : "from the saved ESPN snapshot"}; kickoffs in your time (${esc(tzName(Date.now()))}). Sparklines follow each club's price history, anchored to the live price.${S.chainErr ? ` <b class="down">Chain read failed: ${esc(S.chainErr)}</b>` : ""}</p>
  </section>`;
}
function marketsFeedSection() {
  const items = [];
  for (const code of CODES) for (const r of TEAMS[code].results || []) items.push({ code, ...r });
  items.sort((a, b) => b.t - a.t);
  const top = items.slice(0, 4);
  return `<section class="mk-sec" id="mk-feed">
    <div class="mk-head"><h2 class="mk-title disp">ON THE FEED.</h2><a class="mk-aside mk-link" href="#/feed">Open the feed</a></div>
    <div class="mk-feed">${top.map((r) => { const t = TEAMS[r.code]; const res = r.res === "W" ? "Win" : r.res === "L" ? "Loss" : "Draw";
      return `<a class="mk-post" href="#/feed">
        <div class="mk-post-who">${clubShield(r.code, "xs")}<b>${esc(t.name)}</b><span class="mk-post-badge">${clubShield(r.code, "xs")}<span>${r.code}</span></span><span class="mk-post-comp">${esc(r.comp || t.league)}</span></div>
        <p>${esc(t.name)} ${esc(r.score)} ${esc(r.opp)}${r.pens ? " (pens)" : ""}. ${r.home === false ? "Away" : "Home"} result, ${esc(matchDay(r))}.</p>
        <div class="mk-post-foot"><span class="mk-call ${r.pct >= 0 ? "up" : "down"}">$${r.code} ${res.toLowerCase()} ${r.pct > 0 ? "+" : ""}${fmt(r.pct)}%</span><span class="mk-post-tag">${res}</span></div>
      </a>`; }).join("")}</div>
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
  ${marketsClubsSection()}
  ${marketsFeedSection()}`;
  drawMatchChart("hero-chart", hero, chartState(hero, S.hz, S.hrange), livePrice(hero));
}

function ticketHTML(code) {
  const t = TEAMS[code];
  const tk = S.ticket;
  const price = livePrice(code);
  const side = tk.side;
  const amt = Number(tk.amount) || 0;
  const oc = ticketOutcomes(code);
  const move = (bps) => ticketOutcomePnl(code, bps);
  const nx = t.next || {};
  const club = S.clubs[code];
  const paused = isPaused(code);
  const locked = isKickoffLocked(code);
  const blocked = paused || locked;
  return `<aside class="ticket panel glass" id="ticket">
    <div class="seg ${side}" style="--n:2;--i:${side === "long" ? 0 : 1}"><div class="thumb"></div>
      <button class="${side === "long" ? "on" : ""}" data-side="long">LONG ↑</button>
      <button class="${side === "short" ? "on" : ""}" data-side="short">SHORT ↓</button></div>
    <div class="field"><label><span>Amount</span><span>Cash ${S.kp ? fmt(C.fromStroops(S.balance)) : "—"} USDC</span></label>
      <div class="amount glass-inner"><input id="amt" type="number" min="0" step="1" value="${esc(tk.amount)}" inputmode="decimal"/><span class="mono muted">USDC</span></div>
      <div class="quick">${[10, 25, 50].map((v) => `<button class="btn sm" data-amt="${v}">${v}</button>`).join("")}<button class="btn sm" data-amt="max">Max</button></div></div>
    <div class="field"><label><span>Multiplier</span><span class="mono" id="levlbl">${tk.lev}×</span></label>
      <input type="range" id="lev" min="1" max="30" value="${tk.lev}"/></div>
    <div class="field glass-inner" style="padding:8px 14px">
      <div class="kv"><span>Entry price</span><span class="mono">${fmt(price)}</span></div>
      <div class="kv"><span>Position size</span><span class="mono" id="tk-size">${fmt(amt * tk.lev)} USDC</span></div>
      <div class="kv"><span>If they win</span><span class="mono ${move(oc.win) >= 0 ? "up" : "down"}" id="tk-win">${move(oc.win) >= 0 ? "+" : ""}${fmt(move(oc.win))} USDC</span></div>
      <div class="kv"><span>If they draw</span><span class="mono ${move(oc.draw) >= 0 ? "up" : "down"}" id="tk-draw">${move(oc.draw) >= 0 ? "+" : ""}${fmt(move(oc.draw))} USDC</span></div>
      <div class="kv"><span>If they lose</span><span class="mono ${move(oc.lose) >= 0 ? "up" : "down"}" id="tk-lose">${move(oc.lose) >= 0 ? "+" : ""}${fmt(move(oc.lose))} USDC</span></div>
      <div class="kv"><span>Max slippage</span><span class="mono">${(tk.slip / 100).toFixed(1)}%</span></div>
    </div>
    ${locked ? '<div class="notice" style="margin-bottom:10px;border-color:rgba(245,158,11,.4);color:#F59E0B">Match in progress — trading locked until settlement</div>' : ""}
    <div class="field"><button class="btn block ${side}" id="place" ${blocked ? "disabled" : ""}>${paused ? "Trading is paused" : locked ? "Match in progress — locked" : `${side === "long" ? "Long" : "Short"} ${esc(t.name)} · ${fmt(amt, 0)} USDC`}</button></div>
    <div class="field"><div class="muted" style="font-size:12px;margin-bottom:3px">$${code} club address · CAP-84 muxed, passed to open_position to route this order</div><div class="waddr">${esc(C.CLUB_W[code])}</div></div>
    ${club ? `<div class="notice">Open interest ${fmt(Number(club.open_interest) / 1e7, 0)} / ${fmt(Number(club.max_oi) / 1e7, 0)} USDC${club.paused ? " · paused by oracle guard" : ""}</div>` : ""}
    <div class="field"><div class="muted" style="font-size:12px;margin-bottom:6px">Guard checks · real calls simulated against the live contract</div>
      <div class="quick" style="flex-wrap:wrap"><button class="btn sm" data-guard="price">Price moved</button><button class="btn sm" data-guard="full">Club is full</button><button class="btn sm" data-guard="paused">Paused</button><button class="btn sm" data-guard="max">Distinct clubs</button></div></div>
    ${!S.kp ? `<div class="notice">No wallet yet. Placing an order creates a demo wallet funded with testnet USDC for you.</div>` : ""}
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
          <div class="clubhead" style="margin-top:8px">${opponentShield(nx.opp, nx.oi, "sm")}<b>${nx.home === false ? "at" : "v"} ${esc(nx.opp || "—")}</b></div>
          <div class="muted" style="font-size:12.5px;margin-top:4px">${nx.comp ? esc(nx.comp) + " · " : ""}${koHTML(nx)}</div>
          <div class="prob">
            <div style="background:var(--long-tint)"><span class="muted">Win</span><b class="up">${Math.round((nx.pw || 0) * 100)}%</b><span class="mono" style="font-size:11px">${nx.win > 0 ? "+" : ""}${fmt(nx.win || 0)}%</span></div>
            <div style="background:rgba(255,255,255,.06)"><span class="muted">Draw</span><b style="color:#F59E0B">${Math.round((nx.pd || 0) * 100)}%</b><span class="mono" style="font-size:11px">${nx.draw > 0 ? "+" : ""}${fmt(nx.draw || 0)}%</span></div>
            <div style="background:var(--short-tint)"><span class="muted">Lose</span><b class="down">${Math.round((nx.pl || 0) * 100)}%</b><span class="mono" style="font-size:11px">${fmt(nx.lose || 0)}%</span></div>
          </div>
        </div>
        <div class="panel glass">
          <div class="kicker">Previous games</div>
          <div class="list" style="margin-top:8px">${(t.results || []).slice(0, 6).map((r) => `<div class="li glass-inner"><span class="tag ${r.res}">${r.res}</span>${opponentShield(r.opp, r.oi, "sm")}<div class="grow"><div style="font-size:13.5px">${esc(r.opp)}</div><div class="muted mono" style="font-size:11px">${esc(r.score)}${r.pens ? " pens" : ""} · ${esc(matchDay(r))}</div></div><span class="mono ${r.pct >= 0 ? "up" : "down"}" style="font-size:12px">${r.pct > 0 ? "+" : ""}${fmt(r.pct)}%</span></div>`).join("")}</div>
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
  return `<div class="actionstrip club">${voteHTML(code)}<div class="muted" style="font-size:12.5px">${isPaused(code) ? "Trading is paused on this club" : isKickoffLocked(code) ? "Match in progress — trading locked until settlement" : "Pick Long or Short in the trade ticket"}</div></div>`;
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
  const shortSide = isShort(p);
  const pnl = C.pnlAtPrice(BigInt(p.collateral), Number(p.leverage_x), BigInt(entry), BigInt(cur), shortSide);
  return { pnl: Number(pnl) / 1e7, shortSide };
}

function positionsTable(list, all = false) {
  if (!list.length) return `<div class="empty glass-inner">No positions yet.</div>`;
  return `<div class="postable" style="overflow-x:auto;max-width:100%"><table class="table"><thead><tr><th>#</th>${all ? "<th>Club</th>" : ""}<th>Side</th><th>Margin</th><th>Entry</th><th>Now</th><th>Est. PnL</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map((p) => { const code = ID2CODE[p.club_id]; const e = pnlEstimate(p); return `<tr>
    <td class="num">${p.id}</td>${all ? `<td><a href="#/club/${code}"><b>$${code}</b></a></td>` : ""}
    <td><span class="tag ${e.shortSide ? "L" : "W"}">${e.shortSide ? "SHORT" : "LONG"} ${p.leverage_x}×</span></td>
    <td class="num">${fmt(Number(p.collateral) / 1e7)} USDC</td>
    <td class="num">${fmt(Number(p.entry_price) / 1e7)}</td>
    <td class="num">${fmt(livePrice(code))}</td>
    <td class="num ${p.open ? (e.pnl >= 0 ? "up" : "down") : "muted"}">${p.open ? fmtPnl(e.pnl) : "—"}</td>
    <td>${p.open ? "Open · in Blend" : "Closed"}</td>
    <td>${p.open ? `<button class="btn sm" data-close="${p.id}">Close</button>` : ""}</td></tr>`; }).join("")}
  </tbody></table></div>`;
}

let pfTab = "positions";
let pfRange = "1m";

function pfOpened(p) {
  const t = Number(p.opened_at);
  if (!Number.isFinite(t) || t <= 0) return "";
  return new Date(t * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
function pfSideTag(p) {
  const sh = isShort(p);
  return `<span class="tp-badge ${sh ? "short" : "long"}">${sh ? "SHORT" : "LONG"} ${p.leverage_x}×</span>`;
}
function pfClub(code, p) {
  return `<a class="tp-club" href="#/club/${code}">${clubShield(code, "sm")}<b>$${code}</b>${p ? pfSideTag(p) : ""}</a>`;
}
function pfEmpty(title, copy, cta) {
  return `<div class="pf-empty" role="status"><b>${title}</b><p>${copy}</p>${cta}</div>`;
}

// "All gone at": the price where the contract's ±margin cap wipes out the whole margin.
// Long: entry × (1 − 1/lev); short: entry × (1 + 1/lev). A 1× long only loses everything at 0.
function pfGoneAt(p) {
  const entry = Number(p.entry_price) / 1e7;
  const lev = Number(p.leverage_x) || 1;
  return isShort(p) ? entry * (1 + 1 / lev) : Math.max(0, entry * (1 - 1 / lev));
}

// ---- Real close history from the market contract's position_closed events (Stellar testnet RPC) ----
// The Position struct stores no exit price or realized PnL, so closed-trade results come from the
// on-chain PositionClosed events (pnl, exit_price, ledger close time). Nothing is estimated or invented.
const pfHist = { trader: null, status: "idle", closes: new Map() };
async function pfRpc(method, params) {
  const res = await fetch(C.RPC_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || "RPC error");
  return j.result;
}
async function pfFetchCloses(trader) {
  const { xdr, scValToNative } = await import("@stellar/stellar-sdk");
  const parse = (b64) => xdr.ScVal.fromXDR(b64, "base64");
  const health = await pfRpc("getHealth", {});
  const latest = Number(health.latestLedger), oldest = Number(health.oldestLedger) + 1;
  const out = new Map();
  const take = (events) => {
    for (const e of events || []) {
      const topic = (e.topic || []).map((t) => scValToNative(parse(t)));
      if (String(topic[0]) !== "position_closed" || String(topic[1]) !== trader) continue;
      const v = scValToNative(parse(e.value));
      out.set(String(v.position_id), { pnl: Number(v.pnl) / 1e7, exit: Number(v.exit_price) / 1e7, payout: Number(v.payout) / 1e7, t: Date.parse(e.ledgerClosedAt), tx: e.txHash });
    }
  };
  const filters = [{ type: "contract", contractIds: [C.CONTRACT] }];
  // The RPC scans a bounded ledger window per request, so walk back in `7,000-ledger windows and follow cursors.
  const STEP = 7000;
  for (let end = latest; end >= oldest; end -= STEP) {
    const start = Math.max(oldest, end - STEP + 1);
    let r = await pfRpc("getEvents", { startLedger: start, filters, pagination: { limit: 1000 } });
    take(r.events);
    let guard = 0;
    while (r.cursor && (r.events || []).length && guard++ < 40) {
      const n = await pfRpc("getEvents", { filters, pagination: { cursor: r.cursor, limit: 1000 } });
      if (!(n.events || []).length || n.cursor === r.cursor) break;
      take(n.events);
      r = n;
    }
    if (start === oldest) break;
  }
  return out;
}
function pfEnsureHistory() {
  if (!S.kp) return;
  const trader = S.kp.publicKey();
  if (pfHist.trader === trader && pfHist.status !== "idle") return;
  pfHist.trader = trader; pfHist.status = "loading"; pfHist.closes = new Map();
  pfFetchCloses(trader).then((closes) => {
    if (pfHist.trader !== trader) return;
    pfHist.closes = closes; pfHist.status = "ok";
  }).catch((e) => { console.warn("portfolio history", e); if (pfHist.trader === trader) pfHist.status = "error"; })
    .then(() => { if (S.route.page === "portfolio") render(); });
}

const PF_RANGES = { "1w": { ms: 7 * 86400e3, label: "What you made in 7 days" }, "1m": { ms: 30 * 86400e3, label: "What you made in 30 days" }, all: { ms: null, label: "What you made all time" } };
const pfDay = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const pfCls = (n) => (Math.abs(n) < 0.005 ? "" : n > 0 ? "up" : "down");
const pfMoney = (n) => (n < -0.005 ? "−" : "") + "$" + fmt(Math.abs(n));
const pfSignedMoney = (n) => { const z = Math.abs(n) < 0.005; return (z || n > 0 ? "+" : "−") + "$" + fmt(z ? 0 : Math.abs(n)); };

function pfWindowStart(closed, now) {
  const rg = PF_RANGES[pfRange] || PF_RANGES["1m"];
  if (rg.ms) return now - rg.ms;
  const firsts = [...closed.filter((p) => p.close).map((p) => p.close.t), ...S.positions.map((p) => Number(p.opened_at) * 1000).filter((t) => t > 0)];
  return firsts.length ? Math.min(...firsts) - 86400e3 : now - 30 * 86400e3;
}

// Step curve of realized PnL inside the window (0 at the window start), ending at realized-in-window + open PnL now.
function pfChart(closed, openPnl, hasWallet) {
  const now = Date.now();
  const rg = PF_RANGES[pfRange] || PF_RANGES["1m"];
  const start = pfWindowStart(closed, now);
  const known = closed.filter((p) => p.close).sort((a, b) => a.close.t - b.close.t);
  let cum = 0;
  const pts = [{ t: start, v: 0 }];
  for (const p of known) {
    if (p.close.t < start || p.close.t > now) continue;
    cum += p.close.pnl;
    pts.push({ t: p.close.t, v: cum });
  }
  const endV = cum + openPnl;
  pts.push({ t: now, v: endV });
  const W = 800, H = 230, padT = 18, padB = 18;
  const vals = pts.map((p) => p.v);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  if (hi - lo < 1e-9) { hi = 1; lo = -1; }
  const span = hi - lo; lo -= span * 0.12; hi += span * 0.12;
  const X = (t) => ((t - start) / Math.max(1, now - start)) * W;
  const Y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  let d = `M${X(pts[0].t).toFixed(1)},${Y(pts[0].v).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) d += ` L${X(pts[i].t).toFixed(1)},${Y(pts[i - 1].v).toFixed(1)} L${X(pts[i].t).toFixed(1)},${Y(pts[i].v).toFixed(1)}`;
  const neg = endV < -0.005;
  const col = neg ? "#E11D48" : "#22C55E";
  const y0 = Y(0).toFixed(1);
  const flat = pts.every((p) => Math.abs(p.v) < 0.005);
  return { period: endV, html: `<div class="tp-chart">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(rg.label)}: ${pfSignedMoney(endV)}">
      <defs><linearGradient id="tpfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity="${flat ? ".08" : ".26"}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
      <line x1="0" x2="${W}" y1="${y0}" y2="${y0}" stroke="#3A404A" stroke-width="1" stroke-dasharray="4 5" vector-effect="non-scaling-stroke"/>
      <path d="${d} L${W},${H} L0,${H} Z" fill="url(#tpfill)"/>
      <path d="${d}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <span class="tp-dot" style="left:calc(${(X(now) / W * 100).toFixed(2)}% - 5px);top:calc(${(Y(endV) / H * 100).toFixed(2)}% - 5px);background:${col};box-shadow:0 0 0 4px ${neg ? "rgba(225,29,72,.22)" : "rgba(34,197,94,.22)"},0 0 14px ${col}"></span>
    <div class="tp-x"><span>${pfDay(start)}</span><span>Now</span></div>
    ${hasWallet && pfHist.status === "loading" && closed.length ? `<div class="tp-chart-note muted">Loading closed-trade history from the contract…</div>` : ""}
    ${hasWallet && pfHist.status === "error" && closed.length ? `<div class="tp-chart-note muted">Closed-trade history could not be read from testnet RPC right now.</div>` : ""}
  </div>` };
}

function pfRow(p, closedRow) {
  const code = ID2CODE[p.club_id];
  const margin = Number(p.collateral) / 1e7;
  const sh = isShort(p);
  let pnl = null, worth = null, priceNow = null, pct = null;
  if (!closedRow) {
    pnl = pnlEstimate(p).pnl; worth = margin + pnl; priceNow = livePrice(code);
  } else if (p.close) {
    pnl = p.close.pnl; worth = margin + pnl; priceNow = p.close.exit;
  }
  if (pnl !== null && margin > 0) pct = (pnl / margin) * 100;
  return { p, code, margin, sh, pnl, worth, priceNow, pct, gone: pfGoneAt(p) };
}

function pfPositionsView(open, hasWallet) {
  if (!hasWallet) return pfEmpty("Your portfolio starts here", "Create a demo wallet in one click to get 1,000 testnet USDC and start trading clubs.", `<button class="btn sm primary" data-demo title="${DEMO_TIP}">Try demo wallet</button>`);
  if (!open.length) return pfEmpty("No open positions", "Pick a club and go long or short. Your margin earns Blend yield while the trade is open.", `<a class="btn sm primary" href="#/markets">Explore markets →</a>`);
  const rows = open.map((p) => pfRow(p, false));
  const tw = rows.reduce((a, r) => a + r.worth, 0), tp = rows.reduce((a, r) => a + r.pnl, 0), tm = rows.reduce((a, r) => a + r.margin, 0);
  const tpct = tm > 0 ? (tp / tm) * 100 : 0;
  const profit = (r) => `<span class="${pfCls(r.pnl)}">${pfSignedMoney(r.pnl)}</span> <span class="tp-pct ${pfCls(r.pnl)}">${fmtPnl(r.pct)}%</span>`;
  const share = (r) => `<button type="button" class="tp-act" data-pfshare="${r.p.id}">Share</button>`;
  const table = `<div class="tp-tablewrap"><table class="tp-table"><thead><tr><th>Club</th><th>Worth</th><th>Profit</th><th>Entry</th><th>Price now</th><th>All gone at</th><th></th></tr></thead><tbody>
  ${rows.map((r) => `<tr class="${r.sh ? "short" : "long"}">
    <td class="tp-c-club">${pfClub(r.code, r.p)}</td>
    <td class="mono">${pfMoney(r.worth)}</td>
    <td class="mono">${profit(r)}</td>
    <td class="mono">${fmt(Number(r.p.entry_price) / 1e7)}</td>
    <td class="mono">${fmt(r.priceNow)}</td>
    <td class="mono">${fmt(r.gone)}</td>
    <td class="tp-c-act">${share(r)}<button type="button" class="tp-act" data-close="${r.p.id}">Close</button></td></tr>`).join("")}
  </tbody><tfoot><tr><td>${rows.length} position${rows.length === 1 ? "" : "s"}</td><td class="mono">${pfMoney(tw)}</td><td class="mono"><span class="${pfCls(tp)}">${pfSignedMoney(tp)}</span> <span class="tp-pct ${pfCls(tp)}">${fmtPnl(tpct)}%</span></td><td colspan="4"></td></tr></tfoot></table></div>`;
  const cards = `<div class="tp-cards">${rows.map((r) => `<article class="tp-card ${r.sh ? "short" : "long"}">
    <div class="tp-card-top">${pfClub(r.code, r.p)}<span class="mono tp-card-profit">${profit(r)}</span></div>
    <dl class="tp-card-grid">
      <div><dt>Worth</dt><dd class="mono">${pfMoney(r.worth)}</dd></div>
      <div><dt>Entry</dt><dd class="mono">${fmt(Number(r.p.entry_price) / 1e7)}</dd></div>
      <div><dt>Price now</dt><dd class="mono">${fmt(r.priceNow)}</dd></div>
      <div><dt>All gone at</dt><dd class="mono">${fmt(r.gone)}</dd></div>
    </dl>
    <div class="tp-card-foot"><span class="muted mono">#${r.p.id}${pfOpened(r.p) ? " · " + esc(pfOpened(r.p)) : ""}</span><span class="tp-card-btns">${share(r)}<button type="button" class="tp-act" data-close="${r.p.id}">Close</button></span></div>
  </article>`).join("")}
  <div class="tp-card-total"><span>${rows.length} position${rows.length === 1 ? "" : "s"}</span><span class="mono">${pfMoney(tw)}</span><span class="mono"><span class="${pfCls(tp)}">${pfSignedMoney(tp)}</span> <span class="tp-pct ${pfCls(tp)}">${fmtPnl(tpct)}%</span></span></div></div>`;
  return table + cards;
}

function pfPastView(closed, hasWallet) {
  if (!hasWallet) return pfEmpty("No wallet yet", "Create a demo wallet to see trades you closed, read straight from the contract.", `<button class="btn sm primary" data-demo title="${DEMO_TIP}">Try demo wallet</button>`);
  if (!closed.length) return pfEmpty("No closed positions yet", "Positions you close will be listed here, read straight from the contract.", `<a class="btn sm" href="#/markets">Explore markets →</a>`);
  const rows = closed.map((p) => pfRow(p, true));
  const dash = `<span class="muted">—</span>`;
  const when = (r) => (r.p.close ? new Date(r.p.close.t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : pfHist.status === "loading" ? "…" : "—");
  const profit = (r) => (r.pnl === null ? dash : `<span class="${pfCls(r.pnl)}">${pfSignedMoney(r.pnl)}</span> <span class="tp-pct ${pfCls(r.pnl)}">${fmtPnl(r.pct)}%</span>`);
  const known = rows.filter((r) => r.pnl !== null);
  const tp = known.reduce((a, r) => a + r.pnl, 0), tm = known.reduce((a, r) => a + r.margin, 0), tw = known.reduce((a, r) => a + r.worth, 0);
  const txLink = (r) => (r.p.close ? `<a class="tp-act" target="_blank" rel="noopener" href="${C.EXPLORER_TX(r.p.close.tx)}">Tx ↗</a>` : `<span class="muted mono">#${r.p.id}</span>`);
  const table = `<div class="tp-tablewrap"><table class="tp-table"><thead><tr><th>Club</th><th>Worth</th><th>Profit</th><th>Entry</th><th>Exit price</th><th>Closed</th><th></th></tr></thead><tbody>
  ${rows.map((r) => `<tr class="${r.sh ? "short" : "long"}">
    <td class="tp-c-club">${pfClub(r.code, r.p)}</td>
    <td class="mono">${r.worth === null ? dash : pfMoney(r.worth)}</td>
    <td class="mono">${profit(r)}</td>
    <td class="mono">${fmt(Number(r.p.entry_price) / 1e7)}</td>
    <td class="mono">${r.priceNow === null ? dash : fmt(r.priceNow)}</td>
    <td class="mono muted">${esc(when(r))}</td>
    <td class="tp-c-act">${txLink(r)}</td></tr>`).join("")}
  </tbody><tfoot><tr><td>${rows.length} past trade${rows.length === 1 ? "" : "s"}</td><td class="mono">${known.length ? pfMoney(tw) : "—"}</td><td class="mono">${known.length ? `<span class="${pfCls(tp)}">${pfSignedMoney(tp)}</span> <span class="tp-pct ${pfCls(tp)}">${fmtPnl(tm > 0 ? (tp / tm) * 100 : 0)}%</span>` : "—"}</td><td colspan="4"></td></tr></tfoot></table></div>`;
  const cards = `<div class="tp-cards">${rows.map((r) => `<article class="tp-card ${r.sh ? "short" : "long"}">
    <div class="tp-card-top">${pfClub(r.code, r.p)}<span class="mono tp-card-profit">${profit(r)}</span></div>
    <dl class="tp-card-grid">
      <div><dt>Worth</dt><dd class="mono">${r.worth === null ? dash : pfMoney(r.worth)}</dd></div>
      <div><dt>Entry</dt><dd class="mono">${fmt(Number(r.p.entry_price) / 1e7)}</dd></div>
      <div><dt>Exit price</dt><dd class="mono">${r.priceNow === null ? dash : fmt(r.priceNow)}</dd></div>
      <div><dt>Margin</dt><dd class="mono">${fmt(r.margin)}</dd></div>
    </dl>
    <div class="tp-card-foot"><span class="muted mono">#${r.p.id}${r.p.close ? " · closed " + esc(when(r)) : ""}</span>${txLink(r)}</div>
  </article>`).join("")}
  <div class="tp-card-total"><span>${rows.length} past trade${rows.length === 1 ? "" : "s"}</span><span class="mono">${known.length ? pfMoney(tw) : "—"}</span><span class="mono">${known.length ? `<span class="${pfCls(tp)}">${pfSignedMoney(tp)}</span>` : "—"}</span></div></div>`;
  const note = pfHist.status === "loading" ? `<p class="tp-note muted">Reading close results from the contract's position_closed events…</p>`
    : known.length < rows.length ? `<p class="tp-note muted">Close results come from the contract's position_closed events. Testnet RPC keeps about 7 days of events, so older closes show “—”.</p>` : "";
  return note + table + cards;
}

function pfBlendView() {
  const pool = C.BLEND_POOL || "";
  const dash = "—";
  return `<div class="tp-blend">
    <p class="muted tp-blend-copy">Margin on open positions is supplied to the Blend v2 testnet pool and withdrawn with accrued interest when you close.</p>
    <div class="tp-blend-stats">
      <div><span class="tp-label">Market bTokens</span><b class="mono">${S.blendB === null ? dash : fmt(Number(S.blendB) / 1e7, 4)}</b><small class="muted">held by the market for all traders</small></div>
      <div><span class="tp-label">USDC b_rate</span><b class="mono">${S.blendReserve ? (Number(S.blendReserve.data.b_rate) / 1e12).toFixed(7) : dash}</b><small class="muted">Blend supply index</small></div>
    </div>
    <div class="tp-blend-pool"><span class="tp-label">Blend pool</span><a class="mono" href="${C.EXPLORER_CONTRACT(pool)}" target="_blank" rel="noopener" title="${pool}">${short(pool, 6)} ↗</a></div>
  </div>`;
}

function renderPortfolio() {
  ensureSettlements();
  const hasWallet = !!S.kp;
  if (hasWallet) pfEnsureHistory();
  const closes = hasWallet && pfHist.trader === S.kp.publicKey() ? pfHist.closes : new Map();
  const all = S.positions.map((p) => ({ ...p, close: closes.get(String(p.id)) || null }));
  const open = all.filter((p) => p.open).reverse();
  const closed = all.filter((p) => !p.open).reverse();
  const cash = hasWallet ? C.fromStroops(S.balance) : 0;
  const margin = open.reduce((a, p) => a + Number(p.collateral) / 1e7, 0);
  const openPnl = open.reduce((a, p) => a + pnlEstimate(p).pnl, 0);
  const realized = closed.reduce((a, p) => a + (p.close ? p.close.pnl : 0), 0);
  const made = realized + openPnl;
  const equity = cash + margin + openPnl;
  const base = equity - made;
  const madePct = base > 0.005 ? (made / base) * 100 : 0;
  const inOpen = margin + openPnl;
  const dash = "—";
  const tab = ["positions", "past", "blend"].includes(pfTab) ? pfTab : "positions";
  const rg = PF_RANGES[pfRange] || PF_RANGES["1m"];
  const chart = pfChart(closed, openPnl, hasWallet);

  let body;
  if (tab === "past") body = pfPastView(closed, hasWallet);
  else if (tab === "blend") body = pfBlendView();
  else body = pfPositionsView(open, hasWallet);

  const cands = [];
  for (const p of closed) if (p.close) cands.push({ pnl: p.close.pnl, code: ID2CODE[p.club_id] });
  for (const p of open) cands.push({ pnl: pnlEstimate(p).pnl, code: ID2CODE[p.club_id] });
  cands.sort((a, b) => b.pnl - a.pnl);
  const best = cands[0];
  const clubsTraded = new Set(all.map((p) => p.club_id)).size;

  app.innerHTML = `<div class="tp">
  <div class="tp-main">
    <div class="tp-head">
      <div class="tp-head-l">
        <div class="tp-kicker">Portfolio</div>
        <div class="tp-total mono">${hasWallet ? pfMoney(equity) : dash}</div>
        <div class="tp-made mono"><span class="${hasWallet ? pfCls(made) : ""}">${hasWallet ? `${pfSignedMoney(made)} (${fmtPnl(madePct)}%)` : dash}</span> <span class="muted">made so far</span></div>
      </div>
      <div class="tp-ranges" role="group" aria-label="Chart range">
        ${[["1w", "1W"], ["1m", "1M"], ["all", "All"]].map(([k, l]) => `<button type="button" class="tp-range ${pfRange === k ? "on" : ""}" data-pfrange="${k}" aria-pressed="${pfRange === k}">${l}</button>`).join("")}
      </div>
    </div>

    <div class="tp-charthead"><span class="muted">${rg.label}</span><span class="mono ${hasWallet ? pfCls(chart.period) : "muted"}">${hasWallet ? pfSignedMoney(chart.period) : dash}</span></div>
    ${chart.html}

    <div class="tp-tabs" role="tablist" aria-label="Portfolio sections">
      <button type="button" role="tab" class="tp-tab ${tab === "positions" ? "on" : ""}" aria-selected="${tab === "positions"}" data-pftab="positions">Positions <sup>${hasWallet ? open.length : 0}</sup></button>
      <button type="button" role="tab" class="tp-tab ${tab === "past" ? "on" : ""}" aria-selected="${tab === "past"}" data-pftab="past">Past trades <sup>${hasWallet ? closed.length : 0}</sup></button>
      <button type="button" role="tab" class="tp-tab ${tab === "blend" ? "on" : ""}" aria-selected="${tab === "blend"}" data-pftab="blend">Blend Yield</button>
    </div>
    <div class="tp-panel" role="tabpanel">${body}</div>
  </div>

  <aside class="tp-side-col">
    <section class="tp-box">
      <div class="tp-kv"><span class="muted">Cash to trade</span><b class="mono">${hasWallet ? pfMoney(cash) : dash}</b></div>
      <div class="tp-kv"><span class="muted">In open trades</span><b class="mono">${hasWallet ? pfMoney(inOpen) : dash}</b></div>
      <div class="tp-btns">
        ${hasWallet ? `<button type="button" class="tp-btn primary" id="refund">Get USDC</button>` : `<button type="button" class="tp-btn primary" data-demo title="${DEMO_TIP}">Connect</button>`}
        <a class="tp-btn" href="#/markets">Trade</a>
      </div>
    </section>
    <section class="tp-box">
      <div class="tp-box-title">Your numbers</div>
      <div class="tp-kv"><span class="muted">Open trades</span><b class="mono">${hasWallet ? open.length : dash}</b></div>
      <div class="tp-kv"><span class="muted">Best trade</span><b class="mono">${hasWallet && best ? `<span class="${pfCls(best.pnl)}">${pfSignedMoney(best.pnl)}</span> <span class="tp-best-club">$${best.code}</span>` : dash}</b></div>
      <div class="tp-kv"><span class="muted">Clubs traded</span><b class="mono">${hasWallet ? `${clubsTraded} / ${CODES.length}` : dash}</b></div>
      ${hasWallet ? `<a class="tp-wallet mono" href="#/you" title="Wallet, contracts and proof details">${short(S.kp.publicKey(), 6)} →</a>` : ""}
    </section>
  </aside>
  </div>
  ${verifiedPnlBlock()}
  ${verifiedSettlementsBlock()}`;
}

function pfShareText(id) {
  const p = S.positions.find((x) => String(x.id) === String(id));
  if (!p) return "";
  const r = pfRow({ ...p }, false);
  return `$${r.code} ${r.sh ? "SHORT" : "LONG"} ${p.leverage_x}× on Ultron · worth ${pfMoney(r.worth)} · profit ${pfSignedMoney(r.pnl)} (${fmtPnl(r.pct)}%) · entry ${fmt(Number(p.entry_price) / 1e7)} · now ${fmt(r.priceNow)} · all gone at ${fmt(r.gone)}`;
}
async function pfShare(btn) {
  const text = pfShareText(btn.dataset.pfshare);
  if (!text) return;
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch {}
    ta.remove();
  }
  btn.textContent = "Copied"; btn.classList.add("copied");
  setTimeout(() => { btn.textContent = "Share"; btn.classList.remove("copied"); }, 1400);
}


// ---- Verified on-chain proof, visible with no wallet ----
// Closed rows are the real testnet closes in README.md and CLAIMS.md.
// Settlement rows start from the verified get_settlement records, then refresh from the live contract.
const PROOF_CLOSES = [
  { id: 20, code: "LIV", side: "Long", lev: 5, margin: 50, entry: 1345032000, exit: 1317189837, pnl: -5.1750001, yld: 0.0041120, payout: 44.8291119, tx: "aa6cfe9418eea8537ed280ff628f7ed355fe02754fbe7d6b464f8ee601f6a4f3", note: "Liverpool 1–1 Hull City" },
  { id: 21, code: "LIV", side: "Short", lev: 5, margin: 50, entry: 1345032000, exit: 1317189837, pnl: 5.1750001, yld: 0.0041097, payout: 55.1791098, tx: "dfa30720d99cc4ed290406f22f6e86d86fc67903ef72f54ca3da75f829ba1940", note: "Liverpool 1–1 Hull City" },
  { id: 1, code: "ARS", side: "Long", lev: 5, margin: 100, entry: 3623500000, exit: 3768440000, pnl: 20, yld: 0.0000527, payout: 120.0000527, tx: "bcbe22d52cfc1feea9a4db2c59eaeee22a83223a1fa6abd4cd64908fb7712fed", note: "Arsenal 3–2 Manchester United" },
  { id: 2, code: "ARS", side: "Short", lev: 5, margin: 100, entry: 3623500000, exit: 3768440000, pnl: -20, yld: 0.0000526, payout: 80.0000526, tx: "ae8410d075dab9a260fa6c6d99f19ad50693fffc6db990424621f145affb002a", note: "Arsenal 3–2 Manchester United" },
];
const PROOF_SETTLEMENTS = [
  { club: "LIV", clubId: 2, matchId: 401879194, score: "5–2 at Aston Villa", res: "W", old: 1317189837, neu: 1371062901, bps: 409, tx: "e44d4962fe1ce0f33eef67f6a5959ad6217bda92f647174abb554a3cc40e2b70", settledAt: 1798669922 },
  { club: "CHE", clubId: 4, matchId: 401879189, score: "4–0 at Ipswich", res: "W", old: 764788830, neu: 784673339, bps: 260, tx: "61366195586eb211603bf195dc04f32506fc5c8bd3323d858252e1002e492526", settledAt: 1798669907 },
  { club: "ARS", clubId: 1, matchId: 401879191, score: "2–1 at Fulham", res: "W", old: 3680635348, neu: 3765658024, bps: 231, tx: "1ae9d7dd2915f3b3155d33e0ae394c5bab6acba053a001a3c21529c4987be72e", settledAt: 1798669892 },
  { club: "MCI", clubId: 3, matchId: 401879192, score: "0–0 at Everton", res: "D", old: 1977606360, neu: 1944778094, bps: -166, tx: "010b4ba2f13f0786df56b441f78eb4f28553c773feb6a4e5d31fbfc19d70e72e", settledAt: 1798635792 },
  { club: "CHE", clubId: 4, matchId: 401878736, score: "3–1 at Coventry", res: "W", old: 744900000, neu: 764788830, bps: 267, tx: "055542bc412ae95c6b473b731341ad752ae31bf681a4b4f42047430b7d2dfa10", settledAt: 1798488511 },
  { club: "MCI", clubId: 3, matchId: 401878732, score: "2–1 at Newcastle", res: "W", old: 1917400000, neu: 1977606360, bps: 314, tx: "5e646aaead95dcd12401cfdf17f5813bf2f5683836f21ec4b64dbbaf650d85cd", settledAt: 1798488501 },
  { club: "ARS", clubId: 1, matchId: 401878735, score: "1–1 at Crystal Palace", res: "D", old: 3768440000, neu: 3680635348, bps: -233, tx: "8ad9e4f4935f0e1410bbf27a3c2b952cdb507217ed31b1e00a8cdc79031633a3", settledAt: 1798488486 },
  { club: "LIV", clubId: 2, matchId: 401878733, score: "1–1 vs Hull City", res: "D", old: 1345032000, neu: 1317189837, bps: -207, tx: "4c4e1cd6b69b9da4ebbc4508b1f966a0429416ee36d368b05d36d6befd77804e", settledAt: 1798313360 },
];
const settleLive = { status: "idle", rows: PROOF_SETTLEMENTS.map((r) => ({ ...r })) };

function proofPrice(stroops) {
  const n = Number(stroops) / 1e7;
  let s = n.toFixed(7).replace(/0+$/, "");
  const dec = s.split(".")[1] || "";
  if (dec.length < 4) s = n.toFixed(4);
  if (s.endsWith(".")) s = s.slice(0, -1);
  return s;
}
function proofNum(n, signed) {
  const v = Number(n);
  const z = Math.abs(v) < 1e-12;
  let s = Math.abs(v).toFixed(7).replace(/0+$/, "");
  const dec = s.split(".")[1] || "";
  if (dec.length < 2) s = Math.abs(v).toFixed(2);
  if (s.endsWith(".")) s += "00";
  const sign = signed ? (z || v > 0 ? "+" : "−") : (v < 0 ? "−" : "");
  return sign + s;
}
function proofWhen(ts) {
  const ms = Number(ts) * 1000;
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms);
  const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Lagos" });
  return day + " " + time + " WAT";
}
const proofTx = (hash) => `<a class="tp-act" target="_blank" rel="noopener" href="${C.EXPLORER_TX(hash)}">Tx ↗</a>`;
function bpsFromPrices(oldP, newP) {
  const o = Number(oldP);
  if (!o) return 0;
  return Math.round(((Number(newP) - o) / o) * 10000);
}
function bpsLabel(bps) {
  const n = Number(bps) || 0;
  return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n) + " bps";
}

async function ensureSettlements() {
  if (settleLive.status !== "idle") return;
  settleLive.status = "loading";
  try {
    const next = [];
    for (const base of PROOF_SETTLEMENTS) {
      const live = await C.read("get_settlement", [C.scU64(base.matchId), C.scU32(base.clubId)]);
      if (!live || live.match_id == null) { next.push({ ...base }); continue; }
      const old = Number(live.old_price);
      const neu = Number(live.new_price);
      next.push({
        ...base,
        old,
        neu,
        bps: bpsFromPrices(old, neu),
        settledAt: Number(live.settled_at) || base.settledAt,
        goalsFor: Number(live.goals_for),
        goalsAgainst: Number(live.goals_against),
        live: true,
      });
    }
    settleLive.rows = next;
    settleLive.status = "ok";
  } catch {
    settleLive.rows = PROOF_SETTLEMENTS.map((r) => ({ ...r }));
    settleLive.status = "fallback";
  }
  if (S.route.page === "feed" || S.route.page === "portfolio") render();
}

function verifiedPnlBlock() {
  const rows = PROOF_CLOSES;
  const table = `<div class="tp-tablewrap"><table class="tp-table vf-table"><thead><tr>
    <th>Club</th><th>Side</th><th>Leverage</th><th>Margin</th><th>Entry → Exit</th><th>Realized P&amp;L</th><th>Blend yield</th><th>Payout</th><th></th>
  </tr></thead><tbody>
  ${rows.map((r) => {
    const sh = r.side === "Short";
    return `<tr class="${sh ? "short" : "long"}">
      <td class="tp-c-club"><a class="tp-club" href="#/club/${r.code}">${clubShield(r.code, "sm")}<b>$${r.code}</b></a><div class="vf-note muted">${esc(r.note)} · #${r.id}</div></td>
      <td><span class="tp-badge ${sh ? "short" : "long"}">${sh ? "SHORT" : "LONG"}</span></td>
      <td class="mono">${r.lev}×</td>
      <td class="mono">${proofNum(r.margin)} USDC</td>
      <td class="mono">${proofPrice(r.entry)} → ${proofPrice(r.exit)}</td>
      <td class="mono ${pfCls(r.pnl)}">${proofNum(r.pnl, true)} USDC</td>
      <td class="mono">+${proofNum(r.yld)}</td>
      <td class="mono">${proofNum(r.payout)} USDC</td>
      <td class="tp-c-act">${proofTx(r.tx)}</td>
    </tr>`;
  }).join("")}
  </tbody></table></div>`;
  const cards = `<div class="tp-cards vf-cards">${rows.map((r) => {
    const sh = r.side === "Short";
    return `<article class="tp-card ${sh ? "short" : "long"}">
      <div class="tp-card-top"><a class="tp-club" href="#/club/${r.code}">${clubShield(r.code, "sm")}<b>$${r.code}</b></a><span class="tp-badge ${sh ? "short" : "long"}">${sh ? "SHORT" : "LONG"} ${r.lev}×</span><span class="mono tp-card-profit ${pfCls(r.pnl)}">${proofNum(r.pnl, true)}</span></div>
      <div class="vf-note muted">${esc(r.note)} · #${r.id}</div>
      <dl class="tp-card-grid">
        <div><dt>Margin</dt><dd class="mono">${proofNum(r.margin)} USDC</dd></div>
        <div><dt>Payout</dt><dd class="mono">${proofNum(r.payout)} USDC</dd></div>
        <div><dt>Entry</dt><dd class="mono">${proofPrice(r.entry)}</dd></div>
        <div><dt>Exit</dt><dd class="mono">${proofPrice(r.exit)}</dd></div>
        <div><dt>Blend yield</dt><dd class="mono">+${proofNum(r.yld)}</dd></div>
      </dl>
      <div class="tp-card-foot"><span class="muted">Realized P&amp;L <span class="mono ${pfCls(r.pnl)}">${proofNum(r.pnl, true)} USDC</span></span>${proofTx(r.tx)}</div>
    </article>`;
  }).join("")}</div>`;
  return `<section class="vf" aria-labelledby="vf-pnl">
    <div class="vf-head">
      <h2 id="vf-pnl">Verified Testnet P&amp;L (Settled On-Chain)</h2>
      <p class="muted">Real closed trades on this Stellar Testnet contract: the live Liverpool 1–1 Hull City settlement and the Arsenal proof closes, so match-driven profit and loss can be checked without waiting for kickoff.</p>
    </div>
    ${table}${cards}
  </section>`;
}

function verifiedSettlementsBlock() {
  const rows = settleLive.rows;
  const source = settleLive.status === "ok"
    ? "Read live from get_settlement on Stellar Testnet."
    : settleLive.status === "loading"
      ? "Showing the verified on-chain records while get_settlement is read from Stellar Testnet."
      : "Verified get_settlement records from Stellar Testnet.";
  const table = `<div class="tp-tablewrap"><table class="tp-table vf-table"><thead><tr>
    <th>Club</th><th>Match</th><th>Old → New price</th><th>Move</th><th>Settled</th><th></th>
  </tr></thead><tbody>
  ${rows.map((r) => `<tr class="${r.bps < 0 ? "short" : "long"}">
    <td class="tp-c-club"><a class="tp-club" href="#/club/${r.club}">${clubShield(r.club, "sm")}<b>$${r.club}</b></a></td>
    <td>${esc(r.score)}</td>
    <td class="mono">${proofPrice(r.old)} → ${proofPrice(r.neu)}</td>
    <td class="mono ${r.bps > 0 ? "up" : r.bps < 0 ? "down" : ""}">${bpsLabel(r.bps)}</td>
    <td class="mono muted">${esc(proofWhen(r.settledAt))}</td>
    <td class="tp-c-act">${proofTx(r.tx)}</td>
  </tr>`).join("")}
  </tbody></table></div>`;
  const cards = `<div class="tp-cards vf-cards">${rows.map((r) => `<article class="tp-card ${r.bps < 0 ? "short" : "long"}">
    <div class="tp-card-top"><a class="tp-club" href="#/club/${r.club}">${clubShield(r.club, "sm")}<b>$${r.club}</b></a><span class="mono tp-card-profit ${r.bps > 0 ? "up" : r.bps < 0 ? "down" : ""}">${bpsLabel(r.bps)}</span></div>
    <p class="vf-score">${esc(r.score)}</p>
    <dl class="tp-card-grid">
      <div><dt>Old price</dt><dd class="mono">${proofPrice(r.old)}</dd></div>
      <div><dt>New price</dt><dd class="mono">${proofPrice(r.neu)}</dd></div>
    </dl>
    <div class="tp-card-foot"><span class="muted mono">${esc(proofWhen(r.settledAt))}</span>${proofTx(r.tx)}</div>
  </article>`).join("")}</div>`;
  return `<section class="vf vf-feed" aria-labelledby="vf-settle">
    <div class="vf-head">
      <h2 id="vf-settle">Verified On-Chain Settlements</h2>
      <p class="muted">${source} Each row is a real 2-of-2 settlement stored by this contract, with the price before and after.</p>
    </div>
    ${table}${cards}
  </section>`;
}

function renderFeed() {
  ensureSettlements();
  const items = [];
  for (const code of CODES) for (const r of TEAMS[code].results.slice(0, 3)) items.push({ code, ...r });
  items.sort((a, b) => b.t - a.t);
  app.innerHTML = `${verifiedSettlementsBlock()}<div class="section-title"><h2>Feed</h2><span class="muted" style="font-size:13px">Results and how they moved each club</span></div>
  <div class="feed"><div>${items.slice(0, 18).map((r) => { const t = TEAMS[r.code]; return `<article class="post glass">
    <div class="who">${clubShield(r.code, "sm")}<b>${r.code}</b><span class="muted" style="font-size:12.5px">${esc(matchDay(r))}</span><span class="tag ${r.res}" style="margin-left:auto">${r.res === "W" ? "WIN" : r.res === "L" ? "LOSS" : "DRAW"}</span></div>
    <p style="margin:10px 0 4px;font-size:16px">${esc(t.name)} ${esc(r.score)} ${esc(r.opp)}${r.pens ? " (pens)" : ""}</p>${r.comp ? `<div class="muted" style="font-size:12px">${esc(r.comp)} · ${r.home === false ? "away" : "home"}</div>` : ""}
    <div class="mono ${r.pct >= 0 ? "up" : "down"}">${r.pct > 0 ? "+" : ""}${fmt(r.pct)}% price move</div></article>`; }).join("")}</div>
  <aside class="panel glass" style="align-self:start"><div class="kicker">On-chain club status</div><div class="list" style="margin-top:8px">${CODES.map((c) => `<div class="li glass-inner"><b>$${c}</b><span class="mono" style="margin-left:auto">${fmt(livePrice(c))}</span>${S.clubs[c]?.paused ? '<span class="tag L">PAUSED</span>' : ""}<span class="muted" style="font-size:11px">${S.clubs[c]?.matches_settled ?? 0} settled</span></div>`).join("")}</div>
  <p class="notice">${LIVE.ok ? "Results, dates and opponents come live from ESPN's public football API (via /api/fixtures)." : "Results are the saved ESPN snapshot of real 2026-27 matches (live feed unavailable right now)."} Price moves are the prototype's modeled reactions. Prices and paused states are live from the contract.</p></aside></div>`;
}

function newsAgo(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function newsDate(iso) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
}
function newsCard(a) {
  const clubs = (a.clubs || []).filter((c) => TEAMS[c]);
  const badges = clubs.map((c) => `<span class="nbadge">${clubShield(c, "xs")}<b>$${c}</b></span>`).join("");
  const trades = clubs.map((c) => `<button class="ntrade" data-go="#/club/${c}">Trade $${c} →</button>`).join("");
  return `<article class="ncard glass">
    ${a.image ? `<a class="nimg" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true"><img src="${esc(a.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"/></a>` : ""}
    <div class="nbody">
      <div class="nmeta">${badges}<span class="muted ntime" title="${esc(newsDate(a.published))}">${esc(newsAgo(a.published))}</span><span class="muted nsrc">· ${esc(a.source || "ESPN")}${a.type === "Media" ? " video" : ""}</span></div>
      <a class="nhead" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">${esc(a.headline)}</a>
      ${a.description ? `<p class="ndesc">${esc(a.description)}</p>` : ""}
      <div class="nfoot">${trades}<a class="nread muted" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">Read on ESPN ↗</a></div>
    </div>
  </article>`;
}
function renderNews() {
  if (NEWS.status === "idle") refreshNews().then(() => { if (S.route.page === "news") render(); });
  const filter = S.newsClub === "All" || TEAMS[S.newsClub] ? S.newsClub : "All";
  const all = NEWS.articles;
  const list = filter === "All" ? all : all.filter((a) => (a.clubs || []).includes(filter));
  const count = (c) => (c === "All" ? all.length : all.filter((a) => (a.clubs || []).includes(c)).length);
  const loaded = NEWS.status === "ok" || NEWS.status === "refreshing";
  const pills = ["All", ...CODES].map((c) => `<button class="fchip ${filter === c ? "on" : ""}" data-newsclub="${c}">${c === "All" ? "All" : "$" + c}${loaded ? ` <span class="ncount">${count(c)}</span>` : ""}</button>`).join("");
  const busy = NEWS.status === "loading" || NEWS.status === "refreshing";
  const failed = Object.keys(NEWS.errors || {});
  let body;
  if (NEWS.status === "idle" || NEWS.status === "loading") {
    body = `<div class="panel glass empty"><span class="spin"></span>Loading live headlines from ESPN…</div>`;
  } else if (NEWS.status === "error") {
    body = `<div class="panel glass empty"><b>Couldn't load live news from ESPN.</b><div style="margin-top:6px;font-size:13px">${esc(NEWS.error || "Unknown error")}</div><div style="margin-top:14px"><button class="btn sm" data-newsrefresh>Try again</button></div></div>`;
  } else if (!list.length) {
    body = `<div class="panel glass empty">No ESPN headlines for ${filter === "All" ? "the 8 clubs" : "$" + filter} right now.</div>`;
  } else {
    body = `<div class="nlist">${list.map(newsCard).join("")}</div>`;
  }
  const stamp = NEWS.fetchedAt ? `Updated ${esc(newsAgo(NEWS.fetchedAt))}` : "";
  app.innerHTML = `<div class="newshead">
    <div><h2 class="newstitle">Club News</h2><div class="muted" style="font-size:13px">Live via ESPN · headlines for the 8 listed clubs${stamp ? " · " + stamp : ""}${NEWS.error && loaded ? " · last refresh failed" : ""}</div></div>
    <button class="btn sm" data-newsrefresh ${busy ? "disabled" : ""}>${busy && loaded ? `<span class="spin"></span>` : ""}Refresh</button>
  </div>
  <div class="filters newsfilters" role="tablist" aria-label="Filter news by club">${pills}</div>
  ${failed.length && loaded ? `<p class="notice" style="margin:0 4px 10px">ESPN did not answer for ${failed.map((c) => "$" + esc(c)).join(", ")} this time.</p>` : ""}
  ${body}
  ${loaded && list.length ? `<p class="notice">Headlines, summaries and images are ESPN's, fetched live from ESPN's public soccer news API${NEWS.via === "/api/news" ? " through /api/news" : ""}. Stories open on espn.com.</p>` : ""}`;
}

function renderYou() {
  const p = C.PROOF;
  app.innerHTML = `<div class="section-title" style="margin-top:0"><h2>You</h2></div>
  <div class="panel glass">
    ${S.kp ? `<div class="kicker">Demo wallet · Stellar testnet</div><div class="mono" style="margin:8px 0;word-break:break-all">${S.kp.publicKey()}</div>
      <div class="pricebig" style="font-size:32px">${fmt(C.fromStroops(S.balance))} <span style="font-size:16px" class="muted">USDC</span></div>
      <div class="row-actions"><button class="btn sm" id="refund">Get testnet USDC</button><button class="btn sm" id="newwallet">New demo wallet</button><a class="btn sm" target="_blank" rel="noopener" href="https://stellar.expert/explorer/testnet/account/${S.kp.publicKey()}">View on explorer</a></div>
      <p class="notice">The demo key stays in this browser only. It is a testnet account with no real value.</p>`
    : `<div class="kicker">Judge / demo mode</div><h3 style="margin:8px 0">One click gives you a funded testnet wallet.</h3><p class="muted">Ultron creates a key in your browser, funds it with Friendbot XLM for fees, and gets 1,000 testnet USDC from the Blend testnet faucet. No extension, no faucet form.</p><button class="btn primary" data-demo>Create funded demo wallet</button>`}
  </div>
  <div class="panel glass" style="margin-top:16px"><div class="kicker">Deployed contracts</div>
    <div class="kv"><span>Ultron market</span><a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.CONTRACT)}">${short(C.CONTRACT, 8)}</a></div>
    <div class="kv"><span>Blend pool</span><a class="mono" target="_blank" rel="noopener" href="${C.EXPLORER_CONTRACT(C.BLEND_POOL)}">${short(C.BLEND_POOL, 8)}</a></div>
    <div class="kv"><span>Collateral (Blend testnet USDC SAC)</span><span class="mono">${short(C.USDC_SAC, 8)}</span></div>
    <div class="kv"><span>Wasm hash</span><span class="mono">${short(p.wasm_hash, 8)}</span></div>
    <div class="kicker" style="margin-top:14px">Club addresses (CAP-84)</div>
    ${CODES.map((c) => `<div class="kv clubaddr"><span>$${c}</span><span class="mono">${C.CLUB_W[c]}</span></div>`).join("")}
  </div>
  <div class="panel glass" style="margin-top:16px"><div class="kicker">Proof transactions</div>
    ${p.transactions.filter((t) => !t.step.includes("superseded")).map((t) => `<div class="kv"><span>${esc(t.step)}</span><a class="mono" style="font-size:11px" target="_blank" rel="noopener" href="${C.EXPLORER_TX(t.hash)}">${short(t.hash, 8)} · ${t.status}</a></div>`).join("")}</div>
  <div class="panel glass" style="margin-top:16px"><div class="kicker">Limits</div><p class="muted" style="font-size:13.5px;line-height:1.5">Testnet only. Match results are submitted by two demo oracle keys that read finished scores from ESPN, not by independent outside reporters. Profit on a winning position is paid from net trader losses plus the admin-funded house reserve, so it is only capped if both run out. Only market orders exist on-chain. Collateral is Blend testnet USDC (USDC issued by Blend's testnet issuer); the demo wallet gets 1,000 testnet USDC from Blend's public testnet faucet in one click.</p></div>`;
}

window.addEventListener("resize", () => redrawCharts());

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
  if (C.fromStroops(S.balance) < amt + 1) return sheet({ icon: "info", title: "Add cash to trade", body: `Your demo wallet has ${fmt(C.fromStroops(S.balance))} USDC. Get testnet USDC on the You page.`, actions: [["Got it", "close"]] });
  S.busy = true;
  const btn = $("#place"); if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spin"></span>Sending to Stellar testnet…`; }
  const price = livePrice(code);
  try {
    const r = await C.sendWrite(S.kp, "open_position", C.argsOpen(S.kp.publicKey(), code, tk.side, C.toStroops(amt), tk.lev, C.priceTo1e7(price), tk.slip));
    await Promise.all([refreshChain(), refreshWallet()]);
    const t = TEAMS[code];
    sheet({ icon: "good", title: `You're ${tk.side} ${esc(t.name)}`, body: `${fmt(amt)} USDC at ${tk.lev}× · entry ${fmt(price)}. Your margin was supplied to Blend in the same transaction.`, kv: [["Position", "#" + r.result], ["Side", tk.side.toUpperCase()], ["Club address", C.CLUB_W[code]]], tx: r.hash, actions: [["Done", "close"], ["See portfolio", "#/portfolio"]] });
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
    case 6: return sheet({ icon: "bad", title: "Too many distinct clubs", body: "Close a position in another club to open this one." + nothing, code: e, actions: [["See my trades", "#/portfolio"]] });
    case 21: return sheet({ icon: "bad", title: "Match in progress", body: `Trading on ${code} is locked from kickoff until 2-of-2 oracle settlement.` + nothing, code: e, actions: [["Got it", "close"]] });
    default: return sheet({ icon: "bad", title: "Order not placed", body: esc(String(e.message || e)).slice(0, 240) + nothing, code: e, actions: [["Got it", "close"]] });
  }
}

function confirmCloseSheet(id) {
  if (S.busy || !S.kp) return;
  const p = S.positions.find((x) => String(x.id) === String(id) && x.open);
  if (!p) return;
  const code = ID2CODE[p.club_id];
  const e = pnlEstimate(p);
  const margin = Number(p.collateral) / 1e7;
  const worth = margin + e.pnl;
  const name = TEAMS[code]?.name || code;
  const root = $("#sheet-root");
  root.innerHTML = `<div class="scrim" data-close-sheet><div class="sheet glass confirm-close" role="dialog" aria-modal="true" aria-labelledby="cc-title">
    <div class="icon info">i</div>
    <h3 id="cc-title">Close this position?</h3>
    <p>Your margin comes back from Blend with the interest it earned, plus your profit or minus your loss. Nothing is sent until you confirm.</p>
    <div class="glass-inner" style="padding:6px 14px">
      <div class="kv"><span>Club</span><span class="mono" style="font-size:12px">${esc(name)} ($${esc(code)}) · #${esc(p.id)}</span></div>
      <div class="kv"><span>Side</span><span class="mono" style="font-size:12px">${e.shortSide ? "Short" : "Long"}</span></div>
      <div class="kv"><span>Leverage</span><span class="mono" style="font-size:12px">${esc(p.leverage_x)}×</span></div>
      <div class="kv"><span>Margin</span><span class="mono" style="font-size:12px">${fmt(margin)} USDC</span></div>
      <div class="kv"><span>Worth</span><span class="mono" style="font-size:12px">${fmt(worth)} USDC</span></div>
      <div class="kv"><span>Est. PnL</span><span class="mono ${e.pnl >= 0 ? "up" : "down"}" style="font-size:12px">${fmtPnl(e.pnl)} USDC</span></div>
    </div>
    <div class="actions"><button type="button" class="btn" data-close-cancel>Cancel</button><button type="button" class="btn primary danger" data-confirm-close="${esc(p.id)}">Confirm close</button></div>
  </div></div>`;
  root.querySelector("[data-close-cancel]")?.focus();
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
      kv: [["Withdrawn from Blend", fmt(Number(x.withdrawn_from_blend) / 1e7, 7) + " USDC"], ["Blend interest", "+" + fmt(Number(x.blend_yield) / 1e7, 7) + " USDC"], ["PnL", fmtPnl(pnl) + " USDC"], ["Payout", fmt(Number(x.payout) / 1e7, 7) + " USDC"], ["Exit price", fmt(Number(x.exit_price) / 1e7)]],
      tx: r.hash, actions: [["Done", "close"]] });
  } catch (e) { sheet({ icon: "bad", title: "Could not close", body: esc(String(e.message || e)).slice(0, 300) + " Your position is unchanged.", tx: e.hash, actions: [["Got it", "close"]] }); }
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
  if (kind === "max" && (r.ok || r.code !== 6)) {
    const openClubs = new Set(S.positions.filter((p) => p.open).map((p) => p.club_id)).size;
    const answered = r.code ? `error #${r.code} ${C.ERRORS[r.code] || ""}` : "success";
    return sheet({ icon: "info", title: "Distinct-club cap", body: `MaxClubsReached counts the distinct clubs where a trader holds open positions (cap 8). Your demo wallet holds open positions in ${openClubs} club(s), so the live contract answered with ${esc(answered)} instead. With 8 listed clubs a trader can never hold more than 8 distinct clubs, so this guard is covered by the unit test guard_max_clubs_counts_distinct_clubs.`, actions: [["Got it", "close"]] });
  }
  if (r.ok) return toast("The contract accepted this check");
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
  box.innerHTML = hits.length ? hits.map((c) => `<button data-go="#/club/${c}">${clubShield(c, "xs")}<span><b>$${c}</b> <span class="muted">${esc(TEAMS[c].name)}</span></span><span class="mono" style="margin-left:auto">${fmt(livePrice(c))}</span></button>`).join("") : `<div class="muted" style="padding:10px 12px;font-size:13px">No club found</div>`;
}
document.addEventListener("focusin", (ev) => { if (ev.target.id === "clubsearch") { searchResults(); const b = $("#searchres"); if (b) b.hidden = false; } });
document.addEventListener("click", (ev) => { if (!ev.target.closest(".searchwrap")) { const b = $("#searchres"); if (b) b.hidden = true; } });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") { const b = $("#searchres"); if (b) b.hidden = true; if ($("#sheet-root")?.firstElementChild) closeSheet(); } if (ev.key === "Enter" && ev.target.id === "clubsearch") { const first = $("#searchres [data-go]"); if (first) { S.q = ""; go(first.dataset.go); } } });

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-go],[data-demo],[data-hero],[data-hrange],[data-zlvl],[data-reset],[data-zoomgame],[data-unzoom],[data-vote],[data-trade],[data-league],[data-newsclub],[data-newsrefresh],[data-side],[data-amt],[data-range],[data-close],[data-guard],[data-sheet-action],[data-close-sheet],[data-close-cancel],[data-confirm-close],#place,#refund,#newwallet,[data-pftab],[data-pfrange],[data-pfshare]");
  if (!el) return;
  if (el.hasAttribute("data-close-sheet") && ev.target === el) return closeSheet();
  if (el.hasAttribute("data-close-cancel")) return closeSheet();
  if (el.dataset.confirmClose !== undefined) { const id = el.dataset.confirmClose; closeSheet(); return closePosition(id); }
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
  if (el.dataset.newsclub) { S.newsClub = el.dataset.newsclub; return render(); }
  if (el.dataset.pftab) { pfTab = ["positions", "past", "blend"].includes(el.dataset.pftab) ? el.dataset.pftab : "positions"; return render(); }
  if (el.dataset.pfrange) { pfRange = PF_RANGES[el.dataset.pfrange] ? el.dataset.pfrange : "1m"; return render(); }
  if (el.dataset.pfshare) return pfShare(el);
  if (el.hasAttribute("data-newsrefresh")) { refreshNews().then(() => { if (S.route.page === "news") render(); }); return render(); }
  if (el.dataset.side) { S.ticket.side = el.dataset.side; return render(); }
  if (el.dataset.amt) { const v = el.dataset.amt; S.ticket.amount = v === "max" ? Math.max(0, Math.floor(C.fromStroops(S.balance) - 2)) : Number(v); return render(); }
  if (el.dataset.range) { S.range = el.dataset.range; return render(); }
  if (el.dataset.guard) return guardCheck(el.dataset.guard);
  if (el.dataset.close) return confirmCloseSheet(el.dataset.close);
  if (el.id === "place") return placeOrder(S.route.arg);
  if (el.id === "refund" && S.kp) { try { await C.fundDemoWalletUsdc(S.kp); } catch (e) { toast(e.message); } await refreshWallet(); toast("Balance: " + fmt(C.fromStroops(S.balance)) + " USDC"); return render(); }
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
  if (btn && !isTradeBlocked(code)) btn.textContent = `${tk.side === "long" ? "Long" : "Short"} ${t.name} · ${fmt(Number(tk.amount) || 0, 0)} USDC`;
  const amt = Number(tk.amount) || 0;
  const size = amt * tk.lev;
  const sz = $("#tk-size"); if (sz) sz.textContent = `${fmt(size)} USDC`;
  const oc = ticketOutcomes(code);
  const mv = (bps) => ticketOutcomePnl(code, bps);
  for (const [sel, v] of [["#tk-win", mv(oc.win)], ["#tk-draw", mv(oc.draw)], ["#tk-lose", mv(oc.lose)]]) {
    const el = $(sel); if (!el) continue;
    el.textContent = `${v >= 0 ? "+" : ""}${fmt(v)} USDC`;
    el.classList.toggle("up", v >= 0); el.classList.toggle("down", v < 0);
  }
}

(async function boot() {
  loadWallet();
  render();
  if (landingAnchor()) setTimeout(() => scrollToAnchor(landingAnchor()), 50);
  const safeRender = () => { const keep = $("#amt") === document.activeElement || $("#clubsearch") === document.activeElement || $("#mobsearch") === document.activeElement; if (!keep) render(); };
  const pChain = refreshChain().then(safeRender);
  const pWallet = refreshWallet().then(ensureUsdc).then(safeRender);
  const pFix = refreshFixtures().then((ok) => { if (ok) { resetTimelineCache(); safeRender(); } });
  await Promise.all([pChain, pWallet, pFix]);
  setInterval(() => { refreshFixtures().then((ok) => { if (ok) { resetTimelineCache(); const keep = $("#amt") === document.activeElement || $("#clubsearch") === document.activeElement || $("#mobsearch") === document.activeElement; if (!keep) render(); } }); }, 60000);
  setInterval(() => { document.querySelectorAll(".fxcd").forEach((el) => { const card = el.closest("[data-go]"); const c = card && (card.dataset.go || "").split("/")[2]; if (c && TEAMS[c]) el.textContent = koCountdown(TEAMS[c].next); }); }, 1000);
  setInterval(async () => { if (S.busy) return; await Promise.all([refreshChain(), refreshWallet()]); syncHeaderBalance(); { const keep = $("#amt") === document.activeElement || $("#clubsearch") === document.activeElement || $("#mobsearch") === document.activeElement; if (!keep) render(); } }, 20000);
})();
