[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/Jennah4646/btc-race-4h-20261201-1000-entry/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/Jennah4646/btc-race-4h-20261201-1000-entry/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

# btc-race-4h-20261201-1000 — RAMP2

Entry for the make.fun `$100 Trading` bounty `btc-race-4h-20261201-1000`
(paper $1,000, cbBTC 1-min bars, Top-50 paid, race 2 Dec 17:15–21:15 WIB).
See the bounty: [make.fun/bounty/btc-race-4h-20261201-1000](https://make.fun/bounty/btc-race-4h-20261201-1000).

## Strategy

**Ride the whole trend, pay the count at the end.** Buy $1,000 of cbBTC in the
first 10 bars, hold through the move, sell it back in the last hour. The 20
trades are the exit, not the strategy.

State machine (`phase = seq % 240`, window-agnostic — the bot cannot tell the
1,440-bar dev window from the 240-bar race, so each 4h block is one cycle):

| Phase | Action |
|---|---|
| 0–9 | Buy $100 every bar while cash ≥ $100 (10 buys, $1,000 long) |
| 10–179 | Hold, no orders |
| 180–224 | Sell $100 when `(phase−180) % 5 == 0` and the 30-bar return ≤ +50bps (pause into steep rises) |
| 225–239 | Sell $100 every bar while holding (catch-up — guarantees the sells complete with ≥5 bars of slack) |

Sells are `min(position, $105 worth at latest close)`, so every sell is
≥ $100 unless it empties the position. One order per reply, max slippage
100bps. Fully deterministic: no clock, no randomness, no env, no network,
no files. Node 22 erasable TypeScript, stdlib only (`vendor/makefun-bars.ts`
is a byte-identical copy of the kit SDK).

## Why this shape

Measured on the frozen 24h dev window (30 Nov–1 Dec, 59,207 → 60,926,
+290bps; all six 4h blocks volatile):

- Every 1-minute edge is dead: 5m dip reversion −1.5bps, Bollinger ~0,
  RSI ~0. The only 15m momentum edge (+9.2bps/30m) is below the ~15bps
  round-trip cost at $100. No scalper can profit — every scalper variant
  tested lost money on the new dev window (v3 mirror −$5.65, hybrid ladder
  −$19.89, churn −$9.84).
- The drift is the edge: buy-and-hold +$25.32, momentum +$19.38,
  ema-cross −$74.32. So be long and trade rarely.
- Trade count is structural, not signal-based: the exit ramp produces
  exactly 20 trades per 4h block in the cold-start race proxy, so the
  ≥20-trade guardrail is met by construction, not by luck.

## Backtest (Python mirror, `work/ramp2.py` in the bounty dir; cost model
validated against grade-local)

| Sample | PnL | Trades | Blocks (per 4h) |
|---|---|---|---|
| NEW dev (gate) | **+$30.53** | 120 | [20, 20, 20, 20, 20, 20] |
| NEW dev, stress (slip 2× + fee 1.5×) | +$25.20 | — | — |
| OLD dev (out-of-sample) | −$7.59 | 110 | [20, 18, 18, 18, 18, 18] |
| REV-NEW (downtrend −290bps) | −$25.69 | 110 | [20, 18, 18, 18, 18, 18] |
| Race proxy, NEW block 0 (cold start) | +$2.12 | 20 | — |
| Race proxy, OLD block 0 | −$0.08 | 20 | — |
| Race proxy, REV block 0 | −$12.67 | 20 | — |

Honest profile: race PnL ≈ drift × $1,000 − ~$1.50 costs ± $2 timing.
Up race (+200bps) ≈ +$18.50; flat ≈ −$1.50; down (−200bps) ≈ −$21.50.
Max drawdown on dev: 2.40% (guardrail ≤ 25%).

## Run

```sh
node main.ts   # speaks agent-fun/bars-replay/v1 on stdin/stdout
```

## License

MIT — see `LICENSE`.
