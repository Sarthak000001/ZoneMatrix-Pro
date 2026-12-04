/**
 * ZoneMatrix Pro - Institutional Trading Skills Engine
 * Extracted from tradermonty/claude-trading-skills:
 *  - position-sizer (Fixed Fractional, ATR-Based, Kelly Criterion + Portfolio Constraints)
 *  - drawdown-circuit-breaker (Daily/Weekly/Monthly loss & losing-streak cooldown)
 *  - pre-trade-discipline-gate (Pre-trade checklist & upstream gate verification)
 *  - market-breadth-analyzer + uptrend-analyzer + exposure-coach (NSE Breadth & Exposure Ceiling)
 *  - vcp-screener (Minervini Stage 2 Trend Template + Volatility Contraction Pattern)
 *
 * Shared pure-function module for Browser (window.TradingSkills) and Node.js (globalThis.TradingSkills).
 */

(function (root) {
  'use strict';

  const DEFAULT_SKILLS_CONFIG = {
    // position-sizer
    defaultRiskPct: 1.0,
    defaultAtrMultiplier: 2.0,
    maxPositionPct: 10.0,
    maxSectorPct: 30.0,
    kellyFraction: 0.5, // Half-Kelly safety cap

    // drawdown-circuit-breaker
    maxDailyLossPct: 2.0,
    losingStreakN: 2,
    cooldownHours: 24,
    weeklyDrawdownPct: 5.0,
    monthlyDrawdownPct: 8.0,

    // pre-trade-discipline-gate
    minRiskReward: 2.0,
    riskSlippageTolerance: 1.05
  };

  /* ------------------------------------------------------------------ */
  /* 1. Position Sizer (Fixed Fractional, ATR-Based, Kelly Criterion)   */
  /* ------------------------------------------------------------------ */
  function positionSizer(params = {}, config = {}) {
    const cfg = { ...DEFAULT_SKILLS_CONFIG, ...config };
    const {
      accountSize = 100000,
      method = 'fixed', // 'fixed' | 'atr' | 'kelly'
      entry = 0,
      stopLoss = 0,
      riskPct = cfg.defaultRiskPct,
      atr = 0,
      atrMultiplier = cfg.defaultAtrMultiplier,
      winRate = 0.5,
      avgWin = 2.0,
      avgLoss = 1.0,
      maxPositionPct = cfg.maxPositionPct,
      maxSectorPct = cfg.maxSectorPct,
      currentSectorPct = 0
    } = params;

    const warnings = [];
    if (accountSize <= 0) {
      return { valid: false, error: 'Account size must be positive', shares: 0, warnings: ['Invalid account size'] };
    }

    let effectiveRiskPct = Number(riskPct) || cfg.defaultRiskPct;
    let effectiveStop = Number(stopLoss) || 0;

    if (method === 'atr' && atr > 0 && entry > 0) {
      effectiveStop = +(entry - atr * atrMultiplier).toFixed(2);
    } else if (method === 'kelly') {
      const b = avgLoss > 0 ? avgWin / avgLoss : 1;
      const p = Math.max(0, Math.min(1, winRate));
      const q = 1 - p;
      const fullKelly = b > 0 ? (b * p - q) / b : 0;
      const safeKellyPct = Math.max(0.25, Math.min(2.5, fullKelly * cfg.kellyFraction * 100));
      effectiveRiskPct = +safeKellyPct.toFixed(2);
    }

    const riskAmount = +(accountSize * (effectiveRiskPct / 100)).toFixed(2);
    const riskPerShare = entry > 0 && effectiveStop > 0 ? Math.abs(entry - effectiveStop) : 0;

    let rawShares = riskPerShare > 0 ? Math.floor(riskAmount / riskPerShare) : 0;
    let constraintApplied = 'none';

    // Apply max position % constraint
    if (entry > 0 && maxPositionPct > 0) {
      const maxPosVal = accountSize * (maxPositionPct / 100);
      const maxSharesByPos = Math.floor(maxPosVal / entry);
      if (rawShares > maxSharesByPos) {
        rawShares = maxSharesByPos;
        constraintApplied = `max_position_${maxPositionPct}%`;
        warnings.push(`Capped to ${maxPositionPct}% max position size (${maxSharesByPos} shares)`);
      }
    }

    // Apply max sector % constraint
    if (entry > 0 && maxSectorPct > 0) {
      const remainingSectorPct = Math.max(0, maxSectorPct - currentSectorPct);
      const maxSectorVal = accountSize * (remainingSectorPct / 100);
      const maxSharesBySector = Math.floor(maxSectorVal / entry);
      if (rawShares > maxSharesBySector) {
        rawShares = maxSharesBySector;
        constraintApplied = `max_sector_${maxSectorPct}%`;
        warnings.push(`Capped by ${maxSectorPct}% sector limit (current ${currentSectorPct}%)`);
      }
    }

    const positionValue = +(rawShares * entry).toFixed(2);
    const positionPct = accountSize > 0 ? +((positionValue / accountSize) * 100).toFixed(2) : 0;
    const actualRisk = +(rawShares * riskPerShare).toFixed(2);

    return {
      valid: true,
      method,
      shares: rawShares,
      entry: +Number(entry).toFixed(2),
      stopLoss: +Number(effectiveStop).toFixed(2),
      riskPerShare: +riskPerShare.toFixed(2),
      riskPct: +effectiveRiskPct.toFixed(2),
      plannedRisk: riskAmount,
      actualRisk,
      positionValue,
      positionPct,
      constraintApplied,
      warnings
    };
  }

  /* ------------------------------------------------------------------ */
  /* 2. Drawdown Circuit Breaker                                        */
  /* ------------------------------------------------------------------ */
  function evaluateCircuitBreaker(trades = [], accountSize = 100000, config = {}, asOfMs = Date.now()) {
    const cfg = { ...DEFAULT_SKILLS_CONFIG, ...config };
    if (!trades || !trades.length) {
      return {
        recommendation: 'TRADING_ALLOWED',
        dataQuality: 'EMPTY_STATE',
        triggeredRules: [],
        metrics: { dailyLossPct: 0, weeklyLossPct: 0, monthlyLossPct: 0, consecutiveLosses: 0, tradesScanned: 0 }
      };
    }

    const dayMs = 86400 * 1000;
    const weekMs = 7 * dayMs;
    const monthMs = 30 * dayMs;

    const sorted = [...trades]
      .filter(t => t && Number.isFinite(Number(t.pnl)))
      .map(t => ({
        pnl: Number(t.pnl),
        closedAtMs: t.closedAt ? new Date(t.closedAt).getTime() : asOfMs
      }))
      .filter(t => t.closedAtMs <= asOfMs)
      .sort((a, b) => b.closedAtMs - a.closedAtMs);

    let dailyPnl = 0;
    let weeklyPnl = 0;
    let monthlyPnl = 0;

    for (const t of sorted) {
      const age = asOfMs - t.closedAtMs;
      if (age <= dayMs) dailyPnl += t.pnl;
      if (age <= weekMs) weeklyPnl += t.pnl;
      if (age <= monthMs) monthlyPnl += t.pnl;
    }

    let consecutiveLosses = 0;
    for (const t of sorted) {
      if (t.pnl < 0) consecutiveLosses += 1;
      else break;
    }

    const dailyLossPct = dailyPnl < 0 ? +((Math.abs(dailyPnl) / accountSize) * 100).toFixed(2) : 0;
    const weeklyLossPct = weeklyPnl < 0 ? +((Math.abs(weeklyPnl) / accountSize) * 100).toFixed(2) : 0;
    const monthlyLossPct = monthlyPnl < 0 ? +((Math.abs(monthlyPnl) / accountSize) * 100).toFixed(2) : 0;

    const triggeredRules = [];
    let recommendation = 'TRADING_ALLOWED';

    if (dailyLossPct >= cfg.maxDailyLossPct) {
      triggeredRules.push(`Max daily loss (${dailyLossPct}% >= ${cfg.maxDailyLossPct}%)`);
      recommendation = 'HALTED';
    }
    if (weeklyLossPct >= cfg.weeklyDrawdownPct) {
      triggeredRules.push(`Weekly drawdown (${weeklyLossPct}% >= ${cfg.weeklyDrawdownPct}%)`);
      recommendation = 'HALTED';
    }
    if (monthlyLossPct >= cfg.monthlyDrawdownPct) {
      triggeredRules.push(`Monthly drawdown (${monthlyLossPct}% >= ${cfg.monthlyDrawdownPct}%)`);
      recommendation = 'HALTED';
    }

    if (recommendation !== 'HALTED' && consecutiveLosses >= cfg.losingStreakN && sorted[0]) {
      const hoursSinceLastLoss = (asOfMs - sorted[0].closedAtMs) / (3600 * 1000);
      if (hoursSinceLastLoss < cfg.cooldownHours) {
        triggeredRules.push(`Losing streak cooldown (${consecutiveLosses} losses, ${(cfg.cooldownHours - hoursSinceLastLoss).toFixed(1)}h left)`);
        recommendation = 'COOLDOWN';
      }
    }

    return {
      recommendation,
      dataQuality: 'OK',
      triggeredRules,
      metrics: {
        dailyLossPct,
        weeklyLossPct,
        monthlyLossPct,
        consecutiveLosses,
        tradesScanned: sorted.length
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 3. Pre-Trade Discipline Gate                                       */
  /* ------------------------------------------------------------------ */
  function evaluatePreTradeGate(candidate = {}, context = {}, config = {}) {
    const cfg = { ...DEFAULT_SKILLS_CONFIG, ...config };
    const {
      entryInWrittenPlan = true,
      stopPredefined = false,
      sizeWithinPlan = true,
      plannedRisk = 0,
      actualRisk = 0,
      riskReward = 0
    } = candidate;
    const {
      circuitBreakerDecision = 'TRADING_ALLOWED',
      exposurePosture = 'SELECTIVE'
    } = context;

    const checks = [];
    const reasons = [];
    let decision = 'GO';

    const check = (name, ok, failSeverity, msg) => {
      checks.push({ name, passed: !!ok, message: msg });
      if (!ok) {
        reasons.push(msg);
        if (failSeverity === 'NO_GO') decision = 'NO_GO';
        else if (failSeverity === 'REVIEW_REQUIRED' && decision === 'GO') decision = 'REVIEW_REQUIRED';
      }
    };

    check('Circuit Breaker', circuitBreakerDecision === 'TRADING_ALLOWED', 'NO_GO', `Circuit breaker is ${circuitBreakerDecision}`);
    check('Market Posture', exposurePosture !== 'DEFENSIVE', 'REVIEW_REQUIRED', `Market posture is ${exposurePosture} — defensive cash priority`);
    check('Written Plan', !!entryInWrittenPlan, 'NO_GO', 'Entry is not part of a written setup plan');
    check('Stop-Loss Defined', !!stopPredefined, 'NO_GO', 'Predefined stop-loss is required');
    check('Size Within Plan', !!sizeWithinPlan, 'NO_GO', 'Position size exceeds account/sector limits');
    check('Reward:Risk >= 2.0', Number(riskReward) >= cfg.minRiskReward, 'REVIEW_REQUIRED', `R:R (${riskReward}) is below ${cfg.minRiskReward}`);
    check(
      'Risk Discipline',
      Number(actualRisk) >= 0 && Number(plannedRisk) > 0 && Number(actualRisk) <= Number(plannedRisk) * cfg.riskSlippageTolerance,
      'REVIEW_REQUIRED',
      'Actual risk exceeds planned risk budget'
    );

    return { decision, checks, reasons };
  }

  /* ------------------------------------------------------------------ */
  /* 4. Market Breadth, Uptrend Participation & Exposure Coach          */
  /* ------------------------------------------------------------------ */
  function analyzeMarketBreadthAndExposure(stockSummaries = []) {
    if (!stockSummaries || !stockSummaries.length) {
      return {
        compositeScore: 50,
        exposureCeiling: 50,
        posture: 'SELECTIVE',
        breadth: { total: 0, aboveEma20Pct: 0, aboveEma50Pct: 0, aboveSma200Pct: 0, advancersPct: 0, near52wHighPct: 0 }
      };
    }

    let total = 0;
    let above20 = 0;
    let above50 = 0;
    let above200 = 0;
    let advancers = 0;
    let nearHigh = 0;

    for (const s of stockSummaries) {
      if (!s || !s.close) continue;
      total += 1;
      if (s.ema20 && s.close > s.ema20) above20 += 1;
      if (s.ema50 && s.close > s.ema50) above50 += 1;
      if (s.sma200 && s.close > s.sma200) above200 += 1;
      if (s.changePct > 0) advancers += 1;
      if (s.high252 && s.close >= s.high252 * 0.90) nearHigh += 1;
    }

    if (total === 0) {
      return {
        compositeScore: 50,
        exposureCeiling: 50,
        posture: 'SELECTIVE',
        breadth: { total: 0, aboveEma20Pct: 0, aboveEma50Pct: 0, aboveSma200Pct: 0, advancersPct: 0, near52wHighPct: 0 }
      };
    }

    const aboveEma20Pct = +((above20 / total) * 100).toFixed(1);
    const aboveEma50Pct = +((above50 / total) * 100).toFixed(1);
    const aboveSma200Pct = +((above200 / total) * 100).toFixed(1);
    const advancersPct = +((advancers / total) * 100).toFixed(1);
    const near52wHighPct = +((nearHigh / total) * 100).toFixed(1);

    // Weighted composite market posture score (0..100)
    const compositeScore = Math.round(
      aboveEma20Pct * 0.25 +
      aboveEma50Pct * 0.30 +
      aboveSma200Pct * 0.25 +
      advancersPct * 0.10 +
      Math.min(100, near52wHighPct * 2) * 0.10
    );

    let posture = 'DEFENSIVE';
    let exposureCeiling = 20;
    if (compositeScore >= 70) {
      posture = 'RISK_ON';
      exposureCeiling = Math.min(100, Math.round(75 + (compositeScore - 70) * 0.8));
    } else if (compositeScore >= 50) {
      posture = 'SELECTIVE';
      exposureCeiling = Math.round(50 + (compositeScore - 50) * 1.2);
    } else if (compositeScore >= 30) {
      posture = 'REDUCE_ONLY';
      exposureCeiling = Math.round(25 + (compositeScore - 30) * 1.0);
    } else {
      posture = 'DEFENSIVE';
      exposureCeiling = Math.max(0, Math.round(compositeScore * 0.7));
    }

    return {
      compositeScore,
      exposureCeiling,
      posture,
      breadth: {
        total,
        aboveEma20Pct,
        aboveEma50Pct,
        aboveSma200Pct,
        advancersPct,
        near52wHighPct
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* 5. VCP Screener (Minervini Stage 2 + Volatility Contraction)       */
  /* ------------------------------------------------------------------ */
  function smaAt(closes, endIdx, period) {
    if (endIdx + 1 < period) return null;
    let sum = 0;
    for (let i = endIdx - period + 1; i <= endIdx; i++) sum += closes[i];
    return sum / period;
  }

  function detectVCP(candles = []) {
    if (!candles || candles.length < 60) {
      return { isStage2: false, isVcp: false, contractions: [], vcpScore: 0, state: 'Insufficient Data' };
    }

    const closes = candles.map(c => Number(c.close));
    const highs = candles.map(c => Number(c.high));
    const lows = candles.map(c => Number(c.low));
    const lastIdx = candles.length - 1;
    const cmp = closes[lastIdx];

    const sma50 = smaAt(closes, lastIdx, 50);
    const sma150 = smaAt(closes, lastIdx, Math.min(150, candles.length));
    const sma200 = smaAt(closes, lastIdx, Math.min(200, candles.length));
    const sma200Prev = lastIdx >= 20 ? smaAt(closes, lastIdx - 20, Math.min(200, candles.length - 20)) : sma200;

    const lookback252 = candles.slice(-252);
    const high52w = Math.max(...lookback252.map(c => c.high));
    const low52w = Math.min(...lookback252.map(c => c.low));

    const isStage2 =
      sma50 != null &&
      cmp > sma50 &&
      (sma150 == null || sma50 >= sma150 * 0.99) &&
      (sma200 == null || cmp > sma200) &&
      (sma200 == null || sma200Prev == null || sma200 >= sma200Prev * 0.995) &&
      cmp >= low52w * 1.25 &&
      cmp >= high52w * 0.75;

    // Measure volatility contraction across 3 recent base windows (30d -> 15d -> 7d)
    const spanPct = (slice) => {
      const hi = Math.max(...slice.map(c => c.high));
      const lo = Math.min(...slice.map(c => c.low));
      return hi > 0 ? +(((hi - lo) / hi) * 100).toFixed(2) : 0;
    };

    const t1 = spanPct(candles.slice(-35, -15));
    const t2 = spanPct(candles.slice(-15, -6));
    const t3 = spanPct(candles.slice(-6));
    const contractions = [t1, t2, t3];

    const isContracting = t1 > t2 && t2 >= t3 * 0.9 && t3 <= 12.0;
    const pivotPrice = +Math.max(...highs.slice(-15, -1)).toFixed(2);
    const stopPrice = +Math.min(...lows.slice(-7)).toFixed(2);

    let state = 'None';
    if (isStage2 && isContracting) {
      if (cmp >= pivotPrice) state = 'Breakout';
      else if (cmp >= pivotPrice * 0.96) state = 'Pre-breakout';
      else state = 'Forming';
    } else if (isStage2) {
      state = 'Stage 2 Trend';
    }

    let vcpScore = 0;
    if (isStage2) vcpScore += 50;
    if (isContracting) vcpScore += 30;
    if (t3 <= 6.0) vcpScore += 10;
    if (state === 'Breakout' || state === 'Pre-breakout') vcpScore += 10;

    return {
      isStage2,
      isVcp: isStage2 && isContracting,
      contractions,
      pivotPrice,
      stopPrice,
      high52w: +high52w.toFixed(2),
      low52w: +low52w.toFixed(2),
      vcpScore,
      state
    };
  }

  /* ------------------------------------------------------------------ */
  /* 6. Sector Analyst (Rotation, Relative Strength, Cycle Phase)       */
  /* ------------------------------------------------------------------ */
  function analyzeSectorRotation(stockSummaries = []) {
    const groups = new Map();
    for (const s of stockSummaries) {
      if (!s || !s.close) continue;
      const sec = s.sector || 'Diversified';
      if (!groups.has(sec)) groups.set(sec, []);
      groups.get(sec).push(s);
    }

    const sectors = [];
    const sectorMap = {};
    const cyclicalNames = new Set(['Automobile', 'Capital Goods', 'Metals & Mining', 'Banking', 'Financial Services', 'Technology', 'Construction', 'Infrastructure', 'Energy & Mining']);
    const defensiveNames = new Set(['Healthcare', 'Pharmaceuticals', 'FMCG', 'Consumer Goods', 'Chemicals']);

    let cycScoreSum = 0, cycCount = 0;
    let defScoreSum = 0, defCount = 0;

    for (const [sector, list] of groups.entries()) {
      const total = list.length;
      if (!total) continue;
      let above20 = 0, above50 = 0, chgSum = 0;
      for (const s of list) {
        if (s.ema20 && s.close > s.ema20) above20 += 1;
        if (s.ema50 && s.close > s.ema50) above50 += 1;
        chgSum += Number(s.changePct || 0);
      }
      const uptrendRatio = +((above50 / total) * 100).toFixed(1);
      const shortRatio = +((above20 / total) * 100).toFixed(1);
      const avgChangePct = +(chgSum / total).toFixed(2);
      const slope = +(shortRatio - uptrendRatio).toFixed(1);

      let status = 'Neutral';
      if (uptrendRatio >= 65 && slope >= 0) status = 'Leading';
      else if (uptrendRatio >= 50 && slope > 0) status = 'Improving';
      else if (uptrendRatio >= 50 && slope < 0) status = 'Weakening';
      else if (uptrendRatio < 40) status = 'Lagging';

      const condition = uptrendRatio >= 80 ? 'Overbought' : uptrendRatio <= 20 ? 'Oversold' : 'Normal';
      const alignedForDemand = uptrendRatio >= 50 || slope > 5 || condition === 'Oversold';
      const alignedForSupply = uptrendRatio < 50 || condition === 'Overbought';

      const row = {
        sector,
        count: total,
        uptrendRatio,
        shortRatio,
        slope,
        avgChangePct,
        status,
        condition,
        alignedForDemand,
        alignedForSupply
      };
      sectors.push(row);
      sectorMap[sector] = row;

      if (cyclicalNames.has(sector)) { cycScoreSum += uptrendRatio; cycCount += 1; }
      if (defensiveNames.has(sector)) { defScoreSum += uptrendRatio; defCount += 1; }
    }

    sectors.sort((a, b) => b.uptrendRatio - a.uptrendRatio || b.slope - a.slope);

    const cycAvg = cycCount ? cycScoreSum / cycCount : 50;
    const defAvg = defCount ? defScoreSum / defCount : 50;
    const riskSpread = +(cycAvg - defAvg).toFixed(1);

    let cyclePhase = 'Mid Cycle Expansion';
    if (cycAvg >= 60 && riskSpread >= 5) cyclePhase = 'Mid Cycle Expansion';
    else if (cycAvg >= 45 && riskSpread > 0 && defAvg < 55) cyclePhase = 'Early Cycle Recovery';
    else if (cycAvg < 45 && defAvg >= 50) cyclePhase = 'Defensive / Contraction';
    else if (riskSpread < -5) cyclePhase = 'Late Cycle';

    return {
      sectors,
      sectorMap,
      cyclePhase,
      cyclicalAvg: +cycAvg.toFixed(1),
      defensiveAvg: +defAvg.toFixed(1),
      riskSpread
    };
  }

  /* ------------------------------------------------------------------ */
  /* 7. Technical Analyst (Trend, MAs, Volume, Swing S/R)               */
  /* ------------------------------------------------------------------ */
  function analyzeTechnicalChart(candles = []) {
    if (!candles || candles.length < 20) {
      return { trend: 'sideways', strength: 'weak', maAlignment: 'neutral', volumeSignal: 'Normal', support: null, resistance: null };
    }
    const closes = candles.map(c => Number(c.close));
    const highs = candles.map(c => Number(c.high));
    const lows = candles.map(c => Number(c.low));
    const vols = candles.map(c => Number(c.volume || 0));
    const lastIdx = candles.length - 1;
    const cmp = closes[lastIdx];

    const calcEma = (p) => {
      const k = 2 / (p + 1);
      let e = closes[0];
      for (let i = 1; i < closes.length; i++) e = closes[i] * k + e * (1 - k);
      return e;
    };
    const ema20 = calcEma(20);
    const ema50 = calcEma(50);
    const sma200 = smaAt(closes, lastIdx, Math.min(200, closes.length));

    let maAlignment = 'mixed';
    if (cmp > ema20 && ema20 > ema50 && (!sma200 || ema50 > sma200)) maAlignment = 'bullish_stacked';
    else if (cmp < ema20 && ema20 < ema50 && (!sma200 || ema50 < sma200)) maAlignment = 'bearish_stacked';

    const recent20 = candles.slice(-20);
    const prev20 = candles.slice(-40, -20);
    const rHigh = Math.max(...recent20.map(c => c.high));
    const rLow = Math.min(...recent20.map(c => c.low));
    const pHigh = prev20.length ? Math.max(...prev20.map(c => c.high)) : rHigh;
    const pLow = prev20.length ? Math.min(...prev20.map(c => c.low)) : rLow;

    let trend = 'sideways';
    let strength = 'moderate';
    if (rHigh > pHigh && rLow > pLow) {
      trend = 'uptrend';
      strength = maAlignment === 'bullish_stacked' ? 'strong' : 'moderate';
    } else if (rHigh < pHigh && rLow < pLow) {
      trend = 'downtrend';
      strength = maAlignment === 'bearish_stacked' ? 'strong' : 'moderate';
    }

    const avgVol = vols.slice(-21, -1).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(20, vols.length - 1));
    const lastVol = vols[lastIdx];
    const lastUp = closes[lastIdx] >= candles[lastIdx].open;
    let volumeSignal = 'Normal';
    if (avgVol > 0 && lastVol >= avgVol * 1.5) {
      volumeSignal = lastUp ? 'Accumulation' : 'Distribution';
    }

    return {
      trend,
      strength,
      maAlignment,
      volumeSignal,
      ema20: +ema20.toFixed(2),
      ema50: +ema50.toFixed(2),
      sma200: sma200 != null ? +sma200.toFixed(2) : null,
      support: +rLow.toFixed(2),
      resistance: +rHigh.toFixed(2),
      recentHigh: +Math.max(...highs.slice(-60)).toFixed(2),
      recentLow: +Math.min(...lows.slice(-60)).toFixed(2)
    };
  }

  /* ------------------------------------------------------------------ */
  /* 8. Breakout Trade Planner (Minervini Pivot + Worst-Case Risk)      */
  /* ------------------------------------------------------------------ */
  function planBreakoutTrade(vcpResult = {}, params = {}) {
    const {
      accountSize = 100000,
      riskPct = 0.5,
      maxChasePct = 2.0,
      stopBufferPct = 1.0,
      targetRMultiple = 2.0,
      maxRiskPctWorst = 8.0,
      maxPositionPct = 10.0
    } = params;

    const pivot = Number(vcpResult.pivotPrice || 0);
    const rawStop = Number(vcpResult.stopPrice || 0);
    if (!pivot || !rawStop || pivot <= rawStop) {
      return { valid: false, gateStatus: 'REJECTED', reason: 'Invalid pivot/stop geometry' };
    }

    const signalEntry = +pivot.toFixed(2);
    const worstEntry = +(pivot * (1 + maxChasePct / 100)).toFixed(2);
    const stopLoss = +(rawStop * (1 - stopBufferPct / 100)).toFixed(2);
    const riskWorstPerShare = +(worstEntry - stopLoss).toFixed(2);
    const riskPctWorst = +((riskWorstPerShare / worstEntry) * 100).toFixed(2);
    const target = +(signalEntry + (signalEntry - stopLoss) * targetRMultiple).toFixed(2);

    const sized = positionSizer({
      accountSize,
      entry: worstEntry,
      stopLoss,
      riskPct,
      maxPositionPct
    });

    let gateStatus = 'WATCHLIST';
    if (!vcpResult.isVcp) {
      gateStatus = 'WATCHLIST';
    } else if (riskPctWorst > maxRiskPctWorst) {
      gateStatus = 'REJECTED';
    } else if (vcpResult.state === 'Pre-breakout' || vcpResult.state === 'Breakout') {
      gateStatus = 'ACTIONABLE';
    }

    return {
      valid: true,
      gateStatus,
      signalEntry,
      worstEntry,
      stopLoss,
      target,
      targetRMultiple,
      riskPctWorst,
      shares: sized.shares,
      positionValue: sized.positionValue,
      plannedRisk: sized.plannedRisk
    };
  }

  /* ------------------------------------------------------------------ */
  /* 9. Market Top Detector (O'Neil Distribution Days + Breadth Risk)   */
  /* ------------------------------------------------------------------ */
  function detectMarketTopRisk(indexCandles = [], breadthData = null) {
    if (!indexCandles || indexCandles.length < 10) {
      return { topRiskScore: 25, riskZone: 'LOW_RISK', distributionDays: 0, signals: [] };
    }

    const window = indexCandles.slice(-26);
    let distributionDays = 0;
    for (let i = 1; i < window.length; i++) {
      const prev = window[i - 1];
      const cur = window[i];
      const chgPct = prev.close > 0 ? ((cur.close - prev.close) / prev.close) * 100 : 0;
      const volUp = Number(cur.volume || 0) > Number(prev.volume || 0);
      if (chgPct <= -0.2 && volUp) {
        distributionDays += 1;
      }
    }

    let score = 0;
    const signals = [];
    // O'Neil distribution day accumulation (0-50 pts)
    if (distributionDays >= 6) {
      score += 50;
      signals.push(`${distributionDays} distribution days in 25 sessions (heavy institutional selling)`);
    } else if (distributionDays >= 4) {
      score += 32;
      signals.push(`${distributionDays} distribution days in 25 sessions (elevated caution)`);
    } else {
      score += distributionDays * 6;
    }

    // Breadth deterioration (0-50 pts)
    if (breadthData && breadthData.breadth) {
      const ema50 = Number(breadthData.breadth.aboveEma50Pct ?? 50);
      const ema200 = Number(breadthData.breadth.aboveSma200Pct ?? 50);
      if (ema50 < 40) {
        score += 30;
        signals.push(`Weak 50 EMA breadth (${ema50}%)`);
      } else if (ema50 < 55) {
        score += 15;
      }
      if (ema200 < 45) {
        score += 20;
        signals.push(`Weak 200 SMA breadth (${ema200}%)`);
      }
    }

    score = Math.min(100, Math.round(score));
    const riskZone = score >= 70 ? 'HIGH_RISK' : score >= 50 ? 'ELEVATED_RISK' : score >= 30 ? 'MODERATE_RISK' : 'LOW_RISK';

    return {
      topRiskScore: score,
      riskZone,
      distributionDays,
      signals
    };
  }

  /* ------------------------------------------------------------------ */
  /* 10. Trader Memory Core & Signal Postmortem (Trade Journal)         */
  /* ------------------------------------------------------------------ */
  function createTradeThesis(params = {}) {
    const {
      symbol = 'UNKNOWN',
      side = 'long',
      pattern = 'DBR',
      entry = 0,
      stopLoss = 0,
      target = 0,
      shares = 0,
      notes = ''
    } = params;
    const riskPerShare = Math.abs(Number(entry) - Number(stopLoss));
    const plannedRisk = +(riskPerShare * Number(shares)).toFixed(2);
    return {
      id: `th_${String(symbol).toLowerCase()}_${Date.now()}`,
      symbol: String(symbol).toUpperCase(),
      side,
      pattern,
      entry: +Number(entry).toFixed(2),
      stopLoss: +Number(stopLoss).toFixed(2),
      target: +Number(target).toFixed(2),
      shares: Number(shares) || 0,
      plannedRisk,
      status: 'ACTIVE',
      notes,
      pnl: 0,
      rMultiple: 0,
      lesson: '',
      createdAt: new Date().toISOString(),
      closedAt: null
    };
  }

  function closeTradeThesis(thesis, exitPrice, lesson = '') {
    if (!thesis) return null;
    const exit = Number(exitPrice);
    const diff = thesis.side === 'short' ? (thesis.entry - exit) : (exit - thesis.entry);
    const pnl = +(diff * (thesis.shares || 0)).toFixed(2);
    const riskPerShare = Math.abs(thesis.entry - thesis.stopLoss);
    const rMultiple = riskPerShare > 0 ? +(diff / riskPerShare).toFixed(2) : 0;
    return {
      ...thesis,
      status: 'CLOSED',
      exitPrice: +exit.toFixed(2),
      pnl,
      rMultiple,
      lesson: lesson || thesis.lesson || '',
      closedAt: new Date().toISOString()
    };
  }

  function computeJournalStats(theses = []) {
    const closed = theses.filter(t => t && t.status === 'CLOSED');
    if (!closed.length) {
      return { totalTrades: theses.length, closedTrades: 0, winRate: 0, totalPnl: 0, avgR: 0, profitFactor: 0 };
    }
    let wins = 0, grossWin = 0, grossLoss = 0, rSum = 0, totalPnl = 0;
    for (const t of closed) {
      const p = Number(t.pnl || 0);
      totalPnl += p;
      rSum += Number(t.rMultiple || 0);
      if (p > 0) { wins += 1; grossWin += p; }
      else if (p < 0) { grossLoss += Math.abs(p); }
    }
    const winRate = +((wins / closed.length) * 100).toFixed(1);
    const avgR = +(rSum / closed.length).toFixed(2);
    const profitFactor = grossLoss > 0 ? +(grossWin / grossLoss).toFixed(2) : (grossWin > 0 ? 99 : 0);
    return {
      totalTrades: theses.length,
      closedTrades: closed.length,
      winRate,
      totalPnl: +totalPnl.toFixed(2),
      avgR,
      profitFactor
    };
  }

  const api = {
    DEFAULT_SKILLS_CONFIG,
    positionSizer,
    evaluateCircuitBreaker,
    evaluatePreTradeGate,
    analyzeMarketBreadthAndExposure,
    detectVCP,
    analyzeSectorRotation,
    analyzeTechnicalChart,
    planBreakoutTrade,
    detectMarketTopRisk,
    createTradeThesis,
    closeTradeThesis,
    computeJournalStats
  };

  root.TradingSkills = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
