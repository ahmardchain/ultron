// Vite dev/preview server: serve the Vercel functions under /api locally, so `npm run dev`
// behaves like https://ultron-stellar.vercel.app (live ESPN fixtures + news feeds + Blend testnet USDC faucet proxy).
import { defineConfig } from "vite";

function apiRoutes() {
  const handler = () => async (req, res, next) => {
    const url = new URL(req.url, "http://localhost");
    if (!url.pathname.startsWith("/api/")) return next();
    const send = (status, obj) => {
      res.statusCode = status;
      res.setHeader("content-type", "application/json");
      res.setHeader("cache-control", "no-store");
      res.end(JSON.stringify(obj));
    };
    try {
      if (url.pathname === "/api/fixtures") {
        const { loadFixtures } = await import("./lib/espn-fixtures.mjs");
        const data = await loadFixtures();
        return send(Object.keys(data.clubs).length ? 200 : 502, data);
      }
      if (url.pathname === "/api/news") {
        const { loadNews } = await import("./lib/espn-news.mjs");
        const data = await loadNews();
        return send(data.clubsOk.length ? 200 : 502, data.clubsOk.length ? data : { error: "ESPN unavailable", ...data });
      }
      if (url.pathname === "/api/faucet") {
        const { fetchBlendFaucetXdr } = await import("./lib/blend-faucet.mjs");
        const out = await fetchBlendFaucetXdr(url.searchParams.get("account") || "");
        return send(out.status, out.body);
      }
      return send(404, { error: "not found" });
    } catch (e) {
      return send(500, { error: String((e && e.message) || e) });
    }
  };
  return {
    name: "ultron-api-routes",
    configureServer(server) { server.middlewares.use(handler()); },
    configurePreviewServer(server) { server.middlewares.use(handler()); },
  };
}

export default defineConfig({ plugins: [apiRoutes()] });
