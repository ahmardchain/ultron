// GET /api/fixtures — live schedules, results and match states for the 8 Ultron clubs, straight from ESPN.
// CommonJS entry (web/package.json has "type": "commonjs"); the ESPN logic lives in ../lib/espn-fixtures.mjs.
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
  res.setHeader("CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
  res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=60, stale-while-revalidate=120");
  res.setHeader("Access-Control-Allow-Origin", "*");
  try {
    const { loadFixtures } = await import("../lib/espn-fixtures.mjs");
    const data = await loadFixtures();
    if (!Object.keys(data.clubs).length) {
      res.status(502).json({ error: "ESPN unavailable", ...data });
      return;
    }
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e) });
  }
};
