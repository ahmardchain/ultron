# Ultron

**Every football club has a price. Go long or short on Stellar, while idle margin earns Blend yield between matchdays.**

Ultron is a continuous Long/Short market on 8 football clubs (`$ARS`, `$LIV`, `$MCI`, `$CHE`, `$RMA`, `$BAR`, `$BAY`, `$PSG`) built on a Soroban contract (Stellar Protocol 30). A club's price only moves when a match result is settled on-chain, and you can trade a club up or down between and around matchdays. While a position is open, its USDC margin is supplied to the live Blend pool and comes back with accrued yield when the position closes.

![Ultron markets page reading live Stellar testnet state](evidence/screenshot.png)

## Who it is for

- **Football fans** who want a simple way to back a club they believe will win, or bet against one they think will slip, without learning order books or options.
- **Stellar DeFi traders** who want directional exposure to club results while their idle margin keeps earning Blend v2 yield between matchdays, instead of sitting unused.
- **Soroban builders** looking for a working Stellar Protocol 30 reference that combines CAP-84 muxed contract addresses (`W...`), a live Blend v2 pool integration, and a two-key oracle guard.

## Live demo

- **App:** https://ultron-stellar.vercel.app
- **Contract (testnet):** [`CDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PHWCM`](https://stellar.expert/explorer/testnet/contract/CDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PHWCM)
- **Blend pool (testnet):** [`CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF`](https://stellar.expert/explorer/testnet/contract/CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF)

### 60-second judge path (no wallet, no extension)

1. Open https://ultron-stellar.vercel.app. This is the standalone Ultron landing page. Click **Launch app →** (or open https://ultron-stellar.vercel.app/#/markets). Club prices, the `$MCI` **PAUSED** badge and the Blend chip are read live from the testnet contract. Past results, dates and next kickoffs on the chart, the **LIVE AND NEXT.** strip and the Feed are read live from ESPN through `/api/fixtures`.
2. Click **Try demo wallet**. The app creates a key in your browser and funds it with Friendbot USDC for fees, then gets 1,000 testnet USDC from Blend's public testnet faucet through the same-origin `/api/faucet` proxy (about 10–15 seconds).
3. Open `$ARS`, choose **Long** or **Short**, set an amount and leverage, and place the order. The transaction is signed by your demo wallet and sent to testnet; the toast links to the explorer.
4. Open **Portfolio** to see the position read back from the contract, and the club's `W...` address. Close it to get margin + Blend yield + PnL back.
5. Open **You** for the Blend pool, the bTokens the market holds, and the limits.
6. Run `./scripts/verify` to re-check the deployment, the 8 club `W...` addresses, Blend supply/withdraw and every guard rejection against Stellar testnet RPC. Run `node scripts/oracle-sync.mjs` to see the real finished scores ESPN reports for the 8 clubs and the oracle calls that would settle them.

## Why this only works on Stellar 2026: two mixtape tracks connected

**1. Six protocol upgrades: Protocol 30 *Bell*, CAP-84 muxed contract addresses (`W...`).**
One Soroban contract serves all 8 clubs. Each club gets its own deterministic muxed address: the contract's C-address plus mux id 1..8. `open_position` takes a `MuxedAddress` (native in `soroban-sdk 30.0.0`), rejects any `W...` that belongs to another contract or has no id, and routes the trade to the club named by the id. The `W...` address is a routing identifier passed as an argument to the contract call. It is not an account that receives plain payments: the trader's margin moves from the trader's own account inside `open_position`.

| Club | Mux id | `W...` address |
|---|---:|---|
| `$ARS` | 1 | `WDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PGAAAAAAAAAAAAEVLA` |
| `$LIV` | 2 | `WDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PGAAAAAAAAAAAAJEYA` |
| `$MCI` | 3 | `WDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PGAAAAAAAAAAAANUJA` |
| `$CHE` | 4 | `WDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PGAAAAAAAAAAAASH6A` |
| `$RMA` | 5 | `WDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PGAAAAAAAAAAAAWXPA` |
| `$BAR` | 6 | `WDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PGAAAAAAAAAAAA3G4A` |
| `$BAY` | 7 | `WDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PGAAAAAAAAAAAA7WNA` |
| `$PSG` | 8 | `WDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PGAAAAAAAAAAABABSC` |

**2. More to plug into: Blend v2 live pool.**
Clubs play once or twice a week, so margin would otherwise sit idle most days. On `open_position` the contract supplies the trader's USDC margin to Blend pool `CCEBVD...` (authorizing the pool's token pull with `authorize_as_current_contract`). On `close_position` it withdraws the margin plus accrued Blend interest, then pays out margin + PnL.

## Walkthrough with real numbers

Recorded on Stellar testnet on Dec 24, 2026 on the upgraded contract. Full record: [`evidence/testnet-proof.json`](evidence/testnet-proof.json).

1. **House reserve:** the admin funded the house reserve with 500 USDC (`fund_reserve`), so a winning trader is paid in full even if they close before the losing side.
2. **Open Long `$ARS`** through the `$ARS` `W...` address: 100 USDC margin at 5x. The Blend pool emitted a supply of 1,000,000,000 stroops (100 USDC), minted as 923,066,904 bTokens. Position #1.
3. **Open Short `$ARS`** the same way, 100 USDC at 5x, as the counterparty. Position #2.
4. **Guards rejected on-chain:** a stale expected price (`PriceMoved`), a trade above the club's open-interest cap (`ClubIsFull`), an oracle report 8 days old (`StaleReport`), and an open on a paused club (`TradingPaused`).
5. **Oracle conflict:** oracle A reported a demo `$MCI` match as 2-0, oracle B reported 1-0. The contract emitted `oracle_conflict`, paused `$MCI` and left its price at 191.74.
6. **Real ESPN settlement:** the finished ESPN results were read from ESPN and both demo oracle keys submitted them: `$ARS` beat Manchester United **3-2** (ESPN event 401879204, 20 Dec 2026), moving `$ARS` from **362.35 to 376.844** (+4%), and `$LIV` beat Tottenham **2-1** (ESPN event 401879200, 19 Dec 2026).
7. **Close, winner first:** the Long closed **first** and still received its full **+20 USDC** PnL (4% x 5 x 100 USDC), paid 120.0001222 USDC (Blend withdrew 100.0001222 USDC, yield +0.0001222). The profit was advanced from the house reserve (500 -> 480 USDC). Then the Short closed at -20 USDC and got back 80.0001222 USDC; its loss went to `house_pnl` (now 20 USDC).

## On-chain results

| Step | Result | Transaction |
|---|---|---|
| upload wasm | SUCCESS | [`18a8b93a…c3dd`](https://stellar.expert/explorer/testnet/tx/18a8b93a68598cccc2bd753e9779101b517a7f96f5fdee27f2ddae5ad227c3dd) |
| deploy ultron-market | SUCCESS | [`450a1808…379e`](https://stellar.expert/explorer/testnet/tx/450a1808bee998c33dac07f95c36efdc4ae13aa3d037af9651bdd29951dc379e) |
| initialize 8 clubs + Blend pool + 2 oracles | SUCCESS | [`cb799464…d5cb`](https://stellar.expert/explorer/testnet/tx/cb7994647f95292f16a83bec224579ec4b75883add032aedac6bc3e035bdd5cb) |
| fund_reserve 500 USDC house reserve from admin | SUCCESS, house_reserve = 500 USDC | [`425e0334…c3b4`](https://stellar.expert/explorer/testnet/tx/425e03345f6250e5bb33f9ab68637136f3eae1eff2ba14e3bfb4505f48ebc3b4) |
| 1. open_position Long $ARS via $ARS W address, 100 USDC x5 | SUCCESS, position #1 | [`2c017897…aaec`](https://stellar.expert/explorer/testnet/tx/2c01789744fece00352986e9b3d5768c035457e09f01f406c2c3d0f436ffaaec) |
| open_position Short $ARS via $ARS W address, 100 USDC x5 (counterparty) | SUCCESS, position #2 | [`04efef1b…f3d2`](https://stellar.expert/explorer/testnet/tx/04efef1b3950fa8f8c731f92ae241daa74820caf599b8c11f75ff3d1b2d7f3d2) |
| 2a. guard PriceMoved (expected 300.00 vs 362.35, 0.5% tolerance) | FAILED as expected | [`765738bb…828c`](https://stellar.expert/explorer/testnet/tx/765738bb7b0f0fb9da12b9c38c7d1308ed3cd1ddff8b1fefd3f855f8eea9828c) |
| admin lowers $CHE max_oi to 100 USDC | SUCCESS | [`ecb19121…f3f8`](https://stellar.expert/explorer/testnet/tx/ecb19121bf8609718131f882dfa4bc7e1f144dc2acf9c19c4359466e1cd7f3f8) |
| 2b. guard ClubIsFull (100 USDC x5 = 500 USDC notional > 100 USDC cap) | FAILED as expected | [`fb9ffe41…f6c0`](https://stellar.expert/explorer/testnet/tx/fb9ffe41bb5a65ebab03f690b61b2b59fc9be805850014315d1316299a4ff6c0) |
| admin restores $CHE max_oi | SUCCESS | [`e3ec3226…e3dc`](https://stellar.expert/explorer/testnet/tx/e3ec3226e41f325e0c0aca71d08b20058d9ada1a0f562cde46cdd84b76ade3dc) |
| 3a. oracle A reports $MCI demo conflict match 2026121803 as 2-0 | Pending | [`f81e1ed3…9b9d`](https://stellar.expert/explorer/testnet/tx/f81e1ed3ef727adf884347bf11837c10cb879cd472acd9d54825328166549b9d) |
| 3b. oracle B reports same match as 1-0 -> conflict, $MCI paused | ConflictPaused | [`dc7d0828…a771`](https://stellar.expert/explorer/testnet/tx/dc7d0828aabd79b2ac812e31cb8138458b432e83d3a95e80be0bf462ed9ba771) |
| 3c. stale oracle report (timestamp 8 days old) | FAILED as expected | [`424806e0…5082`](https://stellar.expert/explorer/testnet/tx/424806e0aa3d73e1d0c30344c661f036ebdaaab79052e4b7a5f0b3864c865082) |
| admin pauses $LIV for the TradingPaused guard | SUCCESS | [`149a3409…3393`](https://stellar.expert/explorer/testnet/tx/149a34092e8e79abc9f758b0783a7412b56dadd339bf94a422926804bf123393) |
| 3e. guard TradingPaused (admin paused $LIV, then open $LIV) | FAILED as expected | [`453a256a…d6c8`](https://stellar.expert/explorer/testnet/tx/453a256ab5acb54bdc329a0165b6c3f76955addf1f9dfae6d4bf4752f655d6c8) |
| admin unpauses $LIV | SUCCESS | [`90356418…5565`](https://stellar.expert/explorer/testnet/tx/90356418695d791ac37a902c6f78e112b2319852aed4e6fa157bd299208a5565) |
| 4a. oracle A reports real ESPN event 401879204, $ARS 3-2 Manchester United (20 Dec 2026) | Pending | [`dacc95cf…0daf`](https://stellar.expert/explorer/testnet/tx/dacc95cf1666f8e8136713e5a699b06e4848b3b325d3d64f6de93583c56d0daf) |
| 4b. oracle B reports the same -> settled, $ARS 362.35 -> 376.844 (+4%) | Settled | [`05b87f93…4712`](https://stellar.expert/explorer/testnet/tx/05b87f93d0552e2e4d018ff752aca954eefddcc1294ff1f73803b885a7e74712) |
| 4c. oracle A reports real ESPN event 401879200, $LIV 2-1 Tottenham (19 Dec 2026) | Pending | [`ae66ea78…ebd1`](https://stellar.expert/explorer/testnet/tx/ae66ea781a4c1761ded0809f36e7846e7ccc935776617fe9efbc70eb1297ebd1) |
| 4d. oracle B reports the same -> settled, $LIV | Settled | [`f5680b77…e542`](https://stellar.expert/explorer/testnet/tx/f5680b774bed0999dfcbc18410be368620d07d30556d635bc6af02144d7ee542) |
| 5a. close_position long #1 FIRST (winner), Blend withdraw + yield + full profit from house reserve | +20 USDC, paid 120.0001222 USDC (+0.0001222 Blend yield) | [`2d688d33…c6e5`](https://stellar.expert/explorer/testnet/tx/2d688d334e008373a9e07ec59864302a471777fac286bc45ff81ea05fa33c6e5) |
| 5b. close_position short #2 (loser), Blend withdraw + yield | -20 USDC, paid 80.0001222 USDC (+0.0001222 Blend yield) | [`e3304f63…67a2`](https://stellar.expert/explorer/testnet/tx/e3304f6391109a6c6b499caee41e84a74daca01483f9985193040580fa3767a2) |

- Contract wasm hash: `f0d5acaa051768948b479688697faeb474c97de5f399926fe8f39e42daeb0391`
- Collateral: Blend testnet USDC SAC `CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU` (classic `USDC:GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56`, Blend pool reserve index 3)
- Previous testnet XLM deployment: `CC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDW23S` (superseded)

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
- that the collateral is the Blend testnet USDC SAC, that the SAC symbol is USDC, and that the Blend pool USDC reserve is enabled
- the Blend `supply` event on open and `withdraw` events on both closes, plus the payout events
- that the four guard transactions are `FAILED` on-chain with the expected contract error codes
- the `oracle_conflict` event, that `$MCI` is paused, the stored real ESPN settlements (`$ARS` 3-2 Man United, 362.35 -> 376.844; `$LIV` 2-1 Tottenham), that the winning Long closed first and got its full profit, that the house reserve is funded, and that storage TTL is above 14 days

Last run: **32 passed, 0 failed** ([`evidence/verify-output.txt`](evidence/verify-output.txt)).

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
- **Collateral is Blend testnet USDC.** USDC (`USDC:GATALT...5V56`) is an enabled reserve in the Blend v2 testnet pool. Blend's public testnet faucet pays 1,000 testnet USDC once per account and opens the USDC trustline in the same transaction; it sends no CORS headers, so the app calls it through `/api/faucet` (a Vercel function in production, served by `vite.config.mjs` under `npm run dev`). Friendbot supplies the USDC needed for fees and trustline reserves. If the faucet is unavailable for a wallet, the app tries to buy testnet USDC on the testnet DEX, which only works while someone is selling USDC there.
- **Blend version.** The testnet pool runs the Blend v2 pool wasm, the same code as mainnet v2/v2.1 pools. There is no separately labelled v2.1 pool on testnet.
- **Oracles are demo accounts.** Both oracle keys are controlled by the team; they read finished scores from ESPN. `scripts/oracle-sync.mjs` now pulls the real finished scores for the 8 clubs from ESPN and can submit them as both oracles (see below).
- **Real match data, live.** On every visit the app calls `GET /api/fixtures`, a Vercel function that reads ESPN's public soccer API for all 8 clubs across league, Champions League and domestic cups (cached 60 s at the edge). It returns each club's last 10 finished competitive matches (date, kickoff, opponent, score, W/D/L, competition), any match in progress, and the next scheduled fixtures with kickoff times. The chart's match bands and opponent rail, the next-game label and date, the **LIVE AND NEXT.** strip, club cards, club pages and the Feed use that data. Kickoffs are shown in the visitor's own timezone with a live countdown. `web/src/market-data.json` and `web/src/inplay.json` hold a verified ESPN snapshot (Dec 24, 2026) that is only used until `/api/fixtures` answers or if it fails.
- **Modeled prices.** The price curves between and inside matches (minute-by-minute ticks), sparklines, the per-match price-move percentages, and the Win/Draw/Lose forecast split for the next game are modeled for the prototype. The chart is anchored to each club's live on-chain price. Current club prices, paused states, open interest, positions, balances and Blend bTokens are read live from the contract.
- **Guard buttons in the app** simulate the call against the live contract and show the contract's error. They do not submit a failing transaction. The failed transactions in the table above were submitted on-chain.
- **Profit cap.** A winning position is paid from net trader losses plus the admin-funded house reserve (500 USDC on testnet), so profit is only capped if both run out.
- **`MaxClubsReached` (#6)** counts distinct clubs and is covered by a unit test only; with 8 listed clubs it cannot trigger live.
- **Market orders only.** The contract supports market orders.
- **`$MCI` stays paused** from the oracle conflict test until the admin unpauses it.

## Layout

```
contracts/            Soroban workspace (contracts/ultron-market: lib.rs, test.rs, snapshots)
web/                  Vite app (vanilla JS + @stellar/stellar-sdk), deployed to Vercel
web/api/fixtures.js   Live ESPN fixture/result feed (/api/fixtures)
web/api/faucet.js     Same-origin proxy for Blend's testnet USDC faucet (/api/faucet)
web/vite.config.mjs   Serves /api/fixtures and /api/faucet during `npm run dev` / `npm run preview`
web/lib/espn-fixtures.mjs  Shared ESPN normaliser for the API and oracle-sync
scripts/verify        Re-runnable on-chain verifier
scripts/oracle-sync.mjs  Real ESPN results -> dual-oracle submit_match_result calls (dry run by default)
scripts/tx_events.py  Event/error decoder used by verify
evidence/             testnet-proof.json, verify-output.txt, screenshot
```

MIT License.
