// Robust multi-horizon momentum with volatility targeting.
// Original implementation. No dependencies and no I/O.

const DEFAULT_ASSETS = 8;
const TARGET_GROSS = 0.95;
const MIN_GROSS = 0.65;
const MAX_GROSS = 0.95;
const MAX_ASSET_SHARE = 0.34;
const REBALANCE_EVERY = 24;
const SMOOTHING = 0.35;
const DEADBAND = 0.03;
const HISTORY_LIMIT = 240;

function finiteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function priceFromItem(item) {
  if (item === null || item === undefined) return null;
  if (typeof item === "number" || typeof item === "string") {
    return finiteNumber(item);
  }
  if (typeof item === "object") {
    const fields = ["close", "price", "last", "value", "c"];
    for (let i = 0; i < fields.length; i += 1) {
      const n = finiteNumber(item[fields[i]]);
      if (n !== null && n > 0) return n;
    }
  }
  return null;
}

function pricesFromArray(items) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const out = [];
  for (let i = 0; i < items.length; i += 1) {
    const p = priceFromItem(items[i]);
    if (p === null || p <= 0) return null;
    out.push(p);
  }
  return out;
}

function pricesFromObjectMap(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const keys = Object.keys(obj).sort();
  if (keys.length === 0) return null;
  const items = keys.map((key) => obj[key]);
  return pricesFromArray(items);
}

function parsePrices(hour) {
  const direct = pricesFromArray(hour);
  if (direct) return direct;
  if (!hour || typeof hour !== "object") return null;

  const fields = ["prices", "closes", "close", "bars", "assets", "symbols", "data"];
  for (let i = 0; i < fields.length; i += 1) {
    const value = hour[fields[i]];
    const fromArray = pricesFromArray(value);
    if (fromArray) return fromArray;
    const fromMap = pricesFromObjectMap(value);
    if (fromMap) return fromMap;
  }
  return pricesFromObjectMap(hour);
}

function equalWeights(count) {
  const each = TARGET_GROSS / count;
  return Array.from({ length: count }, () => each);
}

function mean(values) {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

function stdev(values) {
  if (values.length < 2) return 0;
  const m = mean(values);
  let sum = 0;
  for (const value of values) sum += (value - m) * (value - m);
  return Math.sqrt(sum / (values.length - 1));
}

function clip(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

function logReturns(history) {
  const out = [];
  for (let i = 1; i < history.length; i += 1) {
    out.push(Math.log(history[i] / history[i - 1]));
  }
  return out;
}

function tail(values, count) {
  return values.slice(Math.max(0, values.length - count));
}

function trendScore(returns) {
  const horizons = [
    { bars: 24, weight: 0.3 },
    { bars: 72, weight: 0.4 },
    { bars: 168, weight: 0.3 },
  ];
  let score = 0;
  let usedWeight = 0;
  for (const horizon of horizons) {
    const sample = tail(returns, horizon.bars);
    if (sample.length < 12) continue;
    const vol = Math.max(stdev(sample), 0.0005);
    const tStat = (mean(sample) / vol) * Math.sqrt(sample.length);
    score += horizon.weight * clip(tStat, -3, 3);
    usedWeight += horizon.weight;
  }
  return usedWeight === 0 ? 0 : score / usedWeight;
}

function correlation(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 20) return 0;
  const x = tail(a, n);
  const y = tail(b, n);
  const mx = mean(x);
  const my = mean(y);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i += 1) {
    cov += (x[i] - mx) * (y[i] - my);
    vx += (x[i] - mx) * (x[i] - mx);
    vy += (y[i] - my) * (y[i] - my);
  }
  if (vx <= 0 || vy <= 0) return 0;
  return clip(cov / Math.sqrt(vx * vy), -1, 1);
}

