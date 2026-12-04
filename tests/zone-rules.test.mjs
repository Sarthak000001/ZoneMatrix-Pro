import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/zone-rules.js';

const ZR = globalThis.ZoneRules;

test('classifyCandle: exciting green/red, Normal vs Strong, base, and gap+base promotion', () => {
  const recent = [
    { open: 100, high: 104, low: 99, close: 103 },
    { open: 103, high: 106, low: 102, close: 105 }
  ];

  // Strong green exciting (body dominates range and > 1.25x recent avg body)
  const strongGreen = ZR.classifyCandle({ open: 100, high: 111, low: 99.5, close: 110 }, null, recent);
  assert.equal(strongGreen.kind, 'exciting');
  assert.equal(strongGreen.color, 'green');
  assert.equal(strongGreen.grade, 'Strong');

  // Normal red exciting (body 60% of range, similar size to recent)
  const normalRed = ZR.classifyCandle({ open: 104, high: 105, low: 99, close: 100.4 }, null, [
    { open: 100, high: 106, low: 99, close: 105 }
  ]);
  assert.equal(normalRed.kind, 'exciting');
  assert.equal(normalRed.color, 'red');
  assert.equal(normalRed.grade, 'Normal');

  // Base candle: body <= 50% of range
  const base = ZR.classifyCandle({ open: 100, high: 105, low: 95, close: 102 }, { open: 99, high: 103, low: 98, close: 100 });
  assert.equal(base.kind, 'base');
  assert.equal(base.grade, 'Base');

  // Gap + base candle => exciting candle (legout)
  const prev = { open: 100, high: 102, low: 99, close: 101 };
  const gapUpBase = ZR.classifyCandle({ open: 105, high: 108, low: 104, close: 105.5 }, prev);
  assert.equal(gapUpBase.kind, 'exciting');
  assert.equal(gapUpBase.isGapBaseExciting, true);
  assert.equal(gapUpBase.color, 'green');
  assert.equal(gapUpBase.gapType, 'outside');
});

test('detectPattern: identifies DBR, RBR, RBD, DBD and gap-out', () => {
  const red = { open: 110, high: 111, low: 100, close: 101 };
  const green = { open: 101, high: 112, low: 100, close: 111 };
  const base = [{ open: 101, high: 103, low: 99, close: 101.5 }];
  const gapGreen = { open: 104, high: 114, low: 103.5, close: 113 };

  const dbr = ZR.detectPattern(red, base, [gapGreen]);
  assert.equal(dbr.valid, true);
  assert.equal(dbr.type, 'demand');
  assert.equal(dbr.pattern, 'DBR');
  assert.equal(dbr.category, 'reversal');
  assert.equal(dbr.hasGapOut, true);

  const rbr = ZR.detectPattern(green, base, [green]);
  assert.equal(rbr.pattern, 'RBR');
  assert.equal(rbr.type, 'demand');
  assert.equal(rbr.category, 'continuation');

  const rbd = ZR.detectPattern(green, base, [red]);
  assert.equal(rbd.pattern, 'RBD');
  assert.equal(rbd.type, 'supply');
  assert.equal(rbd.category, 'reversal');

  const dbd = ZR.detectPattern(red, base, [red]);
  assert.equal(dbd.pattern, 'DBD');
  assert.equal(dbd.type, 'supply');
  assert.equal(dbd.category, 'continuation');
});

