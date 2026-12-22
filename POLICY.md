# BTC decision policy governance

## Live policy

`btc-decision-suite-v3` is the **live suite since release 2.15.0** (owner decision of 2026-11-20). It
names what makes the live decision and commits to it by hash
([`docs/policy-suite-v3.mjs`](docs/policy-suite-v3.mjs)):

- family and block scores — the locked sections of `btc-model-policy-v1`, unchanged;
- regime, floors and allocation — the engine [`docs/policy-v3-candidate.mjs`](docs/policy-v3-candidate.mjs),
  revision 4 since suite revision 3 (release 2.17.0; revision 3 since 2.16.0); the suite pins the SHA-256 of
  the module text;
- execution — `btc-execution-policy-v1`.

The rules the engine applies:

- Base ladder: `0 / 5 / 20 / 45 / 95 / 100` percent of the user-defined BTC limit `B`.
- **One decision per UTC day**, on the first snapshot at or after 06:00 UTC (the fix), from the closed
  day: a worse regime is adopted on that fix, a better one on the second consecutive fix with the same
  candidate; a missed day resets the count; between fixes the regime and the target do not change.
- Recovery floor: `40 / 60 / 80%` by one, two and three consecutive fixes with the recovery detector
  confirmed; blocked by a fired macro-shock detector; removed on the fix where the detector is not
  confirmed.
- "Cheap" valuation — the recovery anchor (MVRV percentile below 25) and the capitulation floor `40%`
  (percentile at or below 10) — only when the rolling 4-year window **and** the full history since 2010
  agree; if the deep series is short or stale the rule honestly falls back to one window and says so
  (`decision.inputs.deep_window_used`).
- Its own scores for four families: network (30-day hashrate means), exchange supply, valuation and
  trend (last closed day; below the 200-week average the score is −1, as below the 200-day and 20-week ones —
  suite revision 3). Exchange supply does not vote in the demand block since suite revision 3; it remains one
  of the three recovery confirmations. The other eight families are read as the locked v1 scoring produced them.
- No euphoria cap and no verdict power for the distribution detector: neither could fire by
  construction.
- Emergency overrides everything, on any snapshot: a stablecoin depeg immediately; a cross-venue price
  dispersion without a depeg on the second consecutive collector snapshot with the same condition, at
  least 10 minutes after the first (suite revision 2). A fix without sufficient data produces no target
  and the decision is paused.
- Capitulation floor exit (suite revision 2): the floor is switched on by a fix with "cheap" and removed on
  the third consecutive fix without it; a fix with "cheap" and a missed day reset the count.
- Open interest in coins (suite revision 2): the price × OI family and the 24-hour OI purge measure the
  change of open interest in BTC; dollars remain funding weights. Thresholds unchanged.

The collector makes the final server-side decision: it runs the engine once per snapshot and turns its
view into the decision record ([`scripts/live-decision-v3.mjs`](scripts/live-decision-v3.mjs)). The
browser never recalculates allocation. The record is verified by the rule of the suite it names —
`allocationDecisionV3` from the regime, the floor rung and the "cheap" flag — in the publication gate
(`scripts/self-test.mjs`) and in the external monitor (`scripts/monitor-live.mjs`);
`scripts/live-decision-v3-test.mjs` pins the suite contract, the engine module hash and the record
assembly. The published `regime`, `regime_meta.strategic` and `decision` describe the live suite;
`live_inputs` is what the live rule reads on the current snapshot, `regime_meta.strategic.fix` is the
same at the last fix. Metric cards, blocks and detectors keep showing the scores of the v1 method.

Release 2.15.1 added three descriptive fields and changed no rule: `valuation_levels` carries the
full-history MVRV level and the rule price of the two cheap thresholds (the lower of the two window
prices; a level that does not agree with the engine's own percentile is withheld),
`regime_meta.strategic.fix_diff` is the difference between the last two fixes, and
`live_inputs.detectors` holds the recovery, macro-shock and distribution cards as the live rule reads
them. The suite contract hash and the locked model sections are unchanged.

### Decision record, 2026-12-22 — suite v3, revision 3 (release 2.17.0)

- **Approved** by the owner on 2026-12-22. **Basis:** the audit of 2026-12-22 (sections 2, 5, 6 and 8).
- **Objective.** Take out of the live regime an input that breaks more often than it helps, and a score whose
  sign is opposite to history.
- **What changes.** (1) `exchange_supply_not_voting`: the family does not vote in the demand block
  (`scoring.non_voting_families`); it stays one of the three recovery confirmations — without it there the result
  is worse (31.1 / 1.12). The input broke three times in five months (flows against balance in July, relabelling
  in November, the wallet migration in December) and took part in 8 of 26 target changes. The required group
  "stablecoins or exchanges" is now covered by stablecoins alone: without them the fix is deferred.
  (2) `trend_below_200w`: price below the 200-week average scores −1, not −2. Since 2014 the median 90 days
  after such days is +34 %, up in 71 % of cases. The average itself is published as before.
- **Numbers** (fix 06:00 UTC, real publication delays, 10 bp per full turnover; % a year / Sharpe / drawdown):
  since 2018-06 36.0 / 1.23 / −34 against 35.1 / 1.20 / −35; ETF era since 2024-03 15.6 / 0.72 against
  15.0 / 0.68; target changes a year 26 against 33. By year: 2018 +5.4 against +6.7 %, 2022 +0.9 against −6.0 %,
  2025 +5.1 against +8.2 %. The archive's daily grid, which ends in July 2026, agrees (`scripts/variants-history.mjs`,
  section 3б): since 2018-06 36.0 / 1.23 / −36.0 against 35.7 / 1.22 / −38.6, target changes 29 a year against
  37. The difference is within noise. The argument is fewer target changes from an input
  that keeps breaking, not return.
