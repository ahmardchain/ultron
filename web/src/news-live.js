// Live club news for the #/news tab. Reads /api/news (ESPN via our Vercel function, or the Vite dev/preview
// middleware). If /api/news is missing (e.g. a plain static host serving dist/), it falls back to calling
// ESPN's public news API straight from the browser — ESPN answers with Access-Control-Allow-Origin: *.
// Nothing is cached to disk and no placeholder articles are ever substituted: on failure the UI says so.

export const NEWS = { status: "idle", articles: [], counts: {}, clubsOk: [], errors: {}, fetchedAt: null, error: null, via: null };
let inflight = null;

async function directFromEspn() {
  const { loadNews } = await import("../lib/espn-news.mjs");
  const data = await loadNews();
  if (!data.clubsOk.length) throw new Error("ESPN unavailable");
  return { data, via: "ESPN (direct)" };
}

async function fetchNews() {
  try {
    const res = await fetch("/api/news", { headers: { accept: "application/json" } });
    const ct = res.headers.get("content-type") || "";
    if (!res.ok || !ct.includes("json")) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (!Array.isArray(data.articles) || !Array.isArray(data.clubsOk) || !data.clubsOk.length) throw new Error("bad /api/news payload");
    return { data, via: "/api/news" };
  } catch (e) {
    return directFromEspn();
  }
}

export function refreshNews() {
  if (inflight) return inflight;
  NEWS.status = NEWS.articles.length ? "refreshing" : "loading";
  inflight = fetchNews()
    .then(({ data, via }) => {
      NEWS.articles = data.articles;
      NEWS.counts = data.counts || {};
      NEWS.clubsOk = data.clubsOk || [];
      NEWS.errors = data.errors || {};
      NEWS.fetchedAt = data.fetchedAt || new Date().toISOString();
      NEWS.via = via;
      NEWS.error = null;
      NEWS.status = "ok";
      return true;
    })
    .catch((e) => {
      NEWS.error = String((e && e.message) || e);
      NEWS.status = NEWS.articles.length ? "ok" : "error";
      return false;
    })
    .finally(() => { inflight = null; });
  return inflight;
}
