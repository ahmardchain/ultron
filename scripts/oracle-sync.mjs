#!/usr/bin/env node
// oracle-sync: pull real finished match scores for the 8 Ultron clubs from ESPN's public soccer API
// and prepare (or submit) dual-oracle reports to submit_match_result on the Ultron testnet contract.
//
//   node scripts/oracle-sync.mjs                 # dry run (default): print real results + the oracle calls, submit nothing
//   node scripts/oracle-sync.mjs --days 7        # look back N days (default 7)
//   node scripts/oracle-sync.mjs --club ARS      # one club only
//   node scripts/oracle-sync.mjs --match 401879204  # one ESPN event only
//   node scripts/oracle-sync.mjs --submit        # submit as oracle A and oracle B (needs keys, see below)
//
// Keys for --submit (never commit them): ORACLE_A_SECRET / ORACLE_B_SECRET env vars, or
// ORACLE_A_KEY_FILE / ORACLE_B_KEY_FILE pointing at a Stellar CLI identity file or a file holding an S... secret.
// Uses @stellar/stellar-sdk from web/node_modules (run `cd web && npm ci` first).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { loadFixtures, CLUBS } from "../web/lib/espn-fixtures.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const proof = JSON.parse(fs.readFileSync(path.join(ROOT, "evidence/testnet-proof.json"), "utf8"));
const CONTRACT = proof.contract_id;
const CLUB_ID = Object.fromEntries(Object.entries(proof.club_muxed_addresses).map(([k, v]) => [k, v.id]));
const RPC_URL = "https://soroban-testnet.stellar.org";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
if (flag("--help") || flag("-h")) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).map((l) => l.slice(3)).join("\n"));
  process.exit(0);
}
const submit = flag("--submit");
const days = Number(opt("--days", "7"));
const only = opt("--club", "").toUpperCase();
const matchOnly = opt("--match", ""); // ESPN event id: settle just this match

const data = await loadFixtures();
if (Object.keys(data.errors || {}).length) console.error("ESPN warnings:", data.errors);
const since = Date.now() - days * 86400e3;
const rows = [];
for (const club of CLUBS) {
  if (only && club.code !== only) continue;
  const c = data.clubs[club.code];
  if (!c) { console.error(`no ESPN data for ${club.code}`); continue; }
  for (const m of c.results) {
    if (m.ko < since) continue;
    if (matchOnly && String(m.id) !== matchOnly) continue;
    rows.push({ club: club.code, clubId: CLUB_ID[club.code], matchId: m.id, date: m.kickoffIso, comp: m.competition,
      fixture: `${club.name} ${m.home ? "vs" : "at"} ${m.oppFull}`, score: `${m.gf}-${m.ga}`, gf: m.gf, ga: m.ga, res: m.res,
      pens: m.pens ? ` (pens ${m.shootout ? m.shootout.join("-") : ""})` : "", status: m.statusDetail });
  }
  for (const m of c.live) rows.push({ club: club.code, live: true, date: m.kickoffIso, comp: m.competition, fixture: `${club.name} ${m.home ? "vs" : "at"} ${m.oppFull}`, score: `${m.gf ?? 0}-${m.ga ?? 0}`, clock: m.clock });
}
rows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

console.log(`Ultron oracle sync · ESPN fetch ${data.fetchedAt} · finished matches in the last ${days} day(s)${only ? " · " + only : ""}`);
console.log(`Contract ${CONTRACT} (testnet) · mode: ${submit ? "SUBMIT" : "dry run (nothing is submitted)"}\n`);
if (!rows.length) console.log("No finished matches in this window.");
for (const r of rows) {
  if (r.live) { console.log(`LIVE  $${r.club}  ${r.fixture}  ${r.score}  ${r.clock}  [${r.comp}] — not final, skipped`); continue; }
  console.log(`FINAL $${r.club}  ${r.date.slice(0, 16).replace("T", " ")}Z  ${r.fixture}  ${r.score}${r.pens}  ${r.res}  [${r.comp}]  ESPN event ${r.matchId}`);
  console.log(`      submit_match_result(oracle_a, match_id=${r.matchId}, club_id=${r.clubId}, goals_for=${r.gf}, goals_against=${r.ga}, timestamp=<ledger time>)`);
  console.log(`      submit_match_result(oracle_b, match_id=${r.matchId}, club_id=${r.clubId}, goals_for=${r.gf}, goals_against=${r.ga}, timestamp=<ledger time>)`);
}
const finals = rows.filter((r) => !r.live);

