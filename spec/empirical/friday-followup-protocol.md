# The Friday Release: after the cutoff — registration v1

In-repository registration, before collecting the extension. Historical
[protocol and results](friday-release.md) and [observations](friday-release-registered.json)
stay separate. No real-world rates. All contrasts are intervention minus
reference, on identical enterprise tapes. The independent unit is the
enterprise, **not** the incident, employee, week or policy.

## Hypotheses and estimands

1. Friday 15:00 UTC through Monday 00:00 restrictions reduce exposure less
   after draining the arrival cohort than at week 12. Primary: change in
   the paired cutoff effect (closed minus fixed customer-minutes). Also
   report both signed effects, not a percentage if the fixed benefit is
   nonpositive. Match infrastructure by identity. Count release candidates
   before conditioning on deployment; late onset is not prevention.
2. Continuous monitoring advances acknowledgment more than containment
   without authority. Compare both times and monitor × authority exposure.
3. One extra scheduled Friday hour has unequal returns by response stage.
   Compare customer-minutes and verification delay per added slot.
4. Delegated, bounded holds substitute only partially for on-call service.
   Compare exposure and debt; a hold does not count as recovery.
5. Recurring call erodes delivery versus the same allocation with fatigue
   feedback disabled. Compare first and last four measured weeks. Define
   reversal as worse net loss than local in the last window after a gain
   in the first. Do not assume a crossover.
6. Faster evidence and staffing interact; downstream waits can grow.
   Compare both with and without authority. Test whether a selected
   policy's gains over local survive correlated bursts.

Opposite or zero differences count against directional predictions.
Report descriptive paired 95% block-normal intervals; no significance
search or multiplicity claims. Kaplan–Meier from activation to verified
recovery, events before tied censoring; integrate to 168 hours, withhold
unsupported means. Compare within block by origin; report available pairs.
Late activation and administrative censoring may be informative.

## Frozen design and stopping

- Bridge: continue only the original mixed continuous and cutoff enterprises
  (112 through 139 by 3) with unchanged input, start, warm-up and dispatch.
  Check week 12 exposure and week 14 recoveries against the archive.
  Follow every submitted candidate and infrastructure case to verification,
  retaining unfinished work at a 52-week safety cap. Do not silently extend
  budgets, repair failed checks or declare non-deployment prevention.
- Independent hourly extension: two warm-up weeks, arrivals through week
  12, read at 12 and 14 and drain to completion (cap 52); separately
  continue arrivals through week 26. Keep pending changes, active population,
  unresolved incidents, deferred repairs and rest debt at boundaries.
  Use the [recipe](../../public/cracktro/studies/friday-followup.json)
  on seeds 701–712. Seed 42 is demonstration only.
- Mechanisms on the first eight development enterprises: full binary cross
  of monitoring, investigation, authority, operators, emergency exemption,
  staggered shifts, structured transfer and delegation under cutoff.
  Report main and pairwise difference-in-differences averaged over other
  factors. Cross desk × authority with all 16 combinations of coverage
  (65/100%), ingestion (8/0 h), retention (6/168 h), query attention
  (1/4 records). Compare equal headcount, scheduled hours and price
  reallocations. Add one Friday 17:00 local slot per week separately for
  monitoring, triage, investigation, authorization, containment, repair,
  deployment and verification. Measure over the continuous path.
- Monte Carlo: independent forecast streams `friday-dev` (16 enterprises),
  `friday-validation` (1,000) and `friday-stress` (64). Draw equiprobable
  enterprise sizes, dependency concentration, volume, severity mix, staffing,
  incident clustering, holidays and UTC offsets; force high demand,
  concentrated severe bursts and holidays for stress. Fixed budgets, no
  interim stopping, replacement or tuning on validation. Precision targets:
  95% half-width ≤ .035 for enterprise risks and ≤ 10% of local mean for
  paired exposure. Report misses. Require 100 blocks for p95 and CVaR95,
  1,000 for p99. Report recovery tails on a preassigned infrastructure
  sentinel, not just completed cases. Objectives: verified within 72 h,
  backlog strictly rising at four consecutive weekly cuts, two or more
  simultaneous desk demands exhausting staffed capacity.
- Search on development only: RepoTown hill search, seed `friday-hill`,
  two restarts, at most 32 proposals plus reference, binary switches above
  plus cutoff. Minimize illustrative loss: exposure / 100,000 + severe
  exposure / 100,000 + expenditure / 100 + fatigue-hours / 100 + outstanding
  rest hours − ordinary deliveries. Show the nondominated set on the six
  **unweighted** dimensions. Freeze the highest scoring point (first tie)
  before validation. Compare to local, Friday restriction, continuous
  monitoring, bounded automation and rotating call; no automatic adoption.

Retain seed-level vectors, policies and deterministic replay code. Re-run
the entire affected panel after implementation errors, documenting changes;
never pool partial runs. Estimates from the hourly abstraction do not
replace the original portfolio estimates.
