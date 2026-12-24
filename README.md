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
- **Contract (testnet):** [`CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD`](https://stellar.expert/explorer/testnet/contract/CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD)
- **Blend pool (testnet):** [`CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF`](https://stellar.expert/explorer/testnet/contract/CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF)

### 60-second judge path (no wallet, no extension)

1. Open https://ultron-stellar.vercel.app. This is the standalone Ultron landing page. Click **Launch app →** (or open https://ultron-stellar.vercel.app/#/markets). Club prices, the `$MCI` **PAUSED** badge and the Blend chip are read live from the testnet contract. Past results, dates and next kickoffs on the chart, the **LIVE AND NEXT.** strip and the Feed are read live from ESPN through `/api/fixtures`.
2. Click **Try demo wallet**. The app creates a key in your browser and funds it with Friendbot XLM for fees, then gets 1,000 testnet USDC from Blend's public testnet faucet through the same-origin `/api/faucet` proxy (about 10–15 seconds).
3. Open `$ARS`, choose **Long** or **Short**, set an amount and leverage, and place the order. The transaction is signed by your demo wallet and sent to testnet; the toast links to the explorer.
4. Open **Portfolio** to see the position read back from the contract, and the club's `W...` address. Close it to get margin + Blend yield + PnL back.
5. Open **You** for the Blend pool, the bTokens the market holds, and the limits.
6. Run `./scripts/verify` to re-check the deployment, the 8 club `W...` addresses, Blend supply/withdraw and every guard rejection against Stellar testnet RPC. Run `node scripts/oracle-sync.mjs` to see the real finished scores ESPN reports for the 8 clubs and the oracle calls that would settle them.

## Why this only works on Stellar 2026: two mixtape tracks connected

**1. Six protocol upgrades: Protocol 30 *Bell*, CAP-84 muxed contract addresses (`W...`).**
One Soroban contract serves all 8 clubs. Each club gets its own deterministic muxed address: the contract's C-address plus mux id 1..8. `open_position` takes a `MuxedAddress` (native in `soroban-sdk 30.0.0`), rejects any `W...` that belongs to another contract or has no id, and routes the trade to the club named by the id. The `W...` address is a routing identifier passed as an argument to the contract call. It is not an account that receives plain payments: the trader's margin moves from the trader's own account inside `open_position`.

| Club | Mux id | `W...` address |
|---|---:|---|
| `$ARS` | 1 | `WCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35YAAAAAAAAAAAAHFZU` |
| `$LIV` | 2 | `WCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35YAAAAAAAAAAAAKUKU` |
| `$MCI` | 3 | `WCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35YAAAAAAAAAAAAOE3U` |
| `$CHE` | 4 | `WCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35YAAAAAAAAAAAARXMU` |
| `$RMA` | 5 | `WCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35YAAAAAAAAAAAAVH5U` |
| `$BAR` | 6 | `WCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35YAAAAAAAAAAAAYWOU` |
| `$BAY` | 7 | `WCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35YAAAAAAAAAAAA4G7U` |
| `$PSG` | 8 | `WCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35YAAAAAAAAAAABDRAW` |

**2. More to plug into: Blend v2 live pool.**
Clubs play once or twice a week, so margin would otherwise sit idle most days. On `open_position` the contract supplies the trader's USDC margin to Blend pool `CCEBVD...` (authorizing the pool's token pull with `authorize_as_current_contract`). On `close_position` it withdraws the margin plus accrued Blend interest, then pays out margin + PnL.

## Walkthrough with real numbers

Recorded on Stellar testnet on Dec 24, 2026 on the upgraded contract. Full record: [`evidence/testnet-proof.json`](evidence/testnet-proof.json).

1. **House reserve:** the admin funded the house reserve with 500 USDC (`fund_reserve`), so a winning trader is paid in full even if they close before the losing side.
2. **Open Long `$ARS`** through the `$ARS` `W...` address: 100 USDC margin at 5x. The Blend pool emitted a supply of 1,000,000,000 stroops (100 USDC), minted as 923,066,904 bTokens. Position #1.
3. **Open Short `$ARS`** the same way, 100 USDC at 5x, as the counterparty. Position #2.
4. **On-chain kickoff lock + guards rejected on-chain:** once `ledger.timestamp >= club.next_kickoff_ts`, both `open_position` and `close_position` reject with `MatchInProgress` (#21) until 2-of-2 oracle settlement clears `next_kickoff_ts` to `0`. Also rejected on-chain: stale expected price (`PriceMoved` #3), trade above open-interest cap (`ClubIsFull` #4), 8-day-old oracle report (`StaleReport` #14), and trading on a paused club (`TradingPaused` #5).
5. **Oracle conflict:** oracle A reported a demo `$MCI` match as 2-0, oracle B reported 1-0. The contract emitted `oracle_conflict`, paused `$MCI` and left its price at 191.74.
6. **Real ESPN settlement:** the finished ESPN results were read from ESPN and both demo oracle keys submitted them: `$ARS` beat Manchester United **3-2** (ESPN event 401879204, 20 Dec 2026), moving `$ARS` from **362.35 to 376.844** (+4%), and `$LIV` beat Tottenham **2-1** (ESPN event 401879200, 19 Dec 2026).
7. **Close, winner first:** the Long closed **first** and still received its full **+20 USDC** PnL (4% x 5 x 100 USDC), paid 120.0000345 USDC (Blend withdrew 100.0000345 USDC, yield +0.0000345). The profit was advanced from the house reserve (500 -> 480 USDC). Then the Short closed at -20 USDC and got back 80.0000345 USDC; its loss went to `house_pnl` (now 20 USDC).

## On-chain results

| Step | Result | Transaction |
|---|---|---|
| upload wasm | SUCCESS | [`03459549…4e39`](https://stellar.expert/explorer/testnet/tx/034595493adf5006c8e7375e9c53edd52aede6e4973535691ac211bb45674e39) |
| deploy ultron-market | SUCCESS | [`560b8778…54f8`](https://stellar.expert/explorer/testnet/tx/560b8778a73f048999d95d155686ae19634de0aba5a43c2b4e37e49c178e54f8) |
| initialize 8 clubs + Blend pool + 2 oracles | SUCCESS | [`d0689865…3287`](https://stellar.expert/explorer/testnet/tx/d068986525ef2d73e5547bacad9fb722e5fdc75665f7164d699867cfaaef3287) |
| fund_reserve 500 USDC house reserve from admin | SUCCESS | [`fe8a28ce…ff9d`](https://stellar.expert/explorer/testnet/tx/fe8a28ce272c2dd3cce8f42da2bbe70a52a626c5076152b79287fb5f2681ff9d) |
| 1. open_position Long $ARS via $ARS W address, 100 USDC x5 | SUCCESS, position #1 | [`8fe4a630…a45d`](https://stellar.expert/explorer/testnet/tx/8fe4a630acc1a5b39d173573776942a2f7fb48d63f76101916628d9896b4a45d) |
| open_position Short $ARS via $ARS W address, 100 USDC x5 (counterparty) | SUCCESS, position #2 | [`e3bef7a1…c3a8`](https://stellar.expert/explorer/testnet/tx/e3bef7a176a989414b8fe65b99b97cee24c114b17016c786751185fd3ff4c3a8) |
| 2a. admin sets $ARS kickoff lock to now-60 (match in progress) | SUCCESS | [`de0e8295…4af8`](https://stellar.expert/explorer/testnet/tx/de0e82951f6ed770483b3907df0cd201cc47a68ed4083861a086aa60164f4af8) |
| 2b. guard MatchInProgress (#21) — open_position on $ARS rejected during live match | FAILED as expected | [`e16fd425…03d2`](https://stellar.expert/explorer/testnet/tx/e16fd4253938382ffb978b23d55f77c1d0802028df5ce5386bb746603de603d2) |
| 3a. oracle A reports real ESPN event 401879204, $ARS 3-2 Manchester United (20 Dec 2026) | SUCCESS | [`3050e6c1…9dcc`](https://stellar.expert/explorer/testnet/tx/3050e6c1a61016d48d53f41da50f56974f0c39f0db37e8d682bb77759f9b9dcc) |
| 3b. oracle B reports the same -> settled, $ARS 362.35 -> 376.844 (+4%) and kickoff lock cleared to 0 | SUCCESS | [`3b647fd4…35c1`](https://stellar.expert/explorer/testnet/tx/3b647fd4d5cd9dfe564b7a483e53e505a3af129d4a49ff46efb26f48044035c1) |
| 3c. oracle A reports real ESPN event 401879200, $LIV 2-1 Tottenham (19 Dec 2026) | SUCCESS | [`909b63de…420c`](https://stellar.expert/explorer/testnet/tx/909b63de2e8b7f8bd00eedbbb18500bd682a6752098dce99b9280f40eec4420c) |
| 3d. oracle B reports the same -> settled, $LIV 129.33 -> 134.5032 (+4%) | SUCCESS | [`6125c8ae…fc34`](https://stellar.expert/explorer/testnet/tx/6125c8aecb33ff013574ccb93839c5e71e372cf8da564385e754cc2b37f7fc34) |
| 4a. close_position long #1 FIRST (winner), Blend withdraw + yield + full profit from house reserve | SUCCESS | [`c8a92a86…6ac5`](https://stellar.expert/explorer/testnet/tx/c8a92a869a4e449ef264fcbede721f8d7e26655ed4f1061f37ecb01f5a016ac5) |
| 4b. close_position short #2 (loser), Blend withdraw + yield | SUCCESS | [`efd09ff3…735d`](https://stellar.expert/explorer/testnet/tx/efd09ff3ce69ef4bcb2ffe61fe32d07b8add15753c2ebebc5f882c30dffe735d) |
| 5a. guard PriceMoved (expected 300.00 vs 376.844, 0.5% tolerance) | FAILED as expected | [`7cd4841f…b2f4`](https://stellar.expert/explorer/testnet/tx/7cd4841fd1612c87d745f8db0179ba27e10fbab364dcd741d7c24f8fec2fb2f4) |
| admin lowers $CHE max_oi to 100 USDC | SUCCESS | [`a8f9ea48…35c9`](https://stellar.expert/explorer/testnet/tx/a8f9ea483ce42a8586429116c032ce08e3b86512efc5a205bfcc0724fd4235c9) |
| 5b. guard ClubIsFull (100 USDC x5 = 500 USDC notional > 100 USDC cap) | FAILED as expected | [`a40c4849…232a`](https://stellar.expert/explorer/testnet/tx/a40c4849538da11945ba26272a04f2a9fb8a8bae6109a3e4bc123e96b36d232a) |
| admin restores $CHE max_oi | SUCCESS | [`a15aad06…04ff`](https://stellar.expert/explorer/testnet/tx/a15aad065e18106c9255a1723401d9452de5280a74c7e94f3723efdd1a3204ff) |
| 5c. oracle A reports $MCI demo conflict match 2026121803 as 2-0 | SUCCESS | [`6f70d9c5…5b01`](https://stellar.expert/explorer/testnet/tx/6f70d9c507d2e380caba47b84fa3c97730b15fce39483d946b44b05b389a5b01) |
| 5d. oracle B reports same match as 1-0 -> conflict, $MCI paused | SUCCESS | [`029a31f2…6752`](https://stellar.expert/explorer/testnet/tx/029a31f215037c5a09e040320d1f66b83e08465a1955c87046ec7463b26f6752) |
| 5e. stale oracle report (timestamp 8 days old) | FAILED as expected | [`b26fb512…d401`](https://stellar.expert/explorer/testnet/tx/b26fb512bb265a00b3b38b1576f074d4036d29ffbbb846de17cd25e96a2ed401) |
| admin pauses $LIV for the TradingPaused guard | SUCCESS | [`2f303b9e…090d`](https://stellar.expert/explorer/testnet/tx/2f303b9e904b743b4abea7645a9ddb37a5b464bcd3f3bca6a288126f9657090d) |
| 5f. guard TradingPaused (admin paused $LIV, then open $LIV) | FAILED as expected | [`09916e07…4b02`](https://stellar.expert/explorer/testnet/tx/09916e07e46188278c1ac536e6868a8f5c47c894828e132dc3e04b6e13704b02) |
| admin unpauses $LIV | SUCCESS | [`2210b14a…f7ed`](https://stellar.expert/explorer/testnet/tx/2210b14a19fc197d970b9a8f0d30a8f223489ad34662681c6569deae2e28f7ed) |
| 6. admin schedules future ESPN kickoff locks on all 8 clubs (strictly in the future so trading is open now) | SUCCESS | [`bd646336…c206`](https://stellar.expert/explorer/testnet/tx/bd6463361df8c1ae8d5b52492856547b33ccad2847003c28f3ed90769bbcc206) |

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

Last run: **34 passed, 0 failed** ([`evidence/verify-output.txt`](evidence/verify-output.txt)).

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