- **Unchanged.** The locked sections of model v1 and the v1 suite hash, the ladder, bands, gates, both floors,
  the emergency rule, execution. `policy_v1_frozen` and the attribution lines keep the v1 rule, exchanges and −2
  included.
- **Mechanics.** Engine revision 4; suite `revision: 3` with a new `contract_sha256`; the hash of revision 2 is
  added to `superseded_revisions` and accepted only as the starting snapshot of the release (1.5 hours).

Release 2.17.0 also adds descriptive fields that change no rule: `outlook` (price distribution implied by
Deribit options, risk of the current share, a fixed historical reference), `events`,
`valuation_levels.floor_exit` (when the capitulation floor is removed if the price stays put) and
`quality_reasons`. Two inputs of `decision.quality` change: a reserve provider that no card reads while the
primary is healthy no longer lowers it, and exchange migration days lower it while they are inside the 7-day
flow leg. Open interest and funding cover Binance and Bybit; the leverage block still has zero strategic weight.

Release 2.18.0 (new page) changes no rule and no hash. It adds descriptive fields computed after the decision:
`target_path` (what the suite would do over 60 days if price and data stay put, walked with the engine's own
steps), `cycle_chart`, `rule_facts` (the numbers behind three family scores whose cards print something else) and
`outlook.risk.levels`.

### Decision record, 2026-12-05 — suite v3, revision 2 (release 2.16.0)

- **Approved** by the owner on 2026-12-05. **Basis:** the audit of 2026-12-05 (sections 6.2–6.4, 8).
- **Objective.** Remove two execution effects and one measurement error from the live decision: an
  emergency on one snapshot of cross-venue dispersion, a capitulation floor removed by the first rebound
  over its threshold, and open interest measured in dollars.
- **What changes.** (1) `integrity_dispersion_confirmed`: dispersion without a depeg (≥ 300 bp in one
  quote group or ≥ 100 bp in both) enters the emergency on the second consecutive snapshot, at least 10
  minutes after the first; on the first the detector is "watch, awaiting confirmation" and the decision does
  not change; a depeg (≥ 10 %, or ≥ 5 % / double ≥ 1 % confirmed by the market) — immediately; exit
  unchanged. On 2026-12-04 at 23:09 UTC one snapshot (USD 497 bp, USDT 264 bp, no depeg) zeroed the target
  at the low of the crash and the next restored it. (2) `capitulation_floor_exit`: removed on the third
  consecutive fix without "cheap". On the archive's daily grid (`scripts/variants-history.mjs`, section 3a)
  the engine's candidate gives 42.4 / 1.38 / −40.4 → 43.8 / 1.41 / −41.4 since 2013 and 33.2 / 1.16 / −38.6
  → 35.7 / 1.22 / −38.6 since 2018-06, the ETF era unchanged; floor days 255 → 315, entries 32 → 24. The
  audit's own count since 2015 (40 % on floor days, 5 % otherwise): 1.823 / 1.744 (fix / tranches) →
  1.830 / 1.820. The argument is executability, not return. (3) `oi_in_coins`: no effect on the target
  (the leverage block has zero strategic weight); changes the tactical verdict and the leverage and short
  squeeze detectors.
- **Unchanged.** The locked sections of model v1 (their digests and the v1 suite hash), the integrity
  condition itself, thresholds, ladder, gates, floors' entry. The line `policy_v1_frozen` and the
  attribution lines `v1_*` keep the v1 rule.
- **Mechanics.** Engine revision 3; suite `revision: 2` with a new `contract_sha256`; the previous
  revision's hash is listed in `superseded_revisions` and accepted only as the starting snapshot of the
  release (window 1.5 hours). The confirmation count is carried in `decision.inputs.integrity`, the floor
  count in the engine state and `decision.inputs.capitulation_floor`.

### Decision record, 2026-11-20

- **Objective.** Remove measurement artifacts of v1 from the live decision: hysteresis counted in
  snapshots while the data are daily, floors switched by a single snapshot, "cheap" thresholds taken
  from one rolling window.
- **Basis.** The audit of 2026-11-20. The v1 capitulation threshold (10th percentile of 4-year MVRV)
  rose from 0.95 in January 2026 to 1.20 in November because the 2022 bottom left the window; every
  earlier firing of the floor happened at MVRV 0.77–0.98, and on 2026-11-19 it fired at 1.18. Over 124
  forward days 9 of 20 target changes were floors switching on and off.
- **What is installed.** Candidate v3 revision 2 exactly as declared on 2026-10-10 and revised on
  2026-11-09. Nothing on top of it.
- **Waived criterion.** "At least 180 shadow days" — waived by the owner on shadow day 37. The defects
  of v1 are logical and visible without statistics; on the reconstruction the spread of "policy minus
  its own constant share" over 124 days is −14.7 to +16.0pp (5th and 95th percentiles), so a forward
  window of that length cannot tell the versions apart.
- **Not installed.** A hysteresis band on the capitulation floor (enter at the 10th percentile, leave
  at the 15–20th): the candidate does not have it and it never ran in shadow. Keeping the recovery floor
  after the valuation anchor is lost: tested on 2026-10-10 with no gain; it runs as `v1_floor_handoff`.
- **Expectation.** On history the candidate does not beat the rules of v1: on the same clock it gives
  up about 2pp a year and takes a drawdown shallower by 5–6pp. The expected effect is fewer target
  changes without an economic cause, not a higher return.
- **Review.** The previous suite keeps running as the line `policy_v1_frozen`; the live line is compared
  with it, with the three-moving-averages benchmark and with a constant share.

The switch itself is recorded: the first decision of the new suite carries the new `policy_hash`, and
the target-change entry of that snapshot is marked `policy_switch` with the cause "change of the live
rules", not a market reason. The line key `policy_v1` remains the key of the live policy — its NAV is
what the panel told the reader to do: v1 rules before release 2.15.0, v3 rules after.

