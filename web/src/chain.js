// Ultron <-> Stellar Protocol 30 testnet.
import {
  Address, Asset, Horizon, Operation, Contract, Keypair, Networks, SorobanDataBuilder, TransactionBuilder, nativeToScVal, scValToNative, rpc, xdr,
} from "@stellar/stellar-sdk";
import proof from "./testnet-proof.json";

export const CONTRACT = proof.contract_id;
export const BLEND_POOL = proof.blend_pool;
export const USDC_SAC = proof.collateral.address;
export const USDC_ISSUER = proof.collateral.issuer || "GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56";
export const USDC = new Asset("USDC", USDC_ISSUER);
export const SYM = "USDC";
export const CLUB_W = Object.fromEntries(Object.entries(proof.club_muxed_addresses).map(([k, v]) => [k, v.w]));
export const CLUB_ID = Object.fromEntries(Object.entries(proof.club_muxed_addresses).map(([k, v]) => [k, v.id]));
export const PROOF = proof;
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const EXPLORER_TX = (h) => "https://stellar.expert/explorer/testnet/tx/" + h;
export const EXPLORER_CONTRACT = (c) => "https://stellar.expert/explorer/testnet/contract/" + c;

const server = new rpc.Server(RPC_URL);
const PASS = Networks.TESTNET;
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const READ_SOURCE = proof.accounts.admin;

export const ERRORS = {
  3: "PriceMoved", 4: "ClubIsFull", 5: "TradingPaused", 6: "MaxClubsReached",
  7: "InvalidClubAddress", 8: "UnknownClub", 9: "InvalidAmount", 10: "InvalidLeverage",
  11: "PositionNotFound", 12: "PositionClosed", 21: "MatchInProgress", 22: "InvalidOdds",
};

// ---------------------------------------------------------------- payout math (mirrors close_position / submit_match_result)
export const BPS = 10_000n;

/**
 * On-chain pre-match odds for a club, in bps, or null when none are scheduled
 * (older contract without these fields, or schedule cleared after settlement).
 */
export function onchainOddsBps(club) {
  if (!club || club.next_win_bps === undefined || club.next_win_bps === null) return null;
  const win = BigInt(club.next_win_bps), draw = BigInt(club.next_draw_bps ?? 0), lose = BigInt(club.next_lose_bps ?? 0);
  if (win <= 0n || lose >= 0n) return null;
  return { win, draw, lose };
}

/**
 * Win / draw / lose price moves (bps) the contract will apply to the club's scheduled match:
 * the on-chain schedule_match odds when set, otherwise the modeled market-data.json moves
 * (percent, e.g. 1.24 -> 124 bps).
 */
export function outcomeBps(club, next) {
  const on = onchainOddsBps(club);
  if (on) return { ...on, source: "chain" };
  const pct = (v) => BigInt(Math.round(Number(v || 0) * 100));
  return { win: pct(next?.win), draw: pct(next?.draw), lose: pct(next?.lose), source: "model" };
}

/**
 * PnL in stroops that close_position pays for a position opened at `entry` after the club price
 * moves by `changeBps`: integer math, short flips the sign, clamped to ±collateral.
 */
export function pnlForMove(collateral, leverage, entry, changeBps, short) {
  collateral = BigInt(collateral); entry = BigInt(entry);
  if (collateral <= 0n || entry <= 0n) return 0n;
  let newPrice = (entry * (BPS + BigInt(changeBps))) / BPS;
  if (newPrice < 1n) newPrice = 1n;
  let pnl = (collateral * BigInt(leverage) * (newPrice - entry)) / entry;
  if (short) pnl = -pnl;
  if (pnl < -collateral) pnl = -collateral;
  if (pnl > collateral) pnl = collateral;
  return pnl;
}

/** PnL in stroops for an open position marked at `current` (same caps as close_position). */
export function pnlAtPrice(collateral, leverage, entry, current, short) {
  collateral = BigInt(collateral); entry = BigInt(entry);
  if (entry <= 0n) return 0n;
  let pnl = (collateral * BigInt(leverage) * (BigInt(current) - entry)) / entry;
  if (short) pnl = -pnl;
  if (pnl < -collateral) pnl = -collateral;
  if (pnl > collateral) pnl = collateral;
  return pnl;
}