test('markZone: marks proximal/distal, exceptional stop loss, and baseless HTF rules', () => {
  const legIn = { open: 110, high: 111, low: 97, close: 101 };
  const base = [
    { open: 101, high: 103, low: 98.5, close: 102 },
    { open: 102, high: 102.5, low: 99, close: 100.5 }
  ];
  const legOut = [{ open: 102, high: 114, low: 101.5, close: 113 }];

  // Demand DBR: proximal = highest body of base (102), distal = lowest wick of base (98.5), exceptional stop = legIn.low (97)
  const d = ZR.markZone({ type: 'demand', pattern: 'DBR', legIn, base, legOut, timeframe: '1d' });
  assert.equal(d.valid, true);
  assert.equal(d.proximal, 102);
  assert.equal(d.distal, 98.5);
  assert.equal(d.entry, 102);
  assert.equal(d.stopLoss, 97);
  assert.equal(d.rr, 3);
  assert.equal(d.target, 117); // 102 + (102 - 97) * 3

  // Supply RBD: proximal = lowest body of base (100.5), distal = highest wick of base (103)
  const sLegIn = { open: 95, high: 104.5, low: 94, close: 102 };
  const sLegOut = [{ open: 101, high: 102, low: 91, close: 92 }];
  const s = ZR.markZone({ type: 'supply', pattern: 'RBD', legIn: sLegIn, base, legOut: sLegOut, timeframe: '1d' });
  assert.equal(s.proximal, 100.5);
  assert.equal(s.distal, 103);
  assert.equal(s.stopLoss, 104.5);

  // Baseless zone: allowed on 1M/1w/1d, rejected on 15m
  const baseless15m = ZR.markZone({ type: 'demand', pattern: 'DBR', legIn, base: [], legOut, timeframe: '15m' });
  assert.equal(baseless15m.valid, false);
  const baseless1d = ZR.markZone({ type: 'demand', pattern: 'DBR', legIn, base: [], legOut, timeframe: '1d' });
  assert.equal(baseless1d.valid, true);
  assert.equal(baseless1d.proximal, 102); // max(101, 102)
});

test('scoreZone: 14-point trade score breakdown', () => {
  const perfect = ZR.scoreZone({
    testCount: 0,
    legOutCount: 2,
    hasGapOut: true,
    baseCount: 2,
    sectorAligned: true,
    ema20Supports: true,
    maCrossoverOrTravelling: true,
    noviceGapIntoZone: true,
    confirmingCandlestick: true,
    isDaily: true,
    rsiAligned: true
  });
  assert.equal(perfect.total, 14);
  assert.equal(perfect.max, 14);

  const testedOnce = ZR.scoreZone({
    testCount: 1,
    legOutCount: 1,
    hasGapOut: false,
    baseCount: 4,
    sectorAligned: false,
    ema20Supports: true,
    isDaily: false
  });
  // 1.5 (freshness) + 1 (strength) + 1 (base 4-5) + 1 (ema20) = 4.5
  assert.equal(testedOnce.total, 4.5);
});

test('entryType: Entry Type 1, 2, and 3 rules', () => {
  assert.equal(ZR.entryType({ type: 'demand', tradeScore: { total: 8 }, baseCount: 2 }), 'Entry Type 1');

  // Score 5-6 and base 4-5 candles: 1st closes in zone, 2nd opens in zone => Type 2
  const et2 = ZR.entryType(
    { type: 'demand', proximal: 105, distal: 100, tradeScore: { total: 6 }, baseCount: 4 },
    [
      { open: 106, high: 106.5, low: 101, close: 102 },
      { open: 102.5, high: 104.5, low: 101.5, close: 104 }
    ]
  );
  assert.equal(et2, 'Entry Type 2');

  // 2nd leaves zone in trade direction => Type 3
  const et3 = ZR.entryType(
    { type: 'demand', proximal: 105, distal: 100, tradeScore: { total: 5 }, baseCount: 5 },
    [
      { open: 106, high: 106.5, low: 101, close: 102 },
      { open: 102.5, high: 108, low: 102, close: 107 }
    ]
  );
  assert.equal(et3, 'Entry Type 3');
});

test('locationOnCurve: 3-part division between fresh demand and supply', () => {
  const veryLow = ZR.locationOnCurve(110, 100, 200, 'sideways');
  assert.equal(veryLow.zone, 'Very Low');
  assert.equal(veryLow.action, 'Definitely Buy');

  const low = ZR.locationOnCurve(125, 100, 200, 'sideways');
  assert.equal(low.zone, 'Low');
  assert.equal(low.action, 'Buy');

  const eqUp = ZR.locationOnCurve(150, 100, 200, 'uptrend');
  assert.equal(eqUp.zone, 'Equilibrium');
  assert.equal(eqUp.action, 'Buy (Trend)');

  const high = ZR.locationOnCurve(175, 100, 200, 'sideways');
  assert.equal(high.zone, 'High');
  assert.equal(high.action, 'Sell');

  const veryHigh = ZR.locationOnCurve(190, 100, 200, 'sideways');
  assert.equal(veryHigh.zone, 'Very High');
  assert.equal(veryHigh.action, 'Definitely Sell');

  // Missing zone => assume equilibrium & follow trend
  const missing = ZR.locationOnCurve(150, null, 200, 'downtrend');
  assert.equal(missing.zone, 'Equilibrium');
  assert.match(missing.action, /Sell/);
});

