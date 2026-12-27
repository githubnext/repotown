# The cost of change: matched comparisons and policy search

The [analysis script](../../scripts/cost-of-change.mjs)
expands the [catalog example](../../public/cracktro/studies/cost-of-change.json)
into a larger experiment using the same [worker](../../public/cracktro/studies/cost-of-change.js)
and [Node runner](studies.md). The example is not additional evidence.
See the [ODD+D](cost-of-change.md) for the model and
[architecture evidence review](architecture-literature.md) for the hypotheses.

## Matched comparisons

**Primary question.** Does tight coupling increase cumulative `cost` by
month 24 under the same external requests? Estimate coupled minus modular.
A negative difference contradicts that prediction; an interval spanning
zero leaves the sign unresolved. Always inspect `delivered` and `open`:
doing less work is not an efficiency gain. Other endpoints, contrasts,
workload differences and policy choices are exploratory.

Use fresh synthetic towns, no warm-up, 24 steps of 30 days and no extra
time for unfinished work. Cross each seed with `feature`, `churn`,
`shocks` and `repair` (different mixes of feature additions, interface
changes, architectural shocks and defect repairs). The scenario supplies
equivalent initial capabilities, headcount, budgets and the external
request stream; the analysis does not align decisions, edits or outcomes.
Require identical demand count and `tape` within seed × regime × cutoff,
including across architectures. Reject duplicate, missing, unexpected,
misconfigured, short or nonfinite observations, not low-performing trials.

All effects are **right minus left**, in native units. The 16 cells of
topology × repository layout × deployment × organizational alignment
are a full factorial. For each structural effect, pair within the other
three factors' eight combinations. Do not equate a monorepo with a
monolith or infer the organization from the code graph.

| Factor | Left | Right | Context |
| --- | --- | --- | --- |
| `topology` | modular | coupled | factorial |
| `layout` | mono | multi | factorial |
| `deployment` | monolith | distributed | factorial |
| `alignment` | aligned | misaligned | factorial |
| `boundary` | stable | leaky | anchor |
| `refactor` | frequent | deferred | anchor |
| `repayment` | planned | opportunistic | anchor |
| `reuse` | shared | duplicate | anchor |
| `governance` | strong | weak | anchor |
| `expertise` | expert | generalist | anchor |
| `author` | human | agent | anchor |
| `ai` | generation | verification | agent |
| `review` | architectural | unrestricted | agent, generation |
| `migration` | incremental | rewrite | anchor |
| `analysis` | automated | manual | anchor |
| `growth` | simplify | expand | anchor |

The anchor uses direct changes, coupled code, one repo, monolithic
deployment, aligned generalists, leaky boundaries, duplicated implementations,
weak governance, deferred refactoring, opportunistic repayment, human
authorship, generation with unrestricted review if delegated, incremental
migration, manual analysis and expansion. Change only the named factor in
each pair; the last twelve effects are conditional, not a 16-factor model.
For sensitivity repeat the impact-analysis pair with `awareness` fixed
to 0.2 and 0.8 in both arms. Report each regime as well as the equal-weight
average; a policy can be inactive when its triggering event never occurs.

### What changes between towns?

The [scenario builder](../../public/cracktro/studies/change-town.js) starts
all four topology families with the same eight capabilities and seven
behavioral request links. The table describes **initial** structural
visibility with leaky boundaries, before any PR. A row is a consumer;
read a column for clients of a changed provider. Count each pair only
once, including self. The core's CLI has both an import and an interface
to the serializer. Neither a cycle nor a failure is sampled from a label.

| Topology | Directed pairs | Reachable / 64 | Initial cyclic group |
| --- | ---: | ---: | --- |
| Modular | 11 | 31 | None |
| Coupled | 16 | 36 | Authentication, users, database |
| Core (confirmation) | 13 | 31 | None |
| Plugin (confirmation) | 14 | 36 | API, authentication, users |

The coupled graph adds interface links from web to users and the serializer, from
the database to users and from authentication to the database, plus shared
data from users to authentication. The stable treatment removes the CLI's
private import and stops users and API from re-exporting changes. This is
a boundary bundle, not a pure change in edge count. The coupled graph also
has an extra caller to migrate when replacing authentication.

