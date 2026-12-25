# Ultron claims and how to check each one

Every major claim in the [README](README.md), with the contract function, unit test or Stellar testnet transaction behind it. All transactions are on Stellar testnet, contract [`CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD`](https://stellar.expert/explorer/testnet/contract/CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD). The full record is [`evidence/testnet-proof.json`](evidence/testnet-proof.json).

## Re-check everything at once

```bash
./scripts/verify          # read-only, no keys; expect "34 passed, 0 failed"
cd contracts && cargo test  # expect "25 passed" on branch `fix/payout-and-schedule-guards` (21 on the deployed contract)
```

## Deployment and CAP-84 club addresses

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 1 | The market is deployed on Stellar testnet (Protocol 30), wasm hash `e71928ce…94d5` | — | [upload](https://stellar.expert/explorer/testnet/tx/034595493adf5006c8e7375e9c53edd52aede6e4973535691ac211bb45674e39) · [deploy](https://stellar.expert/explorer/testnet/tx/560b8778a73f048999d95d155686ae19634de0aba5a43c2b4e37e49c178e54f8) · `./scripts/verify` checks the wasm hash |
| 2 | 8 clubs, the Blend v2 pool and 2 oracle keys are initialized | `initialize` in [`lib.rs`](contracts/contracts/ultron-market/src/lib.rs) | [initialize](https://stellar.expert/explorer/testnet/tx/d068986525ef2d73e5547bacad9fb722e5fdc75665f7164d699867cfaaef3287) · test `initializes_eight_clubs_with_real_prices` |
| 3 | Each club has its own CAP-84 `W...` address: this contract plus mux id 1 to 8 | `open_position` reads `club_muxed.id()` | `./scripts/verify` decodes all 8 `W...` addresses (CRC16 checked) · test `muxed_w_addresses_route_to_the_right_club` |
| 4 | A `W...` from another contract, or with no id, is rejected | `open_position` compares `club_muxed.address()` with the contract address | test `rejects_muxed_address_of_another_contract_or_without_id` |
| 5 | A trade sent to the `$ARS` `W...` is routed to club 1 | `open_position` | [Long open](https://stellar.expert/explorer/testnet/tx/8fe4a630acc1a5b39d173573776942a2f7fb48d63f76101916628d9896b4a45d) · [Short open](https://stellar.expert/explorer/testnet/tx/e3bef7a176a989414b8fe65b99b97cee24c114b17016c786751185fd3ff4c3a8) · `./scripts/verify`: "open_position routed by W address to club 1" |

## Blend v2 yield on margin

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 6 | Collateral is Blend testnet USDC, and the Blend pool's USDC reserve is enabled | contract config | `./scripts/verify`: collateral SAC `CAQCFVLO…SRCJU`, reserve index 3 |
| 7 | Opening a position supplies the USDC margin to the Blend v2 pool | `open_position` | [Long open](https://stellar.expert/explorer/testnet/tx/8fe4a630acc1a5b39d173573776942a2f7fb48d63f76101916628d9896b4a45d) · `./scripts/verify`: "supplied margin to Blend" · test `open_supplies_margin_to_blend_and_close_withdraws_it` |
| 8 | Closing withdraws the margin from Blend with accrued yield (+0.0000345 USDC on each close) | `close_position` | [Long close](https://stellar.expert/explorer/testnet/tx/c8a92a869a4e449ef264fcbede721f8d7e26655ed4f1061f37ecb01f5a016ac5) · [Short close](https://stellar.expert/explorer/testnet/tx/efd09ff3ce69ef4bcb2ffe61fe32d07b8add15753c2ebebc5f882c30dffe735d) · test `close_returns_blend_yield` |

## Kickoff lock

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 9 | The admin schedules each club's next kickoff | `set_next_kickoff` | [$ARS lock set for the test](https://stellar.expert/explorer/testnet/tx/de0e82951f6ed770483b3907df0cd201cc47a68ed4083861a086aa60164f4af8) · kickoff txs for all 8 clubs in [`evidence/testnet-proof.json`](evidence/testnet-proof.json) (`scheduled_kickoffs`) |
| 10 | From kickoff until settlement, opening or closing on that club fails with `MatchInProgress` (#21) | `open_position` and `close_position` | [refused mid-match open](https://stellar.expert/explorer/testnet/tx/e16fd4253938382ffb978b23d55f77c1d0802028df5ce5386bb746603de603d2) (`FAILED`, Contract #21) · tests `kickoff_lock_blocks_open_and_close_until_settlement`, `kickoff_lock_only_affects_scheduled_club` |
| 11 | 2-of-2 settlement clears the lock | `submit_match_result` | [$ARS settlement](https://stellar.expert/explorer/testnet/tx/3b647fd4d5cd9dfe564b7a483e53e505a3af129d4a49ff46efb26f48044035c1) |

## Settlement by two oracle keys

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 12 | Both oracle keys reported the real ESPN result, Arsenal 3-2 Manchester United (event 401879204); `$ARS` moved 362.35 → 376.844 (+4%) | `submit_match_result` | [oracle A](https://stellar.expert/explorer/testnet/tx/3050e6c1a61016d48d53f41da50f56974f0c39f0db37e8d682bb77759f9b9dcc) · [oracle B, settled](https://stellar.expert/explorer/testnet/tx/3b647fd4d5cd9dfe564b7a483e53e505a3af129d4a49ff46efb26f48044035c1) · test `oracle_dual_source_settles_and_moves_price` |
| 13 | Liverpool 2-1 Tottenham (event 401879200) settled the same way; `$LIV` moved 129.33 → 134.5032 (+4%) | `submit_match_result` | [oracle A](https://stellar.expert/explorer/testnet/tx/909b63de2e8b7f8bd00eedbbb18500bd682a6752098dce99b9280f40eec4420c) · [oracle B, settled](https://stellar.expert/explorer/testnet/tx/6125c8aecb33ff013574ccb93839c5e71e372cf8da564385e754cc2b37f7fc34) |
| 14 | When the two oracles disagree, the club pauses | `submit_match_result` returns `ConflictPaused` | [oracle A: 2-0](https://stellar.expert/explorer/testnet/tx/6f70d9c507d2e380caba47b84fa3c97730b15fce39483d946b44b05b389a5b01) · [oracle B: 1-0, $MCI paused](https://stellar.expert/explorer/testnet/tx/029a31f215037c5a09e040320d1f66b83e08465a1955c87046ec7463b26f6752) · test `oracle_conflict_pauses_club` |
| 15 | A stale oracle report is rejected (`StaleReport`, #14) | `submit_match_result` | [stale report](https://stellar.expert/explorer/testnet/tx/b26fb512bb265a00b3b38b1576f074d4036d29ffbbb846de17cd25e96a2ed401) (`FAILED`) · test `oracle_rejects_stale_future_and_unknown_oracle` |
| 16 | One ESPN event settles each club separately, keyed by `(match_id, club_id)` | `submit_match_result` | tests `shared_espn_event_settles_both_clubs_separately`, `conflict_on_one_club_does_not_block_the_other_club_in_the_same_event` |

## Payouts

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 17 | A 500 USDC house reserve was seeded so a winner closing first is paid in full | `fund_reserve` | [fund_reserve](https://stellar.expert/explorer/testnet/tx/fe8a28ce272c2dd3cce8f42da2bbe70a52a626c5076152b79287fb5f2681ff9d) · test `reserve_funding_and_admin_withdraw` |
| 18 | The winning Long closed first and was paid 120.0000345 USDC (100 margin + 20 profit + yield) | `close_position` | [Long close](https://stellar.expert/explorer/testnet/tx/c8a92a869a4e449ef264fcbede721f8d7e26655ed4f1061f37ecb01f5a016ac5) · test `winner_closing_first_gets_full_profit_from_house_reserve` |
| 19 | The losing Short was paid 80.0000345 USDC (100 margin − 20 loss + yield) | `close_position` | [Short close](https://stellar.expert/explorer/testnet/tx/efd09ff3ce69ef4bcb2ffe61fe32d07b8add15753c2ebebc5f882c30dffe735d) |
| 20 | Without enough house funds, profit is capped | `close_position` | tests `profit_is_capped_by_house_funds`, `winner_closing_first_without_reserve_is_still_capped` |

## Other guards

| # | Claim | Evidence |
|---|---|---|
| 21 | `PriceMoved` (#3) rejects an open whose expected price is outside the 0.5% tolerance | [PriceMoved](https://stellar.expert/explorer/testnet/tx/7cd4841fd1612c87d745f8db0179ba27e10fbab364dcd741d7c24f8fec2fb2f4) (`FAILED`) · test `guard_price_moved` |
| 22 | `ClubIsFull` (#4) rejects an open above the club's open-interest cap | [ClubIsFull](https://stellar.expert/explorer/testnet/tx/a40c4849538da11945ba26272a04f2a9fb8a8bae6109a3e4bc123e96b36d232a) (`FAILED`) · test `guard_club_is_full` |
| 23 | `TradingPaused` (#5) rejects an open on a paused club | [TradingPaused](https://stellar.expert/explorer/testnet/tx/09916e07e46188278c1ac536e6868a8f5c47c894828e132dc3e04b6e13704b02) (`FAILED`) · test `guard_trading_paused` |
| 24 | `MaxClubsReached` (#6) counts distinct clubs; it cannot trigger with 8 listed clubs | test `guard_max_clubs_counts_distinct_clubs` |

## Storage

| # | Claim | Evidence |
|---|---|---|
| 25 | Writes extend storage TTL to about 31 days, so markets and positions do not expire | `./scripts/verify`: instance + 8 clubs live for ~30 days · test `writes_extend_storage_ttl_beyond_thirty_days` |

## Not claimed

- Testnet only. Both oracle keys are held by the project. Kickoffs are scheduled by the admin key.
- Chart curves, sparklines and the Win/Draw/Lose split are modeled; the chart is anchored to the live on-chain price.
- No outside testers are counted yet. See [Honest limits](README.md#honest-limits-and-declared-testnet-scope).

## Payout and schedule guards (branch `fix/payout-and-schedule-guards`, not deployed yet)

These are covered by unit tests only. They are not on the live testnet contract yet, so there are no testnet transactions for them.

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 26 | Profit is capped at +100% of the margin, the same as the −100% loss floor, so a Long + Short straddle at 30x nets zero and does not drain the reserve | `close_position` | test `straddle_30x_is_zero_sum_no_free_money` |
| 27 | The admin stores the scheduled match id, kickoff and win/draw/loss moves (bps) on-chain; bad odds are rejected with `InvalidOdds` (#22) | `schedule_match` | test `scheduled_match_uses_onchain_odds_bps` |
| 28 | Settling the scheduled match moves the price by the stored odds instead of the flat goal-margin moves | `submit_match_result` | test `scheduled_match_uses_onchain_odds_bps` |
| 29 | The trade ticket preview uses the on-chain odds and the same integer math and ±margin cap as `close_position` | `web/src/chain.js` (`outcomeBps`, `pnlForMove`) | 10 USDC at 5x on `$BAR` at +124 bps: preview +0.62, test close +0.62 |
| 30 | Only the scheduled match id clears the kickoff lock, so a late settlement of an older match leaves a live match locked | `submit_match_result` | test `late_settlement_of_old_match_does_not_unlock_live_match` |

The December 24 testnet settlement of Arsenal 3–2 Manchester United was a replay of a finished match (played December 20).
