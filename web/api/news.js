// GET /api/news — live ESPN headlines for the 8 Ultron clubs, deduplicated and newest-first.
// CommonJS entry (web/package.json has "type": "commonjs"); the ESPN logic lives in ../lib/espn-news.mjs.
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  res.setHeader("CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  res.setHeader("Access-Control-Allow-Origin", "*");
  try {
    const { loadNews } = await import("../lib/espn-news.mjs");
    const data = await loadNews();
    if (!data.clubsOk.length) {
      res.status(502).json({ error: "ESPN unavailable", ...data });
      return;
    }
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e) });
  }
};