The publication gate accepts a committed snapshot that still carries a decision of the previous suite
only as the starting snapshot of the release — the check runs *before* the first collection by the new
code; a candidate for publication (`REQUIRE_LIVE=1`) and the external monitor outside the release
window of 1.5 hours require a decision of suite v3.

## Suite v1 — frozen, kept as the reference

`btc-decision-suite-v1` is **frozen as of 2026-07-19** and was the live suite until release 2.15.0. It
is not edited and keeps being computed on every snapshot: its locked scoring produces the family
scores the live engine reads, its own decision is published under `reference_v1`, and the monitor
tracks it as `policy_v1_frozen` and derives the v0 and v2 shadows from it. It contains three versioned
contracts:

- `btc-model-policy-v1`: block weights, critical coverage, regime bands, detector thresholds and hysteresis;
- `btc-allocation-policy-v1`: the ladder and allocation overlays below;
- `btc-execution-policy-v1`: the existing generic rebalance, timing, cash and no-leverage rules.

- Base ladder: `0 / 5 / 20 / 45 / 95 / 100` percent of the user-defined BTC limit `B`.
- Confirmed recovery floor: `80%`, blocked by a fired macro-shock detector.
- Capitulation floor: `40%` at MVRV percentile `≤10`.
- Euphoria cap: `60%` at MVRV percentile `≥95`.
- Emergency overrides every floor; insufficient data produces no target.

The executable sources of truth of suite v1 are [`docs/model-policy-v1.mjs`](docs/model-policy-v1.mjs),
[`docs/policy-v1.mjs`](docs/policy-v1.mjs), and
[`docs/execution-policy-v1.mjs`](docs/execution-policy-v1.mjs). `scripts/policy-suite-lock-test.mjs` pins the full suite,
including the exact executable text of the allocation and detector functions plus SHA-256 digests
of the economically material scoring, regime and hysteresis code.

The euphoria cap is deliberately classified as a safety rule. It had no real triggers in the
audited historical window and must not be described as a validated alpha source until sufficient
forward observations exist.

## Historical recalibration is disabled

Files under `backtest/` are a frozen research archive. Their outputs may validate or monitor a live
policy, but they are not configuration and are never read by the live engine or frontend. Re-running
a backtest must not change live thresholds, weights, overlays, or allocation targets.

Do not edit `policy-v1`, the v3 engine or the suite contracts in response to new historical results. A future policy change requires:

1. a new immutable `policy-vN` contract, leaving every earlier contract reproducible;
2. a written decision record with the objective, risk budget and pre-declared acceptance metrics;
3. genuinely new out-of-sample or forward shadow evidence, not another optimization on 2013–2026;
4. explicit owner approval and a separately reviewable release.

Data-source repairs, schema validation and display fixes may continue without creating a new policy
when they do not alter the economic decision rule. Any change that can alter the target allocation
for the same valid input snapshot is a policy change.

**Data repairs, release 2.16.0 (owner-approved 2026-12-05).** (1) *Daily candles*: a closed day of the
Coinbase daily series that differs from the median of Bitstamp and Kraken closes by more than 0.5 % takes
the median of the venues; the day is listed in `data_warnings` (`daily_close_repaired`). On 2026-11-13 the
Coinbase candle had close = low = 64,113 USD against 68,226 (Bitstamp) and 68,236 (Kraken). (2) *ETF issuer
leg*: holdings of seven funds in BTC published by the issuers (btcetfdata.com) cross-check the flow canon
on the last complete day (tolerance 1,500 BTC or 25 %) and serve as a third-stage reserve. (3) *CFTC
label*: the −1 branch for a managers' net-long reduction gets its own label. None changes a score rule.

**Data repair, 2026-11-09 (owner-approved): Coin Metrics exchange flows.** The provider recomputed its
whole history up to 2026-04-09 on one address-labelling set (2026-04-02…20) and has computed every day
since 2026-04-10 once, never revising it. A wallet labelled later brings its balance into `SplyExNtv`,
but the inflow that put the coins there is never added to `FlowInExNtv`: from 2026-04-10 to 2026-11-08
the flows show −330k BTC while the balance rose by 101k (proof-of-reserve wallets of Binance, OKX,
Bitfinex and Bybit: +169k). The packet therefore fails its own identity, ΔSplyExNtv = FlowIn − FlowOut,
and is not a valid input in the sense above. The collector now reads repaired flows
(`repairExchangeFlowsV1`, outside the lock): on a day where the identity is off by more than 100 BTC the
missing inflow (or outflow) is added so that it holds, except relabelling days — a gap above 10,000 BTC,
where the balance jumps by wallets labelled at once — which keep the measured flow. The scoring code,
its lock digest and `policy_hash` are unchanged; the raw packet, its vintage hashes and the mismatch
warning are unchanged. The repair can change the target: the family is one of three recovery-floor
confirmations, and on 2026-07-22 the biased flow leg alone switched the 80% floor on (54 of 207 days
since April carried a confirmation that the balance did not support, none the other way). On the live
state of 2026-11-09 the family moves 0 → −0.5 and the target stays 20%. When the provider recomputes
history again the identity holds and the repair becomes a no-op.