const addr = (a) => new Address(a).toScVal();
const i128 = (v) => nativeToScVal(BigInt(v), { type: "i128" });
const u32 = (v) => nativeToScVal(Number(v), { type: "u32" });
const u64 = (v) => nativeToScVal(BigInt(v), { type: "u64" });
export const scU64 = u64;
export const scU32 = u32;

function norm(v) {
  if (typeof v === "bigint") return v.toString();
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === "object") {
    if (v instanceof Uint8Array) return Buffer.from(v).toString("hex");
    const o = {};
    for (const k of Object.keys(v)) o[k] = norm(v[k]);
    return o;
  }
  return v;
}

async function buildTx(source, fn, args) {
  const acct = await server.getAccount(source);
  return new TransactionBuilder(acct, { fee: "1000000", networkPassphrase: PASS })
    .addOperation(new Contract(CONTRACT).call(fn, ...args))
    .setTimeout(120)
    .build();
}

export async function read(fn, args = []) {
  const tx = await buildTx(READ_SOURCE, fn, args);
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return norm(scValToNative(sim.result.retval));
}

export function contractErrorCode(msg) {
  const m = /Error\(Contract, #(\d+)\)/.exec(msg || "");
  return m ? Number(m[1]) : null;
}

/** Simulate a write call without sending. Returns {ok, code, error}. */
export async function simulateWrite(kp, fn, args) {
  const tx = await buildTx(kp.publicKey(), fn, args);
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    return { ok: false, code: contractErrorCode(sim.error), error: sim.error };
  }
  return { ok: true, result: norm(scValToNative(sim.result.retval)) };
}

/** Add CPU-instruction headroom to an assembled tx (Blend's cost varies between simulation and execution). */
function withInstructionHeadroom(prepared, extra) {
  const env = xdr.TransactionEnvelope.fromXdr(prepared.toEnvelope().toXdr(), "base64");
  const sd = env.v1.tx.ext.sorobanData;
  if (!sd) return prepared;
  const r = sd.resources;
  const bumped = new SorobanDataBuilder(sd)
    .setResources(Math.min(0xffffffff, r.instructions + extra), r.diskReadBytes, r.writeBytes)
    .setResourceFee(BigInt(sd.resourceFee) * 2n)
    .build();
  return TransactionBuilder.cloneFrom(prepared, { fee: String(BigInt(prepared.fee) + BigInt(sd.resourceFee) * 2n + 100000n) })
    .setSorobanData(bumped)
    .build();
}

/** Pull a readable failure reason (contract error code or host error) from a failed tx. */
async function failureReason(hash) {
  try {
    const res = await fetch(RPC_URL, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: { hash } }) }).then((r) => r.json());
    const r = res.result || {};
    const blob = JSON.stringify(r);
    const code = contractErrorCode(blob);
    let host = null;
    for (const ev of r.diagnosticEventsXdr || []) {
      try {
        const d = xdr.DiagnosticEvent.fromXdr(ev, "base64");
        const txt = JSON.stringify(d.toXdrObject ? d.toXdrObject() : {});
        const m = /"(budget|exceededLimit|arithDomain|internal|storage|auth|context|value|object|crypto|contract)"/.exec(txt);
        if (/exceed|budget/i.test(txt)) host = "resource limit exceeded";
        else if (!host && m) host = m[1];
      } catch {}
    }
    if (code) return { code, reason: `contract error #${code} ${ERRORS[code] || ""}`.trim(), budget: false };
    return { code: null, reason: host || "transaction failed on-chain", budget: !!host && /resource|budget/.test(host) };
  } catch {
    return { code: null, reason: "transaction failed on-chain", budget: false };
  }
}