- **Placement.** `multi` places code in three district repositories;
  `distributed` assigns each initial component its own deployment unit.
  Both affect handoff work. The simulation still has one Git, CI and
  rollout clock, not independent release queues or network latency.
  Misalignment reassigns teams, owners and reviewers round-robin instead
  of by district. It need not make every handoff harder. Experts have
  API skill 96 instead of 72, 75 and 78; headcount stays fixed.
- **Maintenance.** Simplify the serializer and add tests every three
  months or every twelve. Schedule repayment in months 2, 8, 14 and 20,
  or only alongside a serializer repair. Every fourth month simplify
  the web client or add an optional capability. Extra capabilities have
  no assigned value. Shared reuse and copying apply to feature requests
  naming a provider. Required governance, unlike advisory checks, can
  stop work that uses a private or shared dependency.
- **Information and authorship.** Manual inspection buys contract
  reading; automated inspection buys impact analysis. Delegation uses a
  different native playbook as well as a profile. The generation profile
  uses speed 3, context 0.45, consistency 0.6, test generation 0.15 and
  verification 0.7. The verification profile uses 1.5, 0.9, 0.9, 0.7 and
  1.5 respectively, requests two reviewers, increases the default reuse
  probability and drops the additional dependency draw. An explicit local
  or shared strategy overrides that probability. Architectural review
  adds expert consultation, review and testing to the generation profile
  and requests two reviewers.
  None of these bundled comparisons isolates code-generation speed.

## Selection and confirmation

Use the existing [grid search and Pareto filter](../../public/optimization-search.js)
on the development towns only. Cross direct, adapter and encapsulation
approaches with opportunistic and planned debt repayment. Use agent
authorship at the anchor, on both modular and coupled graphs. Replay the
same worker, seed and config to the first quarter of the horizon (floor,
minimum one month) for `earlyDelivered`; do not extrapolate from the
terminal delivery rate. A one-month check reuses the terminal result.

| Dimension | Direction | Weight per endpoint |
| --- | --- | ---: |
| Delivery | maximize `earlyDelivered`, `delivered` | 1 |
| Quality | minimize `escaped` | 2 |
| Reliability | minimize `failed` | 2 |
| Maintainability | minimize `maintenance`, `principal` | 1 |
| Resources | minimize `cost`, `tokenCost` | 1 |

Score each endpoint as its signed gain over the direct/opportunistic
development mean divided by the larger of one or that mean. Sum using
the weights above; freeze these scales for confirmation. These are
illustrative preferences, not exchange rates or an accounting identity.
Report nondominated development policies on **all eight raw means**
pooled and by regime: no worse on every endpoint and strictly better on
at least one defines dominance. This is a finite grid, not a global optimum.

Freeze the highest-scoring **non-reference** policy (first grid tie),
even if it lost. Only then compare it to the reference on unseen `core`
and `plugin` graphs and disjoint seeds. Report both architectures, each
workload and the pooled contrast. A nonpositive held-out gain, uncertain
sign or degradation of an individual objective argues against adoption.
No policy is installed. Do not retune on inspected confirmation data.

## Precision and limits

Use eight Monte Carlo blocks per split: seeds 21001–21008 for development
and 81001–81008 for confirmation. Fix the count before running; no
outcome-dependent stopping. Average matched cells within each seed,
then take the mean paired difference. Report marginal percentile 95%
confidence intervals from [2,000 bootstrap draws](../../src/engine/experiment-statistics.js)
of whole seeds, using `cost-of-change-v1:development` and
`cost-of-change-v1:heldOut` independently of model seeds. Never treat
PRs, months or workload cells as independent trials. One seed gives a
null interval. Small panels can give degenerate intervals; these are not
simultaneous or selection-adjusted bounds.

`maintenance` is incurred work; outstanding `principal` is not another
realized charge. Two years is a finite lifetime proxy, not a forecast
of later costs. Compare escape and failure counts alongside delivery
and `requests`, not as exposure-adjusted rates. Structural propagation
cost is not observed effort. The holdout changes graphs and seeds, not
the model's assumptions. Simulation uncertainty does not cover real
repositories, behavioral calibration or generalization beyond this grid.

## Reproduce

From a built checkout (Node.js 26.15.1+):

