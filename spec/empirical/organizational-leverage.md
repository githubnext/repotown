# The Automation Dividend: organizational leverage (ODD)

## Overview

**Purpose and patterns.** Can delegation save operations at equal delivery?
Does unattended intake leave obligations behind? Fewer clicks with fewer
completed requests is not sufficient evidence. Compare output, tested
output, cost, staffing, recovery and the longest productive streak together.

[Play the challenge](https://githubnext.github.io/repotown/?level=automation-dividend) ·
[Run the reference panel](https://githubnext.github.io/repotown/studies.html#organizational-leverage) ·
[Results and failure seeds](#results-and-failure-seeds)

**Entities, state and scales.** One synthetic repository, the linked opening
pair, outside contributions, 2/4/8 residents, Actions and agentic factories.
One step is 600 ticks (20 game seconds, one simulated day). AI Credits,
resident seconds, operations and requests are different units.

**Scheduling.** [Reuse the first study](gameplay-balance.md), including its
pre-generated issue, size and domain tape, review shifts, couriers, independent
seeded player clock and day-six reply demand. Each player chooses at most one
operation per attention interval plus uniform integer jitter below one quarter
of that interval. Sample cumulative counts before each new batch; drain
pending events at the final cutoff, not queued work. No warm-up or grace period.

## Design concepts

**Decisions and emergence.** [Policies](../../public/cracktro/studies/organization-town.js)
see visible issues, PRs, checks, wallet, delivery events, roster and their own
actions. No queue peeking, latent defects, future tape, model truth or access
to the scoring observer. Attention is ticks between decisions; competence the
percent chance to act; risk controls investment in verification, repair and
late intake fallback; automation must outweigh cost sensitivity; horizon in
days controls advance setup versus waiting for demand. These are stylized
decisions, not fitted human skill estimates. The random control samples
eligible actions; no action does nothing. Original controls keep their
published rules. Roles have heterogeneous seeded domain competencies.
Service, waiting, exceptions, delivery and spending emerge from the engine.

## Details

**Initialization.** [Recipe](../../public/cracktro/studies/organizational-leverage.json):
13 policies, seeds 101–108, 14 days. Start with idle residents, no workflows,
180 credits, no history or profile persistence. This compares investment
from scratch, unlike the playable follow-up with inherited infrastructure.
The [worker](../../public/cracktro/studies/organizational-leverage.js), Explore
and [interactive replay](https://githubnext.github.io/repotown/cracktro/#com-organizational-leverage)
share the same model. Predict the longest streak on seed 101, step once,
then finish at day 14. The three-arm illustration is not the full experiment.

**Inputs and stopping rule.** Fixed pedagogical panel, no optimization or
stopping on significance. Repeat with double arrival counts, doubled player
intervals, 2 and 8 residents under double demand, supervision disabled,
30 credits, and a 28-day two-cycle tape. Keep the reply requirement after
day six. Compare the same seeds within each condition; across workload
levels counts change and tapes need not be identical. No default calibration
changes. Resample paired seeds 2,000 times (`organization-v1`) for descriptive
95% percentile intervals. Report missing denominators and failure seeds.

**Submodels.** [Measurement](../../public/organization.js) is read-only
except for explicit supervision commands. The engine's playbooks, CI and
economy own execution. Tests are evidence, not proof of defect freedom.
Manual runs lack the resident test trace: zero qualified means no observed
proof, not zero quality. No wage, satisfaction, or conversion between human
time and credits is inferred.

## Evidence and handoffs

Each arrived issue/PR pair owes a label, a merge and, from day six, a
reply. The opening issue specifically needs `documentation`. **Completed**
means all obligations are currently met; **qualified** also requires a successful
test on the exact merged head. Count completed pairs by merger (player or
developer). **Workflow completed** counts completed pairs whose required
intake came from workflows, including manual dispatch. **Automated** is a
subset of both developer and workflow completions: qualified, team-reviewed,
all required intake delivered by Issues triggers, no player intervention
on that pair. Do not add overlapping counts. Orchestrator's `autonomous`
restricts this subset to requests requiring replies; `verified` measures
tested team merges even when intake is missing.

Measurement v2 joins execution events by `runId`, not factory and issue.
The accepted job retains its trigger, workflow, policy evidence and costs
even if edited before the courier arrives. Only delivery of an expected
output satisfies the obligation; cancellations, departures, repeated events
and failed attempts do not. A retry gets a new ID, not a new obligation.
Label removal invalidates classification when no valid label remains.
Revisions invalidate approvals and tests; a replacement cannot inherit
merge credit. Historical mastery and recorded day ends do not change.

Count one successful player command, not each consequence. The operation
breakdown is direct work, configuration, maintenance, recovery, delegation
and supervision. For example, assigning multiple reviewers is one delegation;
changing that assignment is maintenance. A manual dispatch is delegation,
not another operation at start or delivery. A correction after failure is
recovery. `setup` counts first installations across categories, not extra
operations. Scenario setup, residents, reading, accessibility and hints are
free. Explicit audits cost one supervision operation.

Track labeling, replies, review, testing and repair separately. Eligibility
is all arrivals except replies (only when requested) and repairs (only after
a failed check). Count a review with a merge, a test on the merged head and
a repair with a subsequent tested merge. Per eligible pair, count at most
one attempt, exception, correction and recovery per responsibility, not one
per retry. Coverage = served / eligible; reliability = served without an
observed exception / attempted; correctness proxy = served on qualified
pairs / served. The last measure depends on downstream work; it cannot
judge prose or attribute a defect to a reviewer. Exceptions include failed
checks, failed runs and canceled outputs. A later service resolves an
exception; a human edit after failure counts as a correction, not necessarily
a successful recovery. An obligation still queued at cutoff is not served.

Installed means the relevant playbook or workflow is present now. The
following are attempt-local evidence labels, not an irreversible unlock
ladder or [personal skill estimates](player-mastery.md):

| Label | Evidence required |
|---|---|
| Unobserved | No service yet, even if installed. |
| Assisted / manual | Player service with a recorded hint / without one. Independent player evidence takes priority. |
| Delegated / automated | Developer / workflow service, respectively. Retain the actor counts even when the displayed label changes. |
| Dispatched / other | Manually triggered or other non-Issues intake. Counts as service, not independent automation. |
| Supervised | An explicit audit after independent service. Reading a report is not an audit. |
| Autonomous | At least two independent services, two consecutive intervention-free days with new independent service and no unresolved observed exception for this role. |
| Governed | Autonomous, complete coverage, and new independent service after an audit. A new gap can remove this label. |

An audit records inspection, not comprehension. Per-role setup and
maintenance count affected responsibilities, so a single edit can appear
in several rows. Allocate an intake run's credits equally across its
configured outputs; use the economy ledger for total spend. Resident effort
covers review seconds and human repair minutes converted to seconds, not
all employment costs. Recovery credits count failed and repeat runs against
failed outputs; they are part of operating spend, not an additional charge.

## Grader contracts

[`gradeOrganization` and `strategyGrades`](../../scripts/organizational-leverage.mjs)
are offline diagnostics, not challenge rules. Rates are fractions; undefined
denominators are `null`, excluded from means and reported in `missing` or
interval sample counts. Score each seed first. Never reward inactivity as a
cheap strategy. Cutoffs are design choices, not calibrated thresholds.

| Diagnostic | Definition and example |
|---|---|
| Economic sustainability | Positive completions, at least 80% delivered, positive ending wallet, no stalled days and, if any agent ran, spending above setup. A 12/14 town with reserve can pass; free runs or an empty wallet fail. |
| Organizational leverage | Manual operations per completion on the matched seed times actual completions, minus all player operations. Report this workload-normalized saving only for sustainable runs with a defined control. Pass only for positive savings **and** at least Manual's total and qualified output. Saving 10 operations but dropping a request fails parity. |
| Break-even workload | For a leveraged run with hands-off output, take cumulative completions at the first day after the last deficit (no automated completion yet, or cumulative operations above the matched unit cost times cumulative completions). At 3 operations per manual delivery, costs 3, 7, 8, 9 at deliveries 1–4 pay back at 3, not 1. This is operation payback, not financial return. |
| Automation effectiveness | Workflow completed / arrived when at least one run executed and runs are priced. A dispatched reply can count here, never toward hands-off delivery (`automatedRate`). A successful run missing a required reply cannot. |
| Technical recovery | Verified repairs / distinct failed-check pairs. A repair or revision followed by a passing test counts before merge or reply. A passing rerun can clear an unresolved failure without demonstrating a repair. |
| Recoverability | Distinct failed-check pairs subsequently qualified / failed-check pairs. One recovered out of two is 0.5, not full recovery; none exposed is unknown. |
| Backlog stability | Positive delivery, no runaway and final unfinished count no greater than at day-one close. Growth is that difference. Count open merges, missing labels and missing replies separately: one request can owe all three. |
| Autonomy duration | Longest consecutive run of days with new hands-off completions and no operations. Require sustainability and at least two days. An idle day breaks the streak. |
| Governance effectiveness | Sustainable with some hands-off output, at least 80% of completions tested, every observed failed-check pair recovered, no outstanding red PR, missing label or reply. A single stranded reply fails. This evaluates outcomes, not the role audit label. |
| Runaway accumulation | Three consecutive increases in unfinished requests ending at four or more, e.g. 1, 2, 3, 4 but not 1, 2, 2, 4. Detects backlog, not wealth; a later recovery does not erase the warning. |
| Death spiral | Over three days, completions flat, backlog up and wallet exhausted or stalled-day count rising. A quiet week with no arrivals is insufficient. This is a warning, not proof of permanent collapse. |
| Diversity and dominance | Admit arms with mean delivery ≥80% and sustainable on ≥50% of seeds. Maximize mean completed and qualified, minimize operations, credits and resident seconds. Count distinct undominated vectors, not policy names. A cheaper equal-output clone dominates; one trading more edits for lower cost does not. Require at least two eligible arms and strict improvement on some dimension against every other arm to report a dominant strategy. |

## Reproduce

Node 26.15.1, from the repository root:

```sh
npm run build
npm run --silent study -- public/cracktro/studies/gameplay-balance.json --jobs 4 > baseline.jsonl
npm run --silent study -- public/cracktro/studies/organizational-leverage.json --jobs 1 > trials.jsonl
node scripts/organizational-leverage.mjs trials.jsonl
node scripts/organizational-leverage.mjs --all --jobs 1 > organizations.json
```

Use `--condition lean` instead of `--all` to repeat one panel. The reducer
rejects incomplete, duplicate, misconfigured, unmatched or pre-v2 trials.
For comparison run the same commands with the code and grader at
[64e5c88d (unversioned v1)](https://github.com/githubnext/repotown/blob/64e5c88d10722471de4c054f8454249d450b351e/spec/empirical/organizational-leverage.md).
Compare by condition, policy and seed, checking workload equality first.
The browser separates cached results by measurement version; profile and
campaign keys are unchanged. The [16-seed comparison](gameplay-balance.md)
uses a larger panel, not different calibration.

## Results and failure seeds

### Staffing and supervision: 2026-12-28

**Matched replay.** Engine `84e69f2c`, Node 26.15.1, measurement v2,
one worker. `--all` reran all 832 trials. The four mean completion
columns, Expert payback counts and frontier diversity reproduced the
historical table below in every condition. One displayed endpoint changed:
scarce-attention Expert averaged **12.375 tested** rather than 12.5.
No condition had a strictly dominant policy. Reference Expert still
missed payback on 103, 104, 107 and 108. These are the same workload
seeds, not evidence from additional organizations.

**New exploratory comparison.** Does the advantage of eight residents at
double load survive without the Expert's late label and reply fallback?
Keep the existing `large` condition (14 days, seeds 101–108) and clone
only Expert with `supervise: false`. Reuse Manual for grading. This is
24 trials, of which 16 repeat controls, not an extra 24 independent towns.

```sh
node - <<'JS'
import { resolveStudy } from './public/studies.js';
import { runTrials } from './scripts/study.mjs';
import { analyzeOrganizations, panel } from './scripts/organizational-leverage.mjs';
import { bootstrap, mean } from './scripts/policy/statistics.mjs';
const { url } = await resolveStudy('organizational-leverage');
const design = panel('large');
const { Manual, Expert } = design.arms;
design.arms = { Manual, Expert, Unattended: { ...Expert, supervise: false } };
const rows = await runTrials(design, url, 1);
console.log(analyzeOrganizations(rows, design).arms);
const state = (arm, seed) => rows.find(r => r.arm === arm && r.seed === seed).state;
for (const key of ['completed', 'qualified', 'interventions', 'incompleteIntake']) {
  const delta = design.seeds.map(s => state('Unattended', s)[key] - state('Expert', s)[key]);
  console.log(key, mean(delta), bootstrap(delta, 'organization-v1', 2000));
}
JS
```

Without fallback, Expert saved 6.375 player operations [5, 7.75] but
lost 4.25 completed and 4.25 tested requests [3.375, 5.125] each.
Every seed left intake incomplete. Mean completions fell from 25.375
to 21.125, below Manual's 22.75 (paired gap −1.625 [−2.75, −0.5]).
Payback fell from eight seeds to two. Extra reviewers cannot substitute
for missing intake actions in this model. This is a completion rule,
not a claim about the value of labels on real projects.

### Historical v2 results

832 trials per revision: 8 conditions × 13 policies × 8 matched seeds.
All workload tapes matched. The first four
result columns are mean completions. Remaining columns describe Expert,
except diversity, which counts distinct viable frontier vectors across all
policies. Payback is a count of seeds out of eight, not a mean time.

| Condition | Manual | Delegated | Automated | Expert | Tested | Operations | AI Credits | Best streak (days) | Payback | Diversity |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| reference | 14 | 13.5 | 10.375 | 13.375 | 12.375 | 9.375 | 46.72 | 3.25 | 4 | 5 |
| busy: double arrivals | 22.75 | 17.875 | 12.75 | 18.5 | 17.5 | 13.375 | 77.68 | 4 | 0 | 2 |
| scarce: double attention interval | 11.875 | 13.5 | 9.125 | 13.5 | 12.5 | 10.5 | 42.22 | 3.25 | 8 | 7 |
| lean: busy, 2 residents | 22.75 | 9.5 | 7.375 | 9.75 | 8.75 | 13.375 | 77.68 | 2.875 | 0 | 1 |
| large: busy, 8 residents | 22.75 | 25.125 | 18.375 | 25.375 | 24.375 | 13.375 | 77.68 | 4.375 | 8 | 7 |
| unattended: no late intake fallback | 14 | 13.5 | 10.375 | 11.875 | 10.875 | 7 | 46.72 | 3.5 | 0 | 5 |
| constrained: 30 credits | 14 | 13.5 | 5.75 | 13.375 | 12.375 | 21.125 | 30 | 2 | 0 | 3 |
| sustained: 28 days | 27 | 26.375 | 20.875 | 25.875 | 24.875 | 12.625 | 77.90 | 4.125 | 2 | 7 |

### Matched v1 → v2 changes

107 trials changed at least one shared terminal metric or grade (excluding
the nested role and daily records). Seeds below are offsets from 100.
The last column counts paybacks across all policies, not only Expert.

| Condition | Automated mean completed | Automated seeds | Random seeds | Reliability specialist seeds | Expert seeds | Paybacks |
|---|---:|---|---|---|---|---:|
| reference | 11.25 → 10.375 | 1,2,4,5,6,8 | 5,8 | 1,2,3,5,6,8 | — | 12 → 12 |
| busy | 13.875 → 12.75 | 1–6,8 | 7 | 1–3,5–8 | — | 1 → 1 |
| scarce | 9.5 → 9.125 | 6,8 | 2,6,8 | 2,8 | — | 23 → 23 |
| lean | 7.75 → 7.375 | 1–6,8 | 7 | 1–3,5–8 | — | 0 → 0 |
| large | 19.875 → 18.375 | 1–6,8 | — | 1–3,5–8 | — | 25 → 23 |
| unattended | 11.25 → 10.375 | 1,2,4,5,6,8 | 5,8 | 1,2,3,5,6,8 | — | 4 → 4 |
| constrained | 6.625 → 5.75 | 1,4,5,6,8 | 1,8 | 1,2,3,5,6,8 | 4 | 0 → 0 |
| sustained | 22.25 → 20.875 | 1,2,4,5,6,8 | 5,8 | 1,2,3,5,6,8 | — | 6 → 6 |

**Mechanism.** The late reply edit no longer changes jobs already in flight.
Fewer parcels can shift the seeded economy's subsequent adoption, cost and
failure draws (spend changed on 90 trials, run failures on 82). This is
execution behavior, not a side effect of observation. Missing replies changed
on 47 trials, labels on 41, completed and qualified counts on 38 each, full
recovery on 13 and hands-off delivery on 74. Automated does not backfill;
Random and Reliability sometimes do, changing operation totals on 40 trials.
Without fallback, Reliability lost 0.75 completions on average. With a tight
budget, dropped queued work now records exceptions: Expert 104's corrections
rose from two to four without changing total operations. The only v2 gaps
between workflow and hands-off counts were scarce Random 102 (4 vs 3) and
106 (4 vs 2). These policies do not exercise manual dispatch; the dispatch
and mixed-mode regressions do.

**Rankings and pass criteria.** No mean delivery leader or governance verdict
changed. Automation enthusiast passed Automated on completions and qualified
output in every panel except scarce (previously tied in reference and
unattended). In constrained, Expert now uses fewer operations than Reliability
(21.125 vs 22.125, previously 21). Only the sustained frontier changed:
Automated dropped below both viability thresholds (77.3% delivered, 2/8
sustainable, previously 82.4% and 4/8). No new dominant policy emerged.

Large Automated 102 and 108 fell from 24 completions to 19 and 21 of 27,
losing sustainability, leverage and payback at two deliveries. Scarce Random
108 still completed 14 but took 20 rather than 17 operations, moving payback
from 6 to 11. No other break-even value changed. Autonomous passes also fell
for Automated 104 in reference and unattended, 101 and 104 in sustained,
and scarce Reliability 108; large Reliability 101 and sustained Random 108
gained passes. New runaway warnings: busy Automated 102/106, large 101/102
and constrained 108 (also a new spiral).

**Attention and scale.** Delegated minus Manual completions shift from
−0.5 [−1, −0.125] to +1.625 [1, 2.25] with scarce attention. Under double
demand, Expert minus Manual changes from −13 [−14.5, −11.625] with two
residents to +2.625 [1.75, 3.375] with eight. Mean cumulative time until
first reviewer claim (including still waiting at cutoff) drops from 77,921
to 8,755 ticks. This measures review capacity, not communication overhead.
No panel has a strict dominant strategy. Only Manual qualifies in `lean`.

**Return and quality.** Reference Expert saves 38.39 [36.55, 40.05]
operation equivalents, but completes 0.625 fewer requests on average and
adds 12.375 [11.875, 12.875] tested contributions. Among the four runs
reaching parity and paying back, mean break-even is 3 [2, 4.25] completed
requests. Seeds 103, 104, 107 and 108 miss parity; 103 and 107 leave
failed contributions unfinished; only 107 still lacks a passing test.
Removing fallback saves 2.375 operations but
loses 1.5 tested completions and drops the governance pass rate from 6/8
to 1/8. A longer streak alone is misleading: even over 28 days Expert
averages 1.125 requests unfinished. These small-sample intervals are
descriptive, not simultaneous bounds or evidence about human players.

**Failure controls.** No action leaves 14 requests unfinished on every
reference seed. Random averages 13.375 completions but 16.625 operations;
a policy name is not an ability ranking. In `constrained`, Automated on
101 exhausts its budget and shows both runaway backlog and a spiral.
The tests also inject unpriced execution, zero reserve, low delivery and
identical strategy vectors. Keep these cases in the denominator.

## Playable follow-up and shadow director

The challenge starts with Pip reviewing, Intake labeling, one CI slot and
240 credits. Demand rises from one to three requests a day, then allows
two days to clear the queue. Win at 34 points with at least 14 qualified
contributions and 10 credits left. Points = max(0, 3 × qualified − operations
− unresolved technical failures). Count each PR with a failed check once
in `failures`; `unresolved` counts those without a current passing test.
`verifiedRepairs` requires an observed repair or revision and passing test.
`incompleteIntake` counts pairs missing a label or required reply once.
`recovered` counts previously failed pairs now qualified. Missing intake
withholds the three points but incurs no technical penalty of its own.
Hiring, playbook edits, CI capacity
and workflow changes consume operations. No choice is made by the observer.
On seed 101 the browser playtest added review and repair coverage, installed
tests, enabled replies and corrected a missed label on `request-4`: 14
tested, 13 hands-off, six operations, 36.69 credits left and 36 points.
Alternative runs with an extra reviewer or runner also cleared the target.

Use `/mastery organization` and `/mastery dashboard` for current evidence
and cumulative day-end comparisons. In the follow-up `/mastery audit` and
`/mastery runner` each cost one operation. `/mastery shadow` records health
(qualified / arrived), independent player skills, role stages, operations
per completion and queues. `/mastery history` explains suggested recovery,
automation or responsibility changes. No policy, difficulty, workload or
random stream changes in response. These are attempt-local, not saved
profile inputs.

## Research context

[Grimm et al. (2020)](https://doi.org/10.18564/jasss.4259) motivate the
ODD schedule and separation of design and results. [Bainbridge (1983)](https://doi.org/10.1016/0005-1098(83)90046-8)
motivates counting exception handling, and [Parasuraman, Sheridan & Wickens
(2000)](https://doi.org/10.1109/3468.844354) motivate separating automation
by responsibility. The stages here are game-specific, not their scale.
[Efron (1979)](https://doi.org/10.1214/aos/1176344552) informs resampling;
[Roijers et al. (2013)](https://www.jair.org/index.php/jair/article/view/10836)
motivate keeping competing objectives visible. None supplies the game's
thresholds or validates these synthetic players.