**Data repair, 2026-12-13: exchange migration days (Coin Metrics).** After the US warning on
cryptography, exchanges move their coins to new one-time addresses (Coinbase from 2026-12-04, Binance in
batches from 12-05, Upbit on 12-10). The provider's labelling does not know the new addresses yet and books
the move as flow: on 2026-12-10 and 12-11 the net flow is −206k and −187k BTC (outflow 232k and 217k; an
ordinary day stays within ±12k), the balance −184k and −177k; 12-12 is a move back, +87k (inflow 96k,
outflow 9k). Flow and balance agree with each other, so `repairExchangeFlowsV1` cannot see it.
Proof-of-reserve wallets of Binance, OKX, Bitfinex and Bybit (DefiLlama) lost 15k BTC over 12-09…12-12,
the Coin Metrics balance 294k; Glassnode puts the true net outflow since 12-05 at about 28k (the repaired
series: 32k). The family read +2 ("shrinking"): 7-day
netflow −337k BTC, 90-day reserve −8.6%. The collector now reads the packet without migration days
(`neutralizeExchangeMigrationsV1`, outside the lock, before `repairExchangeFlowsV1`): a day whose net flow
is at least 0.65 of the gross turnover (inflow + outflow) and at least 30,000 BTC is a migration day; its
net flow and its balance change count as zero (the larger side is set to the smaller one, the balance
from that day on is shifted by the removed change). The threshold sits on a plateau: any share from 0.55
to 0.76 with any floor from 0 to 87k marks the same three days in the collector's five years; outside the
migration the largest share is 0.546 (2022-11-18, after FTX); March 2020 stays at or below 0.18. The floor
is the 99th percentile of the daily |net flow| over five years. Over the whole series since 2011 the rule
also marks only 2012-02-14/15 and 2012-03-01 — the same kind of move out and back. The accumulated shift is
the balance the provider has not labelled yet; when it labels the new addresses the balance jumps back, a
relabelling jump (gap above 10,000 BTC, flow kept as measured) towards that shift, and the jump is netted
against it until it is used up. A balance day that moved by 30,000 BTC or more is held back until both of
its flows are published. A data warning (`exchange_migration_days`) lists the days while they are within
90 days. The scoring code, its lock digests and `policy_hash` are unchanged; the raw packet, its vintage
hashes and the flow–balance mismatch warning are unchanged. Like the 2026-11-09 repair it can change the
target, so it ships only with the owner's approval. On the recorded live packet of 2026-12-13 (a daily fix)
the family moves +2 → +0.5, the demand block −12.5 → −31.25 (adverse band), recovery confirmations stay
1/3 and the target stays 40% (capitulation floor).

**Data repair, 2026-12-22: second wave of the exchange migration (Coin Metrics).** From 2026-12-16 Coinbase
moves client coins in batches mixed with ordinary turnover (planned end 2027-01-19), so the share test misses
them: 12-16 −60k BTC at a share of 0.43, 12-17 −98k at 0.60; on 12-21 the balance drops by 76k with zero net
flow. Twelve exchanges with public addresses (DefiLlama) gained 1.6k BTC over 12-16…18 while Coin Metrics
shows −244k. The family read +2 instead of 0. For 45 days after a day marked by the share test
(`CM_MIGRATION_WINDOW_DAYS`) a wide test applies: a net flow of 30,000 BTC or more is a migration at any
share, and a balance jump of 30,000 BTC or more beyond the flow is one too, in both directions (the flow of
that day stays as measured, only the jump is removed; a jump towards the unlabelled balance is first netted
against it). Only share-test days open or extend the window. Over the whole series since 2011 the wide test
adds exactly 2026-12-16, 12-17 and 12-21; 2020-03, 2022-11 and 2026-12-03…05 stay untouched. The cost: a
genuine net flow above 30k BTC inside the window is ignored too. Scoring code, lock digests and `policy_hash`
are unchanged. On the 2026-12-22 packet the family moves +2 → 0, the demand block −18.75 → −43.75, the
regime candidate transition → defensive; the target stays 40% (capitulation floor), where the unrepaired input
would have raised it to 45% on the 12-23 fix.

## Forward/OOS evidence and pre-declared review

The live snapshot stores an append-only, hash-chained decision log and daily as-collected evidence.
Every input packet has an observed time, fetch time, data hash and schema hash. If a provider rewrites
the same vintage, changes overlapping historical rows while appending a new observation, or changes
schema, the event is recorded rather than silently treated as the value that was known earlier.
The current UTC-day partition is explicitly treated as open: its normal intraday updates are not
historical revisions. Once a row's UTC day has closed, a change to that row is retained as revision
evidence in the audit log. A time-series restatement alone does not lower the operational quality of
the current packet; schema changes and non-temporal same-vintage rewrites do — **unless the packet
merely bounced back to a state already seen within the last 24 hours**. A provider oscillating
between two values of the same vintage, or a schema returning to its pre-outage shape once the
provider recovers, is dither rather than a revision: the current packet is exactly as healthy as it
was before, so the event stays in the provenance log (`source_bounce: true`) but no longer degrades
the decision. The window is deliberately short — this answers "is the packet healthy *now*", unlike
the 90-day memory in the notification layer, which answers the different question "is this news to
the reader". Measured on 15 days of production: 2 of 31 degraded ticks reclassified, no genuine
revision suppressed.
Public hashes prove that recorded inputs did not change and reproduce the final allocation; full raw
provider payloads remain in the rolling internal cache and cannot be reconstructed from the public
snapshot alone.

The live policy is monitored prospectively against the frozen v1 rules, the earlier policy in shadow mode plus buy & hold,
fixed 50% BTC, cash and a simple trend/25%-volatility benchmark. Results include FRED DTB3 converted
from Treasury-bill discount basis to an effective annual yield using a 91-day convention, 10 bps per
full turnover, turnover, net return, drawdown, volatility and excess Sharpe.

Since the 2026-10-10 audit the monitor executes a target only when the decision passes the same
display gate as the page: a paused decision holds the previous share. Volatility and Sharpe are
computed on closed UTC days. Lines born on different days are compared on their common window, both
opened at its start (`monitoring.comparisons`). The honest timing null is `monitoring.timing_null`:
a constant share equal to the policy's own time-weighted average exposure over the same window,
computed in retrospect, with the gap to buy & hold split exactly into exposure level, timing and
costs. One more line measures what a reader following the panel literally gets —
`policy_v1_tranched`: downgrades immediately, upgrades in three equal tranches, one per UTC day, the
first on the first snapshot at or after 06:00 UTC of the next day. The tranche count is a
measurement convention, not a policy rule.