function diversificationPenalties(allReturns) {
  const count = allReturns.length;
  const penalties = [];
  for (let i = 0; i < count; i += 1) {
    let positive = 0;
    let pairs = 0;
    for (let j = 0; j < count; j += 1) {
      if (i === j) continue;
      positive += Math.max(0, correlation(tail(allReturns[i], 72), tail(allReturns[j], 72)));
      pairs += 1;
    }
    penalties.push(1 + 0.6 * (pairs === 0 ? 0 : positive / pairs));
  }
  return penalties;
}

function rawSignals(histories) {
  const allReturns = histories.map(logReturns);
  const penalties = diversificationPenalties(allReturns);
  return histories.map((history, i) => {
    const returns = allReturns[i];
    const recentVol = Math.max(stdev(tail(returns, 72)), 0.0005);
    const score = trendScore(returns);
    const strength = Math.pow(Math.abs(score), 1.25);
    const inverseVol = clip(0.01 / recentVol, 0.35, 2.2);
    return {
      sign: score >= 0 ? 1 : -1,
      magnitude: (strength * inverseVol) / penalties[i],
      vol: recentVol,
    };
  });
}

function capShares(magnitudes) {
  const capped = magnitudes.slice();
  for (let pass = 0; pass < 4; pass += 1) {
    const total = capped.reduce((sum, value) => sum + value, 0);
    if (total <= 0) break;
    let changed = false;
    for (let i = 0; i < capped.length; i += 1) {
      const cap = MAX_ASSET_SHARE * total;
      if (capped[i] > cap) {
        capped[i] = cap;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return capped;
}

function grossForVol(signals) {
  const avgVol = mean(signals.map((signal) => signal.vol));
  if (avgVol <= 0.012) return TARGET_GROSS;
  const scaled = TARGET_GROSS * (0.012 / avgVol);
  return clip(scaled, MIN_GROSS, MAX_GROSS);
}

function targetWeights(histories) {
  const signals = rawSignals(histories);
  const magnitudes = capShares(signals.map((signal) => signal.magnitude));
  const total = magnitudes.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return equalWeights(histories.length);
  const gross = grossForVol(signals);
  return magnitudes.map((magnitude, i) => (signals[i].sign * gross * magnitude) / total);
}

function quantize(weights) {
  return weights.map((weight) => {
    const clipped = clip(weight, -1, 1);
    return Math.round(clipped * 1000000) / 1000000;
  });
}

function normalizeGross(weights) {
  const gross = weights.reduce((sum, weight) => sum + Math.abs(weight), 0);
  if (gross <= MAX_GROSS || gross === 0) return weights;
  const scale = MAX_GROSS / gross;
  return weights.map((weight) => weight * scale);
}

function blendWeights(previous, target) {
  let maxDiff = 0;
  for (let i = 0; i < target.length; i += 1) {
    maxDiff = Math.max(maxDiff, Math.abs(target[i] - previous[i]));
  }
  if (maxDiff < DEADBAND) return previous.slice();
  return target.map((weight, i) => previous[i] + SMOOTHING * (weight - previous[i]));
}

export function createStrategy() {
  let histories = [];
  let previous = null;
  let barCount = 0;

  function reset(count) {
    histories = Array.from({ length: count }, () => []);
    previous = equalWeights(count);
    barCount = 0;
  }

  function onBar(hour) {
    const prices = parsePrices(hour);
    if (!prices) {
      if (!previous) reset(DEFAULT_ASSETS);
      return quantize(previous);
    }
    if (!previous || previous.length !== prices.length) reset(prices.length);

    for (let i = 0; i < prices.length; i += 1) {
      histories[i].push(prices[i]);
      if (histories[i].length > HISTORY_LIMIT) histories[i].shift();
    }
    barCount += 1;

    const enoughHistory = histories[0].length >= 36;
    const rebalanceDue = barCount % REBALANCE_EVERY === 0;
    if (enoughHistory && rebalanceDue) {
      previous = normalizeGross(blendWeights(previous, targetWeights(histories)));
    }
    return quantize(normalizeGross(previous));
  }

  return { onBar };
}

export default createStrategy;
