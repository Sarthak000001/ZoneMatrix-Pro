# Zone Rulebook

Supply and demand zone identification, marking, scoring, multi-timeframe analysis, and risk management specification for ZoneMatrix Pro.

---

## A. Candle Classification

- **Exciting candle**: `body >>> wick` (body dominates).
  - **Green exciting** = buyers > sellers.
  - **Red exciting** = sellers > buyers.
  - Grade each as **Normal** or **Strong** by body size relative to recent candles.
- **Base candle**: `wick >>> body` (`body <= ~50%` of the candle range). Buyers ≈ sellers; represents pending institutional orders.
- **Gap + base candle** = exciting candle (a legout). Green for demand, red for supply.
- A zone needs a good close in both demand and supply.

---

## B. Zone Elements and Patterns

Elements:
- **Legin**: only **ONE** legin candle is needed/considered.
- **Base**: **1 or more** base candles.
- **Legout**: the exciting candle(s) that define the zone.

Patterns:
- **DBR** (Drop-Base-Rally) = Demand, Reversal pattern
- **RBR** (Rally-Base-Rally) = Demand, Continuation pattern
- **RBD** (Rally-Base-Drop) = Supply, Reversal pattern
- **DBD** (Drop-Base-Drop) = Supply, Continuation pattern
- **Good zone**: for demand, the legout candle opens with a gap up from the base; for supply, it opens with a gap down from the base.

---

## C. How to Mark a Zone

- **Demand**:
  - Proximal = highest **BODY** of the base.
  - Distal = lowest **WICK** of the base.
- **Supply**:
  - Proximal = lowest **BODY** of the base.
  - Distal = highest **WICK** of the base.
- **Finding a zone**: Draw a horizontal line at the current market price (CMP).
  - **Demand**: scan left and **DOWN** until the first explosive green exciting candle.
  - **Supply**: scan left and **UP** until the first explosive red exciting candle.
  - Mark all 3 elements (`legin`, `base`, `legout`).
- **Stop loss**: The proximal line is fixed. Only the distal line changes: for the stop loss, take the extreme across `legin`, `base`, and `legout` (lowest for demand, highest for supply). This applies to the "exceptional" variants (`DBR`/`RBD` exceptional-legin, exceptional-legout) used for reversal patterns, where the legin or legout extends beyond the base. For continuation patterns (`RBR`/`DBD`), the normal and exceptional-legout markings also exist.
- **Entry & Target**: `Entry = proximal line`. `Target = per R:R` (see Section I / K).
- **Zone without a base candle**: Only valid on big timeframes (`Monthly`, `Weekly`, `Daily`).
  - Demand: proximal = highest of the lower body, distal = lowest wick.
  - Supply: mirror.

---

## D. Zone Strength (by legout quality)

- **Demand**:
  - **Normal**: 1 exciting legout
  - **Strong**: bigger legout or gap
  - **Very Strong**: gap + multiple exciting legouts
- **Supply**: the mirror. *"History always repeats"*: strength reflects how much imbalance left the zone.

---

## E. Origin, Distribution and Garbage

- **Origin of the move**: The zone where the explosive move started is the valid zone; entry 1 and entry 2 are placed at the origin with the stop below/above it.
- **Distribution of price**: Stair-stepping candles up/down leaving a base are staged distribution.
- **Garbage area**: A cluster of overlapping, indecisive candles with no clean exciting legout. Do not mark zones here.

---

## F. Trade Score (execution timeframe only, total 14 points)

| Component | Max Points | Scoring Rules |
|---|---:|---|
| **Freshness** | 3 | Fresh = `3`; tested once = `1.5`; tested twice = `0` |
| **Strength** | 2 | 2+ exciting legouts = `2`; 1 legout + gap = `2`; 1 legout, no gap = `1` |
| **Time at base** | 2 | 1–3 base candles = `2`; 4–5 = `1`; more than 5 = `0` |
| **Sector analysis** | 2 | Sector index is heading to a demand zone (for demand trades) or a supply zone (for supply trades). Always check sector support. |
| **EMA 20** | 1 | The 20 EMA (horizontal line on Quarterly, Monthly, Weekly and Daily) supports the zone. |
| **Crossover / travelling** | 1 | Moving average (20/50 EMA) travelling through the zone, or a golden/death cross in the zone's favor. |
| **Gaps** | 1 | See Section H (novice gap into zone / pro gap out of zone). |
| **Candlesticks** | 1 | Confirming pattern at the zone (see Section J). |
| **Stochastic / RSI** | 1 | Daily timeframe, extra score only. |
| **Total** | **14** | |