```sh
npm run build
node --test test/cost-analysis.test.mjs
node scripts/cost-of-change.mjs --quick --jobs 1 > cost-smoke.json
node scripts/cost-of-change.mjs --quick --jobs 4 > cost-parallel.json
cmp cost-smoke.json cost-parallel.json
node scripts/cost-of-change.mjs --months 24 --seeds 8 --jobs 4 > cost-run.json
```

The [fixture tests](../../test/cost-analysis.test.mjs) use mock outcomes.
`--quick` uses only churn, three months and one seed per split (11001,
71001), 63 worker trials, for integration only. `--months` (1–24) and
`--seeds` (1–64, **count per split**) override either design. `--jobs`
(1–64) limits parallel workers. The full default is 2,016 trials after
sharing identical controls, **not** 2,016 independent replications.

Keep the JSON, exact checkout and local changes together. `source` records
the build commit and Node version, not uncommitted edits. Inspect
`contrasts.topology.effects.cost`, `sensitivity`, `optimization.history`,
`optimization.frontier`, `optimization.frozen` and
`optimization.heldOut.effects`. `trials` stores each split's `end` and
distinct `early` cutoff: arm configs, demand tapes and observations by
arm in declared seed order. `pairs` refers to development `end` arm IDs.

## Observed two-year panel

