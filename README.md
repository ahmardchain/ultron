# Ultron

**Every football club has a price. Go long or short on Stellar, while idle margin earns Blend yield between matchdays.**

Football fans follow their club all season, but most sports markets only cover one match at a time. Between matchdays the money sits idle, every fixture needs a new bet, and few apps prove on-chain that trading stops during live play or that settlement matches the real result.

Ultron gives 8 football clubs (`$ARS`, `$LIV`, `$MCI`, `$CHE`, `$RMA`, `$BAR`, `$BAY`, `$PSG`) a continuous Long/Short market on one Soroban contract (Stellar Protocol 30, "Bell"). A club's price moves only when a match result is settled on-chain by two oracle keys. From kickoff until that settlement, the contract refuses to open or close positions on that club. While a position is open, its USDC margin sits in the live Blend v2 pool and comes back with accrued yield when the position closes.

> **What happened on testnet (Dec 24, 2026).** Two traders opened opposing 100 USDC, 5x positions on `$ARS` at 362.35. A trade placed after the scheduled kickoff was refused on-chain (`MatchInProgress` #21). Both oracle keys then submitted Arsenal's real 3-2 win over Manchester United from ESPN, and `$ARS` moved from **362.35 to 376.844** (+4%). The winning Long closed **first** and was paid **120.0000345 USDC**: its 100 USDC margin, +20 USDC profit and +0.0000345 USDC of real Blend yield. The losing Short got back **80.0000345 USDC**.

## Results at a glance

All numbers below are from the Stellar testnet run on Dec 24, 2026. Each one links to its transaction or file, and [`CLAIMS.md`](CLAIMS.md) maps every claim to its function, test or transaction.

| | Result | Proof |
|---|---|---|
| Clubs on one Soroban contract | 8, each with its own CAP-84 `W...` address (mux id 1 to 8) | [initialize](https://stellar.expert/explorer/testnet/tx/d068986525ef2d73e5547bacad9fb722e5fdc75665f7164d699867cfaaef3287) |
| Real ESPN result settled by 2-of-2 oracles | `$ARS` 3-2 Manchester United: **362.35 → 376.844** (+4%) | [settlement](https://stellar.expert/explorer/testnet/tx/3b647fd4d5cd9dfe564b7a483e53e505a3af129d4a49ff46efb26f48044035c1) |
| Trade refused during a live match | `MatchInProgress` (#21), transaction `FAILED` on-chain | [refused trade](https://stellar.expert/explorer/testnet/tx/e16fd4253938382ffb978b23d55f77c1d0802028df5ce5386bb746603de603d2) |
| Winning Long closed first | paid **120.0000345 USDC**: 100 margin + 20 profit + 0.0000345 Blend yield | [close](https://stellar.expert/explorer/testnet/tx/c8a92a869a4e449ef264fcbede721f8d7e26655ed4f1061f37ecb01f5a016ac5) |
| Losing Short closed | paid **80.0000345 USDC**: 100 margin − 20 loss + 0.0000345 Blend yield | [close](https://stellar.expert/explorer/testnet/tx/efd09ff3ce69ef4bcb2ffe61fe32d07b8add15753c2ebebc5f882c30dffe735d) |
| On-chain checks, `./scripts/verify` (Dec 24, 2026; re-run Dec 25, 2026) | **34 passed, 0 failed** | [verify output](evidence/verify-output.txt) |
| Contract unit tests, `cargo test` | **21 passed, 0 failed** | [`test.rs`](contracts/contracts/ultron-market/src/test.rs) |

**[Demo video (95 sec)](https://youtu.be/_tYRUy7F_Oc)** · **[Live app](https://ultron-stellar.vercel.app/)** · **[Markets](https://ultron-stellar.vercel.app/#/markets)** · [Contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD) · [Proof record](evidence/testnet-proof.json) · [Verify output](evidence/verify-output.txt) · [Claims → proof](CLAIMS.md)

![Ultron markets page on the live Stellar testnet deployment: $ARS at 376.84 with original SVG monogram shields](evidence/screenshot.png)

## For judges: Try it in 2 minutes

No wallet extension, no seed phrase and no faucet form.

1. Open [ultron-stellar.vercel.app/#/markets](https://ultron-stellar.vercel.app/#/markets). Club prices, the `$MCI` **PAUSED** badge and the Blend chip are read live from the testnet contract. Past results, dates and next kickoffs come live from ESPN through `/api/fixtures`.
2. Click **Try demo wallet**. The app creates a testnet key in your browser, funds it with Friendbot XLM for fees, and gets 1,000 testnet USDC from Blend's public testnet faucet (about 10 to 15 seconds).
3. Open **Barcelona (`$BAR`)** ([direct link](https://ultron-stellar.vercel.app/#/club/BAR)) and check the price chart, next fixture and kickoff countdown. Enter `20` USDC and click **Long Barcelona**. The demo wallet signs a real testnet transaction, and the toast links to the explorer.
4. Open **Portfolio** to see the position read back from the contract, then click **Close** to get margin, Blend yield and PnL back.
5. Optional: open **You** for the Blend pool, the bTokens the market holds and the limits, or run `./scripts/verify` to re-check all 34 on-chain proofs.

**Kickoff locks during judging.** A club locks on-chain at its next kickoff until the 2-of-2 oracle settles that match (`MatchInProgress`, #21): `$LIV` from Sat Dec 26, 18:30 WAT, `$CHE` from Sun Dec 27, 15:00 WAT, and `$ARS` from Sun Dec 27, 20:00 WAT. `$BAR`, `$RMA`, `$PSG` and `$BAY` have no kickoff before Sat Jan 2, 2027, so they stay open for trading through the judging window. `$MCI` stays paused from the oracle conflict test.

![Ultron club page for $ARS at 376.84 with the Long/Short trade ticket and the club's CAP-84 W address](evidence/screenshot-club.png)

## Judging criteria proof

Scored out of 100 on the four [Stellar Hacks: Full Orbit criteria](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail).

| Criterion | Where to check it |
|---|---|
| **Working product (30 points)** | The [live app](https://ultron-stellar.vercel.app/#/markets) reads prices, paused state and Blend data from the testnet contract. The [2-minute judge path](#for-judges-try-it-in-2-minutes) funds a demo wallet and places a real testnet trade on `$BAR`. The full recorded run is in [Ran for real on testnet](#ran-for-real-on-testnet), and `./scripts/verify` re-checks it: 34 passed, 0 failed ([output](evidence/verify-output.txt)). |
| **Innovation (25 points)** | One contract routes 8 clubs through CAP-84 `W...` addresses (`open_position` takes a `MuxedAddress`; [Long open via the `$ARS` `W...`](https://stellar.expert/explorer/testnet/tx/8fe4a630acc1a5b39d173573776942a2f7fb48d63f76101916628d9896b4a45d)). Trading locks on-chain from kickoff until settlement ([refused mid-match trade](https://stellar.expert/explorer/testnet/tx/e16fd4253938382ffb978b23d55f77c1d0802028df5ce5386bb746603de603d2)). Idle USDC margin earns Blend v2 yield while the position is open ([winner close with yield](https://stellar.expert/explorer/testnet/tx/c8a92a869a4e449ef264fcbede721f8d7e26655ed4f1061f37ecb01f5a016ac5)). Details: [Why this only works on Stellar Protocol 30](#why-this-only-works-on-stellar-protocol-30). |
| **Market fit (25 points)** | [Who it is for](#who-it-is-for): football fans who follow a club all season, and Stellar DeFi traders whose margin would otherwise sit idle between matchdays. The demo wallet removes the extension, seed phrase and faucet form. Outside testers are not counted yet; see [Honest limits](#honest-limits-and-declared-testnet-scope). |
| **Code quality (20 points)** | 21 unit tests in [`test.rs`](contracts/contracts/ultron-market/src/test.rs), the read-only verifier [`scripts/verify`](scripts/verify), CI on every push ([workflow](.github/workflows/ci.yml)), [`CLAIMS.md`](CLAIMS.md) linking each claim to its proof, [`AGENTS.md`](AGENTS.md) with run instructions, and an [honest limits](#honest-limits-and-declared-testnet-scope) section. |

## Ran for real on testnet

Contract [`CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD`](https://stellar.expert/explorer/testnet/contract/CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD), wasm hash `e71928ce4a9f9ddf81c4d0951615963ed2c030bd0bdfb19a66a40c77e4ed94d5`. Full record: [`evidence/testnet-proof.json`](evidence/testnet-proof.json).

| Step | Result | Transaction |
|---|---|---|
| Deploy and initialize 8 clubs, Blend pool and 2 oracles | SUCCESS | [upload](https://stellar.expert/explorer/testnet/tx/034595493adf5006c8e7375e9c53edd52aede6e4973535691ac211bb45674e39) · [deploy](https://stellar.expert/explorer/testnet/tx/560b8778a73f048999d95d155686ae19634de0aba5a43c2b4e37e49c178e54f8) · [initialize](https://stellar.expert/explorer/testnet/tx/d068986525ef2d73e5547bacad9fb722e5fdc75665f7164d699867cfaaef3287) |
| Seed 500 USDC house reserve so a winner closing first is paid in full | SUCCESS | [`fe8a28ce…ff9d`](https://stellar.expert/explorer/testnet/tx/fe8a28ce272c2dd3cce8f42da2bbe70a52a626c5076152b79287fb5f2681ff9d) |
| Open Long `$ARS` via the `$ARS` `W...` address, 100 USDC at 5x (position #1) | SUCCESS | [`8fe4a630…a45d`](https://stellar.expert/explorer/testnet/tx/8fe4a630acc1a5b39d173573776942a2f7fb48d63f76101916628d9896b4a45d) |
| Open Short `$ARS` via the `$ARS` `W...` address, 100 USDC at 5x (position #2) | SUCCESS | [`e3bef7a1…c3a8`](https://stellar.expert/explorer/testnet/tx/e3bef7a176a989414b8fe65b99b97cee24c114b17016c786751185fd3ff4c3a8) |
| Admin sets the `$ARS` kickoff lock to 60 s ago (match in progress) | SUCCESS | [`de0e8295…4af8`](https://stellar.expert/explorer/testnet/tx/de0e82951f6ed770483b3907df0cd201cc47a68ed4083861a086aa60164f4af8) |
| Mid-match `open_position` on `$ARS` refused: `MatchInProgress` (#21) | FAILED as expected | [`e16fd425…03d2`](https://stellar.expert/explorer/testnet/tx/e16fd4253938382ffb978b23d55f77c1d0802028df5ce5386bb746603de603d2) |
| Oracle A reports ESPN event 401879204, `$ARS` 3-2 Manchester United (20 Dec 2026) | SUCCESS | [`3050e6c1…9dcc`](https://stellar.expert/explorer/testnet/tx/3050e6c1a61016d48d53f41da50f56974f0c39f0db37e8d682bb77759f9b9dcc) |
| Oracle B reports the same: settled, `$ARS` 362.35 → 376.844 (+4%), kickoff lock cleared | SUCCESS | [`3b647fd4…35c1`](https://stellar.expert/explorer/testnet/tx/3b647fd4d5cd9dfe564b7a483e53e505a3af129d4a49ff46efb26f48044035c1) |
| Oracle A reports ESPN event 401879200, `$LIV` 2-1 Tottenham (19 Dec 2026) | SUCCESS | [`909b63de…420c`](https://stellar.expert/explorer/testnet/tx/909b63de2e8b7f8bd00eedbbb18500bd682a6752098dce99b9280f40eec4420c) |
| Oracle B reports the same: settled, `$LIV` 129.33 → 134.5032 (+4%) | SUCCESS | [`6125c8ae…fc34`](https://stellar.expert/explorer/testnet/tx/6125c8aecb33ff013574ccb93839c5e71e372cf8da564385e754cc2b37f7fc34) |
| Winning Long #1 closes **first**: paid 120.0000345 USDC (+20 profit, +0.0000345 Blend yield) | SUCCESS | [`c8a92a86…6ac5`](https://stellar.expert/explorer/testnet/tx/c8a92a869a4e449ef264fcbede721f8d7e26655ed4f1061f37ecb01f5a016ac5) |
| Losing Short #2 closes: paid 80.0000345 USDC (-20 loss, +0.0000345 Blend yield) | SUCCESS | [`efd09ff3…735d`](https://stellar.expert/explorer/testnet/tx/efd09ff3ce69ef4bcb2ffe61fe32d07b8add15753c2ebebc5f882c30dffe735d) |
| Guard `PriceMoved` (#3): expected 300.00 vs 376.844, 0.5% tolerance | FAILED as expected | [`7cd4841f…b2f4`](https://stellar.expert/explorer/testnet/tx/7cd4841fd1612c87d745f8db0179ba27e10fbab364dcd741d7c24f8fec2fb2f4) |
| Guard `ClubIsFull` (#4): 100 USDC x5 = 500 USDC notional above a 100 USDC `$CHE` cap | FAILED as expected | [`a40c4849…232a`](https://stellar.expert/explorer/testnet/tx/a40c4849538da11945ba26272a04f2a9fb8a8bae6109a3e4bc123e96b36d232a) |
| Guard `StaleReport` (#14): oracle report timestamped 8 days ago | FAILED as expected | [`b26fb512…d401`](https://stellar.expert/explorer/testnet/tx/b26fb512bb265a00b3b38b1576f074d4036d29ffbbb846de17cd25e96a2ed401) |
| Guard `TradingPaused` (#5): open `$LIV` while admin had `$LIV` paused | FAILED as expected | [`09916e07…4b02`](https://stellar.expert/explorer/testnet/tx/09916e07e46188278c1ac536e6868a8f5c47c894828e132dc3e04b6e13704b02) |
| Oracle conflict: A reports a demo `$MCI` match as 2-0, B reports 1-0, `$MCI` paused | SUCCESS (paused) | [A](https://stellar.expert/explorer/testnet/tx/6f70d9c507d2e380caba47b84fa3c97730b15fce39483d946b44b05b389a5b01) · [B](https://stellar.expert/explorer/testnet/tx/029a31f215037c5a09e040320d1f66b83e08465a1955c87046ec7463b26f6752) |
| Admin schedules future ESPN kickoff locks on all 8 clubs | SUCCESS | [`$ARS`](https://stellar.expert/explorer/testnet/tx/bd6463361df8c1ae8d5b52492856547b33ccad2847003c28f3ed90769bbcc206) · [`$LIV`](https://stellar.expert/explorer/testnet/tx/956b218c5be8ba2ec83686340e621e1a24ea1630b15ba5a588e8068e2ad5d1e1) · [`$MCI`](https://stellar.expert/explorer/testnet/tx/1550399d2073f4799aa3572d68de0340df86f308ca6df11ac5c4ea66908bcd7a) · [`$CHE`](https://stellar.expert/explorer/testnet/tx/073d1e8ce07014c5767560ec102963a531e67d6765105b39e06837763173cfc3) · [`$RMA`](https://stellar.expert/explorer/testnet/tx/5c517a324ae031bbfe68b64095500a1306aa626177161ae8026d192852ef4d5e) · [`$BAR`](https://stellar.expert/explorer/testnet/tx/a30a9fa2e30cbad95e77a96e13f7ec920ab9a52ac5c54f8285a1b07819c538b5) · [`$BAY`](https://stellar.expert/explorer/testnet/tx/35b7df94900efa463e3b4032236b2d02be7fa653064df517880b78f109d0759e) · [`$PSG`](https://stellar.expert/explorer/testnet/tx/abd4f389b5af69b863ec1605561b32e8246b0478b4416e3e5bce791b35935626) |

Setup transactions for the guard tests (admin lowering and restoring the `$CHE` cap, pausing and unpausing `$LIV`) are listed in [`evidence/testnet-proof.json`](evidence/testnet-proof.json).

The winning Long's +20 USDC profit was advanced from the house reserve (500 → 480 USDC). The Short's 20 USDC loss then went to `house_pnl`.

## How it works

```mermaid
flowchart LR
  T[Trader] -->|USDC margin, Long or Short| W["Club W... address<br/>(CAP-84 mux id 1..8)"]
  W --> M[Ultron market contract]
  M -->|open_position supplies margin| B[(Blend v2 USDC pool)]
  A[Admin] -->|set_next_kickoff from ESPN fixtures| M
  M -->|"after kickoff: MatchInProgress #21"| X[Open and close refused]
  O1[Oracle A: ESPN score] --> M
  O2[Oracle B: ESPN score] --> M
  M -->|2-of-2 agree: update price, clear lock| M
  M -->|reports differ: pause club| P[TradingPaused]
  B -->|close_position withdraws margin + yield| M
  M -->|margin + PnL + yield| T
```

1. **Pick a club and side.** Long or Short on any of the 8 clubs, 1x to 30x leverage, with USDC collateral.
2. **Earn yield while waiting.** On `open_position` the contract supplies the margin to Blend v2's live testnet pool.
3. **Kickoff lock.** Once `ledger.timestamp >= club.next_kickoff_ts`, both `open_position` and `close_position` revert with `MatchInProgress` (#21).
4. **2-of-2 settlement.** After full time, both oracle keys submit the ESPN score. If they agree, the price updates (win +4%, plus 1% per extra goal of margin; draw -1%; loss -4%, minus 1% per extra goal of margin) and the lock clears. If they disagree, the club pauses.

## Why this only works on Stellar Protocol 30

| Stellar piece | What Ultron does with it | Where to see it |
|---|---|---|
| **CAP-84 muxed contract addresses (`W...`)** | One contract serves all 8 clubs. Each club gets its own deterministic `W...` address: the contract's C-address plus mux id 1 to 8. `open_position` takes a `MuxedAddress` (native in `soroban-sdk 30.0.0`), rejects a `W...` from another contract or with no id, and routes the trade to the club named by the id. The `W...` is a routing identifier passed to the contract, not an account that receives payments; margin moves from the trader's own account inside `open_position`. | Club `W...` table below; `./scripts/verify` decodes all 8 |
| **Blend v2 USDC lending pool** | Margin is supplied to pool [`CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF`](https://stellar.expert/explorer/testnet/contract/CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF) inside `open_position` (the pool's token pull is authorized with `authorize_as_current_contract`) and withdrawn with accrued interest inside `close_position`. Collateral is the Blend testnet USDC SAC [`CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`](https://stellar.expert/explorer/testnet/contract/CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU). | [Long open](https://stellar.expert/explorer/testnet/tx/8fe4a630acc1a5b39d173573776942a2f7fb48d63f76101916628d9896b4a45d) · [winner close with yield](https://stellar.expert/explorer/testnet/tx/c8a92a869a4e449ef264fcbede721f8d7e26655ed4f1061f37ecb01f5a016ac5) |
| **Low fees and ~5-second ledgers** | Small 10 to 20 USDC positions stay cheap to open and close, and the 1-click demo wallet funds and trades on testnet in seconds. | [For judges](#for-judges-try-it-in-2-minutes) |
| **Contract storage TTL** | Every write extends the TTL of the contract instance, its code and each persistent entry it touches (threshold 267,840 ledgers, extend to 535,680 ledgers, about 31 days), so live markets and positions do not expire. | `./scripts/verify` checks instance + 8 clubs live for more than 14 days |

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

## Who it is for

- **Football fans** who want a simple way to back a club they think will win, or bet against one they think will slip, without order books or options.
- **Stellar DeFi traders** who want exposure to club results while their margin keeps earning Blend v2 yield between matchdays.
- **Soroban builders** looking for a working Protocol 30 reference that combines CAP-84 `W...` addresses, a live Blend v2 pool and a two-key oracle guard.

## Verify it yourself

```bash
./scripts/verify
```

Needs the Stellar CLI, `curl`, `jq` and `python3`, and no keys. It reads [`evidence/testnet-proof.json`](evidence/testnet-proof.json) and checks, against Stellar testnet RPC and read-only contract views:

- the deployed wasm hash and that 8 clubs are initialized
- that each of the 8 `W...` addresses decodes (CAP-84, CRC16 checked) to this contract with mux id 1 to 8
- that the contract config points at the Blend pool, the collateral is the Blend testnet USDC SAC, and the Blend pool USDC reserve is enabled
- the Blend `supply` event on open and `withdraw` events on both closes, plus the payout events
- that the guard transactions are `FAILED` on-chain with the expected contract error codes
- the `oracle_conflict` event, that `$MCI` is paused, the stored ESPN settlements (`$ARS` 3-2 Man United, 362.35 → 376.844; `$LIV` 2-1 Tottenham), that the winning Long closed first and got its full profit, that the house reserve is funded, and that storage TTL is above 14 days

Last run (Dec 24, 2026): **34 passed, 0 failed** ([`evidence/verify-output.txt`](evidence/verify-output.txt)).

Unit tests: `cd contracts && cargo test` runs **21 tests, all passing**. They cover 8-club init, `W...` routing for ids 1 to 8, rejection of foreign, id-less and id-9 muxed addresses, Blend supply, withdraw and yield, `PriceMoved`, `ClubIsFull`, `TradingPaused`, the kickoff lock, distinct-club counting for `MaxClubsReached`, dual-oracle settlement and PnL, conflict pause, stale, future and unknown oracle reports, the profit cap, winner-closes-first paid from the house reserve, reserve funding and admin withdraw, one ESPN event settled separately for two clubs, and TTL extension beyond 30 days.

## Contract design notes

- **Oracle records keyed by `(match_id, club_id)`.** Records use the ESPN event id plus the club id, so when two listed clubs play each other each club settles separately.
- **Winner paid regardless of close order.** A winning close is paid from `house_pnl` plus `house_reserve`. Anyone can top up the reserve with `fund_reserve`; only the admin can withdraw unused reserve.
- **A conflict returns `ConflictPaused`** instead of raising an error, because a contract error would roll back the pause it writes.
- **`MaxClubsReached` (#6) counts distinct clubs.** The cap is 8 and there are 8 listed clubs, so it cannot trigger live; the unit test `guard_max_clubs_counts_distinct_clubs` covers it.

## Live football feed and oracle sync

- `GET https://ultron-stellar.vercel.app/api/fixtures` returns live JSON for all 8 clubs (`results`, `live`, `upcoming`, `next`), cached 60 s at the edge.
- `node scripts/oracle-sync.mjs [--days 7] [--club ARS]` is a dry run: it lists real finished ESPN matches, the two `submit_match_result` calls and whether each match is already settled. It submits nothing.
- `node scripts/oracle-sync.mjs --submit` sends those reports as both oracles. It needs `ORACLE_A_SECRET` and `ORACLE_B_SECRET` (or the `_KEY_FILE` variants) and skips settled matches. Run `cd web && npm ci` first.

## Run locally

```bash
# web app (Node 22.12+, required by @stellar/stellar-sdk 17.5)
cd web && npm ci && npm run dev

# contract
cd contracts && cargo test
stellar contract build        # needs Rust 1.91+ (tested on 1.100.1) and the wasm32v1-none target
```

## Honest limits and declared testnet scope

- **Testnet only.** Nothing here touches mainnet or real money.
- **Demo oracles.** Both oracle keys are held by the project and read finished scores from ESPN. Independent third-party oracle operators are the next step.
- **Kickoffs are scheduled by the admin key** with `set_next_kickoff`, using ESPN fixture times. Automated kickoff scheduling is not built yet.
- **Collateral is Blend testnet USDC** from Blend's public testnet faucet (1,000 USDC once per account). The faucet sends no CORS headers, so the app calls it through `/api/faucet`. If it is unavailable, the app tries the testnet DEX, which only works while someone is selling USDC there.
- **Blend version.** The testnet pool runs the Blend v2 pool wasm, the same code as mainnet v2/v2.1 pools.
- **No external security audit yet.** The contract is covered by 21 unit tests and 34 live RPC checks.
- **Modeled prices.** The price curves between and inside matches, sparklines, per-match price-move percentages and the Win/Draw/Lose split for the next game are modeled for the prototype. The chart is anchored to each club's live on-chain price. Club prices, paused states, open interest, positions, balances and Blend bTokens are read live from the contract.
- **Guard buttons in the app** simulate the call against the live contract and show its error. They do not submit a failing transaction. The failed transactions in the table above were submitted on-chain.
- **Profit cap.** A winner is paid from net trader losses plus the house reserve (500 USDC seeded on testnet), so profit is capped only if both run out.
- **Market orders only.**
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
evidence/             testnet-proof.json, verify-output.txt, screenshots
CLAIMS.md             every major README claim mapped to its function, test or transaction
```

## Deployments (Stellar testnet, Protocol 30)

- **Ultron market contract:** [`CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD`](https://stellar.expert/explorer/testnet/contract/CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD)
- **Wasm hash:** `e71928ce4a9f9ddf81c4d0951615963ed2c030bd0bdfb19a66a40c77e4ed94d5`
- **Blend v2 pool:** `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF`
- **USDC SAC:** `CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`
- **Previous deployments (superseded):** `CDJ4QLMDWN6QSGHC6QJR7R4RSJNKT74GNXETMHCKOCUUQY737S2PHWCM` (USDC), `CC3UNUHX4DK5FVOTC65Y55C7NL6BE4WCEIDSTU4WKAMJOQULR2EDW23S` (XLM)

## What's next

- Independent third-party oracle operators instead of the two project-held demo keys.
- Automated kickoff scheduling from ESPN fixtures, replacing admin `set_next_kickoff` calls.
- Real price history in place of the modeled chart curves.
- A mainnet deployment with real USDC, after an external security audit.
- Outside testers, with their testnet transactions recorded as proof of use.

MIT License.
