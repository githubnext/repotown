# After the cutoff — The Friday Release extension (ODD+D)

## Purpose and patterns

Can the same enterprise appear safer just by postponing work? See the
[registration](friday-followup-protocol.md) for hypotheses, decisions,
budgets and rejection criteria. Do not combine these observations with
the [original study](friday-release.md).

## Entities, state and scales

The [bridge](../../scripts/friday-cohort.mjs) continues the original two
mixed portfolio arms at their original resolution, including the original
weekend work, capacity and incident labels. The independent
[hourly model](../../public/cracktro/studies/friday-followup-model.js)
uses aggregate work queues instead of a full portfolio so the factorial
and forecast can share a large matched design. Neither models a real
company. Units: elapsed hours, customer-minutes, scheduled or worked
person-hours and illustrative cost units. An overlapping service counts
once per hour. Exposure ends at containment, not acknowledgment. Severe
exposure is a subset, not an extra population.

## Processes and scheduling

Start at the original Friday 16:00 UTC. Generate the exogenous tape first.
At each hour admit arrivals, apply rest, read available observations,
dispatch response before ordinary work, integrate exposure and complete
service at the next boundary. A release incident cannot activate until
deployment. Infrastructure incidents do not wait for a release. Security
and ordinary work share employees. Deployment windows affect new changes
and repairs unless an explicit repair exemption applies. A hold neither
deploys a fix nor verifies recovery.

## Decisions and emergence

Humans respond to independent reports and collected receipts, not a future
deployment, missing record, private fault label or the grader's exposure.
Attention, verification and escalation depend on prior experience, trust,
fatigue and queued work. Requested second opinions consume another
employee's time. Only configured delegation can bypass human authorization.
Standby and interruptions are not free. Off-duty service creates rest
debt; fatigue persists across week boundaries. The no-feedback and
fixed-decision arms are mechanisms checks, not recommended policies.

## Initialization and inputs

Empty queues, no debt, neutral trust. Use the [recipe](../../public/cracktro/studies/friday-followup.json)
and [worker](../../public/cracktro/studies/friday-followup.js) for matched
weekly snapshots. All rates, costs and objectives are assumptions. Demand
and observation randomness are addressed by enterprise and event rather
than consumed in dispatch order. Calendar and cohort views share the same
prefix. Closed intake does not stop already submitted changes, evidence,
response or repair work.

## Submodels

Independent witness matching comes from the response desk, discretionary
review from the Trusted Maintainer, collection and belief revision from
The Blind Investigator. [Temporal analysis](../../src/engine/temporal-analysis.js)
keeps simultaneous prerequisites as ties and replays full queues; saved
hours are not additive. Survival is conditional on activation. The
observation horizon, not a synthetic completion, right-censors a wait.

### Input levels and decision rules

- One risky candidate and one infrastructure event a week, uniform within
  week except the second event in week 4 (Friday 14:00 UTC). In clustered
  enterprises, 45% of weeks add three simultaneous infrastructure cases.
  Forecast levels: 2/5 services of 250 customers; .25/.85 chance an
  infrastructure event hits all; 22/66 ordinary changes per week (half in
  the first 65 h); .2/.65 severe; 2/3 investigators, two engineers and two
  operators; bursts and every-sixth-week Monday holiday on/off; UTC offsets
  −5/0/+8. Stress fixes the high adverse levels except staffing and zone.
  The recipe uses two services, .5 shared, 22 changes, .35 severe,
  two investigators, no clusters or holidays, UTC. An independent advisory
  at +16 h for 25% of candidates, **if monitored before deployment**,
  triggers three hours of preventive repair. Only shipping the corrected
  candidate counts as prevention. This mechanism is absent from the bridge.
- Local employees work weekdays 09–17. Stagger moves all but the first
  investigator six hours later. Rotation adds one off-shift role per team,
  alternating weekly. One standby hour costs .25, service outside schedule
  costs another 2 and creates one hour of rest. Scheduled time costs 1.
  Hire one full shift on each team in turn for equal planned cost, headcount
  and labor; compare realized costs separately. Per clock hour monitoring
  costs .05 or .2, collection coverage × retention hours / 1680, attention
  .02 per record, delegation .25 and structured handoff .1.