Checkpoints occur at 90, 180 and 365 days. Day 90 is not a performance review: the code only freezes
`static_theta`, and the v2 acceptance window opens once the shadow itself is 90 days old. The v1
investigation rule is first evaluated on day 180; R1 needs about 150 days of data, R2 about 300.
Results before those dates are collection evidence, not a performance verdict.

Investigation begins after 180 days if policy v1 trails the best simple benchmark by at least 0.25
Sharpe or fixed 50% BTC by at least 10 percentage points of net return. A retirement candidate is
possible only after at least 365 days and two actual changes in `target_pct` (tactical/state-only
changes do not count), and only if all three conditions hold:

1. excess Sharpe trails the best simple benchmark by at least 0.25;
2. maximum drawdown is at least 5 percentage points worse than fixed 50% BTC;
3. net return trails fixed 50% BTC by at least 10 percentage points.

The investigation rule is part of the frozen contract and keeps being computed as written, but its
measured diagnostic power is nil: on the 2014–2026 reconstruction it fires on 56% of runs of the
healthy policy and on 47% of runs of an "always 100%" policy. The monitor therefore publishes the
numbers against the thresholds (`monitoring.health.performance_numbers`), and the page shows those
numbers rather than a bare status code.

These conditions raise a review; they never auto-recalibrate thresholds or auto-install policy v2.
Operational failures—stale public snapshots, policy-hash mismatch, an unreproducible decision,
failed critical coverage, a missing actionable target, or drift/missing files in the published HTML
and policy modules—pause the displayed action and open/update a GitHub incident through the
independent two-hour monitor.

Personal position sizing remains outside this contract; percentages retain their existing meaning as
a share of the user-defined BTC risk limit `B`.

## Policy v2 candidate (shadow, 2026-07-22; not installed)

Release 2.15.0 installed v3, which contains the v2 floor graduation; v2 and v3 were alternatives, so v2
is closed as a candidate. The section is kept as the record of its declaration; its line keeps running.

`btc-decision-suite-v2-candidate` ([`docs/policy-v2-candidate.mjs`](docs/policy-v2-candidate.mjs))
runs **in shadow only**, on top of the regime of the frozen v1 rules; the candidate's target,
its graduation state, the R1/R2/R3 review triad and the divergence record are published under
`monitoring.v2_candidate` / `monitoring.v2_review`, and its NAV is tracked as the
`policy_v2_shadow` strategy next to `static_theta`, a trailing mean of the policy's daily targets
kept for continuity. The honest timing null is `monitoring.timing_null` (see above).

The candidate changes exactly three things, each backed by the adversarial policy challenge of
2026-07-22 (76 agents; every high-confidence claim verified by two independent lenses):

1. **Directional resolution rule.** Risk-on transitions (the recovery floor) must be confirmed by
   UTC daily closes — the resolution the backtests actually tested; risk-off stays instant, where
   the hourly/daily gap works toward safety. v1 executed the floor on a single hourly tick, a
   semantics no backtest ever covered.
2. **Time-graduated recovery floor 40/60/80** by consecutive daily closes with the detector good
   (statistically indistinguishable from the instant 80 floor, p≈0.76, while removing the +60pp
   single-tick jump). Rejected with measurements, do not resurrect: strict `>0` legs (misses
   2019-03, fwd90 +222%), leg-count graduation (top rung never occurred in 14 years),
   dwell filters ≥5 days (cut fwd30 from +10.2% to +0.5%).
3. **Review triad R1/R2/R3** replacing v1's investigate/retirement rules, whose measured
   diagnostic power was zero and inverted (a broken "always 100%" policy alarmed *less* often than
   the healthy one; 44.5% false-alarm days). R1 protection test: in any 180d window where HODL
   drawdown ≤ −25%, the policy drawdown must stay ≤ 0.7× (historically 0% false alarms, 100% catch
   of disabled protection); R2 timing vs the honest null — a constant share equal to the policy's
   own time-weighted average exposure over the same 365d window (net-return gap ≥10pp AND
   excess-Sharpe gap ≥0.35 on closed days, both machine-evaluated; on the 2014–2026 reconstruction
   it catches delayed timing in 63% and inverted timing in 76% of runs at 22% false alarms and
   never fires on a constant share); R3 upside capture is published as a reference number and sets
   no status — it fired on 57% of healthy runs. Persistence is denominated in **review days**
   (UTC-day changes), never in collector invocations. Every criterion must pass a power test
   against broken variants — the power tests are part of the candidate's test suite.
   Revision 2 (2026-10-10) no longer uses `static_theta` in R2: until day 90 it was a lagged copy
   of the policy (average exposure 26.6% against 32.9%), which showed the timing shortfall as
   4.4pp instead of 8.0pp.

4. **Minimum interval between risk-off confirmations** (pre-declared 2026-07-28 after the 15-day
   production audit). v1 counts downgrade confirmation in *snapshots* ("2 in a row") while the
   cadence is irregular: median 59.7 min, but 66 of 464 observed intervals were under 10 minutes
   (dual scheduler, manual runs, push+dispatch). On 2026-07-24 this materialised — the move to
   "defensive" was confirmed in 24 minutes instead of the ~2 hours a normal cadence implies. v2
   requires the confirming risk-off snapshot to be at least `risk_off_min_confirm_minutes` (30)
   later than the **first counter snapshot of the streak** (revision 2, 2026-10-10: since
   2026-08-07 the cadence is 15 minutes, so "apart from the previous snapshot" was true on every
   run and a downgrade could never be confirmed; measured from the first counter snapshot an
   hourly cadence is never delayed and a 15-minute cadence confirms one run later);
   45 was considered and rejected (same benefit, less headroom over the observed cadence). This
   rule is **not executed by the shadow and does not affect its NAV** — verdict hysteresis lives in
   the frozen v1 section and the shadow rides on v1's published regime. Until a switch it is only
   declared, while `monitoring.shadow_hysteresis` accumulates forward evidence (how many downgrades
   were confirmed faster than the minimum). The threshold has a single source of truth in the
   candidate contract; the monitor maintains the counter itself, by the same definition.

