# Ultron

**Every football club has a price. Go long or short on Stellar, while idle margin earns Blend yield between matchdays.**

Ultron is a continuous Long/Short market on 8 football clubs (`$ARS`, `$LIV`, `$MCI`, `$CHE`, `$RMA`, `$BAR`, `$BAY`, `$PSG`) built on a Soroban contract (Stellar Protocol 30). A club's price only moves when a match result is settled on-chain, and you can trade a club up or down between and around matchdays. While a position is open, its XLM margin is supplied to the live Blend pool and comes back with accrued yield when the position closes.

![Ultron markets page reading live Stellar testnet state](evidence/screenshot.png)

## Who it is for

- **Football fans** who want a simple way to back a club they believe will win, or bet against one they think will slip, without learning order books or options.
- **Stellar DeFi traders** who want directional exposure to club results while their idle margin keeps earning Blend v2 yield between matchdays, instead of sitting unused.
- **Soroban builders** looking for a working Stellar Protocol 30 reference that combines CAP-84 muxed contract addresses (`W...`), a live Blend v2 pool integration, and a two-key oracle guard.

## Live demo

- **App:** https://ultron-stellar.vercel.app
- **Contract (testnet):** [`CC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDW23S`](https://stellar.expert/explorer/testnet/contract/CC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDW23S)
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
One Soroban contract serves all 8 clubs. Each club gets its own deterministic muxed address: the contract's C-address plus mux id 1..8. `open_position` takes a `MuxedAddress` (native in `soroban-sdk 30.0.0`), rejects any `W...` that belongs to another contract or has no id, and routes the trade to the club named by the id. The `W...` address is a routing identifier passed as an argument to the contract call. It is not an account that receives plain payments: the trader's margin moves from the trader's own account inside `open_position`.

| Club | Mux id | `W...` address |
|---|---:|---|
| `$ARS` | 1 | `WC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDWAAAAAAAAAAAAEIUE` |
| `$LIV` | 2 | `WC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDWAAAAAAAAAAAAJZHE` |
| `$MCI` | 3 | `WC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDWAAAAAAAAAAAANJWE` |
| `$CHE` | 4 | `WC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDWAAAAAAAAAAAAS2BE` |
| `$RMA` | 5 | `WC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDWAAAAAAAAAAAAWKQE` |
| `$BAR` | 6 | `WC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDWAAAAAAAAAAAA33DE` |
| `$BAY` | 7 | `WC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDWAAAAAAAAAAAA7LSE` |
| `$PSG` | 8 | `WC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDWAAAAAAAAAAABA4NG` |

**2. More to plug into: Blend v2 live pool.**
Clubs play once or twice a week, so margin would otherwise sit idle most days. On `open_position` the contract supplies the trader's XLM margin to Blend pool `CCEBVD...` (authorizing the pool's token pull with `authorize_as_current_contract`). On `close_position` it withdraws the margin plus accrued Blend interest, then pays out margin + PnL.

## Walkthrough with real numbers

Recorded on Stellar testnet on Dec 24, 2026 on the upgraded contract. Full record: [`evidence/testnet-proof.json`](evidence/testnet-proof.json).

1. **House reserve:** the admin funded the house reserve with 500 XLM (`fund_reserve`), so a winning trader is paid in full even if they close before the losing side.
2. **Open Long `$ARS`** through the `$ARS` `W...` address: 100 XLM margin at 5x. The Blend pool emitted a supply of 1,000,000,000 stroops (100 XLM), minted as 284,200,788 bTokens. Position #1.
3. **Open Short `$ARS`** the same way, 100 XLM at 5x, as the counterparty. Position #2.
4. **Guards rejected on-chain:** a stale expected price (`PriceMoved`), a trade above the club's open-interest cap (`ClubIsFull`), an oracle report 8 days old (`StaleReport`), and an open on a paused club (`TradingPaused`).
5. **Oracle conflict:** oracle A reported a demo `$MCI` match as 2-0, oracle B reported 1-0. The contract emitted `oracle_conflict`, paused `$MCI` and left its price at 191.74.
6. **Real ESPN settlement:** `node scripts/oracle-sync.mjs --submit` read the finished ESPN results and both oracle keys submitted them: `$ARS` beat Manchester United **3-2** (ESPN event 401879204, 20 Dec 2026), moving `$ARS` from **362.35 to 376.844** (+4%), and `$LIV` beat Tottenham **2-1** (ESPN event 401879200, 19 Dec 2026).
7. **Close, winner first:** the Long closed **first** and still received its full **+20 XLM** PnL (4% x 5 x 100 XLM), paid 120.0008362 XLM (Blend withdrew 100.0008362 XLM, yield +0.0008362). The profit was advanced from the house reserve (500 -> 480 XLM). Then the Short closed at -20 XLM and got back 80.0008362 XLM; its loss went to `house_pnl` (now 20 XLM).

