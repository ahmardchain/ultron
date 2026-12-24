// GET /api/faucet?account=G... — same-origin proxy for Blend's testnet faucet (see ../lib/blend-faucet.mjs).
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  const url = new URL(req.url, "http://localhost");
  const account = (req.query && req.query.account) || url.searchParams.get("account") || "";
  try {
    const { fetchBlendFaucetXdr } = await import("../lib/blend-faucet.mjs");
    const out = await fetchBlendFaucetXdr(String(account));
    res.status(out.status).json(out.body);
  } catch (e) {
    res.status(500).json({ error: String((e && e.message) || e) });
  }
};
