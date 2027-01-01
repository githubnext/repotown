# Human effort: what replaces implementation?

**Less coding need not mean less work.** In the [four-day synthetic
anchor](adoption-mechanisms.md#d1-labor-is-displaced-not-all-saved),
91.20 fewer implementation hours coexist with 15.14 additional hours in
other activities. Total human occupation falls by 76.06 hours, not 91.20.
The ledger balances; the labor required to *finish and maintain* the output
is not identified. This is a sensitivity analysis, not a workplace estimate.

## Evidence by interaction mode

Targeted review of primary reports (indexed paper text and author updates,
not a reanalysis of participant data). Compare the intervention and denominator,
not the brand. A completion suggestion, an interactive editor with agent
features and an unattended PR assignment are different treatments.

| Intervention and design | Reported result | What it constrains |
| --- | --- | --- |
| **Autocomplete.** [Peng et al.](https://arxiv.org/html/2302.06590), 95 developers randomized to Copilot access or control on a JavaScript HTTP server. | Among completers, 71.17 vs 160.89 minutes, a 55.8% reduction (reported 95% CI 21–89%). Larger gains for less experienced programmers. | A bounded implementation task; conditioning on completion can select different people. No team integration or maintenance clock. |
| **Autocomplete in production.** [Cui et al.](https://economics.mit.edu/sites/default/files/inline-files/draft_copilot_experiments.pdf), randomized access in three firms, 4,867 developers. | Pooled instrumental-variable estimate for use: 26.08% more completed tasks per week (SE 10.3%); less experienced developers adopted more and gained more. | Output, not a time reduction or a clean-merge rate. Take-up, work mix and concurrent work matter. |
| **Interactive, mixed tools.** [METR](https://arxiv.org/pdf/2507.09089v2), permission randomized across 246 real issues for 16 experienced contributors on familiar projects, mostly Cursor Pro with Claude 3.5/3.7 Sonnet. | **19% longer** self-reported completion time (CI +2% to +39%). In the labeled screen subset (Fig. 6), less active coding share coexisted with prompting, output review and waiting. Prior task exposure may matter. | Not an isolated effect of agent mode or familiarity. The [follow-up](https://metr.org/blog/2026-02-24-uplift-update/) found −18% for returning and −4% for new participants, both intervals spanning zero amid selection concerns. Do not extrapolate the slowdown across vintages. |
| **Interactive learning.** [Shen and Tamkin](https://arxiv.org/pdf/2601.20245), randomized assistance, 52 main-study participants new to Python Trio. | No significant mean completion-time improvement; assisted participants scored 4.15 points lower on a 27-point quiz, particularly struggling with debugging. | Comprehension can deteriorate without a clear time change. A quiz score is not an estimate of hours lost. |
| **Agent supervision.** [Workplace shadowing](https://arxiv.org/pdf/2610.33588v1), 11 professionals, about 15 observed hours and 255 prompts. | Mean session shares: 11.3% formulating prompts and 22.1% checking responses. Prompts also clarified requirements and supported understanding. | Direct evidence of specification and oversight work, not a pure specification share, causal increment or per-agent rate. No unassisted counterfactual. |
| **Autonomous PRs: integration.** [Behind Agentic Pull Requests](https://dl.acm.org/doi/10.1145/3793302.3793586), observational AIDev comparison. | Recorded human intervention on 52.17% of agent vs 83.59% of human PRs. **Conditional on intervention**, median churn was 196 vs 66 and duration 42.9 vs 22.2 hours. | Different intervention selection and PR mix. Guidance and corrective edits are visible; silent reading is not. Elapsed duration includes queues, not continuous human service. |
| **Autonomous PRs: follow-up.** [Not All Agents Are Equal](https://arxiv.org/html/2609.17598v1), five agents and humans, 26,283 merged PRs with 90-day follow-up. | No higher per-line maintenance burden for the agents on the authors' measure; revert rates differed by agent, with Codex below and Devin above humans. | Counterevidence to a universal remediation penalty. Subsequent file churn need not repair the original change. Merged-only selection misses rejected attempts; neither churn nor reverts time incident response. |

[Issue-resolution benchmark analysis](https://arxiv.org/html/2608.18280)
associates patch fragmentation and repository scale with agent difficulty.
This motivates a complexity axis, **not** using realized patch size as a
pretreatment label. An agent benchmark does not measure human effort.
Across these designs, expertise, project familiarity, tool experience,
task scope and tool vintage vary together. Neither averaging percentages
nor treating the experiments as bounds on one speed coefficient is justified.

## Reconcile occupation before adding costs

The [published anchor](fixtures/agent-adoption-mechanisms-v1.json) pairs 80
seeds, two reviewers, baseline review pricing, manual A vs delegation B.
These are mean **human hours per town**, B minus A. The activity rows are
disjoint; subtotals use unrounded values.

| Activity | A | B | Change |
| --- | ---: | ---: | ---: |
| Implementation | 107.143 | 15.941 | −91.202 |
| Specification | 0 | 0 | 0 |
| Delegation | 0 | 1.362 | +1.362 |
| Supervision | 0 | 2.305 | +2.305 |
| Review preparation and inspection | 41.364 | 48.603 | +7.239 |
| Testing | 2.014 | 2.165 | +0.151 |
| Repair | 4.789 | 9.709 | +4.920 |
| Remaining occupied activities by subtraction | 1.468 | 0.635 | −0.832 |
| **Non-implementation subtotal** | **49.635** | **64.780** | **+15.145** |
| **All occupied** | **156.778** | **80.721** | **−76.057** |

The remainder is **not** imputed integration. Zero recorded specification
does not mean requirements were free. Implementation is a catch-all;
specification may include commit/push. Output comprehension (2.071 h in B)
is already in supervision; reinspection (0.802 → 1.938 h) overlaps review.
Repair is neither all rework nor incident remediation. Agent session hours,
request waiting and CI are separate clocks. See the [receipt definitions](adoption-production.md).

Scheduled hours stay at 192: idle rises 77.020 and blocked falls 0.963,
balancing the occupation change. This is not a payroll saving or evidence
that authors can fill reviewer seats. Clean merges rise only 0.0875
(paired interval −0.475 to +0.6375), open PRs rise 5.56 → 9.18 and censored
defects rise 2.65 → 6.625. The comparison includes unfinished work, not
equal quantities of completed work. At the observed mix, just **5.51 net
additional human hours per delegation** would erase the occupation saving
(76.057 / 13.8125). This is a threshold, not a missing-hours estimate.

## Heterogeneous sensitivity, not a refit

[adoptionEffort(rows)](../../src/studies/adoption-effort.mjs) takes one
complete matched A–H panel of audited native `adoptionObservation` results
from [Studies](adoption-calibration.md), with `laborAccounting`,
`verificationDemand`, `defectLineage` and `testingMode: "natural"`.
Use parsed `state.evidence`, not trial scalar metrics. Keep different
panels separate. Pair by seed within B−A, D−C, F−E and H−G, keeping
zero-use assignments. `byActivityDeltaHours` uses assisted minus manual;
positive **saved** means lower human occupation. Break-even is the ratio
of mean savings to mean additional delegations, null without exposure;
a negative threshold means labor already rose.

The native ledger does not allocate every hour to a task or identify
prior repository exposure. Instead apply **eight hypothetical population
profiles to the same receipts**. These stress knobs are deliberately
round assumptions, not empirical rates, confidence bounds or model defaults:

* Start with the native implementation saving. Halve the retained fraction
  for each of higher expertise, familiar repository and complex task.
  This tests a faster manual alternative and harder delegation. The grid
  spans one eighth to all of the displacement, not machine speed.
* Per delegation add 0.25 h for specification (0.5 if complex), 0.25 h for
  steering outside comprehension (0.5 for lower expertise), and 0.25 h for
  comprehension (0.5 on a new repository). These model **additional**
  unrecorded work only, including starts that never submit.
* Add 0.25 h of integration per agent submission (1 if complex), and 1 h
  of subsequent remediation per escaped defect **in each arm** (4 if
  complex). Use the escape difference, not all assisted escapes, and do
  not convert open defects into escapes. These are marginal burdens beyond
  existing repair, not assertions that every escape becomes an incident.

For each seed take retained implementation savings minus the observed
non-implementation increase minus those incremental costs. Report the
mean and the count of seeds with higher labor. As an arithmetic example
using the historical A/B means only (13.8125 extra delegations and agent
submissions, 0.5125 extra escapes), lower expertise/new/routine retains
**54.83 h** after 21.23 h extra; higher expertise/familiar/complex yields
**−33.42 h** after 29.675 h extra. These extremes illustrate sign
sensitivity, not measured subgroup effects. No work is rescheduled; the
overlay may exceed available capacity and cannot forecast queues or delivery.

To estimate rather than assume these effects, stratify **before assignment**
by independent skill assessment, prior repository contributions and task
dependencies or blinded scope ratings. Record tool version and proficiency
separately. Randomize mode within supported strata, log refusals, and
time mutually exclusive human attention across authors and reviewers,
including specification, steering, reading, integration and failed attempts.
Link follow-up fixes to the originating change and time remediation over a
common observation window. Retain censored cases and account for repeated
developers and shared teams. Until then, task understanding, integration,
total rework and remediation stay `null` in the observed ledger.
