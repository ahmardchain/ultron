# Ultron

**Every football club has a price. Go long if you think they'll win, short if you think they'll slip.**

[![CI](https://github.com/ahmardchain/ultron/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmardchain/ultron/actions/workflows/ci.yml)

| | |
|---|---|
| **Try it** | [ultron-stellar.vercel.app](https://ultron-stellar.vercel.app/#/markets), no wallet needed |
| **Watch it** | [71-second demo video](https://youtu.be/3UZ28GSry7M) |
| **Check it** | [Contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB) · [every claim and its proof](CLAIMS.md) |
| **Built for** | [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) |
| **Network** | Stellar testnet, Protocol 30. No real money. |

![Markets: Arsenal's price chart with past match scores, the next match's win, draw and loss targets, and the Long and Short buttons](evidence/screenshot-club.png)

![Markets, lower section: the eight listed clubs with prices, sparklines and Long/Short buttons, and recent match results on the feed](evidence/screenshot.png)

![Portfolio for the demo wallet: total value, 30-day chart, three open testnet positions and the account sidebar](evidence/screenshot-portfolio.png)

![Club News: live ESPN headlines for the eight listed clubs, with club filters](evidence/screenshot-news.png)

## For judges: try it in 2 minutes

You don't need a wallet, a seed phrase or a faucet.

1. Open the [markets page](https://ultron-stellar.vercel.app/#/markets) and click **Try demo wallet**. You get 1,000 test USDC in about 15 seconds.
2. Open [Barcelona](https://ultron-stellar.vercel.app/#/club/BAR), enter `20` and click **Long Barcelona**. This sends a real testnet transaction, and the pop-up links to it.
3. Open **Portfolio** and click **Close**. Your USDC comes back with the interest it earned.

**All 8 clubs, including Man City, are live and tradeable right now.** The next kickoff locks are Manchester City vs Tottenham Hotspur (Sun Jan 3, 2027, 17:30 WAT), Arsenal vs Ipswich Town (Sat Jan 2, 2027, 16:00 WAT), Liverpool vs Coventry City (Sat Jan 2, 2027, 16:00 WAT), and Chelsea vs Newcastle United (Sun Jan 3, 2027, 15:00 WAT). Barcelona, Real Madrid, PSG and Bayern have no match before January 2, 2027. The contract still supports per-club pause controls (`set_paused`), used when two score reports disagree, and caps each club at 10,000 USDC max open interest, enforced on-chain.

## Why it exists

Fans follow a club all season, but a match bet ends at full time. To keep backing your club, you place a new bet every week, and your money does nothing in between.

In Ultron you hold a position on the **club**. It carries over from one match to the next until you close it, and your USDC earns interest in Blend while you wait.

**Who it's for:** football fans who back one club all season, and Stellar users who want their margin to earn while a trade is open.

## How it works

```mermaid
flowchart TB
  T[Trader] -->|"USDC, long or short"| M[Ultron contract]
  M -->|"holds the margin"| B[(Blend v2 pool)]
  K[Match kicks off] -->|"trading locks"| M
  O["Two score reports"] -->|"agree: price moves, trading reopens"| M
  O -->|"disagree: club is paused"| M
  M -->|"margin + interest, plus profit or minus loss"| T
```

1. **Open.** Pick a club, long or short, from 1x to 30x. Your USDC goes into Blend in the same transaction.
2. **Lock.** From kickoff, the contract refuses to open or close trades on that club, so nobody can trade on a goal they just saw.
3. **Settle.** Two keys each report the final score. If they agree, the price moves and trading reopens.
4. **Close.** You get back your margin and interest, plus your profit or minus your loss.

Before kickoff, the admin stores the next match's id, kickoff time and win, draw and loss price moves on-chain with `schedule_match`. When that match is settled, the price moves by exactly those stored amounts, so a likely win by a strong club moves the price less than a surprise win. The trade ticket reads the same on-chain numbers, so its "If they win", "If they draw" and "If they lose" amounts match what the contract pays, to the cent.

| Result | Price move for the scheduled match | Older or unscheduled match (fallback) |
|---|---|---|
| Win | The stored win move, e.g. Barcelona +1.24% | +4%, and +1% for each extra goal |
| Draw | The stored draw move, e.g. Barcelona −3.04% | −1% |
| Loss | The stored loss move, e.g. Barcelona −7.14% | −4%, and −1% for each extra goal |

Profit and loss are both capped at 100% of the margin, so holding both sides of a club can never make a risk-free profit. Only the scheduled match can unlock trading after kickoff, so settling an older match late cannot reopen a club while its next match is being played.

## Proof on testnet

On December 25, 2026 we replayed a finished match, Arsenal 3–2 Manchester United (played December 20), through the live contract. Two of our own wallets took opposite sides with 100 USDC at 5x.

| What happened | Transaction |
|---|---|
| Long and short opened at 362.35 | [long](https://stellar.expert/explorer/testnet/tx/3b957e94e8da676cf79ddf07a2325362a03d1ae39cc35f4c0796f241713fa82b) · [short](https://stellar.expert/explorer/testnet/tx/0aa94c1a455141bbaf5ab6b1e19dd67aa4c09b9e741a6a539993c06db82f6f1c) |
| We set the kickoff lock, and a new trade was refused | [refused](https://stellar.expert/explorer/testnet/tx/5f830d19b126405df7553e599582ad645403230896a0d6dc944f696b73f47865) |
| Both reports agreed, and the price moved to 376.844 | [settled](https://stellar.expert/explorer/testnet/tx/ba08902d3a958f42987c2a9215cc0a8a51e86d7dcad34dec074352f5a4d50c21) |
| That result was an older match, so Arsenal stayed locked and another trade was still refused | [still refused](https://stellar.expert/explorer/testnet/tx/0d3e696089775e735b70c85a97d301054b90fb724b197807126722b877fdf712) |
| The long was paid 120.0000527 USDC | [paid](https://stellar.expert/explorer/testnet/tx/bcbe22d52cfc1feea9a4db2c59eaeee22a83223a1fa6abd4cd64908fb7712fed) |
| The short got back 80.0000526 USDC | [paid](https://stellar.expert/explorer/testnet/tx/ae8410d075dab9a260fa6c6d99f19ad50693fffc6db990424621f145affb002a) |
| A 30x long and a 30x short on the same move: profit stopped at +10 USDC, and the pair netted zero | [long](https://stellar.expert/explorer/testnet/tx/00610513fe65f11896e86f3974b3b4804786aca7631238626820007316291859) · [short](https://stellar.expert/explorer/testnet/tx/df9a83728d6474c2e5df5176d0aa7a74aed1c09ec55228d7b7d3f3aeef9d7ca0) |
| Two reports disagreed on a made-up Man City score, and the club was paused | [paused](https://stellar.expert/explorer/testnet/tx/308c04cd6d2f0c6a7769c23408817c2ecbeb0c462283bfaf8815f62f523ad693) |

The extra 0.0000527 and 0.0000526 USDC on the payouts is interest from Blend.

On December 26, 2026, Ultron settled a scheduled match live, after full time: Hull City 1–1 Liverpool (ESPN event 401878733, kickoff 17:30 UTC). Two of our own wallets took opposite sides before kickoff, with 50 USDC at 5x each. Liverpool was the away side, so the draw was scored 1–1 for `$LIV`.

| What happened | Transaction |
|---|---|
| Long `#20` and short `#21` opened at 134.5032, before kickoff | [long](https://stellar.expert/explorer/testnet/tx/95d6fa3c9d6034422a4204222ff2de08048711281b5a07f65a4341746941850f) · [short](https://stellar.expert/explorer/testnet/tx/c1ab83a345d9fb2cbfa500ff8286b357f50476e8cec181abcbbbd5b4addacbf8) |
| Oracle A reported 1–1 (report accepted, waiting for oracle B) | [oracle A](https://stellar.expert/explorer/testnet/tx/aa8712291333ad2aff24801ce47120a31134dce328d56adb2d1c9e6ebdf04c20) |
| Oracle B reported 1–1, the match settled, and `$LIV` moved 134.5032 → 131.7189837 (−2.07%) | [settled](https://stellar.expert/explorer/testnet/tx/4c4e1cd6b69b9da4ebbc4508b1f966a0429416ee36d368b05d36d6befd77804e) |
| The long was paid 44.8291119 USDC (50 − 5.1750001 loss + 0.0041120 interest) | [paid](https://stellar.expert/explorer/testnet/tx/aa6cfe9418eea8537ed280ff628f7ed355fe02754fbe7d6b464f8ee601f6a4f3) |
| The short was paid 55.1791098 USDC (50 + 5.1750001 profit + 0.0041097 interest) | [paid](https://stellar.expert/explorer/testnet/tx/dfa30720d99cc4ed290406f22f6e86d86fc67903ef72f54ca3da75f829ba1940) |

The −2.07% is the draw move stored for this match before kickoff (−207 bps): 1345032000 × 9793 / 10000 = 1317189837. The flat fallback for an unscheduled draw would have been −1%. Settlement cleared the kickoff lock, and both positions closed afterwards.

Check it yourself. Neither command needs a key. `./scripts/verify` needs the Stellar CLI (`stellar`, version 27 or newer, for `stellar xdr decode`), `jq`, `curl` and `python3`:

```bash
./scripts/verify                 # 34 checks against the live contract; expect "34 passed, 0 failed"
cd contracts && cargo test       # 25 contract tests
```

## Judging criteria

| Criterion | Where to check it |
|---|---|
| Working product (30, tiebreaker) | [Live app](https://ultron-stellar.vercel.app/#/markets): open and close a real testnet trade on Barcelona with the demo wallet |
| Innovation (25) | [Contract](https://stellar.expert/explorer/testnet/contract/CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB): one contract, a `W...` address per club, Blend yield on open margin, kickoff lock |
| Market fit (25) | [Why it exists](#why-it-exists): fans who back one club all season, with margin earning while they hold |
| Code quality (20) | 25 `cargo test` tests, 34 `./scripts/verify` checks, and [green CI](https://github.com/ahmardchain/ultron/actions/workflows/ci.yml) |

## What it uses on Stellar

| Piece | What it does here |
|---|---|
| **`W...` addresses (CAP-84, new in Protocol 30)** | Each club has its own address, all pointing to one contract. The contract reads the club from the address and rejects addresses that aren't its own. |
| **Blend v2** | Holds every open trade's USDC and pays the interest. |
| **Soroban** | Enforces the lock, the two-report rule and the payouts. |

This only works cleanly on Stellar Protocol 30: CAP-84 `W...` addresses give every club its own verifiable on-chain address from one contract, with no per-club factory deployments, while Blend v2 pays yield on open margin in the same atomic transaction.

| Address | |
|---|---|
| Contract | [`CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB`](https://stellar.expert/explorer/testnet/contract/CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB) |
| Blend v2 pool | [`CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF`](https://stellar.expert/explorer/testnet/contract/CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF) |
| USDC (Blend testnet) | [`CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU`](https://stellar.expert/explorer/testnet/contract/CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU) |
| Arsenal `W...` address | [`WAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWAAAAAAAAAAAAGGTI`](https://stellar.expert/explorer/testnet/contract/CAECCPN5RF27XKCWITSPLJGXU566EWV5JJHSADTUBGYR5PIRSCOJWACB) |

The code is in [`lib.rs`](contracts/contracts/ultron-market/src/lib.rs).

## What's real and what isn't

| Real, on testnet | Not real yet |
|---|---|
| Trades, balances, club prices, locks and payouts | We hold both score-reporting keys. Both read ESPN. |
| Interest from Blend's testnet pool | We set kickoff times by hand, from ESPN's fixtures. |
| Match results and fixtures, from ESPN | The chart's price history and win chances come from our own model. |
| | Starting prices are fixed numbers in the contract. |

### Known problems

- **Profits are limited by the reserve,** which started with 500 test USDC, plus other traders' losses.
- The contract hasn't been audited.

## How to run

```bash
git clone https://github.com/ahmardchain/ultron && cd ultron/web
npm ci && npm run dev
```

Needs Node 22.12 or newer. There are no environment variables to set. Contract builds, tools and score reporting are covered in [`AGENTS.md`](AGENTS.md).

## Use of AI

AI coding assistants (Cursor and Grok Bot) were used during development for scaffolding, Soroban and frontend implementation, unit tests, end-to-end QA, and documentation. Product direction, architecture, Stellar and Blend integration choices, UI design review, and every commit, deployment, and testnet transaction were directed and verified by the author. Every claim in this repo is independently verifiable via `cargo test` (25 tests) and `./scripts/verify` (34 live testnet checks).

## What's next

1. Score reports from independent operators.
2. Kickoff times set automatically.
3. A security audit, before any real money.

Built by [ahmardchain](https://github.com/ahmardchain) · [X](https://x.com/Ahmardchain) · [MIT License](LICENSE)
