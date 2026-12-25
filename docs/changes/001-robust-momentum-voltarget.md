# 001 — Robust momentum + volatility targeting

## Summary

Replace the desk strategy with a low-turnover, long/short multi-horizon
momentum book sized by inverse volatility, diversified by correlation, and
scaled by a volatility target.

## Changes

- `strategy/index.js`: full original implementation.
  - Trend score: clipped t-statistics of 24h/72h/168h log returns.
  - Sizing: |score|^1.25 × inverse 72h volatility, divided by a
    positive-correlation penalty versus the rest of the book.
  - Gross exposure: 0.95 target, scaled down to a 0.65 floor in volatility
    spikes; per-asset cap 34% of gross.
  - Turnover control: rebalance every 24h at most, 35% partial adjustment,
    0.03 deadband on the largest weight change.
  - Output: weights in [-1, 1], 1e-6 grid, gross ≤ 0.95, always invested.
  - Defensive input parsing for common `onBar(hour)` shapes; falls back to
    equal long weights if the input cannot be parsed.

## Rationale

The scoring pairs 256 synthetic paths against the current head and deducts
venue fees, slippage and price impact, with a doubled-cost profitability
check. That rewards (a) harvesting persistent trends rather than noise,
(b) not concentrating in one correlated factor, and (c) trading rarely.
Daily rebalancing with partial adjustment was chosen after local simulation
showed hourly rebalancing spent most of its edge on costs.

## Local validation

Home-grown simulator (8 assets, 168h warm-up + 504h scoring, 100 paths per
seed set, drift regimes + common factor + volatility clustering, 10bp per
unit turnover): mean annualized Sharpe 2.88 / 3.64 across two seed sets vs
0.91 / 1.17 for equal-weight long; average gross exposure ≈ 0.67; in market
100% of scoring hours; mean total return stayed positive at doubled (20bp)
costs. Synthetic results only — no guarantee on the campaign paths.