## On-chain results

| Step | Result | Transaction |
|---|---|---|
| upload wasm | SUCCESS | [`941297d1…403e`](https://stellar.expert/explorer/testnet/tx/941297d1ca2754f2d76cd87bfd640e22d1dca836dc4a6cf2da09cb812b6f403e) |
| deploy ultron-market | SUCCESS | [`dc3dd05e…46d5`](https://stellar.expert/explorer/testnet/tx/dc3dd05e7705e5fb7d84717cb1728f8b80014a8e3957be09d483b28e650646d5) |
| initialize 8 clubs + Blend pool + 2 oracles | SUCCESS | [`fa8c6c82…b77f`](https://stellar.expert/explorer/testnet/tx/fa8c6c82f59f4dff0569a14827017adb7a41beb7ba5cf1c61e48893ab8b9b77f) |
| fund_reserve 500 XLM house reserve from admin | SUCCESS, house_reserve = 500 XLM | [`89ffd740…a68f`](https://stellar.expert/explorer/testnet/tx/89ffd740d28ba16bbcdadd6d6a89b5bb626c32502fea6e4e37fb76321772a68f) |
| 1. open_position Long $ARS via $ARS W address, 100 XLM x5 | SUCCESS, position #1 | [`5428e4b1…0e08`](https://stellar.expert/explorer/testnet/tx/5428e4b1a1dccccc4c847a06de3eca5a36d356090e5cc3d41089ed67809e0e08) |
| open_position Short $ARS via $ARS W address, 100 XLM x5 (counterparty) | SUCCESS, position #2 | [`fb539320…c354`](https://stellar.expert/explorer/testnet/tx/fb539320f8db59d31b16d45b2e263956c1a82686cbd7421081e2e9295ff1c354) |
| 2a. guard PriceMoved (expected 300.00 vs 362.35, 0.5% tolerance) | FAILED as expected | [`e2a128ed…2085`](https://stellar.expert/explorer/testnet/tx/e2a128ed2ab21a683faca831b5e7774691f0caae05f10595db43bc8eed302085) |
| admin lowers $CHE max_oi to 100 XLM | SUCCESS | [`98a23d42…3d2b`](https://stellar.expert/explorer/testnet/tx/98a23d4291b7d2d19c936dfed35559d6368b30aa0c18c1895b617f8dc7183d2b) |
| 2b. guard ClubIsFull (100 XLM x5 = 500 XLM notional > 100 XLM cap) | FAILED as expected | [`3c84590f…f4f3`](https://stellar.expert/explorer/testnet/tx/3c84590f94080519904a1f273de29ed3aae911f10db2a33750750dbb66fdf4f3) |
| admin restores $CHE max_oi | SUCCESS | [`09b873f1…4ecb`](https://stellar.expert/explorer/testnet/tx/09b873f1c4d99b0fee677aae3eb077498cc7026616e14116de06ee6963bf4ecb) |
| 3a. oracle A reports $MCI demo conflict match 2026121803 as 2-0 | Pending | [`b6d75851…aa37`](https://stellar.expert/explorer/testnet/tx/b6d75851ce2a7ca0441604dbefec6a133f151450f41cced20afe5dbf63bfaa37) |
| 3b. oracle B reports same match as 1-0 -> conflict, $MCI paused | ConflictPaused | [`78fd5bcb…62af`](https://stellar.expert/explorer/testnet/tx/78fd5bcb5064935fc040077f2caa32c0e9504622ca096b913b7e12eaf89462af) |
| 3c. stale oracle report (timestamp 8 days old) | FAILED as expected | [`5a5e0ef7…ae54`](https://stellar.expert/explorer/testnet/tx/5a5e0ef75e07267abddf746ae37fd139eed50f5147d27dd6df2c2f798b41ae54) |
| admin pauses $LIV for the TradingPaused guard | SUCCESS | [`1797db0d…09d0`](https://stellar.expert/explorer/testnet/tx/1797db0d4f640ed1ead319dc73b655e3c92fb66b3a84971f4172f02dbb1509d0) |
| 3e. guard TradingPaused (admin paused $LIV, then open $LIV) | FAILED as expected | [`3ed6733d…b986`](https://stellar.expert/explorer/testnet/tx/3ed6733d51a5dfb76903853b0a7463917e1b57070c0085b03ab0cd1c7a58b986) |
| admin unpauses $LIV | SUCCESS | [`985dd0fc…f1a2`](https://stellar.expert/explorer/testnet/tx/985dd0fc85778a4021fafb799f24dbdf75ef57c408b5afd8f0ca63abb6fff1a2) |
| 4a. oracle-sync: oracle A reports real ESPN event 401879204, $ARS 3-2 Manchester United (20 Dec 2026) | Pending | [`06d37f60…edb7`](https://stellar.expert/explorer/testnet/tx/06d37f6088ee304e6e2240d09dfed76960beef6601a32c7217d913226c1cedb7) |
| 4b. oracle-sync: oracle B reports the same -> settled, $ARS 362.35 -> 376.844 (+4%) | Settled | [`38a23457…51a0`](https://stellar.expert/explorer/testnet/tx/38a23457256235221e7b08b03da88d57fb5469fb7b77fbe84643a6f7b2a451a0) |
| 4c. oracle-sync: oracle A reports real ESPN event 401879200, $LIV 2-1 Tottenham (19 Dec 2026) | Pending | [`680b6409…45ca`](https://stellar.expert/explorer/testnet/tx/680b640991b0e0cc57c114b7da47ffd7d5a06ad5030c78260724cb21b58345ca) |
| 4d. oracle-sync: oracle B reports the same -> settled, $LIV | Settled | [`b2cb4d21…1d63`](https://stellar.expert/explorer/testnet/tx/b2cb4d213c6639805e7798d798c3e75210b8455d3031820f303f2743127d1d63) |
| 5a. close_position long #1 FIRST (winner), Blend withdraw + yield + full profit from house reserve | +20 XLM, paid 120.0008362 XLM | [`ed5885f8…3aa9`](https://stellar.expert/explorer/testnet/tx/ed5885f858485fda536190ae5f1e529960a85cfac0f0c65f8491cb0bd3013aa9) |
| 5b. close_position short #2 (loser), Blend withdraw + yield | -20 XLM, paid 80.0008362 XLM | [`3c7f70bc…09e3`](https://stellar.expert/explorer/testnet/tx/3c7f70bc5832de48011ee8554adc25c61da9b7e25a1c3b2b5a23eb4b42f209e3) |

- Contract wasm hash: `5909f0d4c8b0bf7760ec4ba81c406e61551d2c881702f3ef6094e25a08d45039`
- Collateral: testnet XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`

## Contract design notes

- **Storage TTL.** Every write extends the contract instance and code TTL and the TTL of each persistent entry it touches (threshold 267,840 ledgers, extend to 535,680 ledgers, about 31 days at ~17,280 ledgers/day), so live state does not expire during judging. `./scripts/verify` checks the instance and all 8 club entries stay live for more than 14 days.
- **Oracle records keyed by `(match_id, club_id)`.** `Pending`, `Settled` and `Conflict` use the ESPN event id plus the club id, so when two listed clubs play each other (same ESPN event) each club settles separately. `get_settlement(match_id, club_id)`, `get_pending(match_id, club_id)` and `get_conflict(match_id, club_id)` take both.
- **Winner paid regardless of close order.** A winning close is paid from `house_pnl` plus `house_reserve`. Profit drawn from the reserve is booked against the reserve; later losing closes add to `house_pnl`. Anyone can top up the reserve with `fund_reserve`; only the admin can withdraw unused reserve.
- **`MaxClubsReached` counts distinct clubs.** Extra positions in a club the trader already holds never count. The cap is 8 distinct clubs and there are 8 listed clubs, so it cannot trigger live today; it is covered by the unit test `guard_max_clubs_counts_distinct_clubs`.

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
- the `oracle_conflict` event, that `$MCI` is paused, the stored real ESPN settlements (`$ARS` 3-2 Man United, 362.35 -> 376.844; `$LIV` 2-1 Tottenham), that the winning Long closed first and got its full profit, that the house reserve is funded, and that storage TTL is above 14 days

Last run: **29 passed, 0 failed** ([`evidence/verify-output.txt`](evidence/verify-output.txt)).

Unit tests: `cd contracts && cargo test` runs 19 tests covering 8-club init, `W...` routing for ids 1..8, rejection of foreign, id-less and id-9 muxed addresses, Blend supply/withdraw and yield, `PriceMoved`, `ClubIsFull`, `TradingPaused`, distinct-club counting for `MaxClubsReached`, dual-oracle settlement and PnL, conflict pause, stale/future/unknown oracle, the profit cap, winner-closes-first paid from the house reserve (and still capped without it), reserve funding and admin withdraw, one ESPN event settled separately for two clubs, a conflict on one club not blocking the other, and TTL extension beyond 30 days.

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
stellar contract build        # needs Rust 1.91+ (tested on 1.100.1) and the wasm32v1-none target
```

## Limits and what is simulated

- **Testnet only.** Nothing here touches mainnet or real money.
- **Collateral is testnet XLM, not USDC.** XLM is an enabled reserve in the Blend testnet pool, and any judge can fund a wallet from Friendbot. Blend testnet USDC has no Friendbot path.
- **Blend version.** The testnet pool runs the Blend v2 pool wasm, the same code as mainnet v2/v2.1 pools. There is no separately labelled v2.1 pool on testnet.
- **Oracles are demo accounts.** Both oracle keys are controlled by the team; they read finished scores from ESPN. `scripts/oracle-sync.mjs` now pulls the real finished scores for the 8 clubs from ESPN and can submit them as both oracles (see below).
- **Real match data, live.** On every visit the app calls `GET /api/fixtures`, a Vercel function that reads ESPN's public soccer API for all 8 clubs across league, Champions League and domestic cups (cached 60 s at the edge). It returns each club's last 10 finished competitive matches (date, kickoff, opponent, score, W/D/L, competition), any match in progress, and the next scheduled fixtures with kickoff times. The chart's match bands and opponent rail, the next-game label and date, the **LIVE AND NEXT.** strip, club cards, club pages and the Feed use that data. Kickoffs are shown in the visitor's own timezone with a live countdown. `web/src/market-data.json` and `web/src/inplay.json` hold a verified ESPN snapshot (Dec 24, 2026) that is only used until `/api/fixtures` answers or if it fails.
- **Modeled prices.** The price curves between and inside matches (minute-by-minute ticks), sparklines, the per-match price-move percentages, and the Win/Draw/Lose forecast split for the next game are modeled for the prototype. The chart is anchored to each club's live on-chain price. Current club prices, paused states, open interest, positions, balances and Blend bTokens are read live from the contract.
- **Guard buttons in the app** simulate the call against the live contract and show the contract's error. They do not submit a failing transaction. The failed transactions in the table above were submitted on-chain.
- **Profit cap.** A winning position is paid from net trader losses plus the admin-funded house reserve (500 XLM on testnet), so profit is only capped if both run out.
- **`MaxClubsReached` (#6)** counts distinct clubs and is covered by a unit test only; with 8 listed clubs it cannot trigger live.
- **Market orders only.** The contract supports market orders.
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
