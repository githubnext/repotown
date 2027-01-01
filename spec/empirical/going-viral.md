# Going Viral: gameplay study ODD + D

[Play](https://githubnext.github.io/repotown/going-viral.html?seed=7) ·
[Illustration](https://githubnext.github.io/repotown/cracktro/#com-going-viral) ·
[Study](https://githubnext.github.io/repotown/studies.html#going-viral) ·
[Recipe](../../public/cracktro/studies/going-viral.json) ·
[Worker](../../public/cracktro/studies/going-viral.js) ·
[Authoring](../../skills/repotown/references/design.md#author-an-enterprise-game)

See [automation gameplay calibration](automation-gameplay.md) for the
original #589 reproduction, investment model, additional games and matched
Studies families. The annual launch remains the default; **Viral growth →
Play Launch** in Studies starts the delayed demand shock.

## Overview

The interactive page keeps the active attempt in its browser history entry.
Reload resumes the same verified week and decision prefix; Restart clears
that entry. Elapsed playtime is separate from the simulated calendar.
Downloads remain command traces. For exact continuation or a prospective
intervention, use the [continuation protocol](deterministic-continuation.md).
Never count a simulated branch as an independent human participant.

**Purpose and patterns.** Automated PR tests are assumed to catch more defects
than paid manual tests (75% vs 45% by default). Does adopting them improve
(1) deployed service uptime and (2) working feature velocity? Estimate each
effect both with and without operational automation. An interval
crossing zero is inconclusive for that endpoint. An improvement in one does
not offset a regression in the other. No composite winner or inference about
real teams, player skill or enjoyment.

**Entities, state and scales.** One Automation Tax portfolio per attempt.
One, two (default) or four developers share two repositories, protected
branches and two runners. Mona works alone, with Ducky, or with Ducky, Tusk
and Patch. A solo developer must buy independent vendor review at $120/h;
the reviewer cannot code. Larger teams review internally and can outsource
duties by assignment. Assets have owners, review history, dependency pins,
coverage, a maintenance backlog and metered costs. One turn is 40 work hours;
zero to two features and one routine fix enter each turn. The city projects
standing duties, not a second work ledger or the number of open requests.

**Processes and scheduling.** At a weekly boundary, choose at most two
interventions using past observations. Sample new duties using opening
pressures. Process the existing change calendar, recovery, recurring requests,
product intake and portfolio service. Observe at close. The next chapter
inherits the same work, staff, credits, assets and debt. Observe a checkpoint
at week 16 and stop at week 52 without draining work. Short cutoffs do not
count as failed games.

## Gameplay evidence and limitation linkage

Going Viral, From Zero and Automation Overload use the
`automation-economics@2` gameplay simulator. Their scenario rates and costs
are pedagogical assumptions; objectives, pacing and scoring define a game,
not empirical estimates or evidence of human enjoyment. Participant evidence
is recorded separately and only when supplied under the protocol below.

The [Studies limitation contract](testing-study-propagation.md) attaches
measurement caveats only to explicitly named measurements and their declared
`dependsOn` relationships. The Going Viral Study declares a study-level
synthetic-gameplay limitation, but no measurement dependencies, and the game
contributions do not declare a versioned relationship from a Study limitation
to a game or its outputs. The testing-model validation discrepancies concern a
different simulation; sharing testing terminology does not establish
applicability. An absent link means **unknown**, not that a game or measurement
has no limitations.

Consequently, Workshop reports, Clover summaries and the interactive page do
not currently inherit structured Studies limitations. A safe migration needs
reviewed, versioned links from applicable mechanism limitations to each
game's actual outputs, declared in the existing authoritative metadata;
study-level caveats must remain distinct from measurement-scoped ones. New
reports must preserve those declared versions without rewriting historical
Study manifests or Workshop checkpoints. Do not infer links from a simulator
name, similar metrics, or game membership.

## Design concepts

**Decisions and emergence.** Manual leaves both duty rotation and product
PR testing manual. Tests proposes and maintains a PR workflow after two weeks
but leaves operations manual. Selective automates operations only.
**Selective + tests** uses the same operations strategy with first call on the two decision
slots for test adoption and upkeep. This is a comparison of assigned policies,
not conditional on successfully installing or using a test suite. Random
samples a legal duty then an action. Local, Agentic and Central take the first
eligible duty for their template after prioritizing repairs. Selective ranks
positive estimated remaining labor savings per decision slot using observed
frequency, hours and build estimates. Early discovery changes only its
repetition threshold. Player draws do not consume future demand draws.
Demand opportunities use matched seed/week/duty draws; realized pressure
depends on prior deliveries, outsourcing and incidents, so realized totals
can diverge. A `test` job servicing `issues` or `workflow_dispatch` for a
duty such as release notes cannot detect product defects.

## Details

**Initialization.** Game `going-viral` v3, `automation-economics@2`,
measurement v3. Empty queues, no optional workflows, 80 customers and 5,000
credits. No burn-in. The workshop initially displays two manual weeks; these
are included. Study manifests pin the contribution, overrides, seeds and
implementation revision. The numbered mechanics tutorial is independent.

**Inputs.** All rates and costs are pedagogical assumptions, not observations
of a company. Acquisition is 45 customers/week. Revenue is $10 per customer;
one enterprise account and contract per 200 customers. Workforce includes a
vendor once paid for outsourcing, not the solo reviewer. Delivery count proxies complexity; incidents and exposed
asset-weeks proxy security pressure. Two repositories warrant shared operations.
Discovered duties persist. See the [definition](../../src/engine/gameplay.contributes.json)
for probabilities, thresholds, objectives, scoring weights and intervention lead.

**Matched intake.** Each of two weekly slots independently offers a feature
with probability 40% plus one percentage point per 100 opening customers
(capped at 100%). `scenario.features` sets those rates, slot count and
uniform integer effort range (12–52 author hours). Routine fixes take 30–37
hours. Draws for arrivals, sizes and owners use the seed, week and stable
ticket key. The same owner draw indexes the selected roster; changing its
size does not change ticket identity or effort. The workforce can itself
trigger new responsibilities such as onboarding. A size comparison is not
a pure change in coding capacity.

**Submodels.** [Gameplay](../../src/engine/gameplay.js) supplies observations,
choices and grades around [Automation Tax](automation-economics.md), not another
simulation. Workflow changes require CI and independent approval before a
default-branch push. Checks use the existing Actions vocabulary and trigger
matcher. Jobs model runner effort, not real script execution. Read-only proposals
cost an hour for human handoff; extra supervision costs another. Agentic
workflows also consume inference credits. Dispatch covers the next request.
Shadow runs consume capacity while manual work delivers; the 25% canary routes
the rest to manual work. Switching back to shadow rolls back traffic, not history.
Shared callers depend on the same maintained platform template. A vendor costs
$120/h. AI assistance costs 50 credits for 75% of base hours rounded up.
These abstractions do not model business law, real permissions or actual HR.

### What testing and delivery mean

The [native town](../../src/engine/playbooks/quality.js) already models defect
counts, test reach and assertions, reviewer effort, revision regressions and
escaped defects. The [specification model](../../skills/repotown/references/playbooks.md#model-specifications-tests-and-code)
can expose a wrong test oracle. Native production can measure request success,
including weather and incident response. None of those boards runs inside this
operational portfolio. Its original two-hour `ci` estimate only reserved a
runner; its independent reviewer checked authority, and the product ticket
did not request a deployment. Workflow reliability measured the fraction of
settled automation runs that did not fail, **not** product availability.

The [delivery ledger](../../src/engine/gameplay-delivery.js) connects Going
Viral, From Zero and Automation Overload to the [portfolio scheduler](../../src/engine/portfolio.js) and
[Actions runtime](../../src/engine/portfolio-actions.js). It does not add a
second defect lottery to native towns, architecture plans or the standalone
Automation Tax. All `scenario.quality` inputs below are synthetic assumptions.

The [automation model](automation-economics.md) settles sales for available
hours and pays for actual portfolio service. The Workshop reads `economics`
at the same weekly close in the browser, CLI, MCP and Clover. Asset costs
allocate those payments; they are not additional spend. The best remaining
one-week delay estimate and manual work avoided are noncash observations.
The games set opportunities, objectives, crises and grades, not tariffs
outside their configured scenario or new quality rules for native towns.

**Quality fidelity.** `deliveryQualityProfiles` distinguishes the
`gameplay-reduced` profile on delivery events from `native-town`. They share
[defect identity and lifecycle](../../src/engine/defect-identity.js),
[confirmation receipts](../../src/engine/testing-evidence.js) and native
[repair verification](../../src/engine/playbooks/quality.js), not a sampling
model. Native towns draw a defect population, model test reach, assertions
and reviewer effort, and can leave individual fixes incomplete. Gameplay
samples at most one fault per revision, uses the conditional probabilities
below and replaces the previous revision on repair. A new fault is a
regression linked to its parent and repair, not another detection of the
old fault. Workflow maintenance debt remains in the asset ledger.

`deliveries` is an event history, not a current defect census. A finding's
`defect.identity` uses the intake ID and revision, never the portfolio work
serial. Its evidence identifies the actual manual check, reviewer, Actions
run or production observation. Detection is conclusive in this profile;
there is no separate investigation. No passing gate or queued repair discloses
a latent fault. A settled `repair` records target, resolution, observed
regressions and verification. The author's own manual check cannot independently
verify a repair; a passing main check can, even if a regression escapes later.
Separate actors or runners do not establish independent oracle provenance.
The native lifecycle's merged exposure includes a failed main check, whereas
gameplay `escapes` counts **deployments** only. Event and nested timestamps
use portfolio hours (`secondsPerHour: 1` for quality measurements), not native
seconds. `effortSeconds` converts paid productive work to seconds and is not
another charge.

**Defect introduction is an input, not a result.** The baseline gives a small
fix and a complex feature the same risk per revision. It does not infer how a
change introduces a fault from its size, dependencies or the author's workload.
Testing can catch a fault, not prevent its introduction. A future model can
vary that risk by change while keeping the same revision identities across
policies. Re-run both policies under that model rather than comparing its
results directly with this baseline.

1. Each NPC-authored product revision, including each repair, has a 25%
   chance of one latent fault (`defectPercent`). The seed, feature/fix intake
   identifier and attempt key independent fault, severity, manual, Actions, review and main
   draws. Earlier policy decisions cannot change a later revision's tickets.
   The portfolio breaks equal-priority ties by ID; padded serials keep intake
   order across digit boundaries. There is no bonus for selecting automation.
2. Pin the test plan at revision intake. Without a usable PR suite the author
   spends three additional scheduled hours (`manualHours`); only the last
   hour can find the fault (`manualDetection`: 45%). A passing manual check
   still needs one build slot. The `tests` task's `prTests` action instead
   proposes a `pull_request` workflow with build then test, each taking one
   runner hour. Only a reviewed default-branch push activates it. New work
   falls back to manual if disabled, retired, missing permission or known
   broken. Already assigned work keeps its plan. A test detects 75% of faults
   (`testDetection`), not 75% of all changes. No false positives or free retries.
3. A passing revision still needs an independent paid review with 25% chance
   to catch a remaining fault (`reviewDetection`). A failed PR test or review
   blocks only that revision. After merge **both** policies run a separate
   read-only integration test on `push` to `main` before deployment. This
   consumes one actual runner hour and detects 50% of residual faults
   (`mainDetection`). Only one merged head can await this check at a time.
   All checks refer to the **same** latent fault. Ignoring cutoff, assumed
   escape risks per initial revision are 5.16% manual and 2.34% with active
   tests, not measured rates or proportions of deployments.
4. A red `main` pauses **all developers'** other product work in that
   repository, including partial features and pending reviews. New requests
   queue; already submitted PR checks can finish. Operational duties continue.
   The failed head never deploys. Under `repairPolicy: "author"` the author
   starts a distinct, incident-priority PR linked to that failed head. It
   needs paid work, fresh tests, independent approval, merge and a successful
   main check. Rejection or another failed check leaves the hold in place.
   Only then can product work resume and deployment use its own runner slot.
   A green repair can still have a different undetected fault. With `none`,
   no one opens the repair PR and the hold persists.
5. A deployed fault is observed immediately,
   never credited as working and, with probability 40% (`outagePercent`),
   brings the shared service down. The configured `repairPolicy: "author"`
   queues a new revision from the same author at the next hourly boundary:
   six hours of repair (`repairHours`) plus six of response (`responseHours`)
   **only** after escape. Outage repairs get incident priority; rework must
   pass fresh tests, review and deployment. `none` leaves failed work blocked
   and escapes unresolved. A later unrelated release cannot repair an outage.
6. Workflow implementation and maintenance PRs also have revision-specific
   risk (`workflowDefectPercent`: 25%), their own build/test CI and review.
   A faulty installed revision creates maintenance debt in the existing asset
   ledger, not a product deployment. Removing files, design, supervision and
   recurring operations are not new product code. Existing operational failure,
   rejection and fallback are distinct from product test failures. A red
   product test is a working detector, not a broken automation incident.

**Reconciliation check.** Against `ddfa77f`, the 16-week workshop replays
for seeds 1, 23 and 101, teams of 1, 2 and 4, with no decisions or `prTests`
at week 2, retained the same delivery events, hours, catches, deployments
and uptime. Those 18 histories now also identify 83 confirmed defects and
76 settled repairs. This checks preservation of gameplay, not calibration
against native towns. The [focused test](../../test/gameplay-delivery.test.mjs)
traces seed 23's `fix-2` across policies and checks the observation boundary.

### Two primary outcomes

| Measure | Denominator and cutoff |
|---|---|
| `uptime` | `availableHours` / all elapsed working hours. At weeks 16 and 52, respectively 640 and 2,080 hours partition into `preDeploymentHours`, `availableHours` and `outageHours`. The first deployment takes effect **after** its last service slot. No deployment scores zero. |
| `featureVelocity` | `features` / all elapsed weeks. Count each offered feature once, only after a clean deployment to an available service. If another outage is active, hold credit until recovery. Fixes, repair deployments, merges and green checks never add features. `unfinishedFeatures` includes not-yet-usable work at cutoff. |

`deployedUptime` excludes pre-launch hours, so is missing without exposure;
it cannot substitute for `uptime`. Outages are contiguous periods with at
least one unresolved severe fault. Count a recovery only after the last cause
clears; `openOutages` indicates censoring. `deployments` includes routine fixes
and all repair redeployments; `featureDeployments` omits routine fixes;
`rawFeatures` counts distinct deployed features even if broken. `product` counts
working features plus working routine fixes. `escapes` counts defective product
deployments. `incidents` remains operational workflow failures only.

`mainBlockedHours` measures elapsed working time from a failed push check
until a passing repair check or cutoff (`mainBlocked` = 1 if unresolved).
Repeated failures do not restart the clock. `mainDeveloperHours` multiplies
this by roster size: exposure to the hold, **not** hours idle or an extra
payroll charge. These hours can overlap any service state. `mainFailures`
counts red pushes; `mainRepairPRs` counts linked PRs, including those that
fail before merging. `mainTestHours` is runner service separate from the
optional PR suite's `testRunnerHours`. Both are included in `runnerHours`.

The service clock is working time, not 24/7 calendar time or a request-weighted
SLO. Severity is binary, detection is independent conditional on a fault,
and remediation is immediate **intake**, not immediate resolution. No delayed
discovery, multiple faults per head, flaky product tests, partial outages,
cross-feature regressions or changing test coverage are estimated. A smaller
volume of deployments can itself reduce incident exposure.

## Grading and inference

The [grader catalog](../../src/engine/gameplay-graders.js) is available
through `studies workshop --json`, including definitions, units and scope.
A grade is `null` if inapplicable, with `-1` only for corresponding numeric
worker fields. A score of −1 is valid. Absent decisions, unobserved milestones
and incomplete recoveries are not zero-duration successes. Recovery means
condition on completion; inspect unresolved episodes before comparing arms.

- Milestones are 2, 6 and 10 working features at weeks 4, 10 and 16.
  Win at week 52 with at least 32 working features and 80% uptime,
  at most 3 open duties, at most 8 hours of debt and no unresolved outage
  or queue crisis. The separate configuration
  checks require a win, at most 130 maintenance hours and no accounting violations.
- Secondary game points: 10 per working product change and 1 per completed duty; subtract 2 per
  outstanding duty, 1 per debt hour and 0.005 per vendor dollar. Decision
  metrics count interventions followed by an observed turn, not clicks or
  previews. A fleet campaign consumes one slot.
- Warn at 26 queued changes, enter crisis at 42, recover at 23 or fewer.
  Compare advance warning with a two-week response time. Warning fairness
  and queue migrations are descriptive proxies, not causal tests. Demand
  conservation catches double credit, not every exploit.
- Strategy viability (win at least half the seeds), strict-win dominance
  (beat every other arm on **both** outcomes on a seed) and
  outcome diversity require a full matched terminal panel. An arm is a
  policy/configuration pair, not a person.

```sh
./repotown studies describe going-viral
./repotown studies schema going-viral
./repotown studies plan going-viral --jobs 2
./repotown studies run going-viral --jobs 2 --budget-seconds 600
./repotown studies results RUN_ID --json
./repotown studies verify RUN_ID --jobs 1
./repotown studies optimize going-viral --jobs 2
```

Use the fixed nine-arm matrix, seeds 7, 19, 23, 31, 43 and 53, and no early
stopping. Compare paired seed differences with the Studies deterministic
1,000-draw percentile bootstrap (95%, analysis stream keyed by template,
reference, candidate and metric). No multiple-comparison correction;
exploratory, not confirmatory. The separate [optimization recipe](../../public/cracktro/studies/optimize-going-viral.json)
uses disjoint development, validation and held-out policies and growth scenarios,
and maximizes feature velocity subject to uptime, incident, queue and upkeep
guards. Do not tune on held-out results.

### Annual team-size comparison (v3)

Fixed before running: Manual and Tests, each with 1, 2 and 4 developers;
the same 32 fresh seeds (9101–9132) in each pair, all 52 weeks. No exclusions
or conditioning on successful adoption. Week 16 is a secondary checkpoint
from the same trajectory, not an independent replication. The primary
contrasts below are **Tests minus Manual within each roster**. Brackets are
paired 95% bootstrap intervals, unadjusted across sizes and outcomes.

| Developers | Uptime: Manual → Tests | Difference, pp | Working features/week: Manual → Tests | Difference, features/week |
|---:|---:|---:|---:|---:|
| 1 | 95.844% → 95.847% | +0.003 [−0.281, +0.295] | 0.1550 → 0.1346 | −0.0204 [−0.0276, −0.0138] |
| 2 | 95.729% → 96.439% | +0.711 [+0.266, +1.174] | 0.5042 → 0.5252 | +0.0210 [+0.0102, +0.0319] |
| 4 | 94.540% → 96.130% | +1.590 [+0.868, +2.330] | 0.9892 → 1.0006 | +0.0114 [+0.0054, +0.0174] |

| Developers | Week 16 uptime difference, pp | Week 16 working features/week difference |
|---:|---:|---:|
| 1 | −0.361 [−1.157, +0.298] | −0.0098 [−0.0176, −0.0020] |
| 2 | +0.732 [+0.132, +1.368] | +0.0215 [+0.0059, +0.0391] |
| 4 | +0.459 [−0.230, +1.172] | +0.0098 [0, +0.0215] |

**Branch health and service health differ.** Annual means below are
Manual → Tests. Each roster saw 54.09 feature requests and 52 routine fixes
on average. Four developers had fewer failed pushes with automated PR
testing and spent 48.78 fewer hours with main blocked [39.19, 58.82].
The corresponding 195.13 developer-hours of reduced exposure include the
people performing repairs. That is not the same as 33.06 fewer outage hours.
At cutoff main was still blocked in 0 → 0, 2 → 1 and 4 → 0 attempts,
respectively. No remaining repair time was imputed.

| Developers | Failed main tests | Linked PRs | Main blocked, h | Exposure, developer-h | Outage h | All product repair h |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.34 → 0.53 | 1.44 → 0.72 | 17.03 → 7.00 | 17.03 → 7.00 | 10.34 → 5.66 | 45.94 → 39.78 |
| 2 | 3.88 → 1.88 | 4.38 → 2.28 | 50.78 → 22.19 | 101.56 → 44.38 | 31.13 → 16.34 | 135.38 → 132.06 |
| 4 | 7.00 → 3.56 | 7.88 → 4.34 | 91.50 → 42.72 | 366.00 → 170.88 | 65.34 → 32.28 | 249.41 → 232.38 |

| Developers | Manual test h | PR test runner h | Main runner h | Total runner cost, USD | Staff cost, USD (includes vendor) |
|---:|---:|---:|---:|---:|---:|
| 1 | 73.75 → 18.66 | 0 → 15.19 | 20.47 → 16.81 | 122.63 → 198.75 | 163,755 → 167,040 |
| 2 | 233.44 → 26.69 | 0 → 71.72 | 61.41 → 60.31 | 375.75 → 600.63 | 243,982.50 → 245,295 |
| 4 | 407.94 → 34.81 | 0 → 125.56 | 114.91 → 109.03 | 686.63 → 1,012.81 | 354,380.63 → 343,038.75 |

**No universal winner.** Both annual endpoints improved for two and four
developers in this model. Solo, the average outage saving (4.69 h) was
almost offset by later launch (4.63 h); the uptime interval includes zero.
The solo developer delivered fewer working features (8.06 → 7.00). Manual
testing fell by 55.09 h, less than the 96.72 h spent maintaining the suite.
Independent vendor review cost $38,973.75 → $42,258.75 solo and zero for
larger teams. Counts depend on throughput: the solo team deployed less often
with Tests (19.09 → 16.28). Game acceptance was zero in both policies for
1 and 2 developers and 28/32 for both at 4. These are synthetic staffing,
workload and detection assumptions, not estimates of real developer productivity.

For the [frozen study revision](https://github.com/githubnext/repotown/tree/8f605f41fdf0f3d1eb9c7aaa22234997a623f3f9)
on Node 26.15.1, all 192 attempts replayed deterministically. Each of the
9,984 weekly observations conserved service time and feature demand. Each
terminal checkpoint matched its recorded week 16. Local run IDs in roster
order: `run-20261230051031-going-viral-056a59aa`,
`run-20261230051423-going-viral-e2567f2d`, `run-20261230051804-going-viral-3e09302c`.

```sh
npm run build
seeds=$(node -p 'Array.from({length:32}, (_, i) => 9101+i).join(",")')
for n in 1 2 4; do
  ./repotown studies run going-viral --arms Manual,Tests --param developers="$n" \
    --steps 52 --seeds "$seeds" --jobs 2 --trajectory --budget-seconds 600
done
# For each new RUN_ID:
./repotown studies verify RUN_ID --jobs 2
./repotown studies results RUN_ID --include-trials --limit 64 --json
./repotown studies compare RUN_ID --arm-a Manual --arm-b Tests \
  --metrics uptime,featureVelocity,week16Uptime,week16FeatureVelocity,mainBlockedHours,mainDeveloperHours,mainFailures,mainRepairPRs,mainTestHours,outageHours,repairHours,testRunnerHours,runnerCost,staffCost,vendorCost --json
```

### Archived v2 matched evidence

The following v2 results, replication and sensitivity recipes require the
[16-week revision](https://github.com/githubnext/repotown/tree/a966f0373cdcd9e95e362c231a80b44f11e49a00).
That model had fixed intake and no post-merge test. Do not pool it with v3.

Node 26.15.1, delivery model `77519b8`, 16 weeks, no optional stopping. The 54-attempt
catalog run gave Tests minus Manual **+1.46 percentage points (pp)** of uptime
[+0.52, +2.40] and **+0.0313** features/week [+0.0104, +0.0521]. With Selective
operations the test increments were +0.99 pp [+0.05, +1.93] and +0.0104
[0, +0.0313]. Six seeds are a small sample. We also ran the four core
policies on 32 other matched seeds, 101–132, without changing the model:

```sh
seeds=$(node -p 'Array.from({length:32}, (_, i) => 101+i).join(",")')
./repotown studies run going-viral --seeds "$seeds" \
  --arms 'Manual,Tests,Selective,Selective + tests' --jobs 2 --budget-seconds 300
./repotown studies results RUN_ID --include-trials --limit 128 --json
./repotown studies compare RUN_ID --arm-a Manual --arm-b Tests \
  --metrics uptime,featureVelocity,deployedUptime,escapes,outageHours --json
./repotown studies compare RUN_ID --arm-a Selective --arm-b 'Selective + tests' \
  --metrics uptime,featureVelocity,escapes,outageHours --json
./repotown studies verify RUN_ID --jobs 1
```

Means over the 32 seeds. Intervals below are for **paired differences**, not
differences of marginal confidence bounds.

| Policy | Uptime | Working features/week | Raw / working features | Unfinished features | Product deployments | Escapes | Outage h | Post-launch uptime |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Manual | 87.86% | 0.5957 | 9.56 / 9.53 | 6.47 | 20.69 | 2.28 | 19.72 | 96.62% |
| Tests | 88.84% | 0.6016 | 9.63 / 9.63 | 6.38 | 19.94 | 1.53 | 13.41 | 97.71% |
| Selective | 88.43% | 0.4785 | 7.66 / 7.66 | 8.34 | 16.19 | 1.75 | 16.03 | 97.25% |
| Selective + tests | 89.38% | 0.4844 | 7.78 / 7.75 | 8.25 | 15.84 | 1.25 | 9.97 | 98.30% |

| Candidate minus reference | Uptime, pp [95% CI] | Features/week [95% CI] |
|---|---:|---:|
| Tests − Manual | +0.99 [+0.17, +1.91] | +0.0059 [−0.0078, +0.0215] |
| Selective + tests − Selective | +0.95 [+0.30, +1.61] | +0.0059 [−0.0118, +0.0273] |
| Selective − Manual | +0.58 [0, +1.32] | −0.1172 [−0.1445, −0.0879] |
| Selective + tests − Manual | +1.52 [+0.56, +2.63] | −0.1113 [−0.1426, −0.0781] |

**Reliability improved under these test assumptions; a velocity gain was
inconclusive.** The first deployment took the same time in all four arms for
each seed (39–80 hours; mean 58). Tests avoided 6.31 outage hours on average;
all 26 Manual and 20 Tests outage episodes recovered by cutoff. Tests had
49 escapes / 638 product deployments versus Manual's 73 / 662, including
repairs. In Tests, Actions caught 98 product defects, manual fallback caught
28 and review caught 13. In Manual, manual checks caught 90 and review caught
20. These are counts, not detection probabilities: the policies attempt
different numbers of revisions and repairs.

Fewer releases did not mean fewer working features: 308 vs 305
across all attempts. Tests improved both endpoints on only 6/32 seeds; it
improved uptime on 15, tied on 11 and lost on 6. With Selective, PR tests
avoided 6.06 outage hours, with 40/507 escapes vs 56/518. Keep seed 110
in Selective + tests:
installation and repair consumed time but no automated product test reached
a runner before the cutoff. Do not select only the adopters.

| Policy | Manual test h | PR test runner h | Product repair h | Workflow upkeep h | All runner h | Runner $ | Test ownership $ | All automation $ |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Manual | 73.53 | 0 | 47.28 | 0 | 42.25 | 84.50 | 0 | 0 |
| Tests | 24.56 | 16.28 | 44.28 | 31.66 | 70.84 | 141.69 | 2,902.63 | 2,902.63 |
| Selective | 56.88 | 0 | 35.06 | 138.88 | 112.06 | 224.13 | 0 | 18,534.94 |
| Selective + tests | 23.28 | 11.75 | 33.25 | 146.88 | 128.22 | 256.44 | 2,893.56 | 19,514.81 |

Two developers spent 1,279.56 of 1,280 hours on average per attempt in
each arm ($76,773.75 at $60/h). No vendors. Tests saved 48.97 manual hours,
but upkeep alone used 31.66 hours before counting setup. The 28.59 extra
runner hours ($2/h) include workflow validation and deployment, not just
test execution. `testCost` is part of `automationCost`; both attribute
existing staff and runner receipts. **Do not add them to payroll and runner
costs again.** Unrelated workflow upkeep competes for the same staff:
Selective reduced feature velocity despite fewer observed escapes.

### Fresh-seed replication

We fixed the same four policies and 16-week horizon before running seeds
8101–8132 on the integrated branch (`932f421`). To reproduce the 128 attempts,
use `8101+i` instead of `101+i` in the seed command above. No policy was retuned.
All 32 pairs in each contrast had post-launch exposure.

| Candidate minus reference | Uptime, pp [95% CI] | Working features/week [95% CI] |
|---|---:|---:|
| Tests − Manual | +1.72 [+1.04, +2.43] | +0.0078 [−0.0078, +0.0254] |
| Selective + tests − Selective | +1.21 [+0.51, +1.96] | +0.0215 [+0.0039, +0.0391] |

With manual operations, mean time before launch was unchanged at 60.94 hours.
Tests reduced mean outage time from 25.38 to 14.38 hours and raised post-launch
availability from 95.62% to 97.52%. The team deployed fewer times (641 vs 664
in total), with fewer defective deployments (64 vs 93), yet delivered 297 vs
293 working features. Mean manual testing fell by 50.06 staff hours; the PR
test step used 16.84 runner hours. Mean unfinished features fell from 6.84 to
6.72. A positive velocity contrast with Selective on this panel did not
replicate on seeds 101–132. Neither panel establishes a general speedup.

### Sensitivity to manual testing assumptions

We reran the Manual and Tests policies without operational automation, changing
one input at a time in **both** arms, including manual fallback before adoption.
Reusing seeds 101–132 and the 16-week horizon gives 128 additional attempts, not 128
independent seeds. Launch times matched within each pair. Automated detection
stayed at **75%**, above manual detection in both scenarios. Each row reports
Tests minus Manual under the stated assumption.

| Change from default | Uptime, pp [95% CI] | Working features/week [95% CI] | Manual hours saved | Extra runner hours |
|---|---:|---:|---:|---:|
| Thorough: 60% manual detection, 3 h | +0.45 [−0.18, +1.16] | 0.0000 [−0.0156, +0.0156] | 49.63 | 29.59 |
| Brief: 45% manual detection, 1 h | +0.83 [+0.05, +1.62] | −0.0254 [−0.0391, −0.0117] | 17.88 | 27.16 |

Narrowing the detection advantage from 30 to 15 percentage points reduced
the estimated uptime gain to 2.91 working hours; both endpoint intervals
include zero. With brief checks, Tests avoided 5.31 outage
hours but delivered 9.75 working features per attempt versus 10.16 for Manual.
The time saved on manual testing no longer covered even the 31.66 hours of
workflow upkeep. Better defect detection does not guarantee higher feature
velocity.

To reproduce, use the same [game contribution](../../src/engine/gameplay.contributes.json)
and generate a Studies variant. Compare only within each pair, not all arms
against the first reference.

```sh
node > viral-sensitivity.json <<'NODE'
const base = require("./src/engine/gameplay.contributes.json").contributes[0];
const seeds = Array.from({length: 32}, (_, i) => 101 + i);
const arms = {};
for (const [name, change] of [["Thorough", {manualDetection: 60}], ["Brief", {manualHours: 1}]]) {
  const game = structuredClone(base);
  Object.assign(game.game.scenario.quality, change);
  for (const policy of ["manual", "tests"]) {
    arms[`${name} ${policy}`] = {policy, gameVersion: 2, definition: JSON.stringify(game)};
  }
}
console.log(JSON.stringify({id: "viral-sensitivity", template: "going-viral", seeds, arms}));
NODE
./repotown studies validate viral-sensitivity.json
./repotown studies run viral-sensitivity.json --jobs 2 --budget-seconds 300
for name in Thorough Brief; do
  ./repotown studies compare RUN_ID --arm-a "$name manual" --arm-b "$name tests" \
    --metrics uptime,featureVelocity,escapes,outageHours,manualTestHours,runnerHours --json
done
./repotown studies verify RUN_ID --jobs 2
```

### Archived v1 reference

**Not comparable with v2.** At `14a029b` the seven-arm, 42-attempt study
tested operational automation against game points, without product
deployments or manual vs automated product testing. Its hypothesis was rejected.
Selective averaged 236.17 points versus Manual 299.83; paired difference
−63.67 [−93.17, −33.82]. At seed 7, week 16, Selective shipped 17 changes,
spent 100 h on upkeep and left 15 product changes unfinished (271 points);
Manual shipped 20, spent no upkeep and left 12 (296 points). Manual cannot
have automation incidents by construction. This comparison does not establish
that automation is generally harmful.

## Participant evidence

Keep consented, de-identified **Export trace** files outside the checkout.
Use `./repotown studies workshop TRACE.json --json` locally. Decisions are
replayed, not trusted outputs. Set `runId` to show matching checkpoint rows
separately by game, settings, seed and cutoff. The synthetic run is not modified.
`elapsedSeconds` is wall time, including breaks; over-budget sessions are flagged
against the configured target (15 minutes for Going Viral and Automation
Overload, 30 for From Zero), not discarded or treated as synthetic turns. LLM operators
use `policy: "llm"` and the same explicit command interface, not simulated humans.

For `policy: "human"` only, optionally include `evidence` with a `cohort` code,
`probes` and `questionnaires`. Probes are externally assessed `[correct,total]`
counts for `causalUnderstanding`, `counterfactualPrediction` (commit before
reveal), `pre`, `post`, `transfer`, `riskUnderstanding` and `[unnecessary,total]`
for `hintsBefore` and `hintsAfter`. Use equivalent tests and unseen transfer
tasks. Optional `voluntaryReplay` and `unaidedCompletion` are observed
booleans on `evidence`, not probes inferred from clicks. Missing observations
stay missing. Follow the [counterbalanced protocol](automation-gameplay.md#human-evaluation-protocol).

Administer the published [GUESS-18](https://commons.erau.edu/publication/1508/)
and [PENS](https://game-evaluation.github.io/questionnaires/repository/pens.html)
outside the game under the applicable permissions. Use the authorized wording,
response anchors, reverse coding, missing-item rules and scoring key unchanged.
Import only already-scored dimensions, not items, responses or identities.
Each row has `instrument` (`GUESS-18` or `PENS`), `protocol` (edition/scoring
reference) and `dimensions` (named finite scores). GUESS-18 keys: `usability`,
`narratives`, `engrossment`, `enjoyment`, `creativeFreedom`, `audioAesthetics`,
`personalGratification`, `socialConnectivity`, `visualAesthetics`. PENS keys:
`autonomy`, `competence`, `relatedness`, `presence`, `intuitiveControls`.
No rewording, scoring approximation, imputation, cross-instrument total or
pooling with synthetic seeds. No participant results were collected for this study.
