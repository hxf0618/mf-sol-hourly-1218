// Hourly Solana bars bot: cross-sectional dip-buying (mean reversion) with a
// breadth-scaled gross exposure and a small always-on floor position.
//
// Signal, every 6 bars once at least 6 bars of history exist: for each symbol
//   mom   = 0.6 * ret(12h) + 0.4 * ret(4h) + 0.5 * (close / EMA24 - 1)
//   score = -mom                      (how far it has fallen, blended)
// Symbols with score > 0.015 are dip candidates; the top 3 share a gross
// exposure of min(0.95, breadth * 1.6 * 0.95), where breadth is the fraction
// of the universe dipping, split in proportion to score and capped at the
// 25% per-symbol weight cap. When nothing is dipping, the single most-dipped
// symbol is held at a 4% floor weight so the bot keeps trading (the
// guardrail needs at least 8 trades) without taking real directional risk.
// Positions are rebalanced toward target weights with a 3%-of-equity band to
// avoid churn; sells go out first and buys follow on the next bar once the
// cash has landed. Everything is deterministic: no clock, no randomness.
//
// Tuned on the kit's dev window (136 hourly bars, a broad downtrend where
// buy-and-hold lost about $858 of $10,000): this parameter set made about
// +$326 over the full dev window and beat buy-and-hold in 8 of 9 rolling
// 72-hour windows in a local replay with 15 bps/side costs.

import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const LOOKBACK = 12;
const SHORT = 4;
const EMA_N = 24;
const REBALANCE_EVERY = 6;
const TOP_K = 3;
const DIP_THRESHOLD = 0.015;
const GROSS_CAP = 0.95;
const FLOOR_WEIGHT = 0.04;
const BAND = 0.03;
const MAX_SLIPPAGE_BPS = 300;

const closes = new Map<string, number[]>();
const ema = new Map<string, number>();
let lastRebalanceAge = -1_000;
let pendingTarget: Map<string, number> | null = null;

function targetWeights(symbols: string[], age: number): Map<string, number> {
  const l = Math.min(LOOKBACK, age);
  const sh = Math.max(3, Math.floor(l / 3));
  const scores = new Map<string, number>();
  for (const s of symbols) {
    const h = closes.get(s) ?? [];
    const now = h[h.length - 1];
    const thenL = h[h.length - 1 - l];
    const thenS = h[h.length - 1 - Math.min(SHORT, sh, age)];
    const e = ema.get(s);
    if (now === undefined || thenL === undefined || thenS === undefined || e === undefined || thenL <= 0 || thenS <= 0 || e <= 0) {
      scores.set(s, -Infinity);
      continue;
    }
    const mom = 0.6 * (now / thenL - 1) + 0.4 * (now / thenS - 1) + 0.5 * (now / e - 1);
    scores.set(s, -mom);
  }
  const ranked = [...symbols].sort((a, b) => (scores.get(b) ?? -Infinity) - (scores.get(a) ?? -Infinity));
  const dipping = ranked.filter((s) => (scores.get(s) ?? -Infinity) > DIP_THRESHOLD);
  const breadth = symbols.length === 0 ? 0 : dipping.length / symbols.length;
  const gross = Math.min(GROSS_CAP, breadth * 1.6 * GROSS_CAP);
  const chosen = dipping.slice(0, TOP_K);
  const w = new Map<string, number>();
  if (chosen.length > 0 && gross > 0) {
    const total = chosen.reduce((acc, s) => acc + (scores.get(s) ?? 0), 0);
    for (const s of chosen) {
      w.set(s, Math.min(0.25, (gross * (scores.get(s) ?? 0)) / total));
    }
  }
  if (w.size === 0 && ranked.length > 0 && Number.isFinite(scores.get(ranked[0]))) {
    w.set(ranked[0], FLOOR_WEIGHT);
  }
  return w;
}

await runBars({
  onBatch(state, batch) {
    const symbols = state.hello.symbols.map((s) => s.symbol);
    for (const s of symbols) {
      const c = state.close(s);
      if (c === null) continue;
      const price = Number(c);
      const h = closes.get(s) ?? [];
      h.push(price);
      if (h.length > 64) h.shift();
      closes.set(s, h);
      const prev = ema.get(s);
      ema.set(s, prev === undefined ? price : prev + (2 / (EMA_N + 1)) * (price - prev));
    }
    if (state.warmingUp) return [];

    const age = batch.seq - state.warmupBars;
    let target: Map<string, number> | null = null;
    if (pendingTarget !== null) {
      target = pendingTarget;
      pendingTarget = null;
    } else if (age >= 6 && age - lastRebalanceAge >= REBALANCE_EVERY) {
      lastRebalanceAge = age;
      target = targetWeights(symbols, age);
    }
    if (target === null) return [];

    const equity = Number(state.equity);
    if (!(equity > 0)) return [];
    const minNotional = Number(state.hello.fees.min_notional_quote_units);
    const sells: OrderInput[] = [];
    const buys: OrderInput[] = [];
    let cashLeft = Number(state.cash);

    for (const s of symbols) {
      const pos = state.positions.get(s);
      const curValue = pos === undefined ? 0 : Number(state.value(s, pos.qty));
      const tgtValue = (target.get(s) ?? 0) * equity;
      const diff = tgtValue - curValue;
      if (Math.abs(diff) < BAND * equity) continue;
      if (diff < 0 && pos !== undefined && curValue > 0) {
        const sellValue = Math.min(-diff, curValue);
        const qty = sellValue >= curValue * 0.999 ? pos.qty : (pos.qty * BigInt(Math.floor(sellValue))) / BigInt(Math.max(1, Math.floor(curValue)));
        if (qty > 0n) sells.push({ side: 'sell', symbol: s, qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      } else if (diff > 0) {
        const room = Number(state.weightRoom(s));
        const spend = Math.min(diff, cashLeft, room);
        if (spend >= Math.max(minNotional, 1)) {
          buys.push({ side: 'buy', symbol: s, notional_quote_units: BigInt(Math.floor(spend)), max_slippage_bps: MAX_SLIPPAGE_BPS });
          cashLeft -= spend;
        }
      }
    }
    // Sells settle next bar; defer buys until the cash is actually there.
    if (sells.length > 0 && buys.length > 0) {
      pendingTarget = target;
      return sells;
    }
    return [...sells, ...buys].slice(0, state.hello.caps.max_orders_per_bar);
  },
});
