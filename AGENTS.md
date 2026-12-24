# AGENTS.md

Ultron: a Long/Short market on 8 football clubs on Stellar testnet (Protocol 30), with CAP-84 `W...` club addresses and Blend yield on idle margin.

## Layout
- `contracts/`: Cargo workspace, member `contracts/ultron-market` (soroban-sdk 30.0.0).
- `web/`: Vite app. Reads and writes Stellar testnet directly from the browser via `@stellar/stellar-sdk`.
- `scripts/verify`: read-only on-chain verifier. `scripts/tx_events.py` decodes events and error codes. `scripts/oracle-sync.mjs`: fetches finished ESPN scores and prepares/submits dual-oracle reports (dry run by default).
- `evidence/testnet-proof.json`: contract id, wasm hash, Blend pool, club `W...` addresses, tx hashes. `web/src/testnet-proof.json` is a copy the web build imports.

## Environment
- No environment variables or secrets are needed to run the web app, the tests, or `./scripts/verify`.
- The web app creates a testnet demo key in the browser and funds it from Friendbot. Never commit secret keys (`S...` seeds).
- Tools: Node 20+, Rust stable with the `wasm32v1-none` target, Stellar CLI 30.x, `curl`, `jq`, `python3`. Contract builds need Rust 1.91+ (tested on 1.100.1).

## Commands
```bash
# web
cd web && npm ci
npm run dev        # local dev server
npm run build      # outputs web/dist
npm run preview

# contract
cd contracts
cargo test         # 19 tests
stellar contract build

# verify the live testnet deployment (expect "29 passed, 0 failed")
./scripts/verify
```

## One-command demo
Open https://ultron-stellar.vercel.app, click **Launch app →** (or open `#/markets`), click **Try demo wallet**, open `$ARS`, place a Long or Short, then close it from **Portfolio**.

## Deployed
- Contract: `CC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDW23S` (testnet)
- Blend pool: `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF` (testnet)
- Vercel project: `ultron-stellar`, root directory `web/`
