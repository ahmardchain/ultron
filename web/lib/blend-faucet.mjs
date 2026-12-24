// Blend testnet faucet proxy.
// Blend's faucet (https://ewqw4hx7oa.execute-api.us-east-1.amazonaws.com/getAssets?userId=G...) returns a
// transaction envelope, sourced and signed by the Blend testnet issuer, that opens the USDC/BLND/wETH/wBTC
// trustlines (changeTrust sourced by the user) and pays 1,000 testnet USDC. It sends no CORS headers, so the
// browser calls this same-origin endpoint instead. No keys are used or stored here.
const BLEND_FAUCET = "https://ewqw4hx7oa.execute-api.us-east-1.amazonaws.com/getAssets?userId=";

export async function fetchBlendFaucetXdr(account) {
  if (!/^G[A-Z2-7]{55}$/.test(account || "")) return { status: 400, body: { error: "account must be a Stellar G... address" } };
  let last = "";
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(BLEND_FAUCET + account, { signal: AbortSignal.timeout(15000) });
      const text = (await r.text()).trim();
      if (r.ok && /^[A-Za-z0-9+/=]+$/.test(text) && text.length > 40) return { status: 200, body: { xdr: text, source: "blend-testnet-faucet" } };
      last = "Blend faucet HTTP " + r.status + ": " + text.slice(0, 120);
    } catch (e) {
      last = String((e && e.message) || e);
    }
    await new Promise((res) => setTimeout(res, 1200));
  }
  return { status: 502, body: { error: last || "Blend faucet unavailable" } };
}
