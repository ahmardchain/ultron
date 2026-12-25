# Ultron

**Every football club has a price. Go long if you think they'll win, short if you think they'll slip.**

[![CI](https://github.com/ahmardchain/ultron/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmardchain/ultron/actions/workflows/ci.yml)

| | |
|---|---|
| **Try it** | [ultron-stellar.vercel.app](https://ultron-stellar.vercel.app/#/markets), no wallet needed |
| **Watch it** | [95-second demo video](https://youtu.be/_tYRUy7F_Oc) |
| **Check it** | [Contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CCQV6BOPP4FJRXK4R7JSVVDAJ7T3XW3C7TPKFAILDPEOT75YVY35ZRQD) · [every claim and its proof](CLAIMS.md) |
| **Built for** | [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) |
| **Network** | Stellar testnet, Protocol 30. No real money. |

![Arsenal's page in Ultron, with the price chart, past matches and the Long/Short ticket](evidence/screenshot-club.png)

## Try it in 2 minutes

You don't need a wallet, a seed phrase or a faucet.

1. Open the [markets page](https://ultron-stellar.vercel.app/#/markets) and click **Try demo wallet**. You get 1,000 test USDC in about 15 seconds.
2. Open [Barcelona](https://ultron-stellar.vercel.app/#/club/BAR), enter `20` and click **Long Barcelona**. This sends a real testnet transaction, and the pop-up links to it.
3. Open **Portfolio** and click **Close**. Your USDC comes back with the interest it earned.

**Use Barcelona, Real Madrid, PSG or Bayern while judging.** They have no match before January 2, 2027. Liverpool, Chelsea and Arsenal lock when their next matches kick off (from December 26). Man City is paused on purpose, to show what happens when the two score reports disagree.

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

On December 24, 2026 we replayed a finished match, Arsenal 3–2 Manchester United (played December 20), through the live contract. Two of our own wallets took opposite sides with 100 USDC at 5x.

| What happened | Transaction |
|---|---|
| Long and short opened at 362.35 | [long](https://stellar.expert/explorer/testnet/tx/8fe4a630acc1a5b39d173573776942a2f7fb48d63f76101916628d9896b4a45d) · [short](https://stellar.expert/explorer/testnet/tx/e3bef7a176a989414b8fe65b99b97cee24c114b17016c786751185fd3ff4c3a8) |
| We set the kickoff lock, and a new trade was refused | [refused](https://stellar.expert/explorer/testnet/tx/e16fd4253938382ffb978b23d55f77c1d0802028df5ce5386bb746603de603d2) |
| Both reports agreed, and the price moved to 376.844 | [settled](https://stellar.expert/explorer/testnet/tx/3b647fd4d5cd9dfe564b7a483e53e505a3af129d4a49ff46efb26f48044035c1) |
| The long was paid 120.0000345 USDC | [paid](https://stellar.expert/explorer/testnet/tx/c8a92a869a4e449ef264fcbede721f8d7e26655ed4f1061f37ecb01f5a016ac5) |
| The short got back 80.0000345 USDC | [paid](https://stellar.expert/explorer/testnet/tx/efd09ff3ce69ef4bcb2ffe61fe32d07b8add15753c2ebebc5f882c30dffe735d) |
| Two reports disagreed on a made-up Man City score, and the club was paused | [paused](https://stellar.expert/explorer/testnet/tx/029a31f215037c5a09e040320d1f66b83e08465a1955c87046ec7463b26f6752) |

The extra 0.0000345 USDC on each payout is interest from Blend.

Check it yourself. Neither command needs a key:

```bash
./scripts/verify                 # 34 checks against the live contract
cd contracts && cargo test       # 25 contract tests
```

## What it uses on Stellar

| Piece | What it does here |
|---|---|
| **`W...` addresses (CAP-84, new in Protocol 30)** | Each club has its own address, all pointing to one contract. The contract reads the club from the address and rejects addresses that aren't its own. |
| **Blend v2** | Holds every open trade's USDC and pays the interest. |
| **Soroban** | Enforces the lock, the two-report rule and the payouts. |

The code is in [`lib.rs`](contracts/contracts/ultron-market/src/lib.rs).

## What's real and what isn't

| Real, on testnet | Not real yet |
|---|---|
| Trades, balances, club prices, locks and payouts | We hold both score-reporting keys. Both read ESPN. |
| Interest from Blend's testnet pool | We set kickoff times by hand, from ESPN's fixtures. |
| Match results and fixtures, from ESPN | The chart's price history and win chances come from our own model. |
| | Starting prices are fixed numbers in the contract. |

### Known problems

- **These fixes are on this branch only.** The live testnet contract and app still run the previous version until the new contract is deployed and each club's next match is scheduled with `schedule_match`.
- **Profits are limited by the reserve,** which started with 500 test USDC, plus other traders' losses.
- The contract hasn't been audited.

## Run it yourself

```bash
git clone https://github.com/ahmardchain/ultron && cd ultron/web
npm ci && npm run dev
```

Needs Node 22.12 or newer. There are no environment variables to set. Contract builds, tools and score reporting are covered in [`AGENTS.md`](AGENTS.md).

## What's next

1. Score reports from independent operators.
2. Kickoff times set automatically.
3. A security audit, before any real money.

Built by [ahmardchain](https://github.com/ahmardchain) · [X](https://x.com/Ahmardchain) · [MIT License](LICENSE)