Extra qualitative checks: **Achievement**, **Coinciding**, **Closing**, **Discipline**.

---

## G. Entry Types

- **Entry Type 1**: Limit entry at the proximal line. Normal and best, for `trade score >= 7`.
- **Entry Type 2**: For `trade score 5–6`, only when the base has `4–5` candles. The 1st candle closes within the zone and the 2nd candle **OPENS** within the zone (enter then).
- **Entry Type 3**: Same score band (`5–6`) and base-candle condition (`4–5` candles). The 1st candle closes within the zone and the 2nd candle **LEAVES** the zone in the trade direction.
- **Confirmation entry** (reversal patterns have priority): In a Monthly demand zone on daily candles, wait for the first supply zone to break, then enter.
- **Level over level / trap level**: Execution timeframe only, for the nearest two demand zones (or two supply zones). A second zone stacked over the first traps traders; entry above/below with stop at the lower level.

---

## H. Gaps (Indian Market)

- **Real gaps**:
  - **Inside gap**: next candle opens within the range of the previous candle (`prev.low <= cur.open <= prev.high`) while gapping from the previous close.
  - **Outside gap**: next candle opens outside the range of the previous candle (`cur.open > prev.high` or `cur.open < prev.low`).
  - Treat the rest as fake.
- **Novice gap**: gap in the same direction as the prevailing move.
- **Pro gap**: gap in the opposite direction.
- A **novice gap INTO a zone** makes it a high-probability zone. A **pro gap OUT OF a zone** makes it a high-probability zone.

---

## I. Multi-Timeframe Analysis (top-down always)

| Purpose | HTF (location) | ITF (trend) | LTF (execution) |
|---|---|---|---|
| **Hourly income (intraday)** (`HIT`) | 60 / 75 min | 15 min | 5 / 3 min |
| **Daily income** (`DIT`) | Daily | 60 / 75 min | 15 min |
| **Weekly income (positional)** (`WIT`) | Weekly | Daily | 60 / 75 / 125 / 240 min |
| **Monthly income (positional)** (`MIT`) | Monthly | Weekly | Daily |

### Location Marking
Take the nearest fresh demand and nearest fresh supply zone. Divide the gap between them (demand proximal to supply proximal) into 3 equal parts (`0% / 33.33% / 66.66% / 100%`):
- **Low on the curve** (`<= 33.33%`) → Buy. **Very low** (`<= 16.67%`) → definitely Buy.
- **High on the curve** (`>= 66.66%`) → Sell. **Very high** (`>= 83.33%`) → definitely Sell.
- **Equilibrium** (middle, `33.33% – 66.66%`) → go with the trend. Uptrend = buy, downtrend = sell, sideways = ignore.
- No fresh supply or demand zone → assume equilibrium and follow the trend.
- A zone tested once on the Monthly/Weekly is still valid for location purposes.
- A stock running from an HTF demand zone automatically activates the lower-timeframe zones.
- If there is no zone on the execution timeframe, or no data, use the intermediate timeframe structure (be conservative).
- Do not take a demand trade if price breaks a supply zone, or vice versa, on the execution timeframe without achievement (a break against you means the zone is invalid).

---

## J. Trend, Moving Averages, Candlestick Patterns (confirmation only, execution timeframe)

- Use **SMA 50**, **EMA 50**, and **EMA 20**.
  - **Golden crossover** (lower MA crosses above higher MA) = bullish.
  - **Death crossover** (lower MA crosses below higher MA) = bearish.
- **Trend zone-break logic** (intermediate timeframe only):
  - In a **downtrend**, if the 1st supply breaks, price goes sideways; if the 2nd supply breaks, price goes up.
  - In an **uptrend**, if the 1st demand breaks, sideways; if the 2nd demand breaks, price goes down.
- **Candlestick patterns** (extra score only):
  - Bullish Harami, Bearish Harami, Bullish Engulfing, Bearish Engulfing, Morning Star, Evening Star, Hammer, Inverted Hammer.
  - **Harami**: 2nd candle body inside the 1st's body, opposite colour.
  - **Engulfing**: 2nd candle body (and wick) fully covers the 1st.
- **Sector**: Analyse the sector first (e.g. Nifty sector indices), then find the same structure on the stock. Sectors support stocks 90–95% of the time.

---

