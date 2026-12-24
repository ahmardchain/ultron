// Ultron <-> Stellar Protocol 30 testnet.
import {
  Address, Contract, Keypair, Networks, SorobanDataBuilder, TransactionBuilder, nativeToScVal, scValToNative, rpc, xdr,
} from "@stellar/stellar-sdk";
import proof from "./testnet-proof.json";

export const CONTRACT = proof.contract_id;
export const BLEND_POOL = proof.blend_pool;
export const XLM_SAC = proof.collateral.address;
export const CLUB_W = Object.fromEntries(Object.entries(proof.club_muxed_addresses).map(([k, v]) => [k, v.w]));
export const CLUB_ID = Object.fromEntries(Object.entries(proof.club_muxed_addresses).map(([k, v]) => [k, v.id]));
export const PROOF = proof;
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const EXPLORER_TX = (h) => "https://stellar.expert/explorer/testnet/tx/" + h;
export const EXPLORER_CONTRACT = (c) => "https://stellar.expert/explorer/testnet/contract/" + c;

const server = new rpc.Server(RPC_URL);
const PASS = Networks.TESTNET;
const READ_SOURCE = proof.accounts.admin;

export const ERRORS = {
  3: "PriceMoved", 4: "ClubIsFull", 5: "TradingPaused", 6: "MaxClubsReached",
  7: "InvalidClubAddress", 8: "UnknownClub", 9: "InvalidAmount", 10: "InvalidLeverage",
  11: "PositionNotFound", 12: "PositionClosed",
};

const addr = (a) => new Address(a).toScVal();
const i128 = (v) => nativeToScVal(BigInt(v), { type: "i128" });
const u32 = (v) => nativeToScVal(Number(v), { type: "u32" });
const u64 = (v) => nativeToScVal(BigInt(v), { type: "u64" });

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
    if (!/exist|createAccountAlreadyExist/i.test(t)) throw new Error("Friendbot: " + t.slice(0, 200));
  }
  return true;
}

export async function xlmBalance(pub) {
  const tx = await buildTx(READ_SOURCE, "get_config", []);
  // balance via XLM SAC
  const acct = await server.getAccount(READ_SOURCE);
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: PASS })
    .addOperation(new Contract(XLM_SAC).call("balance", addr(pub)))
    .setTimeout(60).build();
  const sim = await server.simulateTransaction(t);
  if (rpc.Api.isSimulationError(sim)) return 0n;
  return BigInt(scValToNative(sim.result.retval));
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

export async function blendXlmReserve() {
  const acct = await server.getAccount(READ_SOURCE);
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: PASS })
    .addOperation(new Contract(BLEND_POOL).call("get_reserve", addr(XLM_SAC)))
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