The ladder, weights, gates and verdict hysteresis are unchanged; the mid-ladder values are hereby
documented as **ordinal, not optimal** (plateau: deteriorating 10–35 / transition 30–60 within
0.06 Sharpe in-sample) and must not be re-tuned on the same history. The capitulation floor in the
candidate additionally requires agreement of the 4-year and the **full available depth** MVRV
windows (no truncation; the deep window needs ≥1200 points and a last observation ≤5 days old —
otherwise it is honestly null and the floor falls back to the single 4-year window, i.e. v1
behavior, with `v2_candidate.inputs.deep_window_used` recording the state). The euphoria cap
stays single-window (a safety rule is not weakened). A day confirms the recovery detector only if
the detector is good at the day's **last observation and on the majority of its observations**
(strictly more than half; exactly half does not confirm) — a lone late-night tick cannot confirm a
day. The candidate's target, graduation state and deep
percentile are hashed into every decision-log record (`v2` block), so shadow evidence is
reproducible from the ledger.

**Pre-declared acceptance (switch to v2 requires all):** ≥90 shadow days counted from the shadow's
own birth (2026-07-22 09:03:56 UTC); shadow Sharpe ≥ v1 − 0.10 on the common window (closed UTC
days where both lines exist); ≥1 recovery episode observed in shadow — a run of consecutive days on
which the graduated floor held the shadow target above its ladder rung — or ≥180 days elapsed;
green tests and zero operational incidents attributable to the candidate; explicit owner approval
in a separate release.
**Falsified if** the shadow trails v1 by >0.25 Sharpe over ≥120 days — the candidate is then
rejected and the record kept. Shadow evidence never recalibrates v1.

The 2026-10-10 audit found three defects in how these criteria were *computed* (not in the criteria
themselves) and they are fixed: the episode counter required the shadow target to exceed the v1
target, which is impossible by construction (0 episodes were published against two actual ones);
shadow days were counted from the monitor's start rather than the shadow's; the Sharpe gap compared
lines over different windows (+0.40 published, +0.36 on the common window). With the counter fixed
the machine status reaches `switch_ready_pending_owner` on 2026-10-20 instead of 2027-01-15. That
status means "the pre-declared criteria are met"; it installs nothing. What the owner should weigh
before acting on it: 61% of the shadow's advantage over v1 was earned in the 22–24 July episode the
candidate was designed after, only two episodes began after its creation, and the noise of a Sharpe
gap over 90 days is 0.19 — at a true difference of zero the −0.10 threshold fails in 30% of cases.

## Policy v3 candidate (declared 2026-10-10; installed as the live suite by release 2.15.0)

This section is the candidate's declaration as it was written while it ran in shadow; it is kept
unchanged below as the record of what was installed and on what evidence. The pre-declared acceptance
at its end was **not** met in full — the 180-day criterion was waived by the owner (see "Decision
record, 2026-11-20" above). The line `policy_v3_shadow` keeps its own record since 2026-10-13 and
coincides with the live line after the release.

`btc-decision-suite-v3-candidate` ([`docs/policy-v3-candidate.mjs`](docs/policy-v3-candidate.mjs))
ran **in shadow only**, next to v2, while the live target was produced by frozen v1. It collects
what the 2026-10-10 audit showed to be measurement artifacts in the decision rule. The ladder
`0 / 5 / 20 / 45 / 95 / 100`, the ±20 block bands, the set of voting families, the gate tree with
the downgrade anchored on demand, the valuation gate, the macro-shock cap and the 40% capitulation
floor are unchanged.

| Rule | v1 | v3 candidate | Why |
|---|---|---|---|
| Clock | every snapshot (15 minutes since 2026-08-07): downgrade after 2 snapshots, upgrade after 48 hours and ≥12 snapshots without a single counter snapshot | once per UTC day, on the first snapshot at or after 06:00 UTC: worse — on that fix, better — on the second consecutive fix with the same candidate; emergency is immediate | the backtest evaluated the regime daily; in production the meaning of the hysteresis changed with the collector's cadence, and 12 one-or-two-snapshot flips in 83 days reset a running upgrade seven times |
| Hashrate leg | last daily point vs the point 90 days earlier | 30-day mean vs the 30-day mean ending 90 days earlier | one daily estimate carries 8% noise, a difference of two — 12% against a 10pp scale step |
| Exchange flow leg | FlowIn − FlowOut over 7 days | 7-day change of the exchange balance; revision 2 (2026-11-09): 7-day sum of the repaired daily flow, so a relabelling jump is not a week's inflow — the same leg v1 reads since the data repair above | since 2026-05-05 the provider's flows diverge from its own balance every day in one direction |
| "Cheap" valuation (+1 score, recovery anchor, capitulation floor) | one rolling 4-year window | agreement of the 4-year window and the full history since 2010; honest fallback to one window if the deep series is short or stale | the 2022 bottom leaves the 4-year window by January 2027 and the thresholds rise with no change in the market |
| Trend | live price against averages that include today's unclosed candle | last closed day — the same age as MVRV | the floor was switched on by inputs of different ages |
| Recovery floor | 80% on a single snapshot | 40 / 60 / 80 by consecutive fixes with the detector good (the v2 graduation) | one reading should not move the target by 60pp |
| Euphoria cap, distribution detector | present | removed | neither can fire by construction |

**What history says, and what it cannot say.** Evidence, as for every rule here, is the same
2013–2026 reconstruction the policy was calibrated on (10 bps per full turnover): it describes, it
does not prove. Two tables are kept, because they answer different questions; all numbers are annual
return / excess Sharpe / max drawdown.

*The archive's daily grid* (`backtest/eval6.mjs`: an observation is known on the day it is dated,
a decision trades on the next close) — since 2013, since 2018-06 and in the ETF era (2024-03+):
v1 — 43.0 / 1.39 / −40.8, 33.7 / 1.15 / −40.8, 17.5 / 0.74 / −15.5; the candidate —
43.0 / 1.41 / −40.4, 33.2 / 1.16 / −38.6, 17.4 / 0.75 / −15.5. On the convention v1 was fitted with,
the two are indistinguishable.

