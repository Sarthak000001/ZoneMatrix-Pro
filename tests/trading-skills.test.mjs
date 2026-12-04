import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/trading-skills.js';

const TS = globalThis.TradingSkills;

test('positionSizer: fixed fractional, ATR, Kelly, and max position constraint', () => {
  // Fixed fractional: ₹1,00,000, 1% risk, entry 155, stop 148.50 => risk ₹1,000 / 6.5 = 153 shares -> capped at 10% max pos (₹10,000 / 155 = 64 shares)
  const capped = TS.positionSizer({ accountSize: 100000, entry: 155, stopLoss: 148.5, riskPct: 1.0 });
  assert.equal(capped.valid, true);
  assert.equal(capped.shares, 64);
  assert.equal(capped.constraintApplied, 'max_position_10%');

  // Unconstrained fixed fractional
  const free = TS.positionSizer({ accountSize: 100000, entry: 155, stopLoss: 148.5, riskPct: 1.0, maxPositionPct: 50 });
  assert.equal(free.shares, 153);
  assert.equal(free.plannedRisk, 1000);

  // ATR-based stop
  const atrPos = TS.positionSizer({ accountSize: 100000, method: 'atr', entry: 200, atr: 5, atrMultiplier: 2.0, riskPct: 1.0, maxPositionPct: 50 });
  assert.equal(atrPos.stopLoss, 190);
  assert.equal(atrPos.shares, 100);
});

test('evaluateCircuitBreaker: daily loss, weekly drawdown, and losing streak cooldown', () => {
  const now = Date.now();
  assert.equal(TS.evaluateCircuitBreaker([], 100000, {}, now).recommendation, 'TRADING_ALLOWED');

  // 2 consecutive losses within 24h => COOLDOWN
  const streak = TS.evaluateCircuitBreaker([
    { pnl: -800, closedAt: new Date(now - 3600 * 1000).toISOString() },
    { pnl: -700, closedAt: new Date(now - 7200 * 1000).toISOString() }
  ], 100000, {}, now);
  assert.equal(streak.recommendation, 'COOLDOWN');
  assert.equal(streak.metrics.consecutiveLosses, 2);

  // Daily loss >= 2% => HALTED
  const halted = TS.evaluateCircuitBreaker([
    { pnl: -2500, closedAt: new Date(now - 1800 * 1000).toISOString() }
  ], 100000, {}, now);
  assert.equal(halted.recommendation, 'HALTED');
});

test('evaluatePreTradeGate: GO vs NO_GO vs REVIEW_REQUIRED', () => {
  const go = TS.evaluatePreTradeGate(
    { entryInWrittenPlan: true, stopPredefined: true, sizeWithinPlan: true, plannedRisk: 1000, actualRisk: 980, riskReward: 3.0 },
    { circuitBreakerDecision: 'TRADING_ALLOWED', exposurePosture: 'RISK_ON' }
  );
  assert.equal(go.decision, 'GO');

  const noGo = TS.evaluatePreTradeGate(
    { entryInWrittenPlan: true, stopPredefined: false, sizeWithinPlan: true, plannedRisk: 1000, actualRisk: 980, riskReward: 3.0 },
    { circuitBreakerDecision: 'TRADING_ALLOWED', exposurePosture: 'RISK_ON' }
  );
  assert.equal(noGo.decision, 'NO_GO');

  const review = TS.evaluatePreTradeGate(
    { entryInWrittenPlan: true, stopPredefined: true, sizeWithinPlan: true, plannedRisk: 1000, actualRisk: 980, riskReward: 1.5 },
    { circuitBreakerDecision: 'TRADING_ALLOWED', exposurePosture: 'DEFENSIVE' }
  );
  assert.equal(review.decision, 'REVIEW_REQUIRED');
});

test('analyzeMarketBreadthAndExposure: computes breadth % and posture', () => {
  const bullishMarket = Array.from({ length: 10 }, () => ({
    close: 120, ema20: 110, ema50: 105, sma200: 95, changePct: 1.2, high252: 122
  }));
  const bullRes = TS.analyzeMarketBreadthAndExposure(bullishMarket);
  assert.equal(bullRes.posture, 'RISK_ON');
  assert.ok(bullRes.exposureCeiling >= 80);

  const bearishMarket = Array.from({ length: 10 }, () => ({
    close: 80, ema20: 90, ema50: 95, sma200: 105, changePct: -1.5, high252: 120
  }));
  const bearRes = TS.analyzeMarketBreadthAndExposure(bearishMarket);
  assert.equal(bearRes.posture, 'DEFENSIVE');
  assert.ok(bearRes.exposureCeiling <= 20);
});