test('mtfConfig: returns HIT, DIT, WIT, MIT top-down stacks', () => {
  const hit = ZR.mtfConfig('HIT');
  assert.equal(hit.htf, '75m');
  assert.equal(hit.itf, '15m');
  assert.equal(hit.ltf, '5m');

  const dit = ZR.mtfConfig('DIT');
  assert.equal(dit.htf, '1d');
  assert.equal(dit.itf, '75m');
  assert.equal(dit.ltf, '15m');

  const wit = ZR.mtfConfig('WIT');
  assert.equal(wit.htf, '1w');
  assert.equal(wit.itf, '1d');
  assert.equal(wit.ltf, '75m');

  const mit = ZR.mtfConfig('MIT');
  assert.equal(mit.htf, '1M');
  assert.equal(mit.itf, '1w');
  assert.equal(mit.ltf, '1d');
});

test('positionSize: computes risk amount and quantity for beginner/intermediate/pro', () => {
  // Capital ₹1,00,000 -> 1% = ₹1,000, 1.5% = ₹1,500, 2% = ₹2,000
  const beg = ZR.positionSize({ capital: 100000, riskTier: 'beginner', entry: 105, stopLoss: 100 });
  assert.equal(beg.riskAmount, 1000);
  assert.equal(beg.quantity, 200);

  const inter = ZR.positionSize({ capital: 100000, riskTier: 'intermediate', entry: 110, stopLoss: 100 });
  assert.equal(inter.riskAmount, 1500);
  assert.equal(inter.quantity, 150);

  const pro = ZR.positionSize({ capital: 100000, riskTier: 'pro', entry: 120, stopLoss: 100 });
  assert.equal(pro.riskAmount, 2000);
  assert.equal(pro.quantity, 100);
});

test('detectZonesRulebook: end-to-end detection produces required zone schema', () => {
  const t0 = 1700000000;
  const candles = [
    { time: t0, open: 120, high: 121, low: 115, close: 116 },
    { time: t0 + 86400, open: 116, high: 117, low: 105, close: 106 }, // Red exciting legin
    { time: t0 + 86400 * 2, open: 106, high: 108, low: 104, close: 107 }, // Base
    { time: t0 + 86400 * 3, open: 109, high: 120, low: 108.5, close: 119 }, // Gap up green exciting legout
    { time: t0 + 86400 * 4, open: 119, high: 128, low: 118, close: 127 } // Follow-through exciting
  ];

  const zones = ZR.detectZonesRulebook(candles, '1d', { purpose: 'MIT', sectorAligned: true });
  assert.ok(zones.length >= 1);
  const z = zones[0];
  assert.equal(z.type, 'demand');
  assert.equal(z.pattern, 'DBR');
  assert.equal(z.proximal, 107);
  assert.equal(z.distal, 104);
  assert.equal(z.strength, 'Very Strong');
  assert.equal(typeof z.tradeScore.total, 'number');
  assert.ok(z.tradeScore.breakdown);
  assert.equal(z.entryType, 'Entry Type 1');
  assert.ok(z.stopLoss <= z.distal);
  assert.equal(z.rr, 3);
  assert.ok(z.locationOnCurve);
  assert.equal(z.mtfConfig.htf, '1M');
  assert.ok(z.decisionScore >= 80); // Entry Type 1 (>=7/14) maps into 80+ band
});

test('trendZoneBreak: intermediate timeframe opposing zone break logic', () => {
  assert.equal(ZR.trendZoneBreak('downtrend', 0), 'downtrend');
  assert.equal(ZR.trendZoneBreak('downtrend', 1), 'sideways');
  assert.equal(ZR.trendZoneBreak('downtrend', 2), 'uptrend');
  assert.equal(ZR.trendZoneBreak('uptrend', 0), 'uptrend');
  assert.equal(ZR.trendZoneBreak('uptrend', 1), 'sideways');
  assert.equal(ZR.trendZoneBreak('uptrend', 2), 'downtrend');
});