The panel, optimization and mechanism probes below are historical results
from the revisions cited in each section. Those builds replaced an existing
interface binding on reuse, which could erase version pins and re-exports.
The [identity experiment](cost-of-change.md#observed-identity-experiment)
was rerun with those assumptions preserved. Do not treat the older estimates
as measurements of the corrected model.

The full run used frozen revision `49c37fb4633a7f53f34db39d4fddd02efb781bab`,
Node v26.13.1 and two workers. The 1,376 development and 128 confirmation
towns at month 24 each received 47 external requests and served 1,105,920
production requests. Another 384 and 128 towns respectively ran through
month six, matching the first 11 requests of the corresponding long runs.
All early runs delivered 11. The eight seed blocks per split, **not** the
number of workers, determine precision.

**Tighter coupling cost an extra 432.2 minutes [372.0, 485.3]** at equal
delivery: 12,961.2 versus 13,393.3 merged minutes. Coordination accounted
for 31.1 [25.5, 36.6] of the difference. The larger graph did *not*
produce more unpredicted edits or escapes. Mean failed requests increased
by 32,239, but the interval [−5,850, 71,610] includes zero. Counting
escapes alone ignores which route broke and how long it served traffic.
This contrast includes the additional migration of a real caller.

Read each row as **right minus left**. A miss is a required edit absent
from the informed prediction, even if subsequently caught. Escapes count
unadapted consumers and local defects at merge. Failures count requests,
not defects. The four rightmost columns split the cost difference by
workload, rounded to minutes. The archive has intervals for every cell.

| Contrast | Minutes [95% interval] | Misses | Escapes | Failures | Feature | Churn | Shocks | Repair |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Modular → coupled | +432.2 [372.0, 485.3] | −6.88 | −0.48 | +32,239 | +299 | +587 | +524 | +318 |
| Mono → multi repo | +230.6 [178.2, 290.7] | +0.15 | +0.13 | +1,369 | +115 | +390 | +291 | +125 |
| Monolith → distributed | +393.7 [368.9, 418.8] | +0.03 | +0.04 | +423 | +197 | +726 | +443 | +208 |
| Aligned → misaligned | −167.5 [−222.9, −108.5] | −8.55 | −1.76 | −46,528 | −268 | −108 | −175 | −118 |
| Stable → leaky | +1,094.8 [994.3, 1,209.1] | +2.81 | +0.63 | +13,567 | +684 | +2,002 | +909 | +784 |
| Frequent → deferred refactoring | −815.9 [−899.1, −730.1] | −1.22 | −0.81 | +24,702 | −994 | −617 | −788 | −865 |
| Planned → opportunistic repayment | +161.2 [25.2, 300.8] | −0.84 | +0.06 | +35,446 | −41 | +17 | −40 | +708 |
| Shared → duplicate | +745.1 [656.6, 864.2] | −0.78 | −0.22 | −6,908 | +850 | +812 | +774 | +544 |
| Strong → weak governance **(unequal delivery)** | +8,975.7 [8,728.5, 9,232.8] | +17.19 | +2.53 | +38,809 | +5,952 | +13,193 | +10,280 | +6,478 |
| Expert → generalist | +161.8 [88.0, 233.2] | −0.56 | +1.13 | +44,969 | +186 | +100 | +169 | +192 |
| Human → agent | −1,759.9 [−2,127.9, −1,431.8] | +8.19 | +0.63 | +16,897 | −1,000 | −2,568 | −2,108 | −1,364 |
| Generation → verification | +5,799.3 [5,509.7, 6,033.6] | −16.09 | −3.44 | −139,120 | +5,128 | +6,322 | +6,178 | +5,569 |
| Architectural → unrestricted review | −5,291.7 [−5,572.1, −5,015.4] | +26.28 | +4.00 | +154,173 | −4,934 | −5,444 | −5,387 | −5,403 |
| Incremental → rewrite | −252.1 [−335.4, −161.9] | +0.53 | +0.13 | −31,981 | −235 | −186 | −235 | −353 |
| Automated → manual analysis | −1,043.8 [−1,122.2, −972.1] | +17.97 | +3.16 | +139,203 | −917 | −1,315 | −1,043 | −900 |
| Simplify → expand | +343.0 [295.8, 386.3] | −0.03 | +0.13 | −5,284 | +211 | +494 | +473 | +194 |

**Only the 32 required-governance runs left external work open.** They
delivered 15.97 on average (24.25, 10.00, 11.38 and 18.25 by regime),
leaving 31.03 open, compared with 47 delivered and none open under warnings.
No unwaived violations landed under required checks versus 62.94 under
warnings. The former's 4,202.2 versus 13,177.9 merged minutes exclude
blocked work. This is not a saving, nor a test of a team empowered to
redesign the rejected requests.

**Sensitivity.** At awareness 0.2, manual rather than automated analysis
saved 1,216.8 minutes but added 23.56 prediction misses, 3.81 escapes and
146,863 failed requests [106,550, 194,077]. At 0.8 it saved 809.1 minutes
and added 7.66 misses, 1.50 escapes and 26,563 failures [15,099, 38,775].
Both methods delivered 47. The automatic activity can reveal explicit
edges by construction. These numbers do not measure a real tool's recall.

### Which effects persisted?

- **Boundaries and erosion (H1–H3).** Leaky boundaries were most costly
  during schema churn. Duplication added 448.4 lines and 464.5 minutes
  of interest relative to sharing. Every long run ended with one to
  three more structural links, but the largest cyclic group fell from
  three to two in the coupled and plugin designs and stayed absent in
  the others. Growth did not imply a single tangled core. H1 needs a
  separate behavior-only control. The [Git holdout](architecture-import.md)
  tests co-touch ranking, not H2's independently attributed ripple edits.
  Changing complexity and cohesion separately on matched tasks is still
  needed for H3.
- **Investment (H4).** Quarterly rather than annual refactoring left
  4.0 fewer minutes of principal but did not recover its extra cost
  within two years. Planned repayment's cost advantage was concentrated
  in the repair regime; all three other regime intervals included zero.
  Compare the [identity crossover](cost-of-change.md#observed-identity-experiment):
  paying to hide a volatile decision is a different intervention from
  repeatedly simplifying the same code.
- **Organization (H5).** Separate repositories added 185.2 coordination
  minutes; separate deployment units added 400.4. Shuffling ownership
  increased coordination by 33.2 on modular and 24.8 on coupled code,
  not more on coupled work. It changed familiarity too: total cost and
  misses fell. These are effort, not elapsed handoff delays or evidence
  that communication caused this structure.
- **Assistance (H6).** Delegation cut implementation by 4,209.3 minutes
  but increased maintenance by 1,640.2 and principal by 679.9. Verification
  relative to generation added 4,068.8 verification minutes while reducing
  failures by 139,120 [75,303, 202,704]. Unrestricted versus architectural
  review increased failures by 154,173 [103,204, 209,690]. These are
  configured profiles, not equal-correctness human time measurements.

### Search and confirmation

Candidate IDs 0/1, 2/3 and 4/5 denote Direct, Adapter and Encapsulate,
each with opportunistic/planned repayment respectively. Development scores
in ID order were 0, −0.67, −0.19, −0.42, +2.63 and +2.85. The pooled
Pareto frontier was **0, 4, 5**; by regime it was 4/5 (feature), 2/4/5
(churn), 0/4/5 (shocks) and 5 (repair). The frozen challenger was
**5, Encapsulate with planned repayment**. These are paired differences
against 0, not re-selection on the confirmation towns.

| Endpoint | Development [95% interval] | Confirmation [95% interval] |
| --- | ---: | ---: |
| Delivery at months 6 / 24 | Both 11 / 47 | Both 11 / 47 |
| Escapes | −2.69 [−3.41, −1.91] | −2.55 [−3.42, −1.72] |
| Failed requests | −105,517 [−153,212, −54,274] | −65,994 [−101,665, −32,663] |
| Maintenance minutes | −1,322 [−1,636, −993] | −994 [−1,139, −888] |
| Principal minutes | −30.5 [−107.1, 46.7] | −12.2 [−99.8, 73.4] |
| Merged minutes | −3,347.6 [−3,706.5, −2,977.1] | −3,011.5 [−3,337.0, −2,718.0] |
| Token cost | +3,797 [−3,375, 10,969] | +6,328 [−422, 12,656] |
| Weighted score | +2.85 [2.07, 3.61] | +2.25 [1.57, 2.98] |

| Subgroup | Development minutes | Development score | Confirmation minutes | Confirmation score |
| --- | ---: | ---: | ---: | ---: |
| Modular / core | −3,278 | +2.89 | −2,983 | +2.10 |
| Coupled / plugin | −3,417 | +2.81 | −3,040 | +2.39 |
| Feature | −1,718 | +2.07 | −1,932 | +1.64 |
| Churn | −6,395 | +3.96 | −5,904 | +2.67 |
| Shocks | −2,751 | +2.00 | −2,082 | +2.30 |
| Repair | −2,527 | +3.36 | −2,129 | +2.38 |

On confirmation, mean merged cost went from 11,539.2 to 8,527.7 minutes.
The challenger did **not** improve every objective. Churn saved the most
minutes but its failure difference was uncertain (−3,255 [−64,239,
80,964]) and token cost rose 30,375 [23,625, 37,125]. Token cost also
rose on features and shocks; it fell 47,250 on repairs. Mean principal
rose on shocks and repairs, with intervals spanning zero. Keep the
trade-offs visible instead of installing the maximum-score policy.

## Separate benchmark: the standard optimizer

The [registered recipe](../../public/cracktro/studies/optimize-change.json)
uses the town defaults, **human** authors and six weighted endpoints,
not the agent anchor and normalized eight-endpoint score above.
Run `node scripts/study.mjs optimize change --jobs 1 > proposal.json`,
then `node scripts/study.mjs optimize --replay proposal.json --case 61`.
On `49c37fb4633a7f53f34db39d4fddd02efb781bab`, Node v26.13.1,
the six policies took 62 trials. The two encapsulation policies were
nondominated. The optimizer proposed changing only Direct to Encapsulate,
retaining opportunistic repayment. Both policies delivered all 47 requests
in each comparison. The archived held-out pair for case 61 replayed exactly.

| Panel | Paired merged minutes (95% interval) | Failed requests (95% interval) | Score (95% interval) |
| --- | ---: | ---: | ---: |
| Modular and coupled, features and repairs, 2 repeats per cell | −2,222.4 [−3,058.2, −1,386.7] | 0 [0, 0] | +2.59 [1.73, 3.45] |
| Core, churn, 3 repeats | −7,825.8 [−8,101.7, −7,588.1] | +798 [−1,902, 4,296] | +7.07 [−1.64, 14.61] |
| Plugin, shocks, 4 held-out repeats | −2,710.1 [−3,632.4, −2,017.4] | −34,484.5 [−51,582.8, −11,388.8] | +42.31 [15.84, 61.96] |

**Review only.** On validation, mean failures rose from 634 to 1,432
and the score interval crossed zero. The favorable held-out pair means
(1.25 vs 0.25 escapes, 38,781.5 vs 4,297 failed requests, 2,922.7 vs
2,808.2 maintenance minutes) do not erase either warning. That panel
also changed workload, not just topology. Neither search installs a policy.

## Additional mechanism probes

These are exploratory, separate from the registered primary contrast and
policy search. They use the [same native town](../../public/cracktro/studies/change-town.js),
not the confirmation seeds or a surrogate for work. Run
`node scripts/cost-of-change-probes.mjs` in the built checkout. Use eight
fresh matched seeds 31001–31008 and summarize paired differences with
2,000 whole-seed resamples (`cost-of-change-v1:probes`). The probes don't
choose a policy or contribute observations to the primary sample.

- **Staffing.** Open 24 simultaneous format requests on the shared
  serializer. Compare one, two and four equally skilled platform authors
  on both modular and coupled graphs. Keep the original two reviewers,
  runner, weekly budget and meeting schedule. Count submissions, reviews
  and merges after four days, not after draining the queue. Compare
  incremental merges per added author going from two to four with the
  increment from one to two. Negative differences suggest diminishing
  returns in this burst, not an optimal team size.
- **Generation speed and deletion.** Cross speed 1 and 3 with
  simplification and expansion in the feature regime over 24 months.
  Use the agent generation profile in all four cells; change speed alone
  within each growth arm. Compare expansion minus simplification at
  each speed, then the paired difference of those differences. Check
  identical external requests, delivery, failures, net added code,
  maintenance and verification alongside cost. The extra capabilities
  in the expansion arm have no assigned value: the extra minutes per
  extra capability at equal delivery give a break-even value in effort
  units, not a player utility or a real price.

### Observations

The probes used the engine built from
`2dec2b845671eacf9720f43552c00bb9d8d49dce` on Node v26.13.1.
In 48 four-day bursts, mean submissions were 3, 6 and 12 respectively.
Mean reviews were 2, 4 and 8.125 on modular code and 2, 4.125 and
8.125 on coupled code. Mean merges were 1.875, 3.75 and 7.875 versus
2, 3.75 and 7.875. Neither marginal-return contrast supports an
assertion of saturation: modular +0.19 [−0.38, 0.75], coupled +0.31
[−0.13, 0.88] merges per additional author. Some submissions were still
unmerged at cutoff; this is not a steady-state capacity estimate.

All 32 two-year generation trials delivered 47 external requests and
left none open. Expansion added six more capabilities on every pair.
Means use simulated minutes except for lines and requests.

| Generation speed | Growth | Net lines | Implementation | Verification | Maintenance | Total cost | Failed requests |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Simplify | 488.8 | 5,189.3 | 2,423.8 | 6,545.9 | 13,772.8 | 107,633.4 |
| 1 | Expand | 1,276.5 | 5,234.8 | 2,411.3 | 7,115.7 | 15,344.5 | 117,745.5 |
| 3 | Simplify | 488.6 | 1,736.9 | 2,387.4 | 4,519.7 | 9,296.6 | 107,470.1 |
| 3 | Expand | 1,275.6 | 1,752.3 | 2,412.3 | 5,110.2 | 10,601.1 | 113,521.3 |

Expansion cost 1,571.7 extra minutes [1,287.6, 1,883.8] at speed 1
and 1,304.5 [1,030.4, 1,604.8] at speed 3. The interaction was
−267.2 [−337.9, −193.0]. In a decision that values *only* merged
minutes and the six extra features, the mean break-even value falls
from 262 to 217 minutes per feature. A valuation between those points
changes the preferred action. Including reliability or later upkeep
could reverse that choice. Maintenance still rose by 570 and 590
minutes respectively. At speed 3 verification exceeded implementation
in both arms; it did not exceed all other costs combined. Faster
generation alone did not induce substantial extra code: expansion was
an assigned choice, not an inferred behavioral response to speed.

The [native decision and adoption cases](../../test/architecture-integration.test.mjs)
probe two other mechanisms. Holding assignments fixed, a playbook
copies a named capability locally when it has no contact on the
provider's team. After an accepted cross-team review the next feature
uses a shared interface; without social learning it duplicates again.
This tests a communication-to-structure feedback path, not evidence
that all developers follow this rule or a causal estimate of Conway's
law. In a separate case the same escaped fault lowers realized adoption
value only when the affected client serves requests. Equal delivered
value alone did not imply equal experience.