## K. Risk Management and Exits

- **Quantity** = `risk per trade / |entry - stop loss|`.
- **Risk per trade**: `1%` beginner, `1.5%` intermediate, `2%` pro.
  - Example: capital `₹1,00,000` → `₹1,000` / `₹1,500` / `₹2,000`.
- **Target by R:R** (e.g. `1:2`, `1:3`). Example with `1%` risk and `1:3`: win `₹15,000` vs lose `₹5,000` over a 10-trade month, using the notebook's win/loss mix.
- **Stop loss trailing**: When price moves in favor, trail the stop to the next demand/supply zone and exit if that zone breaks. Trailing suits high R:R (`1:3` to `1:10`). Set a trailing stop on the Weekly zone and wait for the weekly zone to hold.
- **Journal each trade**: Note the approach, e.g. *"reacting from Monthly EMA and weekly demand zone"* (WIT trade).

---

## Assumptions (Configurable Defaults in `zone-rules.js`)

Where the handwritten rulebook leaves exact numeric thresholds open, `public/js/zone-rules.js` exposes configurable constants in `DEFAULT_CONFIG`:

1. **Exciting vs Base Candle Body Ratio**:
   - `baseBodyRatioMax`: `0.50` (`body / range <= 0.50` → Base candle).
   - `excitingBodyRatioMin`: `0.55` (`body / range >= 0.55` → Exciting candle).
   - `strongExcitingBodyRatioMin`: `0.72` and `strongExcitingAtrMult`: `1.25` (relative to 14-period ATR / recent average candle body) to grade an exciting candle as `Strong` vs `Normal`.
2. **Significant Gap**:
   - `significantGapRatio`: `0.002` (`0.2%` move from previous close to current open) or `0.25 * ATR`.
   - Outside gap: `open > prev.high` (gap up) or `open < prev.low` (gap down).
   - Inside gap: `open` inside `[prev.low, prev.high]` while `|open - prev.close| / prev.close >= significantGapRatio`.
   - Gap + base candle (body `<= 0.50` of range, but open gaps significantly in zone direction) is promoted to a synthetic **exciting legout** candle (`green` for gap up, `red` for gap down).
3. **Zone Without Base Candle**:
   - Allowed only when `timeframe` is in `['1M', '1w', '1d']` (Monthly, Weekly, Daily).
   - For Demand without base: `proximal = Math.max(legInBodyLow, legOutBodyLow)` (highest of the lower body) and `distal = Math.min(legIn.low, legOut.low)`. Supply mirrors this (`proximal = Math.min(legInBodyHigh, legOutBodyHigh)`, `distal = Math.max(legIn.high, legOut.high)`).
4. **Exceptional Stop Loss Marking**:
   - By default (`exceptionalStopLoss = true` for reversal patterns `DBR`/`RBD`, or when `legIn`/`legOut` extends beyond base): `stopLoss = Math.min(legIn.low, baseLow, legOut.low)` for Demand, and `Math.max(legIn.high, baseHigh, legOut.high)` for Supply. Base `distal` remains the base wick extreme.
5. **Default Target R:R**:
   - `defaultRR`: `3.0` (`1:3` R:R target: `entry + risk * 3` for demand, `entry - risk * 3` for supply).
6. **Location on Curve Cutoffs**:
   - `veryLowMax`: `16.67%`, `lowMax`: `33.33%`, `highMin`: `66.66%`, `veryHighMin`: `83.33%`. Between `33.33%` and `66.66%` is `Equilibrium`.
   - If either fresh demand or fresh supply is missing, `locationOnCurve` defaults to `{ zone: 'Equilibrium', percent: 50, action: 'Follow Trend' }`.
7. **Freshness Test Counting**:
   - Any candle after `legOut` whose wick/body enters `[distal, proximal]` without closing beyond `distal` increments `testCount`.
   - `0` tests = `Fresh` (`3` pts); `1` test = `Tested Once` (`1.5` pts); `2+` tests = `Tested Twice+` (`0` pts). A close beyond `distal` marks the zone `broken`.
8. **Risk Per Trade Tiers**:
   - `beginner`: `0.01` (`1%`), `intermediate`: `0.015` (`1.5%`), `pro`: `0.02` (`2%`).
9. **RSI / Stochastic Daily Extra Score**:
   - Awarded `+1` on Daily (`1d`) timeframe when 14-period RSI is oversold (`<= 40`) for Demand or overbought (`>= 60`) for Supply.