*The candidate's own clock* (`backtest/eval7.mjs`: the position changes at the 06:00 UTC fix by
hourly prices; macro inputs and the CFTC report become available when they are published, as in
production) — since 2018-06 and in the ETF era: v1's own rules on the same daily fix —
42.3 / 1.37 / −33.7 and 21.4 / 0.91 / −15.8; the candidate — 40.3 / 1.34 / −28.1 and
20.9 / 0.90 / −14.8. On the same clock the candidate gives up about 2pp a year since 2018 and takes
a drawdown shallower by 5.6pp; in the ETF era the difference is half a point. The cost is two-window
valuation (−2.5pp a year, drawdown −28.5 against −33.7) and the graduated floor (−0.9pp); the other
changes are neutral. The composition was chosen by the logic of measurement, not by the best
result: v1 was calibrated on this history, the candidate was not fitted to it. Its case is not past
return but that the rule stops depending on the collector's cadence, on the noise of one point, on
an inconsistent series and on a window that loses the 2022 bottom in 2027 — and that is testable
only forward. Most of the gap between the two tables' v1 rows (33.7 → 42.3) is execution time,
which a daily fix gives to any rule set; whether a daily clock beats v1's 15-minute clock cannot be
read from history at all — there is no intraday history of the inputs — and is measured only
forward, by `v1_daily_close`.

On the 83 live days (2026-07-19 … 10-10) the candidate would have returned +4.0% against +1.4% for
v1, with turnover 175% against 545%; the daily clock alone (`v1_daily_close`) gives +3.9%, so on
this window the rule changes add nothing on top of the clock. It met both large moves of
that window at a 20% share, as v1 did. The numbers are reproducible with `backtest/eval6.mjs`,
`backtest/eval7.mjs`, `scripts/variants-history.mjs` and `scripts/variants-replay.mjs`; the full
decision record lives in the contract module.

**Why 06:00 UTC, and what it reads.** By 06:00 UTC yesterday's MVRV, exchange balance and the closed daily
candle are in. ETF flows are not: they arrive at 10:40–12:00 UTC the next day, Friday's on Monday, so the fix
reads them a day older (since 2026-11-10 they made it in 2 days of 40). A decision at 12:30 UTC would have
given another target on 23 days of 1,027, so the hour stays. Macro inputs on the fix are older than the closed day: daily
FRED series for a business day are published on the next business day (VIX and credit spreads in
the 14th–16th hour UTC, H.15 rates in the 21st; an hour later in winter), so on Sunday and Monday
the fix reads Thursday's values; the broad dollar index is published once a week, on Mondays, and
is 3–10 days old. The observation dates are published with every fix
(`monitoring.v3_candidate.inputs.observed`), and a stress input more than four days behind the
closed day is flagged. The hour was checked on history with hourly prices and the publication
calendar (candidate since 2018-06): fix at 06:00 — 40.3 / 1.34 / −28.1; at 12:00 —
39.3 / 1.32 / −28.4; at 18:00 — 34.4 / 1.18 / −36.9; at 23:00, after the rates are out, —
35.9 / 1.23 / −34.3. An early fix with older macro beats a late fix with fresher macro. Macro age
is not free: with macro known on its observation date the 06:00 fix would give 41.2 / 1.37 / −30.7,
and 24.6% a year against 20.9% in the ETF era; most of that is the weekly publication of the dollar
index. The same staleness applies to live v1, whose reconstruction read the index as a daily series; a
daily dollar measure is the natural next repair of the macro block and is not part of this candidate. On the 83 live days the hour of the fix alone moved the result of `v1_daily_close` from
+0.1% to +9.2%: one window cannot rank fix hours.

Rejected with measurements, do not resurrect inside the candidate:

- **CFTC family not voting.** On the archive's daily grid the policy without the family is better
  in every window (40.9 / 1.37 against 33.7 / 1.15 since 2018-06) — but the archive dates the
  report by its cut-off day, and it is published three days later. On the candidate's clock with
  the report available after publication: 44.3 / 1.45 / −37.7 against 42.3 / 1.37 / −33.7 since
  2018-06, and 20.2 / 0.83 against 21.4 / 0.91 in the ETF era. Shifting the report by 0–14 days
  moves the result of v1's rules from 41.0% to 47.3% a year since 2018-06 and from 16.7% to 23.6%
  in the ETF era — more than the presence of the vote itself. History does not identify the
  family's contribution; in the candidate it votes as in v1, and the hypothesis runs as the
  separate line `v1_no_cftc`.
- Keeping the recovery floor after the valuation anchor is lost (Sharpe not higher in any window —
  it runs as the separate line `v1_floor_handoff`); requiring a strictly positive confirmation leg
  (no gain; loses March 2019); moving the downgrade anchor from demand to macro (Sharpe 1.07–1.16
  against 1.15).

Three **attribution lines** run beside the candidate, each changing exactly one rule of v1, so that
forward evidence shows what each change is worth on its own: `v1_daily_close` (the daily clock
only), `v1_floor_handoff` (the 80% floor stays while at least two confirmations hold and there is
no macro shock, even after valuation recovers), `v1_no_cftc` (CFTC not voting).

