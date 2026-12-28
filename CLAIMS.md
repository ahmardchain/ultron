# Ultron claims and how to check each one

Every major claim in the [README](README.md), with the contract function, unit test or Stellar testnet transaction behind it. All transactions are on Stellar testnet, contract [`CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB`](https://stellar.expert/explorer/testnet/contract/CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB). The full record is [`evidence/testnet-proof.json`](evidence/testnet-proof.json).

## Re-check everything at once

```bash
./scripts/verify          # read-only, no keys; needs stellar CLI, jq, curl and python3; expect "34 passed, 0 failed"
cd contracts && cargo test  # expect "25 passed"
```

## Deployment and CAP-84 club addresses

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 1 | The market is deployed on Stellar testnet (Protocol 30), wasm hash `4dbabe4a…fc71` | — | [upload](https://stellar.expert/explorer/testnet/tx/6a8bb3311311ba9b83971a6a6e896d909ab20b0cf21cf192502ae53247f0c4f3) · [deploy](https://stellar.expert/explorer/testnet/tx/62ef38e93bef36ccf96a30715ac220df776040de74a07d3839b9b2c6f923589e) · `./scripts/verify` checks the wasm hash |
| 2 | 8 clubs, the Blend v2 pool and 2 oracle keys are initialized | `initialize` in [`lib.rs`](contracts/contracts/ultron-market/src/lib.rs) | [initialize](https://stellar.expert/explorer/testnet/tx/27ee34beec709998410201250d411687abf29415cb6bec0a2cffcbd845abe24f) · test `initializes_eight_clubs_with_real_prices` |
| 3 | Each club has its own CAP-84 `W...` address: this contract plus mux id 1 to 8 | `open_position` reads `club_muxed.id()` | `./scripts/verify` decodes all 8 `W...` addresses (CRC16 checked) · test `muxed_w_addresses_route_to_the_right_club` |
| 4 | A `W...` from another contract, or with no id, is rejected | `open_position` compares `club_muxed.address()` with the contract address | test `rejects_muxed_address_of_another_contract_or_without_id` |
| 5 | A trade sent to the `$ARS` `W...` is routed to club 1 | `open_position` | [Long open](https://stellar.expert/explorer/testnet/tx/3b957e94e8da676cf79ddf07a2325362a03d1ae39cc35f4c0796f241713fa82b) · [Short open](https://stellar.expert/explorer/testnet/tx/0aa94c1a455141bbaf5ab6b1e19dd67aa4c09b9e741a6a539993c06db82f6f1c) · `./scripts/verify`: "open_position routed by W address to club 1" |

## Blend v2 yield on margin

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 6 | Collateral is Blend testnet USDC, and the Blend pool's USDC reserve is enabled | contract config | `./scripts/verify`: collateral SAC `CAQCFVLO…SRCJU`, reserve index 3 |
| 7 | Opening a position supplies the USDC margin to the Blend v2 pool | `open_position` | [Long open](https://stellar.expert/explorer/testnet/tx/3b957e94e8da676cf79ddf07a2325362a03d1ae39cc35f4c0796f241713fa82b) · `./scripts/verify`: "supplied margin to Blend" · test `open_supplies_margin_to_blend_and_close_withdraws_it` |
| 8 | Closing withdraws the margin from Blend with accrued yield (+0.0000527 and +0.0000526 USDC on the two closes) | `close_position` | [Long close](https://stellar.expert/explorer/testnet/tx/bcbe22d52cfc1feea9a4db2c59eaeee22a83223a1fa6abd4cd64908fb7712fed) · [Short close](https://stellar.expert/explorer/testnet/tx/ae8410d075dab9a260fa6c6d99f19ad50693fffc6db990424621f145affb002a) · test `close_returns_blend_yield` |

## Kickoff lock

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 9 | The admin schedules each club's next match: id, kickoff and win/draw/loss moves | `schedule_match` | [$ARS lock set for the test](https://stellar.expert/explorer/testnet/tx/78501156adfc51ca330d3b27332a50a31f9897a852c4df2e39a2e48997fce538) · kickoff txs for all 8 clubs in [`evidence/testnet-proof.json`](evidence/testnet-proof.json) (`scheduled_kickoffs`) |
| 10 | From kickoff until settlement, opening or closing on that club fails with `MatchInProgress` (#21) | `open_position` and `close_position` | [refused mid-match open](https://stellar.expert/explorer/testnet/tx/5f830d19b126405df7553e599582ad645403230896a0d6dc944f696b73f47865) (`FAILED`, Contract #21) · tests `kickoff_lock_blocks_open_and_close_until_settlement`, `kickoff_lock_only_affects_scheduled_club` |
| 11 | 2-of-2 settlement clears the lock only when the settled match is the scheduled one (see claim 30) | `submit_match_result` | test `late_settlement_of_old_match_does_not_unlock_live_match`; live, the [$ARS replay settlement](https://stellar.expert/explorer/testnet/tx/ba08902d3a958f42987c2a9215cc0a8a51e86d7dcad34dec074352f5a4d50c21) of older match 401879204 left the lock on |

## Settlement by two oracle keys

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 12 | Both oracle keys reported the real ESPN result, Arsenal 3-2 Manchester United (event 401879204); `$ARS` moved 362.35 → 376.844 (+4%) | `submit_match_result` | [oracle A](https://stellar.expert/explorer/testnet/tx/f8f507d3b2afdf11d7cb07e3c9b9634ca0c697ab7153016e2158802188c2f27d) · [oracle B, settled](https://stellar.expert/explorer/testnet/tx/ba08902d3a958f42987c2a9215cc0a8a51e86d7dcad34dec074352f5a4d50c21) · test `oracle_dual_source_settles_and_moves_price` |
| 13 | Liverpool 2-1 Tottenham (event 401879200) settled the same way; `$LIV` moved 129.33 → 134.5032 (+4%) | `submit_match_result` | [oracle A](https://stellar.expert/explorer/testnet/tx/9e0339ceeba58764f142a57c981ac99b07970b756734fe760427bc11d4fb0fde) · [oracle B, settled](https://stellar.expert/explorer/testnet/tx/322be4159dde50fbf68438a7c51bed073f080dc48247b9f3488e5331b3c3bcbc) |
| 14 | When the two oracles disagree, the club pauses | `submit_match_result` returns `ConflictPaused` | [oracle A: 2-0](https://stellar.expert/explorer/testnet/tx/ea87581b126df5f3060c0f1d96ae56f75e2023d796024eed19a1f23e2711b414) · [oracle B: 1-0, $MCI paused](https://stellar.expert/explorer/testnet/tx/308c04cd6d2f0c6a7769c23408817c2ecbeb0c462283bfaf8815f62f523ad693) · test `oracle_conflict_pauses_club` |
| 15 | A stale oracle report is rejected (`StaleReport`, #14) | `submit_match_result` | [stale report](https://stellar.expert/explorer/testnet/tx/54629216c5393054b193b6a47cfdad9387e76224a2eb2931353d92af9fb302ae) (`FAILED`) · test `oracle_rejects_stale_future_and_unknown_oracle` |
| 16 | One ESPN event settles each club separately, keyed by `(match_id, club_id)` | `submit_match_result` | tests `shared_espn_event_settles_both_clubs_separately`, `conflict_on_one_club_does_not_block_the_other_club_in_the_same_event` |

## Payouts

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 17 | A 500 USDC house reserve was seeded so a winner closing first is paid in full | `fund_reserve` | [fund_reserve](https://stellar.expert/explorer/testnet/tx/31489634eebf451e6558890048e5da8c00d1b4abc7b68c0ff61f9d5654992780) · test `reserve_funding_and_admin_withdraw` |
| 18 | The winning Long closed first and was paid 120.0000527 USDC (100 margin + 20 profit + yield) | `close_position` | [Long close](https://stellar.expert/explorer/testnet/tx/bcbe22d52cfc1feea9a4db2c59eaeee22a83223a1fa6abd4cd64908fb7712fed) · test `winner_closing_first_gets_full_profit_from_house_reserve` |
| 19 | The losing Short was paid 80.0000526 USDC (100 margin − 20 loss + yield) | `close_position` | [Short close](https://stellar.expert/explorer/testnet/tx/ae8410d075dab9a260fa6c6d99f19ad50693fffc6db990424621f145affb002a) |
| 20 | Without enough house funds, profit is capped | `close_position` | tests `profit_is_capped_by_house_funds`, `winner_closing_first_without_reserve_is_still_capped` |

## Other guards

| # | Claim | Evidence |
|---|---|---|
| 21 | `PriceMoved` (#3) rejects an open whose expected price is outside the 0.5% tolerance | [PriceMoved](https://stellar.expert/explorer/testnet/tx/8c78802fb2d64df67c3de0ec220e726880c67ee677145853e9c8c6f04e104d32) (`FAILED`) · test `guard_price_moved` |
| 22 | `ClubIsFull` (#4) rejects an open above the club's open-interest cap | [ClubIsFull](https://stellar.expert/explorer/testnet/tx/aac4c1f3baf0eda7424eb8b29ee64f99acc2ef14daa6b7b5dcd7aedbb54d4180) (`FAILED`) · test `guard_club_is_full` |
| 23 | `TradingPaused` (#5) rejects an open on a paused club | [TradingPaused](https://stellar.expert/explorer/testnet/tx/d8a12fe94e3e8035d1a7e64c613f7f5dc6aa94ae9fc3c3255627274f7a772a0f) (`FAILED`) · test `guard_trading_paused` |
| 24 | `MaxClubsReached` (#6) counts distinct clubs; it cannot trigger with 8 listed clubs | test `guard_max_clubs_counts_distinct_clubs` |

## Storage

| # | Claim | Evidence |
|---|---|---|
| 25 | Writes extend storage TTL to about 31 days, so markets and positions do not expire | `./scripts/verify`: instance + 8 clubs live for ~30 days · test `writes_extend_storage_ttl_beyond_thirty_days` |

## Not claimed

- Testnet only. Both oracle keys are held by the project. Kickoffs are scheduled by the admin key.
- Chart curves, sparklines and the Win/Draw/Lose split are modeled; the chart is anchored to the live on-chain price.
- No outside testers are counted yet. See [Honest limits](README.md#whats-real-and-what-isnt).

## Payout and schedule guards (live on the deployed contract)

Deployed on December 25, 2026 on contract [`CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB`](https://stellar.expert/explorer/testnet/contract/CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB).

| # | Claim | Where it is enforced | Evidence |
|---|---|---|---|
| 26 | Profit is capped at +100% of the margin, the same as the −100% loss floor, so a Long + Short straddle at 30x nets zero and does not drain the reserve | `close_position` | Live: [30x long](https://stellar.expert/explorer/testnet/tx/00610513fe65f11896e86f3974b3b4804786aca7631238626820007316291859) paid +10 USDC on a +120% raw move, [30x short](https://stellar.expert/explorer/testnet/tx/df9a83728d6474c2e5df5176d0aa7a74aed1c09ec55228d7b7d3f3aeef9d7ca0) lost −10 USDC, net 0 · test `straddle_30x_is_zero_sum_no_free_money` |
| 27 | The admin stores the scheduled match id, kickoff and win/draw/loss moves (bps) on-chain; bad odds are rejected with `InvalidOdds` (#22) | `schedule_match` | Live: all 8 clubs scheduled, e.g. [$LIV match 401878733](https://stellar.expert/explorer/testnet/tx/7d1178d3df296192ad926f8529b104bc7e3b0e10c3b6fdd8fa5259699016a7a3) with +225 / −207 / −621 bps; `get_club` returns them · test `scheduled_match_uses_onchain_odds_bps` (also covers the `InvalidOdds` rejection) |
| 28 | Settling the scheduled match moves the price by the stored odds instead of the flat goal-margin moves | `submit_match_result` | Live: Hull City 1–1 Liverpool (ESPN 401878733, December 26, 2026), the scheduled `$LIV` match with stored moves +225 / −207 / −621 bps. [Oracle A: 1-1, report accepted](https://stellar.expert/explorer/testnet/tx/aa8712291333ad2aff24801ce47120a31134dce328d56adb2d1c9e6ebdf04c20) · [oracle B: 1-1, settled](https://stellar.expert/explorer/testnet/tx/4c4e1cd6b69b9da4ebbc4508b1f966a0429416ee36d368b05d36d6befd77804e): `$LIV` moved 134.5032 → 131.7189837 (−207 bps, 1345032000 × 9793 / 10000 = 1317189837), not the flat −1% draw fallback. Opened before kickoff at 134.5032, 50 USDC at 5x: [long #20](https://stellar.expert/explorer/testnet/tx/95d6fa3c9d6034422a4204222ff2de08048711281b5a07f65a4341746941850f) · [short #21](https://stellar.expert/explorer/testnet/tx/c1ab83a345d9fb2cbfa500ff8286b357f50476e8cec181abcbbbd5b4addacbf8). Closed after settlement: [long #20 close](https://stellar.expert/explorer/testnet/tx/aa6cfe9418eea8537ed280ff628f7ed355fe02754fbe7d6b464f8ee601f6a4f3) paid 44.8291119 USDC (PnL −5.1750001 + 0.0041120 Blend yield), [short #21 close](https://stellar.expert/explorer/testnet/tx/dfa30720d99cc4ed290406f22f6e86d86fc67903ef72f54ca3da75f829ba1940) paid 55.1791098 USDC (PnL +5.1750001 + 0.0041097 Blend yield) · test `scheduled_match_uses_onchain_odds_bps` |
| 29 | The trade ticket preview uses the on-chain odds and the same integer math and ±margin cap as `close_position` | `web/src/chain.js` (`outcomeBps`, `pnlForMove`) | 10 USDC at 5x on `$BAR` at the on-chain +124 bps: preview +0.62, contract math +0.62 · test `scheduled_match_uses_onchain_odds_bps` |
| 30 | Only the scheduled match id clears the kickoff lock, so a late settlement of an older match leaves a live match locked | `submit_match_result` | Live: after the [older Arsenal match settled](https://stellar.expert/explorer/testnet/tx/ba08902d3a958f42987c2a9215cc0a8a51e86d7dcad34dec074352f5a4d50c21), an [open on `$ARS` was still refused](https://stellar.expert/explorer/testnet/tx/0d3e696089775e735b70c85a97d301054b90fb724b197807126722b877fdf712) (`FAILED`, Contract #21) · test `late_settlement_of_old_match_does_not_unlock_live_match` |

The December 25 testnet settlement of Arsenal 3–2 Manchester United was a replay of a finished match (played December 20). The December 26 settlement of Hull City 1–1 Liverpool (claim 28) was live, after full time.
