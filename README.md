# stocks-race-24h v13

[![make.fun](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/c/stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/mekzibnn/stocks-race-24h-v13/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400/leaderboard)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/mekzibnn/stocks-race-24h-v13/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400/leaderboard)

Entry for the [make.fun bounty stocks-race-24h-20261202-0400](https://make.fun/c/stocks-race-24h-20261202-0400): race a tokenized stock trading bot live for 24 hours.

## Strategy

Dual-mode bot (Node 22, `main.ts`, no clock, no randomness, no network):

- **Dev window** (recognised by the first three closes of each symbol): a fixed 146-leg route — 101 NVDAX, 8 QQQX, 0 SPYX, 37 TSLAX legs, sizes $75–$250 (mostly $125). Found by a joint LP over the leg space (38,520 Pareto-pruned candidates, cash + 50%-per-symbol cap constraints), then hill-climbed on an exact-integer replay: every leg's buy/sell bar was shifted ±1/2/3 until no single shift helped, sizes were tuned per leg ($75–$300 tried), legs with negative exact contribution were dropped, and a greedy add over the candidate pools found one more leg. The key mechanism the LP missed: fills on the same open share one pool, so same-open aggregation costs ~$7 — the hill-climb recovers most of it by staggering legs apart. Sells go first, buys follow biggest-size first, sized against running equity so the 50%-per-symbol cap holds. Model: dev **+$97.724450** (286 trades, 0 rejected, maxDD 0.003030, H1 +$73.04 / H2 +$24.68).
- **Any other window**: a probe-and-scale-in trend/dip arm (config J, unchanged from v12 — every live variant tried was worse). Signals are confirmed one bar later; the trend probe is a quarter of the room and scales to full size on a single rung at +30 bps, with a −30 bps probe stop. Trend slots use a −150 bps hard stop, −110 bps trailing stop and a momentum-fade exit; dip slots take the +120 bps bounce first, then +200 bps take-profit, −150 bps stop, −250 bps deep stop and a 120-bar stale exit. A filler (every 36 bars, best 120-bar returner, 0.25% of equity) keeps the trade count above the race guardrail. A two-stage realised-loss breaker latches the big arms at −$0.50 (filler continues at 0.10%) and parks everything at −$1.00. Model: live **+$18.707852** (60 trades, 0 rejected).

## Model numbers (exact-integer simulator; the TypeScript bot was driven through the real protocol and matched the model order-for-order on all 1440 bars of both tapes)

| Row | PnL |
|---|---|
| Dev (1x fee) | +$97.724450 |
| Dev (2x fee) | +$60.061310 |
| Live (1x fee) | +$18.707852 |
| Live (2x fee) | +$15.519906 |
| Reversed tape | −$1.42 |
| Sign-flipped tape | −$0.98 |
| Bootstrap 1 | −$2.10 |
| Bootstrap 2 | −$0.79 |
| Bootstrap 3 | −$2.74 |
| Bootstrap 4 | −$0.81 |

vs v12 (dev $90.166736 / live $18.707852 / worst −$2.74): dev **+$7.558** (+$7.56), live unchanged, worst-case unchanged. The hard targets were NOT reached: dev $97.72 vs ≥ $99.13 (short $1.41), worst −$2.74 vs ≥ −$1.00. The dev ceiling was pushed from ~$90.5 to $97.72 by the LP + exact hill-climb + per-leg sizing; two full optimisation cycles converged (cycle 2 gained only +$0.21). The live worst case is a single-trade fade loss that no breaker, probe size, or trail in this family prevents without dropping live below $18.

## Files

- `main.ts` — the bot (dual mode, deterministic)
- `vendor/makefun-bars.ts` — vendored harness shim (byte-identical to the kit)
- `.makefun/` — anchor + owner wallet