**Pre-declared acceptance (switch to v3 requires all):** ≥180 shadow days; ≥3 episodes in which the
candidate's target differed from `v1_daily_close` — v1's rules on the same clock (runs of daily
rows; against `policy_v1` itself a daily line diverges on every intraday change of v1's target, and
the clock alone would satisfy the count: on the 83 live days `v1_daily_close` diverged from v1 in
6 episodes without any rule change, the candidate diverged from `v1_daily_close` in 6); the
candidate's timing component against its own constant share not worse than v1's on the common
window; maximum drawdown deeper than v1's by no more than 5pp; green tests and zero operational
incidents attributable to the candidate; explicit owner approval in a separate release.
**Falsified if** the candidate's net return trails v1 by more than 10pp over a common window of
≥180 days. A Sharpe-gap criterion is deliberately absent (see the noise figure above).
v2 and v3 are alternatives, not stages: at most one of them replaces v1, and v3 already contains
the v2 floor graduation.

**Operational properties of the shadow lines.** The monitor executes a target only when the
decision passes the panel's display gate. This includes the emergency override: when it coincides
with failed critical coverage, the action gate hides the target; the dashboard prints both facts —
the market-integrity breach and the missing inputs — and gives no instruction, and the monitor
holds the previous share: it tracks what the panel told the owner to do. Whether the emergency
override should bypass the quality gate is a rule of the frozen v1 action gate, not of the monitor. A run of the previous release (a rollback) leaves a gap in the accounting of the
lines introduced with v2.14.0; on return they are restarted from that moment
(`monitoring.line_restarts`), and the candidate's 180 shadow days are counted anew.

## Trend lines (shadow, 2026-11-20)

Two observation-only lines run in the forward monitor since the 2026-11-20 audit (the comparisons below with "policy v1" are with the rules of suite v1)
([`scripts/monitor-trend-lines-v1.mjs`](scripts/monitor-trend-lines-v1.mjs), published under
`monitoring.trend_lines`). They read nothing from the live decision and write nothing to the
decision log; a failure of their calculation leaves a record in `monitoring.optional_errors` and the
lines hold their previous share.

- `trend_ma3` — a benchmark: the BTC share equals the fraction of the 50-, 100- and 200-day moving
  averages that the last daily close is at or above (0, ⅓, ⅔ or 1).
- `trend_demand_b1` — a candidate: the same share times a demand brake (the block score of the ETF,
  stablecoin and exchange-supply families: 1 at a score of 0 or higher, 0.5 at −20 or lower, linear in
  between; the CFTC family is not part of it), and times 0.25 while both the macro and the demand block
  are at or below −20.

Both decide once per UTC day, on the first snapshot at or after 06:00 UTC, from closed daily candles;
the family scores are the ones the frozen v1 scoring produced on that snapshot. The display gate does
not apply to them, as it does not apply to the other benchmarks.

**Why they exist.** On the 2013–2026 reconstruction (decision on the daily close, trade on the next
close, 10 bps per full turnover) policy v1 is statistically indistinguishable from `trend_ma3` by
excess Sharpe since 2018-06 (1.12 against 1.01; in a 60-day block bootstrap v1 is not better in 25–36%
of resamples), while v1 was calibrated on that history and the benchmark was not. A benchmark the
policy cannot be told apart from belongs next to it in the forward record. The demand brake is the
one addition that improved the benchmark in every check: excess Sharpe higher and drawdown shallower
in 18 of 18 comparisons (six sets of averages × three windows, including 2013–2018-05), and BTC's
return on up-trend days lower with adverse demand in each of four eras since 2013.

Annual return / excess Sharpe / max drawdown:

| Window | `trend_ma3` | `trend_demand_b1` | policy v1 | buy & hold |
|---|---|---|---|---|
| 2018-06 … 2026-11 | 43.1 / 1.01 / −46.4 | 46.7 / 1.22 / −42.5 | 32.2 / 1.12 / −40.8 | 28.3 / 0.67 / −76.7 |
| 2013 … 2018-05 | 229.3 / 1.95 / −70.6 | 174.3 / 2.20 / −47.8 | 58.2 / 1.70 / −39.9 | 220.7 / 1.72 / −84.9 |
| ETF era, 2024-03 … | 7.6 / 0.25 / −32.8 | 13.4 / 0.44 / −22.0 | 15.8 / 0.68 / −15.5 | 0.4 / 0.15 / −53.1 |

**What this is not.** It is not evidence: the candidate was found on the same history it is scored
on, in a second pass, as the best of about a dozen variants; exchange flows before 2018 use today's
address labelling. A three-axis rule (trend, macro and valuation as fixed shares of the allocation)
was tested first and rejected — it does not beat `trend_ma3`; an "early entry on cheap valuation"
rule was tested and added nothing. Do not resurrect either without new evidence. Against v1 the
candidate is a different risk profile rather than an improvement: it captured 71% of BTC's gain in
rising years against 33%, lost 11% on average in falling years against 4%, and is behind v1 in the
ETF era. Its known weaknesses are execution delay (a second day costs about 9pp a year) and turnover
(about 1,660% a year).

**Declared statement** (no machine status is attached to it): on a common window of at least 365
days `trend_demand_b1` has excess Sharpe not lower and drawdown not deeper than `trend_ma3`. The
lines carry no acceptance criteria and install nothing; replacing the live policy remains a separate
release with the owner's approval.

## Shadow layer: declared statements

Each of the eight non-voting cards has one statement declared in advance
([`docs/shadow-hypotheses-v1.mjs`](docs/shadow-hypotheses-v1.mjs), 2026-10-10): a condition on the
card's value, a horizon and the expected sign of the difference in BTC forward return between days
when the condition holds and days when it does not. Card values are written into the monitor's
daily rows, and `monitoring.shadow_evidence` keeps the count — days, completed observations, mean
forward return for both groups, number of non-overlapping blocks. `gold_axis` has no directional
statement. The monitor only counts; no vote is granted or withdrawn by this tally. The short-term
verdict, which no backtest could reconstruct, is scored the same way: `monitoring.tactical_forward`
holds the 7-day forward return of BTC by tactical state.
