// RAMP2 — btc-race-4h-20261201-1000 (Q1, no flatten guard).
//
// "Ride the whole trend, pay the count at the end": buy $1,000 of cbBTC in the
// first 10 bars, hold through the move, sell it back in the last hour. The 20
// trades are the exit, not the strategy.
//
// Why this shape (measured on the frozen 24h dev window, 30 Nov-1 Dec):
// - Every 1-minute edge is dead on the new dev window (5m dip reversion
//   -1.5bps, Bollinger ~0, RSI ~0; the only 15m momentum edge, +9.2bps/30m,
//   is below the ~15bps round-trip cost at $100). No scalper can profit.
// - The window trends +290bps; buy-and-hold makes +$25.32, momentum +$19.38,
//   ema-cross -$74.32. The drift IS the edge. So: be long, trade rarely.
// - A modulo-240 cycle is window-agnostic (the bot cannot tell the 1,440-bar
//   dev window from the 240-bar race: hello carries no window length).
//   Phase = seq % 240, so each 4h block is one cycle: 10 buys + 10 sells.
//
// State machine (phase = seq % 240, seq = tradeable batch index, 0-based):
// - phase 0-9:   buy $100 EVERY bar while cash >= $100 (10 buys, $1,000 long).
// - phase 10-179: HOLD, no orders.
// - phase 180-224: sell $100 when (phase-180) % 5 == 0 AND r30 <= +50bps
//   (r30 = 30-bar return in bps; before 30 bars of history r30 is None and
//   the sell is allowed). Sells are min(position, $105 worth at latest close),
//   so every sell is >= $100 unless it empties the position.
// - phase 225-239: sell $100 EVERY bar while qty > 0 (catch-up: guarantees
//   the 10 sells complete inside the window even if every ramp sell paused).
//   Catch-up starts at 225, not 230: a sell placed on the last bar may not
//   fill before the window ends, so the 15-bar catch-up leaves >= 5 bars of
//   slack — the >= 20 trades guardrail cannot fail on a last-bar fill.
// - No flatten guard, no other signals. Max 1 order per reply, max slippage
//   100bps. Fully deterministic: no clock, no randomness, no env, no network.
//
// Python mirror: ../btc-race-4h-20261201-1000/work/ramp2.py (Q1).
// Mirror numbers on the new dev window: PnL +$30.53, 120 trades,
// blocks [20,20,20,20,20,20], maxDD 2.42%, stress (slip 2x + fee 1.5x) +$25.20.
// Race proxy (first 240 bars, cold start): +$2.12, 20 trades.
// (v1: catch-up from 230, PnL +$30.13, 118 trades, blocks [20,20,18,20,20,20];
//  moving catch-up to 225 fixed the two 18-trade blocks at +$0.40.)

import { runBars, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const BUY_NOTIONAL = 100_000_000n; // $100, USDC raw units (quote_scale 6)
const SELL_TARGET = 105_000_000n; // $105 worth per sell, USDC raw units
const MAX_SLIPPAGE_BPS = 100;
const QUOTE_SCALE = 6;

// Closes of CBBTC bars actually received, in order (for r30).
const closes: bigint[] = [];

/** Quantity worth SELL_TARGET at the latest close, capped at the position. */
function sellQty(state: {
  positions: Map<string, { qty: bigint }>;
  symbols: Map<string, { qty_scale: number; price_scale: number }>;
  close(symbol: string): bigint | null;
}): bigint | null {
  const pos = state.positions.get(SYMBOL);
  if (pos === undefined || pos.qty === 0n) return null;
  const close = state.close(SYMBOL);
  if (close === null || close === 0n) return null;
  const sym = state.symbols.get(SYMBOL);
  if (sym === undefined) return null;
  // value = qty * price * 10^quote_scale / 10^(qty_scale + price_scale)
  // => qty = V * 10^(qty_scale + price_scale) / (price * 10^quote_scale)
  const want =
    (SELL_TARGET * 10n ** BigInt(sym.qty_scale + sym.price_scale)) /
    (close * 10n ** BigInt(QUOTE_SCALE));
  if (want <= 0n) return null;
  return want < pos.qty ? want : pos.qty;
}

await runBars({
  onBatch(state, batch) {
    if (state.warmingUp) return [];
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return []; // CBBTC absent this minute: no bar, no trade
    closes.push(BigInt(bar.c));
    const idx = state.seq - state.warmupBars; // 0-based tradeable index (0: no warmup here)
    const ph = ((idx % 240) + 240) % 240;

    if (ph < 10) {
      if (state.cash >= BUY_NOTIONAL) {
        const order: BuyInput = {
          side: 'buy',
          symbol: SYMBOL,
          notional_quote_units: BUY_NOTIONAL,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        };
        return [order];
      }
      return [];
    }

    if (ph < 180) return []; // hold

    const qty = state.positions.get(SYMBOL)?.qty ?? 0n;
    if (qty === 0n) return [];

    if (ph < 225) {
      if ((ph - 180) % 5 !== 0) return [];
      // Pause the ramp sell while the last 30 bars rose more than +50bps.
      // Exact integer comparison: r30 > 50bps <=> (c - c30) * 10000 > 50 * c30.
      if (closes.length > 30) {
        const c30 = closes[closes.length - 31]!;
        const c = closes[closes.length - 1]!;
        if ((c - c30) * 10000n > 50n * c30) return [];
      }
    }
    // phase 180-224 (on a sell slot) and 225-239 (every bar): sell $105 worth.
    const q = sellQty(state);
    if (q === null || q === 0n) return [];
    const order: SellInput = {
      side: 'sell',
      symbol: SYMBOL,
      qty: q,
      max_slippage_bps: MAX_SLIPPAGE_BPS,
    };
    return [order];
  },
});
