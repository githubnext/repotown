# The Cost of Change — ODD+D

[Study](https://githubnext.github.io/repotown/studies.html#cost-of-change) ·
[Try the change](https://githubnext.github.io/repotown/cracktro/#com-cost-of-change) ·
[Recipe](../../public/cracktro/studies/cost-of-change.json) ·
[Worker](../../public/cracktro/studies/cost-of-change.js) ·
[Town](../../public/cracktro/studies/change-town.js)

## Overview

**Purpose and patterns.** When does paying to hide a changing user ID pay
back? Make a prediction before stepping: which consumers must change if the
wire representation changes from a number to a string? Which must change if
only storage changes? The null is no paired difference in effort. No reduction
in subsequent external edits under repeated representation changes, or no
net savings at equal delivery and quality, counts against the investment.
Structural reachability alone is not evidence for either hypothesis.

**Entities, state and scales.** The same synthetic application has a web client,
CLI, API, authentication, user service, database, serializer and integration
tests. The three residents have a weekly coin budget, one runner and GitHub
Actions, a review queue and one shared default branch. The architectural
experiment varies logical repository placement, deployment units and owner
teams separately; Git/CI execution in this experiment stays in one town.
Use native portfolio towns to change the Git and labor pools themselves.
Costs are productive-minute equivalents, not prices. Production counts requests,
not unique people. An experimental month is 30 days, two model years are
24 months. There is no warm-up.

**Processes and scheduling.** Open `identity` at 09:00 on day zero, before
any resident has a claim. Each subsequent month adds the same seeded external
requests, before advancing the scheduler. A month advances 2,400 native
quarter-second frames, including nights and weekends. Work consumes capacity
before a push. Tests, human review, paid repair, a merge, and routing of a
deployed build are different events. Read state at the month boundary without
finishing jobs, repairing failures, forcing approvals or discarding stalls.
Count external issues closed by a merge separately from interventions,
pending work and defects. Compare the first merge and the remaining horizon
separately; cumulative cost crossing at unequal delivery is not payback.

## Design concepts and decisions

**Decision makers, information, objectives and emergence.** Residents bid on
permitted work, observe forecasts, retain knowledge and can miss a hidden
assumption. The scorer never receives the answer key. Experimental assignments
intervene on what playbooks can choose, not on the result. A changes the
serializer's public schema directly. B retains a compatibility layer. C first
encapsulates the representation in the same paid change; clients using private
details still have to migrate. The next request has no knowledge of the arm.
Each check is allowed to fail. A repair needs another claim. Cheap generation
and careful verification are competing hypothetical profiles, not measurements
of Copilot. Reviewers can find faults missed by authors; unchecked work
can reach production. Handoffs, repeats, slips in work and future maintenance
are outputs, not attributes of an archetype.

## Details

**Initialization.** All arms in a block start with identical functionality,
residents, workload seed, assignments, calendar, CI capacity and budgets.
Ada (platform) authors and repairs. Bea (clients) and Cam (services) review.
The three share reports at a daily ten-minute 10:00 briefing. A single
runner serves the PR build and test jobs. Weekly budget: 200 coins.
The default identity recipe uses the modular graph, leaky interfaces,
one repository and deployment, aligned generalists, automated analysis
and human authorship. One 60-minute mixed-responsibility liability is on
the serializer. The boundary check is advisory. Automatic production
incidents, unrelated check flakes and conflict draws are off; ordinary
defect density is 1. There is no modeled adoption population in this trial.
Differences in the component graph or rules are treatments. Use the recipe's
eight matched seeds, all three implementations, 24 monthly observations, no
early stopping. Use the separate [factorial and search plan](cost-analysis.md)
for the 15 contrasts, layout, four demand regimes, sensitivity, Pareto and
held-out tests. Keep confirmation seeds and topology families out of search.

**Inputs.** The schedule is keyed only by seed, regime, month and request;
the request tape, including the identity request, must match exactly. Frequency
of features, repairs, interface churn and shocks differs by regime. All sizes,
probabilities, costs, skills, work rates, weights and budgets are pedagogical
assumptions. See the [literature review](architecture-literature.md) for
which observations motivate mechanisms, not their numerical calibration.
Real Git proxies are a separate [chronological evaluation](architecture-import.md).

Month one asks for string IDs. Each later month adds two requests. The
probabilities below are for each draw, in percent. Features go to the web
client, CLI, user service or serializer, as do repairs. Schema changes
target the serializer. An architectural shock changes the API and adds
a private database dependency. Internal work is additional: scheduled
simplification and characterization tests, repayment, optional features
or deletion, and an authentication replacement starting in month seven.
The incremental arm moves callers before retiring the old code in month
ten. The rewrite exposes the change at replacement. No intervention is
counted as delivered external demand.

| Regime | Feature | Repair | Schema | Shock |
| --- | ---: | ---: | ---: | ---: |
| Feature | 60 | 20 | 15 | 5 |
| Churn (catalog) | 20 | 15 | 55 | 10 |
| Shocks | 25 | 20 | 20 | 35 |
| Repair | 15 | 65 | 15 | 5 |

**Submodels.** [Planning](../../src/engine/software/planning.js) prices
information, edits, verification and handoffs. [Impact](../../src/engine/software/impact.js)
walks consumer assumptions. [Evolution](../../src/engine/software/evolution.js)
settles successful writes against a merge head. The [board](../../src/engine/playbooks/simulation.js)
owns scheduling and review; the [production model](../../src/engine/production.js)
routes versions. [Network diagnostics](architecture-networks.md) measure
reachability, not effort. A size increment is not a measure of user value;
co-editing is not causal evidence. We do not observe real architectural intent,
counterfactual prevented bugs, or the value of unshipped work.

The [configuration guide](../../skills/repotown/references/architecture-view.md)
describes contracts, activity minutes and limits. Explicit schema and version
checks take precedence over uncertain assumptions. An analysis reveals
explicit dependencies, not every implicit one. A re-export can expose a
provider's change to its own clients. Paid edits bind the new contract;
unpaid obligations become possible findings, not invisible patches.
Component and relevant test coverage, a linked specification assertion,
or a review can reveal errors. A spec assertion must actually reach its
behavior. The same stale input in a speculative child and its architecture
plan shares a rework budget. Git push records attempts; merge records
completed operations. A failed check stays red without a new action.

An integration escape starts at probability 1 in the affected consumer.
An ordinary local functional defect starts at .08 times severity (1–3).
These are assumptions, not fitted rates. At build time multiply by the
conditional probabilities on the **behavioral** graph, taking the
strongest path at a join rather than counting correlated failures twice.
Route 70% of traffic to web and 30% to CLI, 16 requests per quarter hour.
Sample only otherwise successful requests; do not also deduct global
reliability for routed faults. Old builds retain old exposures. The wider
engine also supports partial and aborted canaries, distinct cohorts and
an adoption-driven workload.

The cost ledger partitions work on **merged** changes into implementation,
comprehension, coordination, verification (including actual reviews) and
remediation (including interest and repair). Maintenance is a second
classification, not a sixth cost: entire repairs and intervention-only
changes plus remediation on other work. Principal is a stock. Observed
amplification is `(cost - intended implementation) / intended implementation`.
Waiting, unmerged work, regional debt and the general meeting calendar
are not extra terms in this ledger. Thus a stalled policy can report a low
cost while consuming capacity. Review minutes in the worker count all
review service, including work that does not land.

## Reproduction and estimands

```sh
npm run build
node scripts/study.mjs run cost-of-change --jobs 1 > identity.jsonl
node scripts/cost-of-change.mjs --quick --jobs 2
node scripts/cost-of-change.mjs --months 24 --seeds 8 --jobs 2
```

Take the mean paired difference (B or C minus A) in merged change cost;
resample **whole matched seeds**, not commits or months, 2,000 times with
analysis seed `identity-cost-v1` for 95% percentile intervals. Always report
open requests, escaped faults and failed traffic with cost; use no composite
claim of superiority. First-month, repeated-change and matched cost-crossing
examples illustrate mechanisms, not an independent significance test.

```sh
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bootstrap, mean } from "./src/engine/experiment-statistics.js";
const rows = readFileSync("identity.jsonl", "utf8").trim().split("\n").map(JSON.parse);
assert.equal(rows.length, 24);
const arms = Object.groupBy(rows, r => r.arm);
for (const block of Object.values(arms)) {
  block.sort((a, b) => a.seed - b.seed);
  assert.deepEqual(block.map(r => r.seed), [101,102,103,104,105,106,107,108]);
  assert(block.every(r => r.state.months === 24 && r.state.delivered === 47 && r.state.open === 0));
}
for (const [a,b] of [["Adapter","Direct"],["Encapsulate","Direct"],["Encapsulate","Adapter"]]) {
  for (const key of ["cost", "maintenance", "crossTeam", "escaped", "failed"]) {
    const delta = arms[a].map(({state}, i) => {
      const control = arms[b][i].state;
      assert.equal(state.tape, control.tape);
      return state[key] - control[key];
    });
    console.log(a, "minus", b, key, mean(delta), bootstrap(delta, "identity-cost-v1", 2000));
  }
}
JS
```

## Identity replay: 2026-12-28

The one-worker `identity.jsonl` command and reducer above (engine `84e69f2c`,
Node 26.15.1) reproduced all three cost contrasts below to displayed precision:
24 trials, 47 deliveries per trial, no open work. The architecture model
already charges for handoffs and runs service traffic. Keeping it fixed lets
us ask whether lower total cost also meant less maintenance and fewer failures.

**Additional paired endpoints**, not new trials: Adapter saved 2,200.5
minutes against Direct but **added** 316.5 maintenance minutes [245.8, 374.9].
Encapsulate versus Direct cut cross-team changes by 31.25 [−33.25, −29]
and escapes by 1 [−1.5, −0.5]. Its mean failed-request difference was
−15,796.6 [−45,169.5, +7,591]; eight seeds do not resolve the direction
of the traffic effect. This replay does not update the separate
[factorial and policy search](cost-analysis.md).

## Observed identity experiment

All 24 synthetic runs delivered the same 47 external requests within
each seed, left none open and served 1,105,920 production requests each.
Means below are over eight matched seeds per arm. Cost and service rows
are simulated minutes. Partial minutes reflect productive work rates.

| Outcome | A: Direct | B: Adapter | C: Encapsulate |
| --- | ---: | ---: | ---: |
| First change | 472.9 | 240.8 | 255.8 |
| First required / paid consumer edits | 6 / 6 | 1 / 1 | 1 / 1 |
| First verification, including review | 68.1 | 36.1 | 36.1 |
| Of which review | 46.1 | 33.1 | 33.1 |
| Subsequent work | 16,135.6 | 14,167.3 | 7,847.1 |
| **Two-year cost** | **16,608.6** | **14,408.1** | **8,102.9** |
| Implementation | 8,328.3 | 7,049.8 | 3,801.4 |
| Comprehension | 3,647.3 | 3,072.0 | 1,557.8 |
| Coordination | 651.5 | 537.8 | 113.9 |
| Verification | 3,235.2 | 2,915.6 | 2,013.4 |
| Remediation | 746.4 | 833.0 | 616.6 |
| Maintenance | 2,361.9 | 2,678.3 | 2,070.4 |
| Outstanding principal / realized interest | 26 / 284.8 | 33.5 / 340.9 | 26 / 150.5 |
| Reviews / review minutes | 59.75 / 2,523.1 | 59.88 / 2,406.4 | 60.25 / 1,952.6 |
| Unpredicted required edits | 0.875 | 0.875 | 0 |
| Escapes, including local defects | 1.125 | 1 | 0.125 |
| Failed requests | 23,675.6 | 23,882.8 | 7,879.0 |
| Cross-team changes | 56.25 | 57 | 25 |
| Added / removed lines | 1,082 / 540.1 | 1,102 / 548.8 | 1,082 / 540.9 |
| Observed amplification | 3.75 | 3.08 | 1.27 |
| Final structural propagation cost | 0.484375 | 0.484375 | 0.484375 |

**Paired total costs**, minutes (95% percentile intervals): B minus A
−2,200.5 [−3,847.2, −863.9]; C minus A −8,505.7 [−9,254.9, −7,738.2];
C minus B −6,305.2 [−7,378.3, −5,208.2]. The final visibility ratios
are identical despite different expenditures. The direct schema change
reached `users`, `auth`, `db` and `cli`, then `api` and `web` through
re-exports. Both alternatives protected public callers. The CLI's private
import still needed work. Adapter retained an old contract to retire;
encapsulation moved the representation inside a stable boundary.

**When did the investment recover?** C initially cost 15 minutes more than
B on every seed. C became cumulatively cheaper at equal delivery in month
two on six seeds and month three on seeds 106 and 107, with no later
reversal. On 101, an API shock and another serializer change took B and C
from 214 and 229 minutes to 686.1 and 607.6 respectively. On 106, two
unrelated user-service repairs left the gap intact (488.1 versus 503.1).
A serializer change and another repair in month three reversed it (777.1
versus 736.1). Stopping before that change would have favored B. This
matched comparison is distinct from the engine's narrower investment ROI,
which credits only avoided interest on subsequent touches.

**How could an edit escape?** In a separate one-month probe, use
`startChange(RepoTown, 102, {analysis:"manual", awareness:.2})` from the
linked town module, then `advanceChange(run, 1)`. The informed forecast
contained only `db`. Implementation found `users` and `cli`; the first
push included those three adaptations. Tests caught `auth` and `api`,
and a paid repair pushed both. The missing `web` adaptation escaped at
merge (playbook second 131,150). The deployed build activated the fault
and telemetered it at 131,760. Of 46,080 requests, 30,827 failed. This is
a deliberately inspected example, not an estimated population escape rate.

**Evolution.** In the default churn regime, mean structural links rose
from 11 at month one to 12.9 at month 24 in every arm. Net added lines
in A went from 123.5 at month six to 260.5 at month twelve and 541.9 at
month 24. The ledger counts all 220 lines of the replacement authentication
module when it lands and the old implementation when it retires. Deletion
and expansion coexisted. The adapter's cumulative
amplification rose from 2.4 to 3.1 while C's fell from 2.6 to 1.3.
This supports looking at trajectories rather than assuming universal
growth, erosion or rejuvenation. These artificial rates and short histories
do not establish laws of real repositories.

**Was there a debt spiral?** The serializer was a hotspot, not by itself
evidence of a queue or a spiral. Across the eight seeds in *each* arm it
was touched by 135 of 247 first-year merges and 148 of 228 second-year
merges. No cyclic group appeared at a monthly cutoff. Even as code grew,
mean interest fell in all three arms. A tangled core is possible in the
model, but this workload did not turn the modular graph into one.

| Arm | Year 1 → 2 interest (minutes) | Year 1 → 2 maintenance / feature effort | Seeds with a rising ratio |
| --- | ---: | ---: | ---: |
| Direct | 194.8 → 90.0 | 3.08 → 1.93 | 2 of 8 |
| Adapter | 234.4 → 106.5 | 3.47 → 1.87 | 3 of 8 |
| Encapsulate | 143.0 → 7.5 | 2.65 → 1.38 | 2 of 8 |

To reproduce this exploratory breakdown, read `run.report` after
`advanceChange(run, 12)` and again after month 24. Difference cumulative
`maintenance` and `interest` over each year. Slice `history` at the
month-12 revision, count `touched` sets containing `serializer`, and sum
`effort` only on rows whose `target` has kind `feature` in `run.tape`.
Divide pooled maintenance by that pooled feature effort, not by the count
of features. Maintenance can include remediation on a feature; these are
not disjoint shares. The first year included a replacement and migration;
the second had 33 rather than 29 feature requests across the eight seeds.
The falling aggregate ratios do not isolate an effect of age or repayment.