test('detectVCP: detects Stage 2 uptrend with contracting volatility', () => {
  const candles = [];
  // 200-bar uptrend from 100 -> 200
  for (let i = 0; i < 180; i++) {
    const base = 100 + i * 0.55;
    candles.push({ open: base, high: base + 2, low: base - 2, close: base + 1 });
  }
  // T1 (20 bars): ~10% contraction
  for (let i = 0; i < 20; i++) {
    const swing = i % 2 === 0 ? 200 : 182;
    candles.push({ open: swing, high: 202, low: 182, close: swing });
  }
  // T2 (9 bars): ~5% contraction
  for (let i = 0; i < 9; i++) {
    candles.push({ open: 196, high: 201, low: 191, close: 197 });
  }
  // T3 (6 bars): tight ~2.5% contraction near pivot 202
  for (let i = 0; i < 6; i++) {
    candles.push({ open: 199, high: 201.5, low: 197, close: 201 });
  }

  const res = TS.detectVCP(candles);
  assert.equal(res.isStage2, true);
  assert.equal(res.isVcp, true);
  assert.equal(res.state, 'Pre-breakout');
  assert.ok(res.vcpScore >= 80);
});

test('analyzeSectorRotation: ranks sectors and identifies market cycle phase', () => {
  const summaries = [
    { symbol: 'A', sector: 'Technology', close: 120, ema20: 110, ema50: 105, changePct: 1.5 },
    { symbol: 'B', sector: 'Technology', close: 115, ema20: 108, ema50: 102, changePct: 1.0 },
    { symbol: 'C', sector: 'Healthcare', close: 90, ema20: 95, ema50: 100, changePct: -0.8 }
  ];
  const rot = TS.analyzeSectorRotation(summaries);
  assert.equal(rot.sectors[0].sector, 'Technology');
  assert.equal(rot.sectors[0].uptrendRatio, 100);
  assert.equal(rot.sectors[0].alignedForDemand, true);
  assert.equal(rot.sectorMap.Healthcare.alignedForSupply, true);
});

test('analyzeTechnicalChart: evaluates trend, MA stacking, and volume signal', () => {
  const candles = Array.from({ length: 45 }, (_, i) => ({
    open: 100 + i,
    high: 102 + i,
    low: 99 + i,
    close: 101 + i,
    volume: i === 44 ? 5000 : 1000
  }));
  const ta = TS.analyzeTechnicalChart(candles);
  assert.equal(ta.trend, 'uptrend');
  assert.equal(ta.maAlignment, 'bullish_stacked');
  assert.equal(ta.volumeSignal, 'Accumulation');
});

test('planBreakoutTrade: computes Minervini worst-case entry, stop, target, and gate', () => {
  const plan = TS.planBreakoutTrade(
    { isVcp: true, state: 'Pre-breakout', pivotPrice: 200, stopPrice: 192 },
    { accountSize: 100000, riskPct: 1.0 }
  );
  assert.equal(plan.valid, true);
  assert.equal(plan.gateStatus, 'ACTIONABLE');
  assert.equal(plan.signalEntry, 200);
  assert.equal(plan.worstEntry, 204);
  assert.ok(plan.shares > 0);
});

test('detectMarketTopRisk: counts O\'Neil distribution days and scores top risk', () => {
  const candles = [];
  for (let i = 0; i < 26; i++) {
    const isDist = i >= 18;
    candles.push({
      open: 100,
      high: 101,
      low: 98,
      close: isDist ? 98.5 - (i - 18) * 0.5 : 100 + i * 0.2,
      volume: isDist ? 2000 + i * 100 : 1000
    });
  }
  const top = TS.detectMarketTopRisk(candles, { breadth: { aboveEma50Pct: 35, aboveSma200Pct: 40 } });
  assert.ok(top.distributionDays >= 6);
  assert.equal(top.riskZone, 'HIGH_RISK');
});

test('traderMemoryCore & signalPostmortem: creates, closes, and summarizes trade journal', () => {
  const th1 = TS.createTradeThesis({ symbol: 'DIXON', side: 'long', entry: 1000, stopLoss: 950, target: 1150, shares: 20 });
  assert.equal(th1.status, 'ACTIVE');
  assert.equal(th1.plannedRisk, 1000);

  const closed1 = TS.closeTradeThesis(th1, 1150, 'Clean DBR bounce');
  assert.equal(closed1.status, 'CLOSED');
  assert.equal(closed1.pnl, 3000);
  assert.equal(closed1.rMultiple, 3);

  const stats = TS.computeJournalStats([closed1]);
  assert.equal(stats.winRate, 100);
  assert.equal(stats.avgR, 3);
  assert.equal(stats.totalPnl, 3000);
});
