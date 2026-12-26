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
// ORACLE_A_KEY_FILE / ORACLE_B_KEY_FILE pointing at a Stellar CLI identity file (seed_phrase = "..." or
// secret_key = "S...") or a file holding an S... secret. An env var may also hold a Stellar CLI identity alias
// (e.g. ultron-oracle-a) or the path of an identity file. Seed phrases are derived the same way as the Stellar CLI
// (BIP-39 seed, SLIP-0010 ed25519, path m/44'/148'/0') using only node:crypto, with no extra packages.
// When oracle keys are set, the dry run also loads both signers, checks them against the contract's oracle keys and
// simulates each submit_match_result (read-only, nothing is signed or sent).
// Uses @stellar/stellar-sdk from web/node_modules (run `cd web && npm ci` first).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import os from "node:os";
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
// ---- Oracle key loading: S... secrets, Stellar CLI identity files (seed_phrase or secret_key), or identity aliases ----
const SECRET_RE = /^S[A-Z2-7]{55}$/;

function tomlString(txt, key) {
  const m = new RegExp("^\\s*" + key + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')", "m").exec(txt);
  return m ? (m[1] ?? m[2]).trim() : null;
}

// BIP-39: mnemonic -> 64-byte seed (PBKDF2-HMAC-SHA512, 2048 rounds, empty passphrase).
function mnemonicToSeed(phrase) {
  return crypto.pbkdf2Sync(phrase.trim().replace(/\s+/g, " ").normalize("NFKD"), "mnemonic", 2048, 64, "sha512");
}

// SLIP-0010 ed25519 hardened derivation along m/44'/148'/0', the path the Stellar CLI uses for identity seed phrases.
function slip10Ed25519(seed, indices = [44, 148, 0]) {
  let I = crypto.createHmac("sha512", "ed25519 seed").update(seed).digest();
  let key = I.subarray(0, 32), chain = I.subarray(32);
  for (const i of indices) {
    const data = Buffer.alloc(37);
    Buffer.from(key).copy(data, 1);
    data.writeUInt32BE((i | 0x80000000) >>> 0, 33);
    I = crypto.createHmac("sha512", chain).update(data).digest();
    key = I.subarray(0, 32); chain = I.subarray(32);
  }
  return Buffer.from(key);
}

function keypairFromMnemonic(phrase) {
  const words = phrase.trim().split(/\s+/).length;
  if (![12, 15, 18, 21, 24].includes(words)) throw new Error("seed phrase has " + words + " words, expected 12 or 24");
  return sdk.Keypair.fromRawEd25519Seed(slip10Ed25519(mnemonicToSeed(phrase)));
}

// Returns { kp, source } or null when nothing is configured. Errors never contain key material.
function keypairFromText(txt, where) {
  const secret = tomlString(txt, "secret_key") || (SECRET_RE.test(txt.trim()) ? txt.trim() : null);
  if (secret) {
    if (!SECRET_RE.test(secret)) throw new Error(where + ": secret_key is not a valid S... secret");
    return { kp: sdk.Keypair.fromSecret(secret), source: where + " (secret_key)" };
  }
  const phrase = tomlString(txt, "seed_phrase");
  if (phrase) return { kp: keypairFromMnemonic(phrase), source: where + " (seed_phrase)" };
  const bare = txt.trim();
  if (/^[a-z]+(\s+[a-z]+){11,23}$/.test(bare)) return { kp: keypairFromMnemonic(bare), source: where + " (seed phrase)" };
  throw new Error(where + ": no secret_key or seed_phrase found");
}

function identityPath(alias) {
  const dir = process.env.STELLAR_CONFIG_DIR || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "stellar");
  return path.join(dir, "identity", alias + ".toml");
}

function loadSigner(envName, fileEnv) {
  const file = process.env[fileEnv];
  if (file) {
    if (!fs.existsSync(file)) throw new Error(fileEnv + ": file not found");
    return keypairFromText(fs.readFileSync(file, "utf8"), fileEnv);
  }
  const v = (process.env[envName] || "").trim();
  if (!v) return null;
  if (SECRET_RE.test(v)) return { kp: sdk.Keypair.fromSecret(v), source: envName + " (S... secret)" };
  if (fs.existsSync(v) && fs.statSync(v).isFile()) return keypairFromText(fs.readFileSync(v, "utf8"), envName);
  if (/^[A-Za-z0-9_.-]+$/.test(v) && fs.existsSync(identityPath(v))) return keypairFromText(fs.readFileSync(identityPath(v), "utf8"), envName + " identity " + v);
  if (/\s/.test(v)) return { kp: keypairFromMnemonic(v), source: envName + " (seed phrase)" };
  throw new Error(envName + ": not an S... secret, a readable key file, or a Stellar CLI identity alias");
}

function loadBothSigners() {
  const out = {};
  for (const [label, envName, fileEnv] of [["oracle_a", "ORACLE_A_SECRET", "ORACLE_A_KEY_FILE"], ["oracle_b", "ORACLE_B_SECRET", "ORACLE_B_KEY_FILE"]]) {
    try { out[label] = loadSigner(envName, fileEnv); }
    catch (e) { out[label] = null; out[label + "_error"] = e.message; }
  }
  return out;
}

