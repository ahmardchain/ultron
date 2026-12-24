# Ultron

**Every football club has a price. Go long or short on Stellar, while idle margin earns Blend yield between matchdays.**

Ultron is a continuous Long/Short market on 8 football clubs (`$ARS`, `$LIV`, `$MCI`, `$CHE`, `$RMA`, `$BAR`, `$BAY`, `$PSG`) built on a Soroban contract (Stellar Protocol 30). A club's price only moves when a match result is settled on-chain, and you can trade a club up or down between and around matchdays. While a position is open, its XLM margin is supplied to the live Blend pool and comes back with accrued yield when the position closes.

![Ultron markets page reading live Stellar testnet state](evidence/screenshot.png)

## Live demo

- **App:** https://ultron-stellar.vercel.app
- **Contract (testnet):** [`CAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GZMIM`](https://stellar.expert/explorer/testnet/contract/CAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GZMIM)
- **Blend pool (testnet):** [`CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF`](https://stellar.expert/explorer/testnet/contract/CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF)

### 60-second judge path (no wallet, no extension)

1. Open https://ultron-stellar.vercel.app. This is the standalone Ultron landing page. Click **Launch app →** (or open https://ultron-stellar.vercel.app/#/markets). Club prices, the `$MCI` **PAUSED** badge and the Blend chip are read live from the testnet contract. Past results, dates and next kickoffs on the chart, the **LIVE AND NEXT.** strip and the Feed are read live from ESPN through `/api/fixtures`.
2. Click **Try demo wallet**. The app creates a key in your browser and funds it with Friendbot XLM (about 5 seconds).
3. Open `$ARS`, choose **Long** or **Short**, set an amount and leverage, and place the order. The transaction is signed by your demo wallet and sent to testnet; the toast links to the explorer.
4. Open **Portfolio** to see the position read back from the contract, and the club's `W...` address. Close it to get margin + Blend yield + PnL back.
5. Open **You** for the Blend pool, the bTokens the market holds, and the limits.
6. Run `./scripts/verify` to re-check the deployment, the 8 club `W...` addresses, Blend supply/withdraw and every guard rejection against Stellar testnet RPC. Run `node scripts/oracle-sync.mjs` to see the real finished scores ESPN reports for the 8 clubs and the oracle calls that would settle them.

## Why this only works on Stellar 2026: two mixtape tracks connected

**1. Six protocol upgrades: Protocol 30 *Bell*, CAP-84 muxed contract addresses (`W...`).**
One Soroban contract serves all 8 clubs. Each club gets its own deterministic muxed address: the contract's C-address plus mux id 1..8. `open_position` takes a `MuxedAddress` (native in `soroban-sdk 30.0.0`), rejects any `W...` that belongs to another contract or has no id, and routes the trade to the club named by the id. A wallet or exchange can therefore "send to the `$ARS` address" and land on the right club without a club parameter.

| Club | Mux id | `W...` address |
|---|---:|---|
| `$ARS` | 1 | `WAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GYAAAAAAAAAAAAEWN4` |
| `$LIV` | 2 | `WAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GYAAAAAAAAAAAAJH64` |
| `$MCI` | 3 | `WAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GYAAAAAAAAAAAANXP4` |
| `$CHE` | 4 | `WAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GYAAAAAAAAAAAASEY4` |
| `$RMA` | 5 | `WAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GYAAAAAAAAAAAAWUJ4` |
| `$BAR` | 6 | `WAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GYAAAAAAAAAAAA3F24` |
| `$BAY` | 7 | `WAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GYAAAAAAAAAAAA7VL4` |
| `$PSG` | 8 | `WAS2MBGTGOW45T6OK3OOGKO2LL5S2D7UO4G7N2IHL5P3UHHQGQ2GYAAAAAAAAAAABACU6` |

**2. More to plug into: Blend v2 live pool.**
Clubs play once or twice a week, so margin would otherwise sit idle most days. On `open_position` the contract supplies the trader's XLM margin to Blend pool `CCEBVD...` (authorizing the pool's token pull with `authorize_as_current_contract`). On `close_position` it withdraws the margin plus accrued Blend interest, then pays out margin + PnL.

## Walkthrough with real numbers

Recorded on Stellar testnet on Dec 24, 2026. Full record: [`evidence/testnet-proof.json`](evidence/testnet-proof.json).

1. **Open Long `$ARS`** through the `$ARS` `W...` address: 100 XLM margin at 5x. The Blend pool emitted a supply of 1,000,000,000 stroops (100 XLM), minted as 284,392,223 bTokens. Position #1.
2. **Open Short `$ARS`** the same way, 100 XLM at 5x, as the counterparty. Position #2.
3. **Guards rejected on-chain:** a stale expected price (`PriceMoved`), a trade above the club's open-interest cap (`ClubIsFull`), an oracle report 8 days old (`StaleReport`), and an open on a paused club (`TradingPaused`).
4. **Oracle conflict:** oracle A reported the `$MCI` match as 2-0, oracle B reported 1-0. The contract emitted `oracle_conflict`, paused `$MCI` and left its price at 191.74.
5. **Settlement:** both oracles reported the `$ARS` match as 3-1. `$ARS` moved from **362.35 to 380.4675** (+5%).
6. **Close:** the Long closed at +25 XLM PnL and got back **125.0012462 XLM** (Blend withdrew 100.0012462 XLM, yield +0.0012462). The Short closed at -25 XLM and got back **75.0004057 XLM** (Blend withdrew 100.0004057 XLM, yield +0.0004057).

## On-chain results

| Step | Result | Transaction |
|---|---|---|
| Upload wasm | SUCCESS | [`2f79055a…ce87`](https://stellar.expert/explorer/testnet/tx/2f79055a1e15b749bc7078e75667bf0e5db050efa9db33365e2fa9286187ce87) |
| Deploy `ultron-market` | SUCCESS | [`0f111b6b…27c7`](https://stellar.expert/explorer/testnet/tx/0f111b6b467d172916ee47e9e3a03b20e6903f012956d780580978d37ebf27c7) |
| Initialize 8 clubs, Blend pool, 2 oracles | SUCCESS | [`4c7b2a6b…03bc`](https://stellar.expert/explorer/testnet/tx/4c7b2a6b6e9064779bdcde2e21ba3bf1869ee858c994316ff6abf8fd48d503bc) |
| Open Long `$ARS` via `W...` address, Blend supply | SUCCESS, position #1 | [`c22aa99b…2451`](https://stellar.expert/explorer/testnet/tx/c22aa99b12457c90d65ed276c1d424fb4a0f763833c73c8b2a327e0407c62451) |
| Open Short `$ARS` via `W...` address, Blend supply | SUCCESS, position #2 | [`f1ea18a4…7e8d`](https://stellar.expert/explorer/testnet/tx/f1ea18a4159629044d2dd20e129166d4dced77b805682af784f6c404466f7e8d) |
| Guard `PriceMoved` (#3) | FAILED as expected | [`5ffae9cd…3d86`](https://stellar.expert/explorer/testnet/tx/5ffae9cd9cba45a69b602008b4ee8a04bbcacda97d09adf465ebe21a87203d86) |
| Guard `ClubIsFull` (#4) | FAILED as expected | [`99efbc54…f469`](https://stellar.expert/explorer/testnet/tx/99efbc54f4dc4dd60a71230d974bca7be66b1fe51a411ef59615a12a0a74f469) |
| Oracle A: `$MCI` 2-0 | Pending | [`611b0641…46f5`](https://stellar.expert/explorer/testnet/tx/611b064121e6adbc63869c5b3b4812a74bdbbdf9dc1452fd4d3b3c3b81f246f5) |
| Oracle B: `$MCI` 1-0, conflict, `$MCI` paused | ConflictPaused | [`cbef5ea4…83b1`](https://stellar.expert/explorer/testnet/tx/cbef5ea401932c6af3f698ef23442d52f35128e2a5eb576e980af64d8f9e83b1) |
| Guard `StaleReport` (#14) | FAILED as expected | [`e612f78a…c07b`](https://stellar.expert/explorer/testnet/tx/e612f78afbd3e27aa25fba3726e72af25a71a0a6009aa4337f4b03b7ad1cc07b) |
| Guard `TradingPaused` (#5) | FAILED as expected | [`6c0d7aac…5ae1`](https://stellar.expert/explorer/testnet/tx/6c0d7aacaecac3ddc195c8b16f4db44d534756afc6b8feae7210bc1163615ae1) |
| Oracle A: `$ARS` 3-1 | Pending | [`ed6f726d…9a08`](https://stellar.expert/explorer/testnet/tx/ed6f726d16e1c6e0097188d1501e3591a186970bf574c3d4bad3a737ff4a9a08) |
| Oracle B: `$ARS` 3-1, settled 362.35 -> 380.4675 | Settled | [`99cab37a…52bc`](https://stellar.expert/explorer/testnet/tx/99cab37aa67196f2662e5c99093065ebe521ad8c7d08f530f7d12965cb3952bc) |
| Close Short #2, Blend withdraw + yield | -25 XLM, paid 75.0004057 XLM | [`54e6bdfe…009e`](https://stellar.expert/explorer/testnet/tx/54e6bdfe87ecf0d761a52af3570ff2e3711a6b660663564029e1e49f9908009e) |
| Close Long #1, Blend withdraw + yield | +25 XLM, paid 125.0012462 XLM | [`f65a0ff3…7ded`](https://stellar.expert/explorer/testnet/tx/f65a0ff38e56701c83b8c9059f876fdaf22e6c493954c12f496796a0b5ec7ded) |

- Contract wasm hash: `8ca6415ce13d1e2add5d271ed0837e92200e77c6c9a1ec4fa0274a8238f02948`
- Collateral: testnet XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`

## Verify it yourself

```bash
./scripts/verify
```

The script needs the Stellar CLI, `curl`, `jq` and `python3`, and no keys. It reads `evidence/testnet-proof.json` and checks, against Stellar testnet RPC and read-only contract views:

- the deployed wasm hash and that 8 clubs are initialized
- that each of the 8 `W...` addresses decodes (CAP-84, CRC16 checked) to this contract with mux id 1..8
- that the contract config points at the Blend pool
- the Blend `supply` event on open and `withdraw` events on both closes, plus the payout events
- that the four guard transactions are `FAILED` on-chain with the expected contract error codes
- the `oracle_conflict` event, that `$MCI` is paused, and the stored `$ARS` settlement 362.35 -> 380.4675

Last run: **25 passed, 0 failed** ([`evidence/verify-output.txt`](evidence/verify-output.txt)).

Unit tests: `cd contracts && cargo test` runs 13 tests covering 8-club init, `W...` routing for ids 1..8, rejection of foreign, id-less and id-9 muxed addresses, Blend supply/withdraw and yield, `PriceMoved`, `ClubIsFull`, `TradingPaused`, `MaxClubsReached`, dual-oracle settlement and PnL, conflict pause, stale/future/unknown oracle, and the profit cap.

## Live football feed and oracle sync

- `GET https://ultron-stellar.vercel.app/api/fixtures` returns live JSON for `$ARS`, `$LIV`, `$MCI`, `$CHE`, `$RMA`, `$BAR`, `$BAY` and `$PSG` (`results`, `live`, `upcoming`, `next`), with `Cache-Control: s-maxage=60, stale-while-revalidate=120`.
- `node scripts/oracle-sync.mjs [--days 7] [--club ARS]` is a dry run: it lists real finished matches from ESPN, the two `submit_match_result` calls (oracle A and oracle B, match id = ESPN event id, score from the club's side) and whether each match is already settled on-chain. It submits nothing.
- `node scripts/oracle-sync.mjs --submit` sends those reports as both oracles. It needs `ORACLE_A_SECRET` and `ORACLE_B_SECRET` (or `ORACLE_A_KEY_FILE` / `ORACLE_B_KEY_FILE`) and skips matches that are already settled. Needs `cd web && npm ci` first for `@stellar/stellar-sdk`.

## Run locally

```bash
# web app
cd web && npm ci && npm run dev

# contract
cd contracts && cargo test
stellar contract build        # needs the wasm32v1-none target
```

## Limits and what is simulated

- **Testnet only.** Nothing here touches mainnet or real money.
- **Collateral is testnet XLM, not USDC.** XLM is an enabled reserve in the Blend testnet pool, and any judge can fund a wallet from Friendbot. Blend testnet USDC has no Friendbot path.
- **Blend version.** The testnet pool runs the Blend v2 pool wasm, the same code as mainnet v2/v2.1 pools. There is no separately labelled v2.1 pool on testnet.
- **Oracles are demo accounts.** Two oracle keys we control submitted the demo match scores in the proof above by hand. `scripts/oracle-sync.mjs` now pulls the real finished scores for the 8 clubs from ESPN and can submit them as both oracles (see below).
- **Real match data, live.** On every visit the app calls `GET /api/fixtures`, a Vercel function that reads ESPN's public soccer API for all 8 clubs across league, Champions League and domestic cups (cached 60 s at the edge). It returns each club's last 10 finished competitive matches (date, kickoff, opponent, score, W/D/L, competition), any match in progress, and the next scheduled fixtures with kickoff times. The chart's match bands and opponent rail, the next-game label and date, the **LIVE AND NEXT.** strip, club cards, club pages and the Feed use that data. Kickoffs are shown in the visitor's own timezone with a live countdown. `web/src/market-data.json` and `web/src/inplay.json` hold a verified ESPN snapshot (Dec 24, 2026) that is only used until `/api/fixtures` answers or if it fails.
- **Modeled prices.** The price curves between and inside matches (minute-by-minute ticks), sparklines, the per-match price-move percentages, and the Win/Draw/Lose forecast split for the next game are modeled for the prototype. The chart is anchored to each club's live on-chain price. Current club prices, paused states, open interest, positions, balances and Blend bTokens are read live from the contract.
- **Guard buttons in the app** simulate the call against the live contract and show the contract's error. They do not submit a failing transaction. The failed transactions in the table above were submitted on-chain.
- **Profit cap.** A winning position is paid from net losses held by the market, so profit can be capped if the market lacks funds.
- **`MaxClubsReached` (#6)** is covered by a unit test only. Triggering it live needs one trader with open positions in 8 clubs.
- **Limit orders** are shown in the UI but are not on-chain yet. Market orders are live.
- **`$MCI` stays paused** from the oracle conflict test until the admin unpauses it.

## Layout

```
contracts/            Soroban workspace (contracts/ultron-market: lib.rs, test.rs, snapshots)
web/                  Vite app (vanilla JS + @stellar/stellar-sdk), deployed to Vercel
web/api/fixtures.js   Live ESPN fixture/result feed (/api/fixtures)
web/lib/espn-fixtures.mjs  Shared ESPN normaliser for the API and oracle-sync
scripts/verify        Re-runnable on-chain verifier
scripts/oracle-sync.mjs  Real ESPN results -> dual-oracle submit_match_result calls (dry run by default)
scripts/tx_events.py  Event/error decoder used by verify
evidence/             testnet-proof.json, verify-output.txt, screenshot
```

MIT License.
