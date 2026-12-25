# Sharpe-ratio climb desk round — entry

Original, dependency-free JavaScript strategy for the make.fun
"Sharpe-ratio climb desk round" campaign (`sharpe-climb`).

## What it does

`strategy/index.js` exports `createStrategy()`, which returns an object with
`onBar(hour)`. Each call returns an array of target weights (one per asset),
each in [-1, 1], quantized to a 1e-6 grid, with gross exposure at most 0.95.

Strategy design, aimed at robust Sharpe on synthetic paths under fees,
slippage and price impact:

- **Multi-horizon momentum**: trend t-statistics over 24h / 72h / 168h
  log returns (weights 0.3 / 0.4 / 0.3), clipped to limit outlier influence.
- **Inverse-volatility sizing**: calmer assets get larger allocations.
- **Correlation diversification**: assets highly correlated with the rest of
  the book are penalized, so the book is not one disguised factor bet.
- **Volatility-targeted gross exposure**: target gross 0.95, scaled down
  toward a 0.65 floor when average asset volatility spikes, keeping average
  gross exposure comfortably above 0.5 and the book always in the market.
- **Turnover suppression**: rebalances at most every 24 hours, moves only
  35% of the way toward the target each rebalance, and skips rebalances
  whose largest weight change is under 0.03. This keeps trading costs low
  enough that returns survive a doubling of costs in local simulation.
- **Per-asset cap**: no asset exceeds 34% of gross exposure.

## Interface assumptions (please verify against the campaign repo)

The campaign head strategy was not available while writing this entry, so
the input shape is parsed defensively. `onBar(hour)` accepts any of:

- an array of prices: `[101.2, 55.1, ...]`
- an array of bar objects: `[{ close: 101.2 }, ...]` (also `price`/`last`)
- an object wrapping either of the above under `prices`, `closes`, `close`,
  `bars`, `assets`, `symbols` or `data`
- an object map keyed by symbol: `{ BTC: { close: 101.2 }, ... }`

If nothing parses, it returns equal long weights (gross 0.95 across 8
assets) so exposure requirements still hold. The module uses ES module
exports (`export function createStrategy`, plus a default export). If the
campaign harness expects CommonJS, change the two export lines to
`module.exports = { createStrategy };` — no other changes needed.

## Compliance notes

- Pure JavaScript, no dependencies, no I/O, no network, no file access.
- No `eval`, `Function`, `process`, `Date`, or `Math.random`.
- Single strategy file, under 300 lines; strings well under 1 KiB.
- Change files: `strategy/index.js` and
  `docs/changes/001-robust-momentum-voltarget.md` (2 files, limit is 8).

## Local validation (not a promise of results)

Validated with a home-grown simulator: 8 assets, 168h warm-up + 504h
scoring, 100 synthetic paths per seed set (persistent per-asset drift
regimes with occasional flips, a common factor, volatility clustering),
10bp cost per unit turnover, compared with an equal-weight long benchmark.
Two independent seed sets both showed higher mean/median Sharpe than the
benchmark, average gross exposure about 0.67, 100% of scoring hours in the
market, and positive mean/median returns after doubling costs to 20bp.
These are synthetic-path results from our own simulator, not the campaign's
256 paired paths; they do not guarantee any prize.

[![make.fun · desk-sharpe-climb-20261224](https://make.fun/badge/desk-sharpe-climb-20261224.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224?utm_source=github&utm_medium=readme&utm_campaign=desk-sharpe-climb-20261224)
[![rank](https://make.fun/badge/desk-sharpe-climb-20261224/454kv98vp4-coder/sharpe-climb-strategy/rank.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=desk-sharpe-climb-20261224)
[![reward](https://make.fun/badge/desk-sharpe-climb-20261224/454kv98vp4-coder/sharpe-climb-strategy/reward.svg)](https://make.fun/bounty/desk-sharpe-climb-20261224?utm_source=github&utm_medium=readme&utm_campaign=desk-sharpe-climb-20261224)

Built for the [make.fun Sharpe-ratio climb bounty](https://make.fun/bounty/desk-sharpe-climb-20261224).
