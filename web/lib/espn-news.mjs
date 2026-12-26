// Shared ESPN -> Ultron club news normaliser. Used by the Vercel function web/api/news.js,
// the Vite dev/preview middleware (vite.config.mjs) and, as a fallback, directly by the browser
// when /api/news is not served (ESPN sends Access-Control-Allow-Origin: *). Plain ESM, no dependencies.

import { CLUBS } from "./espn-fixtures.mjs";

export { CLUBS };

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const PER_CLUB = 8;
const ID2CODE = Object.fromEntries(CLUBS.map((c) => [String(c.id), c.code]));
const ORDER = CLUBS.map((c) => c.code);

export function newsUrl(club, limit = PER_CLUB) {
  return `${ESPN}/${club.league}/news?team=${club.id}&limit=${limit}`;
}

async function getJSON(url, timeoutMs = 9000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: "application/json" } });
    if (!r.ok) throw new Error("ESPN HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}

function articleLink(a) {
  const l = a && a.links;
  let href = (l && l.web && l.web.href) || (l && l.mobile && l.mobile.href) || "";
  // ESPN serves some match recaps with http:// links; upgrade them to https.
  href = href.replace(/^http:\/\//, "https://");
  return /^https:\/\/(www\.|m\.)?espn\.(com|go\.com)\//.test(href) ? href : "";
}

function thumb(a) {
  const imgs = Array.isArray(a.images) ? a.images.filter((i) => i && /^https:\/\//.test(i.url || "")) : [];
  if (!imgs.length) return null;
  // Prefer a mid-size 16:9 header; fall back to whatever ESPN attached.
  const headers = imgs.filter((i) => i.type === "header").sort((x, y) => (x.width || 0) - (y.width || 0));
  const pick = headers.find((i) => (i.width || 0) >= 576) || headers[0] || imgs[0];
  return pick.url;
}

/** Normalise one ESPN article; returns null if it has no headline or no ESPN link. */
export function normaliseArticle(a) {
  if (!a || !a.headline) return null;
  const url = articleLink(a);
  if (!url) return null;
  const tagged = new Set();
  for (const c of Array.isArray(a.categories) ? a.categories : []) {
    if (c && c.type === "team") {
      const code = ID2CODE[String(c.teamId ?? (c.team && c.team.id))];
      if (code) tagged.add(code);
    }
  }
  const published = a.published || a.lastModified || null;
  return {
    id: String(a.id ?? url),
    headline: String(a.headline).trim(),
    description: String(a.description || "").trim(),
    published,
    url,
    source: "ESPN",
    type: a.type || "Story",
    image: thumb(a),
    tagged: [...tagged],
  };
}

/**
 * Merge per-club ESPN news payloads into one deduplicated, newest-first list.
 * results: array of { club, data } (data = ESPN JSON) for the clubs that answered.
 */
export function mergeNews(results) {
  const byKey = new Map();
  const counts = {};
  for (const { club, data } of results) {
    const arts = Array.isArray(data && data.articles) ? data.articles : [];
    for (const raw of arts) {
      const n = normaliseArticle(raw);
      if (!n) continue;
      const key = n.id || n.url;
      let item = byKey.get(key) || [...byKey.values()].find((x) => x.url === n.url);
      if (!item) {
        item = { id: n.id, headline: n.headline, description: n.description, published: n.published, url: n.url,
          source: n.source, type: n.type, image: n.image, clubs: new Set(), _tagged: new Set(n.tagged) };
        byKey.set(key, item);
      }
      item.clubs.add(club.code);
      for (const t of n.tagged) item._tagged.add(t);
    }
  }
  const articles = [...byKey.values()].map((it) => {
    // Also attach other listed clubs ESPN tagged on the story (e.g. a transfer rumour naming two clubs).
    for (const t of it._tagged) it.clubs.add(t);
    const clubs = ORDER.filter((c) => it.clubs.has(c));
    for (const c of clubs) counts[c] = (counts[c] || 0) + 1;
    const { _tagged, ...rest } = it;
    return { ...rest, clubs };
  });
  articles.sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0));
  for (const c of ORDER) counts[c] = counts[c] || 0;
  return { articles, counts };
}

/** Live news for all 8 clubs. */
export async function loadNews(now = Date.now()) {
  const settled = await Promise.allSettled(CLUBS.map(async (club) => ({ club, data: await getJSON(newsUrl(club)) })));
  const ok = [], errors = {}, perClub = {};
  settled.forEach((s, i) => {
    const club = CLUBS[i];
    if (s.status === "fulfilled") { ok.push(s.value); perClub[club.code] = (s.value.data.articles || []).length; }
    else errors[club.code] = String((s.reason && s.reason.message) || s.reason);
  });
  const { articles, counts } = mergeNews(ok);
  return {
    source: "ESPN public soccer news API (site.api.espn.com)",
    fetchedAt: new Date(now).toISOString(),
    clubsOk: ok.map((x) => x.club.code),
    perClub,
    counts,
    articles,
    errors,
  };
}