// Read-only chain check: which of these ESPN matches are already settled / pending / conflicted.
const require = createRequire(path.join(ROOT, "web/package.json"));
let sdk = null;
try { sdk = require("@stellar/stellar-sdk"); } catch { console.log("\n(@stellar/stellar-sdk not installed: run `cd web && npm ci` to check on-chain state)"); }

async function view(server, fn, matchId, clubId) {
  const { Address, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, scValToNative, rpc } = sdk;
  const src = proof.accounts.admin;
  const acct = await server.getAccount(src);
  const tx = new TransactionBuilder(acct, { fee: "1000000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(CONTRACT).call(fn, nativeToScVal(BigInt(matchId), { type: "u64" }), nativeToScVal(Number(clubId), { type: "u32" }))).setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) return null;
  return scValToNative(sim.result.retval);
}

if (sdk && finals.length) {
  const server = new sdk.rpc.Server(RPC_URL);
  console.log("\nOn-chain state:");
  for (const r of finals) {
    try {
      const s = await view(server, "get_settlement", r.matchId, r.clubId);
      const p = s ? null : await view(server, "get_pending", r.matchId, r.clubId);
      r.settled = !!s;
      console.log(`  ${r.matchId} $${r.club} ${r.score}: ${s ? `settled ${s.goals_for}-${s.goals_against}` : p ? "one oracle report pending" : "not reported"}`);
    } catch (e) { console.log(`  ${r.matchId}: chain read failed (${e.message})`); }
  }
}

if (!submit) {
  console.log("\nDry run complete. Re-run with --submit and oracle keys to send these reports.");
  process.exit(0);
}

function loadSecret(envName, fileEnv) {
  if (process.env[envName]) return process.env[envName].trim();
  const f = process.env[fileEnv];
  if (f && fs.existsSync(f)) {
    const txt = fs.readFileSync(f, "utf8");
    const m = /secret_key\s*=\s*"?(S[A-Z2-7]{55})"?/.exec(txt) || /(S[A-Z2-7]{55})/.exec(txt);
    if (m) return m[1];
  }
  return null;
}
const secA = loadSecret("ORACLE_A_SECRET", "ORACLE_A_KEY_FILE");
const secB = loadSecret("ORACLE_B_SECRET", "ORACLE_B_KEY_FILE");
if (!sdk || !secA || !secB) {
  console.error("\n--submit needs @stellar/stellar-sdk and both oracle keys (ORACLE_A_SECRET/ORACLE_B_SECRET or ORACLE_A_KEY_FILE/ORACLE_B_KEY_FILE).");
  process.exit(2);
}
const { Keypair, Contract, Networks, TransactionBuilder, nativeToScVal, scValToNative, rpc, Address } = sdk;
const kpA = Keypair.fromSecret(secA), kpB = Keypair.fromSecret(secB);
const server = new sdk.rpc.Server(RPC_URL);

async function send(kp, r) {
  const acct = await server.getAccount(kp.publicKey());
  const now = Math.floor(Date.now() / 1000);
  const tx = new TransactionBuilder(acct, { fee: "1000000", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(CONTRACT).call("submit_match_result",
      new Address(kp.publicKey()).toScVal(),
      nativeToScVal(BigInt(r.matchId), { type: "u64" }),
      nativeToScVal(r.clubId, { type: "u32" }),
      nativeToScVal(r.gf, { type: "u32" }),
      nativeToScVal(r.ga, { type: "u32" }),
      nativeToScVal(BigInt(now), { type: "u64" })))
    .setTimeout(120).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  const prepared = rpc.assembleTransaction(tx, sim).build();
  prepared.sign(kp);
  const sent = await server.sendTransaction(prepared);
  if (sent.status === "ERROR") throw new Error(JSON.stringify(sent.errorResult));
  let got = await server.getTransaction(sent.hash);
  for (let i = 0; i < 30 && got.status === "NOT_FOUND"; i++) { await new Promise((res) => setTimeout(res, 2000)); got = await server.getTransaction(sent.hash); }
  return { hash: sent.hash, status: got.status, result: got.returnValue ? JSON.stringify(scValToNative(got.returnValue)) : "" };
}

console.log("\nSubmitting:");
for (const r of finals) {
  if (r.settled) { console.log(`  skip ${r.matchId} $${r.club}: already settled`); continue; }
  for (const [label, kp] of [["oracle_a", kpA], ["oracle_b", kpB]]) {
    try {
      const out = await send(kp, r);
      console.log(`  ${label} $${r.club} ${r.score} match ${r.matchId}: ${out.status} ${out.result} https://stellar.expert/explorer/testnet/tx/${out.hash}`);
    } catch (e) {
      console.log(`  ${label} $${r.club} match ${r.matchId}: rejected (${String(e.message).slice(0, 200)})`);
    }
  }
}
