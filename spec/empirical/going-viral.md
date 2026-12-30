# Going Viral: gameplay study ODD + D

[Play](https://githubnext.github.io/repotown/going-viral.html?seed=7) ·
[Illustration](https://githubnext.github.io/repotown/cracktro/#com-going-viral) ·
[Study](https://githubnext.github.io/repotown/studies.html#going-viral) ·
[Recipe](../../public/cracktro/studies/going-viral.json) ·
[Worker](../../public/cracktro/studies/going-viral.js) ·
[Authoring](../../skills/repotown/references/design.md#author-an-enterprise-game)

## Overview

**Purpose and patterns.** Does selective automation improve the terminal game
score relative to leaving work manual on matched synthetic portfolios? A
nonpositive paired difference, increased incidents or displaced delivery
counts against the proposal. Scores evaluate a configuration, not enjoyment.

**Entities, state and scales.** One Automation Tax portfolio per attempt.
Mona and Ducky share two repositories, protected branches and two runners.
A vendor is available by assignment. Assets have owners, review history,
dependency pins, coverage, a maintenance backlog and metered costs. One turn
is 40 work hours; two product changes enter each turn. The city projects
standing duties, not a second work ledger or the number of open requests.

**Processes and scheduling.** At a weekly boundary, choose at most two
interventions using past observations. Sample new duties using opening
pressures. Process the existing change calendar, recovery, recurring requests,
product intake and portfolio service. Observe at close. The next chapter
inherits the same work, staff, credits, assets and debt. Stop at 16 weeks
without draining work. Short cutoffs do not count as failed games.

## Design concepts

**Decisions and emergence.** Manual leaves the rotation unchanged. Random
samples a legal duty then an action. Local, Agentic and Central take the first
eligible duty for their template after prioritizing repairs. Selective ranks
positive estimated remaining labor savings per decision slot using observed
frequency, hours and build estimates. Early discovery changes only its
repetition threshold. Player draws do not consume future demand draws.
Demand opportunities use matched seed/week/duty draws; realized pressure
depends on prior deliveries, outsourcing and incidents, so realized totals
can diverge. Inspect open work as well as points. Automation is not a bonus.

## Details

**Initialization.** Game `going-viral` v1, `automation-economics@1`,
measurement v1. Empty queues, no installed workflows, 80 customers and 5,000
credits. No burn-in. The workshop initially displays two manual weeks; these
are included. Study manifests pin the contribution, overrides, seeds and
implementation revision. The numbered mechanics tutorial is independent.

**Inputs.** All rates and costs are pedagogical assumptions, not observations
of a company. Acquisition is 45 customers/week. Revenue is $10 per customer;
one enterprise account and contract per 200 customers. Workforce includes a
vendor once paid. Delivery count proxies complexity; incidents and exposed
asset-weeks proxy security pressure. Two repositories warrant shared operations.
Discovered duties persist. See the [definition](../../src/engine/gameplay.contributes.json)
for probabilities, thresholds, objectives, scoring weights and intervention lead.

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

## Grading and inference

The [v1 grader catalog](../../src/engine/gameplay-graders.js) is available
through `studies workshop --json`, including definitions, units and scope.
A grade is `null` if inapplicable, with `-1` only for corresponding numeric
worker fields. A score of −1 is valid. Absent decisions, unobserved milestones
and incomplete recoveries are not zero-duration successes. Recovery means
condition on completion; inspect unresolved episodes before comparing arms.

- The launch and scale milestones are 4 and 12 shipped changes at weeks 4
  and 10. Win at week 16 with at least 20 shipped, at most 3 open duties,
  at most 8 hours of debt and no unresolved crisis. The separate configuration
  checks require a win, at most 40 maintenance hours and no accounting violations.
- Score 10 points per shipment and 1 per completed duty; subtract 2 per
  outstanding duty, 1 per debt hour and 0.005 per vendor dollar. Decision
  metrics count interventions followed by an observed turn, not clicks or
  previews. A fleet campaign consumes one slot.
- Warn at 8 queued changes, enter crisis at 13, recover at 7 or fewer.
  Compare advance warning with a two-week response time. Warning fairness
  and queue migrations are descriptive proxies, not causal tests. Demand
  conservation catches double credit, not every exploit.
- Strategy viability (win at least half the seeds), strict-win dominance and
  outcome diversity require a full matched terminal panel. An arm is a
  policy/configuration pair, not a person.

```sh
./repotown studies describe going-viral
./repotown studies schema going-viral
./repotown studies plan going-viral --jobs 2
./repotown studies run going-viral --jobs 2 --budget-seconds 180
./repotown studies results RUN_ID --json
./repotown studies verify RUN_ID --jobs 1
./repotown studies optimize going-viral --jobs 2
```

Use the fixed seven-arm matrix, seeds 7, 19, 23, 31, 43 and 53, and no early
stopping. Compare paired seed differences with the Studies deterministic
1,000-draw percentile bootstrap (95%, analysis stream keyed by template,
reference, candidate and metric). No multiple-comparison correction;
exploratory, not confirmatory. The separate [optimization recipe](../../public/cracktro/studies/optimize-going-viral.json)
uses disjoint development, validation and held-out policies and growth scenarios,
with guards on incidents, queue and upkeep. Do not tune on held-out results.

**Reference run.** In the 42 synthetic attempts the hypothesis was rejected.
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
against 20 minutes, not discarded or treated as synthetic turns. LLM operators
use `policy: "llm"` and the same explicit command interface, not simulated humans.

For `policy: "human"` only, optionally include `evidence` with a `cohort` code,
`probes` and `questionnaires`. Probes are externally assessed `[correct,total]`
counts for `causalUnderstanding`, `counterfactualPrediction` (commit before
reveal), `pre`, `post`, `transfer`, `riskUnderstanding` and `[unnecessary,total]`
for `hintsBefore` and `hintsAfter`. Use equivalent tests and unseen transfer
tasks. Missing probes stay missing.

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