const require = createRequire(path.join(ROOT, "web/package.json"));
let sdk = null;
try { sdk = require("@stellar/stellar-sdk"); } catch { console.log("\n(@stellar/stellar-sdk not installed: run `cd web && npm ci` to check on-chain state)"); }
const { Contract, Networks, TransactionBuilder, nativeToScVal, scValToNative, rpc, Address } = sdk || {};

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
  // Optional signer check: load both oracle signers and simulate (never sign or send) each report.
  const keysConfigured = ["ORACLE_A_SECRET", "ORACLE_B_SECRET", "ORACLE_A_KEY_FILE", "ORACLE_B_KEY_FILE"].some((k) => process.env[k]);
  if (keysConfigured && sdk) {
    const signers = loadBothSigners();
    console.log("\nOracle signers (public keys only, nothing is signed or sent):");
    let ok = true;
    for (const label of ["oracle_a", "oracle_b"]) {
      const sg = signers[label];
      if (!sg) { ok = false; console.log("  " + label + ": NOT LOADED" + (signers[label + "_error"] ? " (" + signers[label + "_error"] + ")" : " (no key configured)")); continue; }
      const pk = sg.kp.publicKey();
      const expected = proof.accounts[label];
      const match = pk === expected;
      if (!match) ok = false;
      console.log("  " + label + ": " + pk + " from " + sg.source + " · " + (match ? "matches the contract's " + label : "DOES NOT MATCH the contract's " + label + " " + expected));
    }
    if (finals.length) {
      const server = new sdk.rpc.Server(RPC_URL);
      console.log("\nSimulated submit_match_result (read-only):");
      for (const r of finals) {
        for (const label of ["oracle_a", "oracle_b"]) {
          const sg = signers[label];
          if (!sg) continue;
          try {
            const acct = await server.getAccount(sg.kp.publicKey());
            const tx = new TransactionBuilder(acct, { fee: "1000000", networkPassphrase: Networks.TESTNET })
              .addOperation(new Contract(CONTRACT).call("submit_match_result",
                new Address(sg.kp.publicKey()).toScVal(),
                nativeToScVal(BigInt(r.matchId), { type: "u64" }),
                nativeToScVal(r.clubId, { type: "u32" }),
                nativeToScVal(r.gf, { type: "u32" }),
                nativeToScVal(r.ga, { type: "u32" }),
                nativeToScVal(BigInt(Math.floor(Date.now() / 1000)), { type: "u64" })))
              .setTimeout(120).build();
            const sim = await server.simulateTransaction(tx);
            if (rpc.Api.isSimulationError(sim)) {
              const code = /Error\(Contract, #(\d+)\)/.exec(sim.error);
              console.log("  " + label + " " + r.matchId + " $" + r.club + " " + r.score + ": would be rejected" + (code ? " (Contract #" + code[1] + ")" : "") + ": " + String(sim.error).split("\n")[0].slice(0, 160));
            } else {
              console.log("  " + label + " " + r.matchId + " $" + r.club + " " + r.score + ": simulation ok, returns " + JSON.stringify(scValToNative(sim.result.retval)));
            }
          } catch (e) {
            console.log("  " + label + " " + r.matchId + " $" + r.club + ": simulation failed (" + String(e.message).slice(0, 160) + ")");
          }
        }
      }
    }
    console.log(ok ? "\nBoth oracle signers loaded and match the contract." : "\nOracle signer check failed.");
  }
  console.log("\nDry run complete. Nothing was submitted. Re-run with --submit and oracle keys to send these reports.");
  process.exit(0);
}

const signers = sdk ? loadBothSigners() : {};
const signerA = signers.oracle_a, signerB = signers.oracle_b;
if (!sdk || !signerA || !signerB) {
  console.error("\n--submit needs @stellar/stellar-sdk and both oracle keys (ORACLE_A_SECRET/ORACLE_B_SECRET or ORACLE_A_KEY_FILE/ORACLE_B_KEY_FILE: an S... secret, a seed phrase, or a Stellar CLI identity file or alias).");
  for (const label of ["oracle_a", "oracle_b"]) if (signers[label + "_error"]) console.error("  " + label + ": " + signers[label + "_error"]);
  process.exit(2);
}
const kpA = signerA.kp, kpB = signerB.kp;
for (const [label, kp] of [["oracle_a", kpA], ["oracle_b", kpB]]) {
  if (kp.publicKey() !== proof.accounts[label]) {
    console.error("\n" + label + " key resolves to " + kp.publicKey() + ", not the contract's " + label + " " + proof.accounts[label] + ". Nothing was submitted.");
    process.exit(2);
  }
}
console.log("\nOracle signers: oracle_a " + kpA.publicKey() + " from " + signerA.source + " · oracle_b " + kpB.publicKey() + " from " + signerB.source);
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