async function submitOnce(kp, fn, args, extra) {
  const tx = await buildTx(kp.publicKey(), fn, args);
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const e = new Error(sim.error);
    e.code = contractErrorCode(sim.error);
    e.simulation = true;
    throw e;
  }
  let prepared = rpc.assembleTransaction(tx, sim).build();
  try { prepared = withInstructionHeadroom(prepared, extra); } catch (e) { console.warn("headroom", e); }
  prepared.sign(kp);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") {
    const e = new Error("Send failed: " + JSON.stringify(sent.errorResult));
    e.hash = sent.hash;
    throw e;
  }
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const g = await server.getTransaction(sent.hash);
    if (g.status === "SUCCESS") return { hash: sent.hash, result: norm(scValToNative(g.returnValue)), ledger: g.ledger };
    if (g.status === "FAILED") {
      const f = await failureReason(sent.hash);
      const e = new Error(`Transaction failed (${f.reason}). Tx ${sent.hash}`);
      e.hash = sent.hash;
      e.code = f.code;
      e.budget = f.budget;
      throw e;
    }
  }
  const e = new Error("Timed out waiting for tx " + sent.hash);
  e.hash = sent.hash;
  throw e;
}

/**
 * Simulate, add +25% (at least +1,000,000) CPU instruction headroom, sign with the demo key,
 * send, wait. Retries once with more headroom if the tx fails on a resource/instruction budget.
 * Throws with {code} on contract guard rejection and {hash} when a tx was submitted.
 */
export async function sendWrite(kp, fn, args) {
  try {
    return await submitOnce(kp, fn, args, 1_000_000);
  } catch (e) {
    if (e.budget) return await submitOnce(kp, fn, args, 4_000_000);
    throw e;
  }
}

export const argsOpen = (trader, ticker, side, collateralStroops, lev, expectedPrice1e7, slipBps) => [
  addr(trader), addr(CLUB_W[ticker]), u32(side === "long" ? 0 : 1), i128(collateralStroops), u32(lev), i128(expectedPrice1e7), u32(slipBps),
];
export const argsClose = (trader, id) => [addr(trader), u64(id)];

export async function fundWithFriendbot(pub) {
  const r = await fetch("https://friendbot.stellar.org/?addr=" + encodeURIComponent(pub));
  if (!r.ok) {
    const t = await r.text();
    // Friendbot answers an existing account with 400 "account already funded to starting balance".
    // Treat any "already funded"/"exist" reply as success; if the wording changes again, check Horizon.
    let exists = /exist|already funded/i.test(t);
    if (!exists) { try { await horizon.loadAccount(pub); exists = true; } catch {} }
    if (!exists) throw new Error("Friendbot: " + t.slice(0, 200));
  }
  return true;
}

export async function usdcBalance(pub) {
  const tx = await buildTx(READ_SOURCE, "get_config", []);
  // balance via USDC SAC (also 0 if the account has no USDC trustline yet)
  const acct = await server.getAccount(READ_SOURCE);
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: PASS })
    .addOperation(new Contract(USDC_SAC).call("balance", addr(pub)))
    .setTimeout(60).build();
  const sim = await server.simulateTransaction(t);
  if (rpc.Api.isSimulationError(sim)) return 0n;
  return BigInt(scValToNative(sim.result.retval));
}


/** True if the account already holds a USDC (Blend issuer) trustline. */
export async function hasUsdcTrustline(pub) {
  try {
    const a = await horizon.loadAccount(pub);
    return a.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER);
  } catch { return false; }
}

/** Open the USDC trustline with a classic changeTrust signed by the demo key (fallback path). */
export async function addUsdcTrustline(kp) {
  const acct = await horizon.loadAccount(kp.publicKey());
  const tx = new TransactionBuilder(acct, { fee: "10000", networkPassphrase: PASS })
    .addOperation(Operation.changeTrust({ asset: USDC })).setTimeout(120).build();
  tx.sign(kp);
  await horizon.submitTransaction(tx);
}

/**
 * Get testnet USDC from Blend's public testnet faucet through our same-origin /api/faucet proxy.
 * The faucet returns an envelope sourced by the Blend issuer that opens the USDC trustline and pays
 * 1,000 testnet USDC; the demo key signs it (its changeTrust ops are sourced by the user) and submits it.
 * Returns {ok, hash, alreadyClaimed}.
 */