- Ordinary and candidate work take one engineer review and one operator
  deployment. Response has priority; FIFO within class. Four potential
  records at +1/2/3/4 h: two reports, manifest and scope. Independent
  customer reports at +12/24 h remain available even after telemetry
  expires. Default complete, no lag, seven-day retention, four receipts.
  Two distinct witnesses and origins gate one hour of triage. A failed
  discretionary escalation adds two hours to two-hour investigation.
  Missing manifest adds an authorization hour. Bounded holds require
  manifest, scope and confidence ≥.8. Otherwise the investigator decides
  whether to page based on confidence, attribution, fatigue and learned
  experience. A human approval takes one hour; independent review another;
  emergency override requires explicit permission and sufficient evidence
  or a cross-check. Containment takes one desk hour, repair two or five
  engineer hours plus two if scope is unclear. After deployment verification
  takes one desk hour, plus three for a manual probe if no healthy receipt.
  Observed exposure credits the reporting service from detection and the
  wider population only after successful scoping.
- Shift transfers cost an hour and can lose context unless structured.
  Fatigue rises .25 per scheduled service hour or 3 per interruption,
  capped at 12; idle hours subtract .15 and rest subtracts 1. Above or
  at 6 every third slot loses productivity. Completed investigations inform
  trust; each verified case adds .01 to learned paging willingness (cap .2).
  Measure fatigue as integrated score-hours. The rested ablation removes
  both fatigue and compensatory time, not payroll or standby. Weekly debt
  is remaining compensatory hours. Employee weights are illustrative,
  not monetary valuations of human welfare.

  ## Current-engine replay and exploratory handoff policy

  ```sh
  npm run build
  node scripts/study.mjs run friday-followup --jobs 1 > followup-replay.jsonl
  cmp followup-replay.jsonl spec/empirical/friday-followup-registered.jsonl
  node scripts/incident-sensitivity.mjs friday-followup followup-replay.jsonl
  ```

  The 120 worker rows at `84e69f2c` (Node 26.15.1) matched the registered
  file byte for byte. Across seeds 701–712, Local versus Friday cutoff
  averaged 10,488,750 versus 10,422,500 customer-minutes at week 12,
  10,996,250 versus 10,871,250 after draining those arrivals, and
  24,393,750 versus 23,817,500 on the separate 26-week stream. Neither
  arm left cohort incidents pending. These are **extension** enterprises,
  not the original ten-enterprise bridge below. This refresh does not
  rerun the secondary factorials, forecast or optimization.

  **Exploratory, 24 additional trials.** Enable structured handoffs on
  the same rotating schedules. This removes the transfer hour and context
  loss, adding .1 cost unit per clock hour. With fatigue and rest, 26-week
  exposure fell from 14,115,000 to 13,762,500 customer-minutes (11 lower,
  one tie), while mean cost rose 427.8 units. With both fatigue and rest
  disabled it fell from 12,352,500 to 12,286,250 (nine lower, three ties),
  at 428.8 additional units. Neither comparison changed ordinary deliveries.
  The smaller saving in the ablation cannot isolate fatigue from rest.

  ## Findings

  **The cutoff reduced exposure on the original tapes, but not by
  preventing incidents.** All 120 candidates in each arm eventually shipped
  and activated. Delaying them changed *when* responders could act. The same
  restriction that shortened exposure delayed verified recovery.

  ### 1. Does the Friday effect survive completion?

  Yes in the original ten paired enterprises. The
  [bridge](friday-followup-bridge.jsonl) reproduces the historical fixed
  exposure and week-14 incident milestones. No new units of replication
  were added. All 24 cases per enterprise, including warm-up, reached
  verified recovery by weeks 16–18. The following exposure sums start
  **after warm-up**, include carry-in and count overlapping service
  populations once. Intervals here are the extension's paired normal
  intervals, **not** replacements for the published bootstrap.

  | Cut | Continuous | Friday | Paired change (95% interval), million customer-minutes |
  | --- | ---: | ---: | ---: |
  | Week 12 | 25.926 M | 24.441 M | −1.485 (−2.766, −0.204) |
  | Week 14 | 28.982 M | 27.281 M | −1.701 (−3.247, −0.155) |
  | Drained | 32.805 M | 30.995 M | −1.811 (−3.231, −0.390) |

  Two lifetime checks reconstruct the service union directly from the
  archived intervals. Including **all hours**, the contrast was −1.859 M
  (−3.271, −0.446). Including only submissions from weeks 3–12 and their
  entire lives, it was −1.332 M (−2.510, −0.154). On the 120 matched
  infrastructure incidents, mean time to containment differed by −.03 h,
  but verification took **120.18 h longer**. The 120 release incidents
  started 132.18 h later on average; after activation containment took
  8.57 h less and verification 59.89 h more. These are descriptive matched
  times, not additive contributions to the service union.

  At week 12, continuous versus cutoff left 6.2 vs 6.8 dormant candidates,
  9.8 vs 10.8 unresolved incidents, 175 vs 300 customers still exposed,
  174.3 vs 193.4 unreleased changes and 9.4 vs 10.0 deferred fixes per
  enterprise. At week 14 there were still 7.9 vs 9.6 deferred fixes.
  Both arms drained to zero, including outstanding rest. Status inventories
  include warm-up work; the historical stage counts instead use measured
  onsets.

  The [survival curves](friday-followup-results.json) retain events, risk
  sets and censors at each time. The registered 168 h restricted mean
  was **too short** to differentiate most original recoveries. At week 14
  it was 168 h for both origins and both policies; after draining, the
  paired release difference was +.93 h (−.47, +2.34). Do not infer equal
  long-run performance. The separate 12-block hourly comparison gave
  −.066 M at week 12 and −.125 M after draining (−.283, +.033); one of 144
  candidates in each arm was corrected before shipping. This smaller
  model does not establish a universal benefit.

  ### 2. Does monitoring help without authority?

  Somewhat. On 1,000 held-out enterprises monitoring alone reduced exposure
  by .684 M (.644–.723 M saved), while **observed** exposure increased
  from 26.410 M to 28.576 M. Preventive corrections rose from .40 to 2.56.
  On matched infrastructure arrivals with a week of possible observation,
  restricted acknowledgment improved by .03 h, containment by .11 h.
  The predicted larger acknowledgment gain did not hold in this comparison.
  In the full staffing factorial the monitor × desk interaction was −4.94 M
  and desk × authority −2.91 M. Moving only the desk increased cumulative
  authorization waiting by 190 h on average over other switches.

  In the separate information factorial, changing from eight hours of lag
  to none saved 12.93 M on average; long retention saved 9.75 M, full
  coverage 3.86 M and four receipts rather than one 8.64 M. These effects
  are **not additive**: when ingestion takes eight hours a six-hour record
  is already gone. The ingestion × retention contrast was +16.00 M.
  The desk × coverage contrast was −.45 M (−.92, +.01), not decisive
  evidence of complementarity. With telemetry varied, a rotating desk
  added 816 h of cumulative authority waiting. Better detection can move
  the queue rather than eliminate it.

  ### 3. Which additional hour helped most?

  For a single **Friday 17:00 local** slot repeated 26 times, containment
  saved the most exposure. These are local finite differences on eight
  development enterprises, not a ranking of whole departments.

  | Extra slot | Change in customer-minutes per offered hour | Change in restricted mean verification hours per slot |
  | --- | ---: | ---: |
  | Monitor | 0 | 0 |
  | Triage | +3,029 | +.0070 |
  | Investigation | +4,543 | +.0108 |
  | Authorization | −3,822 | +.0003 |
  | Containment | −47,668 | −.0030 |
  | Repair | +7,716 | +.0121 |
  | Deployment | +216 | −.0001 |
  | Verification | −72 | −.0457 |

  Only containment's descriptive exposure interval excluded zero
  (−91,068 to −4,268). An unused slot need not affect exposure. At fixed
  headcount and hours, staggering shifts left exposure unchanged but
  shortened verification 1.77 h. At equal incremental headcount, scheduled
  labor (7,810 h total) and cost (8,814.64 total), adding an engineer gave
  45.89 M exposure vs 47.45 M for the desk or 48.77 M for operations.
  Each comparison uses the same demand. Standby is not counted as free
  labor in comparisons to local.

  ### 4. Can a bounded hold replace call?

  Partly. With a continuous monitor and local humans, bounded holds reduced
  exposure to 30.77 M vs 28.33 M for rotating call. They cost less
  (9,386 vs 11,271 units), but the Friday sentinel missed verified recovery
  within 72 h in 86.2% vs 59.9% of enterprises. A scoped hold is not
  permission to deploy. With discretionary review, the local recipe
  averaged 16.75 second opinions and 24.39 M exposure vs zero and 23.27 M
  under fixed decisions. This is a bundled decision contrast, not the
  isolated cost of a second opinion.

  ### 5. When does fatigue outweigh the initial gain?

  There was no common crossover by week 26. Call's mean loss advantage
  over local fell from 16.40 units in weeks 3–6 to 15.87 in weeks 23–26.
  **19.6% of all validation pairs** gained early and lost late. This
  combines changing incident mix and costs; it does not attribute every
  reversal to fatigue. Against the same call schedule without fatigue
  and rest feedback, recurring duties added 4.70 M exposure (4.46–4.95)
  and displaced 1.64 early and 2.10 late deliveries. Call averaged 18,081
  fatigue score-hours vs 6,826 local. An accumulating workload need not
  show up in the rest balance on Friday afternoon.

  ### 6. Which policies held up during bursts?

  The [development search](friday-followup-development.json) visited 32
  distinct settings including the reference (cached proposals can repeat
  across restarts). Twenty-five were nondominated. Point 30 combined
  continuous releases and monitoring, staggered rotating desk, structured
  transfer and bounded holds, **without** rotating approval or operations.
  Its emergency flag is inert with continuous releases. The six-dimensional
  frontier, trial vectors, weights and paths are archived. This is a
  selection among tested allocations, not a global optimum.

  **Held-out forecast** (1,000 independent blocks, weeks 3–26 exposure;
  customer-minutes in millions). Tail means integrate the worst 5%. The
  72-hour objective and recovery times use the same week-4 infrastructure
  sentinel, not the first successful incident. Growth is three consecutive
  increases at the last four cuts. Saturation is at least one measured
  hour with two or more desk demands exhausting nonzero staffed capacity.

  | Policy | Mean | p95 | p99 | CVaR95 | Recovery p95 / p99, h | Late | Growth | Saturation |
  | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
  | Local | 43.54 | 81.32 | 93.83 | 89.56 | 97 / 109 | 100% | 5.3% | 88.5% |
  | Cutoff | 42.61 | 79.63 | 94.87 | 88.60 | 97 / 109 | 100% | 21.1% | 90.5% |
  | Monitor | 42.86 | 80.12 | 92.56 | 88.55 | 97 / 108 | 100% | 4.9% | 87.2% |
  | Bounded | 30.77 | 57.58 | 68.94 | 65.07 | 94 / 100 | 86.2% | 2.3% | 81.3% |
  | Call | 28.33 | 56.89 | 68.04 | 63.31 | 81 / 99 | 59.9% | 5.5% | 99.3% |
  | Selected | 9.98 | 21.53 | 25.22 | 23.93 | 78 / 79 | 36.2% | 1.7% | 99.7% |

  The selected point saved 33.56 M vs local (32.69–34.43 M), reduced
  severe exposure from 21.94 M to 5.06 M and delivered 1,156 vs 1,128
  ordinary changes, at 10,904 vs 7,639 units and 11,992 vs 6,826 fatigue
  score-hours. Under [64 stress blocks](friday-followup-forecast.json),
  exposure was 20.29 M vs 56.18 M on call, 57.19 M bounded and 83.02 M
  local. Even the selected point missed 56.25% of sentinel objectives,
  and all stress enterprises saturated. Validation met both precision
  targets; stress missed the risk target and supports no tail estimates.

  **Exploratory failure case, not used for selection:** replaying those
  same stress inputs with [all receipts expired at ingestion](friday-followup-outage.json)
  removed the selected point's exposure advantage over call: 122.73 M vs
  119.79 M (local 141.69 M). No automated hold had sufficient scope.
  The selected point still cost less in the chosen composite loss.

  ### 7. How much improvement came from the boundary?

  The primary change in the original paired effect was **−325,500**
  customer-minutes (−1,087,295 to +436,295). The point estimate goes
  against the displacement hypothesis: truncation *understated* the
  post-warm-up benefit by 22% of the fixed benefit, with considerable
  uncertainty. It did hide six additional dormant candidates across the ten
  cutoff enterprises. Keeping only submissions after warm-up changes the
  population as well as the window; do not label that difference censoring.
  The continuing forecast is also not lifetime risk. In exploratory UTC+8
  strata the freeze missed all local operating hours and changed nothing;
  in UTC−5 it saved 2.53 M but displaced 40.28 deliveries. At high volume
  the cutoff increased mean composite loss by 11.76 units.

  ## Reproduction and limits

  Use a built checkout. The [registered worker observations](friday-followup-registered.jsonl),
  [cohorts](friday-followup-cohorts.json), bridge, search, validation and
  [reduction](friday-followup-results.json) are separate from the original
  archive. `metrics` gives vector order; masks vary the first listed factor
  fastest. The [runner](../../scripts/friday-followup.mjs) uses the existing
  Monte Carlo generator, addressable event streams, hill search and Pareto
  routine. [Reduction](../../scripts/friday-results.mjs) checks complete
  matched panels and arm/seed alignment. Reproduce without overwriting the
  published evidence (the forecast reads the archived development winner):

  ```sh
  npm run build
  node scripts/friday-cohort.mjs | cmp - spec/empirical/friday-followup-bridge.jsonl
  node scripts/study.mjs run friday-followup --jobs 2 | cmp - spec/empirical/friday-followup-registered.jsonl
  node scripts/friday-followup.mjs cohorts | cmp - spec/empirical/friday-followup-cohorts.json
  node scripts/friday-followup.mjs development | cmp - spec/empirical/friday-followup-development.json
  node scripts/friday-followup.mjs forecast | cmp - spec/empirical/friday-followup-forecast.json
  node scripts/friday-followup.mjs missingEvidence | cmp - spec/empirical/friday-followup-outage.json
  node scripts/friday-results.mjs | cmp - spec/empirical/friday-followup-results.json
  ```

  Play the [slide](../../public/cracktro/deck/com-friday-followup.js) or
  open `/friday-release.html?extension=1&base=desk`. Change only after-hours
  authority. Week 4 has evidence, not a resolution. At week 5 trace the
  two different binding waits. The calendar's tails use 100 fresh demo
  enterprises at recipe input levels, not the heterogeneous forecast.

  This is simulation evidence, not advice about real incidents. The hourly
  model aggregates reviews and production work, uses independent reported
  origins rather than simulating messages, and omits benign traffic,
  misleading advisories, false holds, outages of the support channel,
  staff turnover and changing attacker behavior. It models missing
  attribution, not competing suspected causes. Scheduled capacity is not
  utilization. Extreme quantiles rest on very few observations. Normal
  intervals can be poor for eight or ten blocks and boundary probabilities.
  A fixed clock with no daylight saving, finite 26-week trajectories and a
  terminal growth indicator do not establish equilibrium. The risk score
  weights are judgments; minimizing them need not minimize customer harm.

  For **The Shared Build** and **The Agent Arms Race**, pass an immutable
  demand tape and fresh dispatcher to `replayConstraints`. Return the
  common cutoff `at`, target completion or null, and `completed` map of
  unrelated IDs to times. Emit contiguous stage spans with joint `reasons`
  for `dispatchTrace`; compare reruns, not sums of individual savings.
  Use `binaryDesign`/`binaryContrast` from `experiment-statistics.js` for
  matched capacity × policy effects and `survival` for unfinished waits.
