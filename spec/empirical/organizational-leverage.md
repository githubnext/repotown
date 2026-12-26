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
means all obligations were met; **qualified** also requires a successful
test on the exact merged head. Count completed pairs by merger (player or
developer). **Automated** is a subset of developer completions: qualified,
all required intake delivered by an Issues workflow, no direct player touch
on that pair. Adding these three counts double-counts work.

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
| Automation effectiveness | Automated / arrived when runs are priced. Ten verified hands-off pairs of 14 count as 10/14; successful runs missing a required reply do not count. Also report developer completions / arrived, and operations, credits and resident seconds per completion separately. |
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
node scripts/organizational-leverage.mjs --all --jobs 6
```

Use `--condition lean` instead of `--all` to repeat one panel. The reducer
rejects incomplete, duplicate, misconfigured or unmatched trials. On the
original 16 seeds, the 48 baseline records match [#426](https://github.com/githubnext/repotown/pull/426)
byte for byte (SHA-256 `11e5672d79711f8ae763bfbc6c0c82713d5bc8a81bad0386001ff2cd12aade64`).
Mean completed / operations were Manual 14 / 50, Delegated 13.5625 / 26,
Automated 11.125 / 8. The smaller panel below is not a change in calibration.

## Results and failure seeds

832 trials: 8 conditions × 13 policies × 8 matched seeds. The first four
result columns are mean completions. Remaining columns describe Expert,
except diversity, which counts distinct viable frontier vectors across all
policies. Payback is a count of seeds out of eight, not a mean time.

| Condition | Manual | Delegated | Automated | Expert | Tested | Operations | AI Credits | Best streak (days) | Payback | Diversity |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| reference | 14 | 13.5 | 11.25 | 13.375 | 12.375 | 9.375 | 46.72 | 3.25 | 4 | 5 |
| busy: double arrivals | 22.75 | 17.875 | 13.875 | 18.5 | 17.5 | 13.375 | 77.68 | 4 | 0 | 2 |
| scarce: double attention interval | 11.875 | 13.5 | 9.5 | 13.5 | 12.5 | 10.5 | 42.22 | 3.25 | 8 | 7 |
| lean: busy, 2 residents | 22.75 | 9.5 | 7.75 | 9.75 | 8.75 | 13.375 | 77.68 | 2.875 | 0 | 1 |
| large: busy, 8 residents | 22.75 | 25.125 | 19.875 | 25.375 | 24.375 | 13.375 | 77.68 | 4.375 | 8 | 7 |
| unattended: no late intake fallback | 14 | 13.5 | 11.25 | 11.875 | 10.875 | 7 | 46.72 | 3.5 | 0 | 5 |
| constrained: 30 credits | 14 | 13.5 | 6.625 | 13.375 | 12.375 | 21.125 | 30 | 2 | 0 | 3 |
| sustained: 28 days | 27 | 26.375 | 22.25 | 25.875 | 24.875 | 12.625 | 77.90 | 4.125 | 2 | 8 |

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
failed checks unrecovered. Removing fallback saves 2.375 operations but
loses 1.5 tested completions and drops the governance pass rate from 6/8
to 1/8. A longer streak alone is misleading: even over 28 days Expert
averages 1.125 requests unfinished. These small-sample intervals are
descriptive, not simultaneous bounds or evidence about human players.

**Failure controls.** No action leaves 14 requests unfinished on every
reference seed. Random averages 13.375 completions but 15.875 operations;
a policy name is not an ability ranking. In `constrained`, Automated on
101 exhausts its budget and shows both runaway backlog and a spiral.
The tests also inject unpriced execution, zero reserve, low delivery and
identical strategy vectors. Keep these cases in the denominator.

## Playable follow-up and shadow director

The challenge starts with Pip reviewing, Intake labeling, one CI slot and
240 credits. Demand rises from one to three requests a day, then allows
two days to clear the queue. Win at 34 points with at least 14 qualified
contributions and 10 credits left. Points = max(0, 3 × qualified − operations
− failed-check pairs not yet qualified). Hiring, playbook edits, CI capacity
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
