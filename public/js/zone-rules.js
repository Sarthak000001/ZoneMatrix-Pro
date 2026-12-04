/**
 * ZoneMatrix Pro - Zone Rulebook Detector & Scorer Engine
 * Shared pure-function module for both Browser (window.ZoneRules) and Node.js (globalThis.ZoneRules).
 * Zero external dependencies. All thresholds are configurable via DEFAULT_CONFIG.
 */

(function (root) {
  'use strict';

  const DEFAULT_CONFIG = {
    // A. Candle Classification
    baseBodyRatioMax: 0.50,
    excitingBodyRatioMin: 0.55,
    strongExcitingBodyRatioMin: 0.72,
    strongExcitingAtrMult: 1.25,
    recentBodyLookback: 10,

    // H. Gaps (Indian Market)
    significantGapRatio: 0.002, // 0.2%
    significantGapAtrMult: 0.25,

    // B & C. Zone Elements & Marking
    maxBaseCandles: 5,
    maxHtfBaseCandles: 6,
    allowBaselessOnTimeframes: ['1M', '1w', '1d'],
    minLegOutBodyMult: 0.9,
    garbageOverlapRatioMin: 0.65,
    garbageMinCluster: 4,
    levelOverLevelMaxGapPct: 0.03,

    // D & F. Strength & Scoring
    defaultRR: 3.0,
    dailyRsiPeriod: 14,
    dailyRsiDemandMax: 40,
    dailyRsiSupplyMin: 60,

    // I. Curve Location Cutoffs (0..100%)
    curveVeryLowMax: 16.67,
    curveLowMax: 33.33,
    curveHighMin: 66.66,
    curveVeryHighMin: 83.33,

    // K. Risk Management
    riskTiers: {
      beginner: 0.01,
      intermediate: 0.015,
      pro: 0.02
    }
  };

  function mergeConfig(config) {
    if (!config) return DEFAULT_CONFIG;
    return {
      ...DEFAULT_CONFIG,
      ...config,
      riskTiers: { ...DEFAULT_CONFIG.riskTiers, ...(config.riskTiers || {}) }
    };
  }

  function calcMeanBody(candles) {
    if (!candles || !candles.length) return 0;
    let sum = 0;
    for (let i = 0; i < candles.length; i++) {
      sum += Math.abs(candles[i].close - candles[i].open);
    }
    return sum / candles.length;
  }

  /**
   * A. Classify a candle as Exciting (Normal/Strong, green/red) or Base,
   * including "gap + base candle = exciting candle (legout)".
   */
  function classifyCandle(candle, prevCandle = null, recentCandles = [], config = {}) {
    const cfg = mergeConfig(config);
    if (!candle) return null;

    const open = Number(candle.open);
    const high = Number(candle.high);
    const low = Number(candle.low);
    const close = Number(candle.close);
    const range = Math.max(high - low, 1e-6);
    const body = Math.abs(close - open);
    const bodyRatio = body / range;
    const rawColor = close > open ? 'green' : close < open ? 'red' : 'neutral';

    let gapAmt = 0;
    let gapPct = 0;
    let isOutsideGap = false;
    let isInsideGap = false;
    let hasGap = false;
    let gapDirection = 'none';
    let gapType = 'none';

    if (prevCandle) {
      const pClose = Number(prevCandle.close);
      const pHigh = Number(prevCandle.high);
      const pLow = Number(prevCandle.low);
      gapAmt = open - pClose;
      gapPct = pClose > 0 ? Math.abs(gapAmt) / pClose : 0;

      if (open > pHigh || open < pLow) {
        isOutsideGap = true;
        hasGap = true;
        gapType = 'outside';
      } else if (open >= pLow && open <= pHigh && gapPct >= cfg.significantGapRatio) {
        isInsideGap = true;
        hasGap = true;
        gapType = 'inside';
      } else if (Math.abs(gapAmt) > 0) {
        gapType = 'fake';
      }
      if (hasGap) {
        gapDirection = gapAmt > 0 ? 'up' : gapAmt < 0 ? 'down' : 'none';
      }
    }

    const lookback = recentCandles.slice(-cfg.recentBodyLookback);
    const avgBody = calcMeanBody(lookback);

    let kind = 'neutral';
    let grade = 'Normal';
    let color = rawColor;
    let isGapBaseExciting = false;

    if (bodyRatio <= cfg.baseBodyRatioMax) {
      if (hasGap && gapDirection !== 'none') {
        kind = 'exciting';
        isGapBaseExciting = true;
        color = gapDirection === 'up' ? 'green' : 'red';
        grade = 'Normal';
      } else {
        kind = 'base';
        grade = 'Base';
      }
    } else if (bodyRatio >= cfg.excitingBodyRatioMin) {
      kind = 'exciting';
      const isStrong =
        bodyRatio >= cfg.strongExcitingBodyRatioMin ||
        (avgBody > 0 && body >= avgBody * cfg.strongExcitingAtrMult);
      grade = isStrong ? 'Strong' : 'Normal';
    } else {
      // Between baseBodyRatioMax (0.50) and excitingBodyRatioMin (0.55)
      kind = 'neutral';
      grade = 'Normal';
    }

    return {
      kind,
      color,
      rawColor,
      grade,
      body,
      range,
      bodyRatio,
      hasGap,
      gapType,
      gapDirection,
      gapPct,
      isGapBaseExciting
    };
  }

  /**
   * B. Detect DBR, RBR, RBD, DBD pattern from legin, base candles, and legout candle(s).
   */
  function detectPattern(legIn, baseCandles = [], legOutCandles = [], prevToLegIn = null, config = {}) {
    const cfg = mergeConfig(config);
    if (!legIn || !legOutCandles || !legOutCandles.length) {
      return { valid: false, type: null, pattern: null, category: null, hasGapOut: false, legOutCount: 0 };
    }

    const inCls = legIn.kind ? legIn : classifyCandle(legIn, prevToLegIn, [], cfg);
    if (inCls.kind !== 'exciting' || inCls.color === 'neutral') {
      return { valid: false, type: null, pattern: null, category: null, hasGapOut: false, legOutCount: 0 };
    }

    const firstOut = legOutCandles[0];
    const prevToOut = baseCandles.length ? baseCandles[baseCandles.length - 1] : legIn;
    const outCls = firstOut.kind ? firstOut : classifyCandle(firstOut, prevToOut, [legIn], cfg);
    if (outCls.kind !== 'exciting' || outCls.color === 'neutral') {
      return { valid: false, type: null, pattern: null, category: null, hasGapOut: false, legOutCount: 0 };
    }

    let type = null;
    let pattern = null;
    let category = null;

    if (inCls.color === 'red' && outCls.color === 'green') {
      type = 'demand';
      pattern = 'DBR';
      category = 'reversal';
    } else if (inCls.color === 'green' && outCls.color === 'green') {
      type = 'demand';
      pattern = 'RBR';
      category = 'continuation';
    } else if (inCls.color === 'green' && outCls.color === 'red') {
      type = 'supply';
      pattern = 'RBD';
      category = 'reversal';
    } else if (inCls.color === 'red' && outCls.color === 'red') {
      type = 'supply';
      pattern = 'DBD';
      category = 'continuation';
    }

    if (!pattern) {
      return { valid: false, type: null, pattern: null, category: null, hasGapOut: false, legOutCount: 0 };
    }

    // Count consecutive exciting legout candles in the same direction
    let legOutCount = 0;
    for (let i = 0; i < legOutCandles.length; i++) {
      const c = legOutCandles[i];
      const prev = i === 0 ? prevToOut : legOutCandles[i - 1];
      const cls = c.kind ? c : classifyCandle(c, prev, [legIn], cfg);
      if (cls.kind === 'exciting' && cls.color === outCls.color) {
        legOutCount += 1;
      } else {
        break;
      }
    }

    // Rule B: Good zone — demand legout opens with gap up from base; supply opens with gap down from base
    let hasGapOut = false;
    if (baseCandles.length > 0) {
      const baseHigh = Math.max(...baseCandles.map(c => c.high));
      const baseLow = Math.min(...baseCandles.map(c => c.low));
      if (type === 'demand' && firstOut.open > baseHigh) {
        hasGapOut = true;
      } else if (type === 'supply' && firstOut.open < baseLow) {
        hasGapOut = true;
      } else if (outCls.hasGap && ((type === 'demand' && outCls.gapDirection === 'up') || (type === 'supply' && outCls.gapDirection === 'down'))) {
        hasGapOut = true;
      }
    } else if (outCls.hasGap) {
      hasGapOut = (type === 'demand' && outCls.gapDirection === 'up') || (type === 'supply' && outCls.gapDirection === 'down');
    }

    return {
      valid: true,
      type,
      pattern,
      category,
      hasGapOut,
      legOutCount,
      legInGrade: inCls.grade,
      legOutGrade: outCls.grade
    };
  }

  /**
   * C. Mark Proximal, Distal, Entry, Stop Loss, and Target for a Zone.
   */
  function markZone(params, config = {}) {
    const cfg = mergeConfig(config);
    const {
      type,
      pattern,
      legIn,
      base = [],
      legOut = [],
      timeframe = '1d',
      exceptional = null,
      rr = cfg.defaultRR
    } = params || {};

    if (!type || !legIn || !legOut || !legOut.length) {
      return { valid: false };
    }

    const baseCount = base.length;
    if (baseCount === 0 && !cfg.allowBaselessOnTimeframes.includes(timeframe)) {
      return { valid: false, reason: 'Baseless zone only allowed on Monthly, Weekly, Daily' };
    }

    let proximal;
    let distal;

    if (baseCount > 0) {
      if (type === 'demand') {
        proximal = Math.max(...base.map(c => Math.max(c.open, c.close)));
        distal = Math.min(...base.map(c => c.low));
      } else {
        proximal = Math.min(...base.map(c => Math.min(c.open, c.close)));
        distal = Math.max(...base.map(c => c.high));
      }
    } else {
      // Zone without base candle (Monthly, Weekly, Daily only)
      const lo0 = legOut[0];
      if (type === 'demand') {
        const inLowBody = Math.min(legIn.open, legIn.close);
        const outLowBody = Math.min(lo0.open, lo0.close);
        proximal = Math.max(inLowBody, outLowBody);
        distal = Math.min(legIn.low, ...legOut.map(c => c.low));
      } else {
        const inHighBody = Math.max(legIn.open, legIn.close);
        const outHighBody = Math.max(lo0.open, lo0.close);
        proximal = Math.min(inHighBody, outHighBody);
        distal = Math.max(legIn.high, ...legOut.map(c => c.high));
      }
    }

    // Stop loss: proximal is fixed; distal for stop loss uses extreme across legin, base, legout
    // for exceptional variants (DBR/RBD reversals or explicit exceptional=true)
    const isReversal = pattern === 'DBR' || pattern === 'RBD';
    const useExceptional = exceptional === true || (exceptional !== false && isReversal);
    let stopLoss = distal;
    if (useExceptional) {
      if (type === 'demand') {
        stopLoss = Math.min(legIn.low, distal, ...legOut.map(c => c.low));
      } else {
        stopLoss = Math.max(legIn.high, distal, ...legOut.map(c => c.high));
      }
    }

    const entry = proximal;
    const risk = Math.abs(entry - stopLoss);
    const target = type === 'demand' ? entry + risk * rr : entry - risk * rr;

    return {
      valid: true,
      type,
      pattern,
      proximal: +proximal.toFixed(2),
      distal: +distal.toFixed(2),
      entry: +entry.toFixed(2),
      stopLoss: +stopLoss.toFixed(2),
      target: +target.toFixed(2),
      rr,
      baseCount,
      exceptionalStop: stopLoss !== distal
    };
  }

  /**
   * D. Zone Strength by legout quality.
   */
  function zoneStrength(legOutCount = 1, hasGapOut = false, legOutGrade = 'Normal') {
    if (hasGapOut && legOutCount >= 2) return 'Very Strong';
    if (legOutCount >= 2 || hasGapOut || legOutGrade === 'Strong') return 'Strong';
    return 'Normal';
  }

  /**
   * F. 14-point Trade Score (execution timeframe only).
   */
  function scoreZone(ctx = {}, config = {}) {
    const cfg = mergeConfig(config);
    const {
      testCount = 0,
      legOutCount = 1,
      hasGapOut = false,
      baseCount = 1,
      sectorAligned = false,
      ema20Supports = false,
      maCrossoverOrTravelling = false,
      noviceGapIntoZone = false,
      proGapOutOfZone = false,
      confirmingCandlestick = false,
      isDaily = false,
      rsiAligned = false
    } = ctx;

    const freshness = testCount === 0 ? 3 : testCount === 1 ? 1.5 : 0;
    const strength = legOutCount >= 2 ? 2 : (legOutCount >= 1 && hasGapOut) ? 2 : 1;
    const timeAtBase = (baseCount >= 1 && baseCount <= 3) ? 2 : (baseCount >= 4 && baseCount <= 5) ? 1 : 0;
    const sector = sectorAligned ? 2 : 0;
    const ema20 = ema20Supports ? 1 : 0;
    const crossover = maCrossoverOrTravelling ? 1 : 0;
    const gaps = (noviceGapIntoZone || proGapOutOfZone) ? 1 : 0;
    const candlesticks = confirmingCandlestick ? 1 : 0;
    const rsiStochastic = (isDaily && rsiAligned) ? 1 : 0;

    const total = freshness + strength + timeAtBase + sector + ema20 + crossover + gaps + candlesticks + rsiStochastic;

    return {
      total: +total.toFixed(1),
      max: 14,
      breakdown: {
        freshness,
        strength,
        timeAtBase,
        sector,
        ema20,
        crossover,
        gaps,
        candlesticks,
        rsiStochastic
      }
    };
  }

  /**
   * G. Determine Entry Type (1, 2, 3, Confirmation, or Level-over-Level).
   */
  function entryType(zone = {}, recentCandles = [], config = {}) {
    const tradeScore = typeof zone.tradeScore === 'object' ? zone.tradeScore.total : (zone.tradeScore || 0);
    const baseCount = zone.baseCount != null ? zone.baseCount : 0;
    const type = zone.type;
    const proximal = zone.proximal;
    const distal = zone.distal;

    if (zone.isLevelOverLevel) {
      return 'Level Over Level';
    }
    if (zone.isHtfConfirmation) {
      return 'Confirmation Entry';
    }
    if (tradeScore >= 7) {
      return 'Entry Type 1';
    }
    if (tradeScore >= 5 && tradeScore < 7 && baseCount >= 4 && baseCount <= 5) {
      if (recentCandles && recentCandles.length >= 2 && proximal != null && distal != null) {
        const c1 = recentCandles[recentCandles.length - 2];
        const c2 = recentCandles[recentCandles.length - 1];
        const zLow = Math.min(proximal, distal);
        const zHigh = Math.max(proximal, distal);
        const c1ClosedInZone = c1.close >= zLow && c1.close <= zHigh;

        if (c1ClosedInZone) {
          const c2OpenedInZone = c2.open >= zLow && c2.open <= zHigh;
          const c2LeftInDirection = type === 'demand' ? c2.close > zHigh : c2.close < zLow;
          if (c2LeftInDirection) return 'Entry Type 3';
          if (c2OpenedInZone) return 'Entry Type 2';
        }
      }
      return 'Entry Type 2/3';
    }
    return 'Watch / Confirmation';
  }

  /**
   * I. Location on the 3-part Curve between nearest fresh Demand and Supply.
   */
  function locationOnCurve(cmp, nearestDemandProximal, nearestSupplyProximal, trend = 'sideways', config = {}) {
    const cfg = mergeConfig(config);
    if (
      cmp == null ||
      nearestDemandProximal == null ||
      nearestSupplyProximal == null ||
      nearestSupplyProximal <= nearestDemandProximal
    ) {
      const action = trend === 'uptrend' ? 'Buy (Follow Trend)' : trend === 'downtrend' ? 'Sell (Follow Trend)' : 'Ignore (Sideways)';
      return {
        zone: 'Equilibrium',
        percent: 50,
        action,
        demandProximal: nearestDemandProximal ?? null,
        supplyProximal: nearestSupplyProximal ?? null
      };
    }

    const rawPct = ((cmp - nearestDemandProximal) / (nearestSupplyProximal - nearestDemandProximal)) * 100;
    const pct = Math.max(0, Math.min(100, rawPct));

    let zone = 'Equilibrium';
    let action = trend === 'uptrend' ? 'Buy (Trend)' : trend === 'downtrend' ? 'Sell (Trend)' : 'Ignore';

    if (pct <= cfg.curveVeryLowMax) {
      zone = 'Very Low';
      action = 'Definitely Buy';
    } else if (pct <= cfg.curveLowMax) {
      zone = 'Low';
      action = 'Buy';
    } else if (pct >= cfg.curveVeryHighMin) {
      zone = 'Very High';
      action = 'Definitely Sell';
    } else if (pct >= cfg.curveHighMin) {
      zone = 'High';
      action = 'Sell';
    }

    return {
      zone,
      percent: +pct.toFixed(2),
      action,
      demandProximal: +nearestDemandProximal.toFixed(2),
      supplyProximal: +nearestSupplyProximal.toFixed(2)
    };
  }

  /**
   * I. Multi-Timeframe (MTF) Configuration (top-down always).
   */
  function mtfConfig(purpose = 'MIT') {
    const p = String(purpose || 'MIT').toUpperCase();
    const map = {
      HIT: {
        purpose: 'HIT',
        label: 'Hourly Income (Intraday)',
        htf: '75m',
        htfOptions: ['60m', '75m'],
        itf: '15m',
        ltf: '5m',
        ltfOptions: ['5m', '3m']
      },
      DIT: {
        purpose: 'DIT',
        label: 'Daily Income',
        htf: '1d',
        htfOptions: ['1d'],
        itf: '75m',
        itfOptions: ['60m', '75m'],
        ltf: '15m',
        ltfOptions: ['15m']
      },
      WIT: {
        purpose: 'WIT',
        label: 'Weekly Income (Positional)',
        htf: '1w',
        htfOptions: ['1w'],
        itf: '1d',
        itfOptions: ['1d'],
        ltf: '75m',
        ltfOptions: ['60m', '75m', '125m', '240m']
      },
      MIT: {
        purpose: 'MIT',
        label: 'Monthly Income (Positional)',
        htf: '1M',
        htfOptions: ['1M'],
        itf: '1w',
        itfOptions: ['1w'],
        ltf: '1d',
        ltfOptions: ['1d']
      }
    };
    return map[p] || map.MIT;
  }

  /**
   * K. Position Sizing.
   */
  function positionSize(params = {}, config = {}) {
    const cfg = mergeConfig(config);
    const {
      capital = 100000,
      riskTier = 'beginner',
      riskPercent = null,
      entry = 0,
      stopLoss = 0
    } = params;

    const pct = riskPercent != null ? Number(riskPercent) : (cfg.riskTiers[riskTier] || cfg.riskTiers.beginner);
    const riskAmount = capital * pct;
    const riskPerShare = Math.abs(entry - stopLoss);
    const quantity = riskPerShare > 0 ? Math.floor(riskAmount / riskPerShare) : 0;

    return {
      quantity,
      riskAmount: +riskAmount.toFixed(2),
      riskPercent: pct,
      riskPerShare: +riskPerShare.toFixed(2)
    };
  }

  /* ------------------------------------------------------------------ */
  /* Technical Helpers for Full Chart Detection                         */
  /* ------------------------------------------------------------------ */

  function calcEMA(values, period) {
    const out = new Array(values.length).fill(null);
    if (values.length < 1) return out;
    const k = 2 / (period + 1);
    let ema = values[0];
    out[0] = ema;
    for (let i = 1; i < values.length; i++) {
      ema = values[i] * k + ema * (1 - k);
      out[i] = ema;
    }
    return out;
  }

  function calcSMA(values, period) {
    const out = new Array(values.length).fill(null);
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= period) sum -= values[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  function calcRSI(closes, period = 14) {
    const out = new Array(closes.length).fill(null);
    if (closes.length <= period) return out;
    let gains = 0;
    let losses = 0;
    for (let i = 1; i <= period; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gains += diff;
      else losses -= diff;
    }
    let avgGain = gains / period;
    let avgLoss = losses / period;
    out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    for (let i = period + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
      avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
      out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
    return out;
  }

  function hasConfirmingCandlestick(candles, type) {
    if (!candles || candles.length < 2) return false;
    const c1 = candles[candles.length - 2];
    const c2 = candles[candles.length - 1];
    const b1Min = Math.min(c1.open, c1.close), b1Max = Math.max(c1.open, c1.close);
    const b2Min = Math.min(c2.open, c2.close), b2Max = Math.max(c2.open, c2.close);
    const c1Green = c1.close >= c1.open;
    const c2Green = c2.close >= c2.open;
    const range2 = Math.max(c2.high - c2.low, 1e-6);
    const body2 = Math.abs(c2.close - c2.open);
    const lowerWick2 = Math.min(c2.open, c2.close) - c2.low;
    const upperWick2 = c2.high - Math.max(c2.open, c2.close);

    if (type === 'demand') {
      // Bullish Engulfing
      if (!c1Green && c2Green && b2Min <= b1Min && b2Max >= b1Max && c2.low <= c1.low && c2.high >= c1.high) return true;
      // Bullish Harami
      if (!c1Green && c2Green && b2Min >= b1Min && b2Max <= b1Max) return true;
      // Hammer
      if (lowerWick2 >= body2 * 2 && upperWick2 <= range2 * 0.2) return true;
      // Morning Star (3 candles)
      if (candles.length >= 3) {
        const c0 = candles[candles.length - 3];
        if (c0.close < c0.open && Math.abs(c1.close - c1.open) < Math.abs(c0.close - c0.open) * 0.5 && c2Green && c2.close > (c0.open + c0.close) / 2) {
          return true;
        }
      }
    } else {
      // Bearish Engulfing
      if (c1Green && !c2Green && b2Min <= b1Min && b2Max >= b1Max && c2.low <= c1.low && c2.high >= c1.high) return true;
      // Bearish Harami
      if (c1Green && !c2Green && b2Min >= b1Min && b2Max <= b1Max) return true;
      // Inverted Hammer / Shooting Star
      if (upperWick2 >= body2 * 2 && lowerWick2 <= range2 * 0.2) return true;
      // Evening Star
      if (candles.length >= 3) {
        const c0 = candles[candles.length - 3];
        if (c0.close > c0.open && Math.abs(c1.close - c1.open) < Math.abs(c0.close - c0.open) * 0.5 && !c2Green && c2.close < (c0.open + c0.close) / 2) {
          return true;
        }
      }
    }
    return false;
  }

  function isGarbageCluster(baseGroup, cfg) {
    if (!baseGroup || baseGroup.length < cfg.garbageMinCluster) return false;
    let overlapSum = 0;
    for (let i = 1; i < baseGroup.length; i++) {
      const a = baseGroup[i - 1];
      const b = baseGroup[i];
      const oHigh = Math.min(a.high, b.high);
      const oLow = Math.max(a.low, b.low);
      const union = Math.max(a.high, b.high) - Math.min(a.low, b.low);
      if (union > 0 && oHigh > oLow) {
        overlapSum += (oHigh - oLow) / union;
      }
    }
    const avgOverlap = overlapSum / (baseGroup.length - 1);
    return avgOverlap >= cfg.garbageOverlapRatioMin;
  }

  /**
   * J. Trend Zone-Break Logic (intermediate timeframe).
   * In downtrend: 1st supply breaks => sideways; 2nd supply breaks => uptrend.
   * In uptrend: 1st demand breaks => sideways; 2nd demand breaks => downtrend.
   */
  function trendZoneBreak(currentTrend = 'sideways', brokenOpposingCount = 0) {
    if (currentTrend === 'downtrend') {
      if (brokenOpposingCount >= 2) return 'uptrend';
      if (brokenOpposingCount === 1) return 'sideways';
      return 'downtrend';
    }
    if (currentTrend === 'uptrend') {
      if (brokenOpposingCount >= 2) return 'downtrend';
      if (brokenOpposingCount === 1) return 'sideways';
      return 'uptrend';
    }
    return currentTrend;
  }

  /**
   * Full Rulebook Zone Detector for an array of OHLC candles.
   */
  function detectZonesRulebook(candles, timeframe = '1d', options = {}, config = {}) {
    const cfg = mergeConfig(config);
    if (!candles || candles.length < 4) return [];

    const closes = candles.map(c => Number(c.close));
    const ema20 = calcEMA(closes, 20);
    const ema50 = calcEMA(closes, 50);
    const sma50 = calcSMA(closes, 50);
    const rsi14 = calcRSI(closes, cfg.dailyRsiPeriod);

    // Pre-classify all candles with recent average body size
    const classified = candles.map((c, i) => {
      const prev = i > 0 ? candles[i - 1] : null;
      const recent = candles.slice(Math.max(0, i - cfg.recentBodyLookback), i);
      const avgBody = calcMeanBody(recent);
      return {
        ...c,
        index: i,
        avgBody,
        ...classifyCandle(c, prev, recent, cfg)
      };
    });

    const isDaily = timeframe === '1d';
    const isHtf = cfg.allowBaselessOnTimeframes.includes(timeframe);
    const maxBase = isHtf ? cfg.maxHtfBaseCandles : cfg.maxBaseCandles;
    const cmp = closes[closes.length - 1];
    const rawZones = [];

    for (let bStart = 1; bStart < classified.length - 1; bStart++) {
      const legIn = classified[bStart - 1];
      if (legIn.kind !== 'exciting') continue;

      const minBase = isHtf ? 0 : 1;
      for (let baseLen = minBase; baseLen <= maxBase; baseLen++) {
        const bEnd = bStart + baseLen - 1;
        if (bEnd >= classified.length - 1) break;

        const baseGroup = classified.slice(bStart, bEnd + 1);
        if (baseGroup.some(c => c.kind === 'exciting')) break;

        const outIdx = bEnd + 1;
        const outSlice = classified.slice(outIdx, Math.min(classified.length, outIdx + 3));
        const firstOut = outSlice[0];
        if (!firstOut) continue;

        // Require explosive exciting legout (not a tiny micro-candle)
        if (firstOut.avgBody > 0 && firstOut.body < firstOut.avgBody * cfg.minLegOutBodyMult && !firstOut.hasGap) {
          continue;
        }

        const pat = detectPattern(legIn, baseGroup, outSlice, bStart >= 2 ? classified[bStart - 2] : null, cfg);
        if (!pat.valid) continue;

        // Baseless zones (1M/1w/1d only) require explosive Strong legin/legout or gap-out
        if (baseGroup.length === 0) {
          if (pat.category !== 'reversal' && !pat.hasGapOut) continue;
          if (legIn.grade !== 'Strong' && pat.legOutGrade !== 'Strong' && !pat.hasGapOut) continue;
        }

        // Rule E: Skip garbage overlapping clusters without strong/gapped legout
        if (isGarbageCluster(baseGroup, cfg) && pat.legOutGrade !== 'Strong' && !pat.hasGapOut) {
          continue;
        }

        const marked = markZone({
          type: pat.type,
          pattern: pat.pattern,
          legIn,
          base: baseGroup,
          legOut: outSlice.slice(0, pat.legOutCount),
          timeframe
        }, cfg);
        if (!marked.valid) continue;

        // Rule C: Demand must be at/below CMP (scan left & DOWN); Supply at/above CMP (scan left & UP)
        if (!options.includeAllSides) {
          if (marked.type === 'demand' && marked.distal > cmp) continue;
          if (marked.type === 'supply' && marked.distal < cmp) continue;
        }

        // Freshness: test count after legOut
        const zLow = Math.min(marked.proximal, marked.distal);
        const zHigh = Math.max(marked.proximal, marked.distal);
        let testCount = 0;
        let broken = false;
        const legOutEndIdx = outIdx + pat.legOutCount - 1;

        for (let k = legOutEndIdx + 1; k < classified.length; k++) {
          const fc = classified[k];
          if (marked.type === 'demand') {
            if (fc.close < marked.stopLoss) {
              broken = true;
              break;
            }
            if (fc.low <= zHigh && fc.low >= marked.stopLoss) {
              testCount += 1;
            }
          } else {
            if (fc.close > marked.stopLoss) {
              broken = true;
              break;
            }
            if (fc.high >= zLow && fc.high <= marked.stopLoss) {
              testCount += 1;
            }
          }
        }

        if (broken && !options.includeBroken) continue;

        const strength = zoneStrength(pat.legOutCount, pat.hasGapOut, pat.legOutGrade);
        const ema20Val = ema20[bStart];
        const ema50Val = ema50[bStart];
        const sma50Val = sma50[bStart];
        const ema20Supports = ema20Val != null && (
          marked.type === 'demand'
            ? ema20Val >= marked.distal * 0.99 && ema20Val <= marked.proximal * 1.02
            : ema20Val >= marked.proximal * 0.98 && ema20Val <= marked.distal * 1.01
        );
        const maTravelling = (ema20Val != null && ema20Val >= zLow && ema20Val <= zHigh) ||
          (ema50Val != null && ema50Val >= zLow && ema50Val <= zHigh);
        const goldenCross = ema20Val != null && sma50Val != null && (
          marked.type === 'demand' ? ema20Val > sma50Val : ema20Val < sma50Val
        );

        const lastRsi = rsi14[rsi14.length - 1];
        const rsiAligned = lastRsi != null && (
          marked.type === 'demand' ? lastRsi <= cfg.dailyRsiDemandMax : lastRsi >= cfg.dailyRsiSupplyMin
        );

        const confirmingCandles = classified.slice(-3);
        const candPattern = hasConfirmingCandlestick(confirmingCandles, marked.type);

        const tradeScore = scoreZone({
          testCount,
          legOutCount: pat.legOutCount,
          hasGapOut: pat.hasGapOut,
          baseCount: baseGroup.length,
          sectorAligned: !!options.sectorAligned,
          ema20Supports,
          maCrossoverOrTravelling: maTravelling || goldenCross,
          noviceGapIntoZone: legIn.hasGap && ((marked.type === 'demand' && legIn.gapDirection === 'down') || (marked.type === 'supply' && legIn.gapDirection === 'up')),
          proGapOutOfZone: pat.hasGapOut,
          confirmingCandlestick: candPattern,
          isDaily,
          rsiAligned
        }, cfg);

        const entType = entryType({
          type: marked.type,
          proximal: marked.proximal,
          distal: marked.distal,
          baseCount: baseGroup.length,
          tradeScore
        }, classified.slice(-2), cfg);

        const freshnessState = broken ? 'broken_by_close' : testCount === 0 ? 'fresh' : testCount === 1 ? 'tested_by_wick' : 'tested_twice';
        // Map 14-pt tradeScore so Entry Type 1 (>=7/14) maps into 80-100 for chart Prime 80+ compatibility
        const normScore = tradeScore.total >= 7
          ? +Math.min(100, 80 + ((tradeScore.total - 7) / 7) * 20).toFixed(1)
          : +((tradeScore.total / 7) * 79).toFixed(1);

        rawZones.push({
          id: `rb_${timeframe}_${marked.type}_${outIdx}_${baseGroup.length}`,
          type: marked.type,
          pattern: marked.pattern,
          category: pat.category,
          proximal: marked.proximal,
          distal: marked.distal,
          top: Math.max(marked.proximal, marked.distal),
          bottom: Math.min(marked.proximal, marked.distal),
          entry: marked.entry,
          stopLoss: marked.stopLoss,
          stop: marked.stopLoss,
          target: marked.target,
          rr: marked.rr,
          strength,
          tradeScore,
          score: normScore,
          decisionScore: normScore,
          quality: tradeScore.total >= 9 ? 'perfect' : tradeScore.total >= 7 ? 'good' : 'weak',
          entryType: entType,
          baseCount: baseGroup.length,
          legOutCount: pat.legOutCount,
          hasGapOut: pat.hasGapOut,
          freshnessState,
          testCount,
          startTime: classified[bStart].time,
          legOutTime: classified[outIdx].time,
          detectorVersion: 'rulebook',
          mtfConfig: mtfConfig(options.purpose || 'MIT')
        });
      }
    }

    // Deduplicate overlapping zones on the same candle/side, keeping highest tradeScore
    const deduped = [];
    for (const z of rawZones) {
      const existingIdx = deduped.findIndex(
        x => x.type === z.type && Math.abs(x.proximal - z.proximal) / (z.proximal || 1) < 0.005 && Math.abs(x.legOutTime - z.legOutTime) <= 86400 * 3
      );
      if (existingIdx >= 0) {
        if (z.tradeScore.total > deduped[existingIdx].tradeScore.total) {
          deduped[existingIdx] = z;
        }
      } else {
        deduped.push(z);
      }
    }

    // Compute locationOnCurve against nearest fresh demand & supply
    const freshDemands = deduped.filter(z => z.type === 'demand' && z.freshnessState === 'fresh' && z.proximal <= cmp)
      .sort((a, b) => b.proximal - a.proximal);
    const freshSupplies = deduped.filter(z => z.type === 'supply' && z.freshnessState === 'fresh' && z.proximal >= cmp)
      .sort((a, b) => a.proximal - b.proximal);

    // Level-over-level / trap level detection for nearest two demand or supply zones
    if (freshDemands.length >= 2) {
      const gap = Math.abs(freshDemands[0].distal - freshDemands[1].proximal) / (freshDemands[0].proximal || 1);
      if (gap <= cfg.levelOverLevelMaxGapPct) {
        freshDemands[0].isLevelOverLevel = true;
        freshDemands[0].entryType = 'Level Over Level';
      }
    }
    if (freshSupplies.length >= 2) {
      const gap = Math.abs(freshSupplies[1].proximal - freshSupplies[0].distal) / (freshSupplies[0].proximal || 1);
      if (gap <= cfg.levelOverLevelMaxGapPct) {
        freshSupplies[0].isLevelOverLevel = true;
        freshSupplies[0].entryType = 'Level Over Level';
      }
    }

    const nearestDemand = freshDemands[0]?.proximal ?? null;
    const nearestSupply = freshSupplies[0]?.proximal ?? null;
    const trend = ema20[ema20.length - 1] > sma50[sma50.length - 1] ? 'uptrend'
      : ema20[ema20.length - 1] < sma50[sma50.length - 1] ? 'downtrend' : 'sideways';
    const curveLoc = locationOnCurve(cmp, nearestDemand, nearestSupply, trend, cfg);

    return deduped.map(z => ({
      ...z,
      locationOnCurve: curveLoc
    }));
  }

  const api = {
    DEFAULT_CONFIG,
    classifyCandle,
    detectPattern,
    markZone,
    zoneStrength,
    scoreZone,
    entryType,
    locationOnCurve,
    mtfConfig,
    positionSize,
    trendZoneBreak,
    detectZonesRulebook
  };

  root.ZoneRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
