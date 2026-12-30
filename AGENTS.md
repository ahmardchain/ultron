# AGENTS.md

Ultron: a Long/Short market on 8 football clubs on Stellar testnet (Protocol 30), with CAP-84 `W...` club addresses and Blend yield on idle USDC margin. Collateral is Blend v2 testnet USDC (SAC `CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`).

- Live app: https://ultron-stellar.vercel.app/ (markets: https://ultron-stellar.vercel.app/#/markets)
- Source: https://github.com/ahmardchain/ultron
- Claims mapped to proof: [`CLAIMS.md`](CLAIMS.md)

## Layout
- `contracts/`: Cargo workspace, member `contracts/ultron-market` (soroban-sdk 30.0.0).
- `web/api/faucet.js`: same-origin proxy for Blend's testnet faucet (returns the faucet envelope that opens the USDC trustline and pays 1,000 testnet USDC). `web/vite.config.mjs` serves `/api/*` locally.
- `web/`: Vite app. Reads and writes Stellar testnet directly from the browser via `@stellar/stellar-sdk`.
- `scripts/verify`: read-only on-chain verifier. `scripts/tx_events.py` decodes events and error codes. `scripts/oracle-sync.mjs`: fetches finished ESPN scores and prepares/submits dual-oracle reports (dry run by default).
- `evidence/testnet-proof.json`: contract id, wasm hash, Blend pool, club `W...` addresses, tx hashes. `web/src/testnet-proof.json` is a copy the web build imports.
- `.github/workflows/ci.yml`: builds `web/` and runs `cargo test` on every push and pull request to `main`.

## Environment
- No environment variables or secrets are needed to run the web app, the tests, or `./scripts/verify`.
- The web app creates a testnet demo key in the browser and funds it from Friendbot (XLM for fees) and gets 1,000 testnet USDC from Blend's testnet faucet via `/api/faucet`. Never commit secret keys (`S...` seeds).
- Tools: Node 22.12+, Rust stable with the `wasm32v1-none` target, Stellar CLI 30.x, `curl`, `jq`, `python3`. Contract builds need Rust 1.91+ (tested on 1.100.1).

## Commands
```bash
# web
cd web && npm ci
npm run dev        # local dev server
npm run build      # outputs web/dist
npm run preview

# contract
cd contracts
cargo test         # 25 tests
stellar contract build

# verify the live testnet deployment (expect "34 passed, 0 failed")
./scripts/verify
```

## Judge demo (no wallet extension)
Open https://ultron-stellar.vercel.app, click **Launch app →** (or open `#/markets`), click **Try demo wallet**, open **Barcelona (`$BAR`)** (https://ultron-stellar.vercel.app/#/club/BAR), place a Long or Short, then close it from **Portfolio**.

All 8 clubs, including `$MCI`, are unpaused and tradeable right now. `$MCI` was paused by the oracle conflict test and later unpaused. The next kickoff locks are `$MCI` vs Tottenham Hotspur (Sun Jan 3, 2027, 17:30 WAT), `$ARS` vs Ipswich Town (Sat Jan 2, 2027, 16:00 WAT), `$LIV` vs Coventry City (Sat Jan 2, 2027, 16:00 WAT), and `$CHE` vs Newcastle United (Sun Jan 3, 2027, 15:00 WAT). `$BAR`, `$RMA`, `$PSG` and `$BAY` have no kickoff before Jan 2, 2027. A club locks on-chain at its next kickoff until the 2-of-2 oracle settles that match (`MatchInProgress`, #21).

## Deployed
- Contract: `CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB` (testnet), wasm hash `4dbabe4a76b637aca964d8714079ad0e9c05191be758b81b526b002814bbfc71``
- Collateral: Blend testnet USDC SAC `CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`
- Blend pool: `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF` (testnet)
- Previous deployments (superseded): `CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD` (USDC, kickoff lock), `CDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PHWCM` (USDC), `CC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDW23S` (XLM)
- Vercel project: `ultron-stellar`, root directory `web/`