export async function dripBlendUsdc(kp) {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch("/api/faucet?account=" + encodeURIComponent(kp.publicKey()));
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.xdr) throw new Error(j.error || ("faucet HTTP " + res.status));
      const tx = TransactionBuilder.fromXDR(j.xdr, PASS);
      if (!tx.operations || tx.operations.length === 0) return { ok: false, alreadyClaimed: true };
      tx.sign(kp);
      const r = await horizon.submitTransaction(tx);
      return { ok: true, hash: r.hash };
    } catch (e) {
      lastErr = e;
      // The faucet envelope uses the issuer's sequence number, so concurrent requests can collide; retry with a fresh envelope.
      await new Promise((r) => setTimeout(r, 2500 + attempt * 1500));
    }
  }
  throw new Error("Blend testnet faucet: " + String((lastErr && (lastErr.response?.data?.extras?.result_codes ? JSON.stringify(lastErr.response.data.extras.result_codes) : lastErr.message)) || lastErr).slice(0, 200));
}

/**
 * One-click judge wallet funding: Friendbot XLM (fees + trustline reserve), then Blend testnet USDC.
 * If Blend's faucet says this account already claimed but it holds no USDC, open the trustline and
 * buy testnet USDC on the testnet DEX with XLM (path payment), when someone is selling USDC.
 */
export async function fundDemoWalletUsdc(kp, onStep) {
  const step = (m) => { try { onStep && onStep(m); } catch {} };
  step("Funding XLM for fees from Friendbot");
  await fundWithFriendbot(kp.publicKey());
  if ((await usdcBalance(kp.publicKey())) > 0n) return { source: "existing" };
  step("Getting 1,000 testnet USDC from the Blend faucet");
  let drip = null;
  try { drip = await dripBlendUsdc(kp); } catch (e) { drip = { ok: false, error: e }; }
  if (drip.ok) return { source: "blend-faucet", hash: drip.hash };
  if ((await usdcBalance(kp.publicKey())) > 0n) return { source: "blend-faucet" };
  step("Blend faucet unavailable, trying the testnet DEX");
  if (!(await hasUsdcTrustline(kp.publicKey()))) await addUsdcTrustline(kp);
  try {
    const acct = await horizon.loadAccount(kp.publicKey());
    const tx = new TransactionBuilder(acct, { fee: "10000", networkPassphrase: PASS })
      .addOperation(Operation.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "2000", destination: kp.publicKey(), destAsset: USDC, destAmount: "500" }))
      .setTimeout(120).build();
    tx.sign(kp);
    const r = await horizon.submitTransaction(tx);
    return { source: "dex", hash: r.hash };
  } catch (e) {
    throw new Error(drip.error ? drip.error.message : "Could not get testnet USDC: Blend faucet already claimed for this wallet and no testnet DEX offer is selling USDC. Create a new demo wallet.");
  }
}

export async function accountExists(pub) {
  try { await server.getAccount(pub); return true; } catch { return false; }
}

export async function blendMarketPosition() {
  const acct = await server.getAccount(READ_SOURCE);
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: PASS })
    .addOperation(new Contract(BLEND_POOL).call("get_positions", addr(CONTRACT)))
    .setTimeout(60).build();
  const sim = await server.simulateTransaction(t);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  const p = norm(scValToNative(sim.result.retval));
  const supply = p.supply || {};
  const b = Object.values(supply).reduce((a, v) => a + BigInt(v), 0n);
  return b;
}

export async function blendUsdcReserve() {
  const acct = await server.getAccount(READ_SOURCE);
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: PASS })
    .addOperation(new Contract(BLEND_POOL).call("get_reserve", addr(USDC_SAC)))
    .setTimeout(60).build();
  const sim = await server.simulateTransaction(t);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return norm(scValToNative(sim.result.retval));
}

export async function loadTraderPositions(trader) {
  const ids = await read("get_trader_positions", [addr(trader)]);
  const out = [];
  for (const id of ids || []) {
    const p = await read("get_position", [u64(id)]);
    if (p) out.push(p);
  }
  return out;
}

export function newKeypair() { return Keypair.random(); }
export function keypairFromSecret(s) { return Keypair.fromSecret(s); }

// stroops helpers
export const toStroops = (xlm) => BigInt(Math.round(Number(xlm) * 1e7));
export const fromStroops = (s) => Number(BigInt(s)) / 1e7;
export const priceTo1e7 = (p) => BigInt(Math.round(Number(p) * 1e7));
