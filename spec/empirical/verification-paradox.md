# The verification paradox: Study H forensic baseline

## Status and question

This is a **synthetic forensic baseline**, not an empirical validation or a
completed decomposition. Why does offering agents coincide with less human
work and review, more waiting PRs, and fewer merges in Study H? The answer
could involve configuration, scheduling, measurement, or interacting
mechanisms. The results do not establish that agents cause a general
productivity or quality effect in real organizations.

The tracked continuation is [#599](https://github.com/githubnext/repotown/issues/599).

The original Study H recipe and its four-day, eight-seed design are unchanged.
The [sanitized reproduction bundle](verification-paradox-study-h.json)
contains the exact definition, provenance and terminal measurements for all
16 arm/seed trials. It does **not** contain per-PR or per-person review
histories. Those observations cannot be reconstructed from its aggregates.

## Reproduction and ODD+D

Study H's entities are four synthetic authors, two dedicated reviewers, their
playbooks, issues and pull requests in a town. Both arms share the same
population and workload seeds, calendar, policy, verification setting and
review staffing. The manual arm has no author delegation access and uses a
manual interaction strategy; the access arm offers delegation to all four
authors and uses a delegator strategy. Use of access is endogenous. Thus this
is a combined access-and-strategy contrast, not an isolated effect of agent
use. Seed matching does not guarantee identical realized changes, defects or
service demands after behavior diverges.

The source revision for the archived run is
`450bc8bbe2fee700cb95f6f8bf2de1a25ccf4b78`, Node `26.15.1`, using the
registered recipe `developer-assistance-productivity`, seeds 223, 227, 229,
233, 239, 241, 251 and 257, and four simulation days. Reproduce from that
revision with a built checkout:

```sh
./repotown doctor
./repotown studies describe developer-assistance-productivity
./repotown studies plan developer-assistance-productivity
./repotown studies run developer-assistance-productivity --jobs 2 --budget-seconds 300
./repotown studies results RUN_ID
./repotown studies verify RUN_ID
./repotown studies export RUN_ID --sanitized --out bundle.json
```

The archived run `run-20261230095423-developer-assistance-pro-30d46def`
completed all 16 trials; `verify` passed deterministic replay, provenance,
checkpoint, trial-log and reduction checks. This is a reproduction of the
model, not independent validation against people. A separate child session
reproduced every terminal metric from a clean archive of the source revision;
the original report cites an earlier matching run. Fingerprints do not cover
every transitive source module or indicate a dirty worktree; the clean-archive
replay, rather than the original manifest alone, supports revision attribution.

## Results and measurement contract

Each row is a terminal town observation, not a population of independent
people. Participation is a strategy-weighted model construct, not an
independent observation of cognitive engagement. The columns are human hours,
review hours, merged PRs, clean merged
PRs, open PRs, PRs waiting for review, escaped severity and cognitive
participation respectively. Hours are rounded to three decimal places.

| Seed | Arm | Human h | Review h | Merged | Clean | Open | Waiting | Severity | Participation |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 223 | manual | 129.709 | 29.250 | 9 | 8 | 3 | 1 | 1 | 1.000 |
| 223 | access | 51.864 | 8.000 | 5 | 2 | 11 | 9 | 7 | 0.261 |
| 227 | manual | 134.694 | 16.500 | 6 | 6 | 3 | 1 | 0 | 1.000 |
| 227 | access | 77.549 | 8.000 | 5 | 5 | 10 | 7 | 0 | 0.618 |
| 229 | manual | 141.545 | 21.813 | 7 | 5 | 5 | 3 | 3 | 1.000 |
| 229 | access | 58.459 | 7.794 | 4 | 3 | 12 | 10 | 1 | 0.328 |
| 233 | manual | 141.658 | 16.500 | 5 | 5 | 6 | 4 | 0 | 1.000 |
| 233 | access | 72.145 | 4.000 | 4 | 3 | 11 | 9 | 1 | 0.484 |
| 239 | manual | 147.273 | 16.255 | 5 | 4 | 4 | 1 | 4 | 1.000 |
| 239 | access | 64.450 | 8.000 | 7 | 5 | 8 | 6 | 5 | 0.125 |
| 241 | manual | 147.831 | 23.661 | 5 | 4 | 5 | 3 | 2 | 1.000 |
| 241 | access | 53.309 | 6.000 | 4 | 2 | 12 | 9 | 3 | 0.269 |
| 251 | manual | 148.620 | 19.103 | 5 | 3 | 4 | 2 | 5 | 1.000 |
| 251 | access | 58.289 | 5.000 | 4 | 2 | 12 | 10 | 4 | 0.361 |
| 257 | manual | 142.957 | 23.500 | 5 | 4 | 2 | 0 | 2 | 1.000 |
| 257 | access | 62.432 | 6.239 | 4 | 2 | 11 | 9 | 5 | 0.148 |

The means reproduce 141.79 versus 62.31 human hours and 20.82 versus 6.63
review hours. The 79.47-hour difference is a difference in **recorded human
work**, not an accounting of scheduled capacity or proof that the time became
available to review. Review and steering are subsets of human work and must
not be added to it. Manual and access arms average 5.875 versus 4.625 merges
and 4.875 versus 3 clean merges. The previously documented paired seed
bootstrap interval for the severity difference is [-0.375, 2.878]; its sign
is uncertain. See [Study H's measurement definitions and intervals](augmented-developer.md#study-h-assistance-productivity).
The eight-seed result pools three pilot and five reserved seeds; the reserved
five alone average -0.4 merges. The automated synthetic-study decision and
seed bootstrap do not constitute independent confirmation or real-world
confidence statements.

`openPulls` includes drafts; `backlog` is a PR-level waiting proxy that does
not check every reviewer-specific eligibility condition or first-offer delay;
unfinished demand counts unresolved issues, including issues with pending PRs.
These overlapping quantities must not be summed. Pending work
at the cutoff is right-censored for eventual delivery. Clean merges and
escaped severity depend on privileged simulation truth. `verified` denotes
independently reviewed delegation, not correctness or approval. Cognitive
participation is an activity-hour-weighted synthetic measure for the authors,
excluding the dedicated reviewers, not a direct measurement of human cognition.
Manual strategy assignments assign full human participation to every activity;
the measure includes machine activity in its denominator, so delegation can
lower it by construction. Do not interpret that contrast as evidence of
declining human skill or attention.

## Matched review-effort counterfactual

The opt-in `reviewEffort=baseline` policy uses the ordinary playbook's
size-scaled sampled work distribution for both human and agent submissions.
The original default instead uses the configured verification effort for
agent submissions. This does not change the perceived delegation cost,
other review overhead or required-approval policy. It can change review
offer scoring, willingness, assignment and completed review counts. Equal
conditional policies do not make different PRs or their sampled durations
identical. Study H's ordinary review starter samples 120, 180 or 420 minutes
per size unit with mean 186 minutes, versus the configured 15-minute
verification base: the control is a substantial change in service demand.

The [sanitized counterfactual bundle](verification-paradox-equal-effort.json)
records all 16 trials of
`run-20261230095924-developer-assistance-pro-b7f74af6`. It used the same
seeds, horizon and arm configurations as the baseline, with the control
enabled in both arms. The code included the opt-in control and was uncommitted
at run time; use the bundle's implementation fingerprint, not its Git commit
alone, to identify that implementation. The run passed deterministic replay.
Run a corresponding comparison from a checkout containing the control:

```sh
./repotown studies run developer-assistance-productivity --param reviewEffort=baseline --jobs 2 --budget-seconds 300
./repotown studies verify RUN_ID
./repotown studies compare ORIGINAL_RUN_ID RUN_ID
```

In the access arm, changing this policy increased mean recorded review work
from 6.63 to 24.72 hours, changed merges from 4.625 to 2.125 and changed the
waiting-PR proxy from 8.625 to 11.25. The mean paired merge difference was
-2.5, with a paired seed-bootstrap 95% interval [-3.5, -1.375]; seed-level
differences ranged from -5 to 0. Manual-arm measured outcomes were unchanged.
The cross-run comparison's overall decision is `inconclusive` because its
primary reference comparison is the unchanged manual arm. These are
model-conditional, eight-seed diagnostics, not general estimates or an
explanation of the original review-hour reduction: changing effort also
changes the simulation's subsequent scheduling and work trajectory. Other
interventions, effort accounting and independent validation remain necessary.

## Forensic findings and unresolved mechanisms

**Confirmed design features.** The original configuration combines agent
access and interaction strategy. Authors and reviewers have different fixed
playbook assignments, so saved author work does not automatically make an
author a reviewer. Agent review can use a configured 15-minute base effort,
scaled by change size, instead of the sampled baseline; other overhead can
also apply. Actual effect sizes for either
feature require matched interventions.

**Confirmed observation limits.** Terminal arm/seed measurements do not
provide a complete person-by-person scheduled-time budget or PR-level review
event ledger. Productive review work is not equivalent to reviewer occupation:
setup, attention, interruptions, calendars and other work also affect
availability. The reported difference in human hours therefore remains
unallocated, and the 14.19-hour drop in review hours is not yet causally
decomposed. A prior report mislabeled waiting PRs as open PRs; the current
Study H report corrects it.

The steering activity path records human participation using the scheduler's
human-versus-machine phases, while the non-steering path uses strategy
assignments. Phase 2A–2B (`measurementVersion: 3` on `verification-k1` and
`verification-k2`) reconciles scheduled human capacity and pending review
obligations to zero residual, and Phase 2C adds canonical `DefectIdentity`,
structured `DetectionEvidence` / `InvestigationRecord` / `RepairAttempt`
provenance, and strict observable-channel belief boundaries (`explainTownQualityState`)
without altering any archived v2 baseline trajectory. Approval without a
detected finding supplies positive trust evidence even when an undetected
defect exists; this is an observable review outcome, not proof of correctness,
and unconfirmed latent escapes never leak into actor beliefs prior to
observable discovery. These baseline constraints still preclude empirical
conclusions about human trust calibration without external human-subject data.

## Independent review of this baseline

| Perspective | Finding | Resolution |
| --- | --- | --- |
| Empirical software engineering | Backlog was overstated as fully eligible; the paper's approval and comment contrasts differ; participation excludes reviewers. | Corrected the definitions, literature contrasts and population. Full-text evidence and transfer remain limited. |
| Queueing and simulation | The baseline review distribution is much longer than configured verification, and the effort control affects offer scoring as well as work duration. | Reported both distributions and the interaction; broader dispatch, staffing and arrival decompositions remain open in [#599](https://github.com/githubnext/repotown/issues/599). |
| Cognitive modeling | Participation is partly assigned by strategy and includes machine time; steering and trust evidence require closer examination. | Described the construct and logged unresolved ledger, trust and information-boundary questions in #599; no claim of measured human cognition or habituation is made. |
| Adversarial software review | The original effort-control patch had no high-confidence issue identified; its initial review predated the counterfactual bundle. | Archived the matched run and retained the default control; this does not certify later changes or the unimplemented lifecycle. |
| Research reproducibility | The original manifest alone cannot establish clean transitive source provenance. | Independently reran a clean source archive, matching all 240 recorded terminal values and passing verification. This still does not validate the model against human data. |

These are reviews of the baseline and initial control, not a review or
validation of the entire proposed Study K program.

**Scheduler mechanisms requiring measurement.** Review eligibility checks
open/non-draft status, unresolved findings, checks, required votes, first-offer
delay, author identity, prior review and sometimes team briefing. Enabled
playbooks, willingness, payroll, WIP, competing offers, occupied work,
attention and calendars can further limit assignment or progress. These gates
are not themselves evidence of a defect. The current evidence cannot rank
their contributions, establish work-conserving dispatch, or determine the
proportion of waiting attributable to each.

**Unsupported conclusions.** The reproduction does not establish that
habituation, a scheduler bug, agent quality, reviewer shortage or attention
failure caused the result. A lower completed-review total can reflect shorter
service, fewer completions, different arrival times, interruptions or mixtures
of these. Control and measurement experiments are required before attribution.

## Empirical reference patterns

These are external observations, not fitted RepoTown parameters. The
repository's [evidence catalog](developer-behavior-evidence.json) defines
`empirically-supported`, `calibrated-parameter`, `assumed-mechanism` and
`unvalidated-hypothesis`; no numeric behavioral parameter below is calibrated
for this model.

| Source | Population, task and observation | Reported pattern and uncertainty | Transfer limit |
| --- | --- | --- | --- |
| [Bacchelli and Bird (2013)](https://www.zora.uzh.ch/server/api/core/bitstreams/9d246a0d-fb01-495a-a493-3e2e78e73aed/content) | Microsoft practitioners and classified review comments, pre-agent modern code review | Review served understanding, knowledge transfer and awareness as well as defect discovery; 78 classified comments concerned defects. No model-specific uncertainty is inferred. | Comment content is not inspection effort or defects prevented; predates current agents. |
| [Habituation at the Gate (2026)](https://arxiv.org/abs/2606.22721) | 400 repeat reviewers, 11,429 agent-PR reviews in public repositories | Paired early-to-late approval 30.1% to 36.8%, p < 0.000001; first-to-tenth experience-decile inline comments 1.01 to 0.79 per review. Reported median latency 3.9 to 13.5 hours. | Indexed primary-source excerpts only; observational and selected repeat reviewers. The approval p-value does not test the comment contrast. Quality, task mix and workload are alternatives; comments and approvals are imperfect proxies for scrutiny. |
| [From Human-Centric to Agentic Code Review (2026)](https://arxiv.org/abs/2607.13196) | 1.02 million reviewed PRs in 207 projects, compared across adoption trajectories and tool eras | Reported review-time reductions per KLOC and changes in review-smell prevalence; uncertainty not established here. | Indexed primary-source excerpts only; observational era comparison and process proxies, not measured defects or causal agent effects. |
| [Why Are Agentic Pull Requests Merged or Rejected? (2026)](https://arxiv.org/abs/2605.22534) | 9,799 human-reviewed closed agent PRs; 717 manually inspected, including 353 rejections | Among inspected rejections, 126 were classified agent failures, 110 workflow-related and 117 unknown. No population confidence interval is inferred. | Indexed primary-source excerpts only; the inspected sample was balanced and need not represent all PRs. Rejection is not a correctness label. |
| [METR (2025)](https://arxiv.org/abs/2507.09089) | 16 experienced open-source developers, 246 randomized tasks on familiar projects | AI-allowed tasks took 19% longer; the catalog reports an approximate 2%–39% 95% slowdown interval. | Neither review alone nor agentic automation was isolated; tools and tasks differ. |
| [Anthropic skill formation](https://www.anthropic.com/research/AI-assistance-coding-skills) | 52 developers learning an unfamiliar library; immediate quiz following randomized AI access | Mean quiz scores 50% with AI and 67% without, p = .01. | Short-term task and small sample; interaction-style subgroups were not randomized, and no long-term loss was established. |

Trust calibration, habituation, fatigue, pressure, composition and real
quality improvements remain competing hypotheses. None should mechanically
force approval, review duration, comments or escaped defects in one direction.

## TRACE: next independent tests and limitations

Phase 2C.10 separates approval, qualifying repair verification, distinct
detectors and structural independence. The [confirmation measurement](testing-effectiveness.md#123-structural-confirmations)
does not recode Study H or the K1–K2 review obligations. Unknown model,
interpretation or oracle lineage is not independent corroboration. The old
five-factor testing comparison (−14.333 escapes) cannot identify the effect of
changing agents. [Paired interventions](testing-effectiveness.md#135-paired-reassessment-trace-v2)
measure that switch separately on fixed synthetic intake, not human calibration.

The worker regression in `test/developer-model.test.mjs` replays both bundles
with their recorded arm configurations, seeds, batch sizes and horizons.
It checks the measurement version, terminal position and all 480 published
values exactly (two designs × two arms × eight seeds × 15 metrics). This
detects drift from the published synthetic results, not disagreement with
human data. The archived bundles remain unchanged.

First retain per-person, per-PR and revision-level observations with timestamps,
right-censoring and provenance. Distinguish requests, outstanding approvals
and PRs; record all applicable blockers and explicitly state any mutually
exclusive attribution precedence. Reconcile scheduled time against active,
idle and blocked time without counting overlapping cognitive attributes twice.
Separate assignment, offer, uptake and realized inspection. Preserve
observable-information boundaries.

Then compare the original arms with equal review effort, flexible staffing,
dedicated review, unrestricted payroll, work-conserving eligible assignment,
fixed arrival streams, a stop-arrivals drain, and fixed incoming quality and
complexity. Separate access, actual use, interaction strategy, review effort,
staffing and routing. Factorial interactions or order-robust contrasts are
needed; sequential intervention deltas alone are not causal contributions.
Include uncertainty, unfinished work and invalid or equivalent cells.

The `verification-k1` and `verification-k2` entries (`measurementVersion: 3`)
now consume canonical human-interval accounting (`src/engine/playbooks/human-accounting.js`)
and obligation-level review queue reconciliation (`src/engine/playbooks/review-ledger.js`)
on the shared Study H scenario without altering Study H's archived `measurementVersion: 2`
results:

- Across the four-day horizon (`192.00` scheduled engineering hours = `128.00`
  author hours + `64.00` reviewer hours, `0 s` residual), moving from `manual`
  to `delegated` lowers manual implementation from `103.14` to `12.82` hours
  (`-90.32 h`), adds `1.43` delegation and `2.41` supervision hours (`3.84 h`
  steering), increases reviewer-executed repair from `4.49` to `10.73` hours,
  and keeps review occupation at `31.17` hours (`3.44 h` productive inspection
  plus `27.73 h` preparation/concentration). Scheduled idle time rises from
  `18.08` to `98.99` hours, comprising `13.06` hours while background agent
  sessions execute and `85.93` hours of author-role capacity that cannot
  clear reviewer-gated pull requests under fixed role assignments.
- Review obligations satisfy $Q_{\text{end}} = Q_{\text{start}} + A - C - W - S$
  with zero residual across PRs, revisions, and approval seats (`manual`:
  `0 + 11.125 - 5.875 - 0 - 1.25 = 4.000`; `delegated`:
  `0 + 32.375 - 10.375 - 0 - 6.000 = 16.000`, with `0` unattributed pending
  obligations). Revision-request waiting totals `615.27` wall-clock request-hours
  (`907.96` seat-weighted obligation-hours) in `delegated` versus `245.47`
  request-hours (`245.47` obligation-hours) in `manual`. Separating on-shift
  operational waiting from 16-hour overnight closures shows `competing-assignment`
  as the largest on-shift blocker in `delegated` (`133.11` on-shift request-hours),
  followed by on-shift `unavailable-reviewer` (`28.73` request-hours versus
  `394.00` wall-clock request-hours including off-shift nights),
  `contributor-exclusion` (`14.09` on-shift / `43.76` wall-clock request-hours,
  triggered when one of the two dedicated reviewers repairs an `additionalReview`
  PR and becomes an excluded contributor), `ci-prerequisites` (`10.94` on-shift /
  `23.92` wall-clock request-hours; `47.62` obligation-hours), and
  `awaiting-revision` (`9.36` on-shift / `20.49` wall-clock request-hours;
  `33.21` obligation-hours).

The `verification-k3` through `verification-k8` catalog entries remain scaffolds.
Each has a dedicated worker and recipe using Study H's manual and delegated
arms, seeds and horizon. They expose different measures of the same scenario,
not independent tests of the proposed interventions.

Studies K1–K3 should first establish time conservation, queue eligibility and
capacity saturation. K4–K8 should subsequently test scrutiny, habituation,
learning, automation and organizational interventions with independent
ablation, controlled quality and held-out comparisons. Little's Law requires
compatible populations and sufficiently stationary windows. Testing-dependent
automation findings must carry the unresolved validation limitations described
in the testing evidence, rather than treating simulated detection as ground
truth. Additional independent scientific, queueing, cognitive, adversarial and
reproducibility reviews are needed before concluding the full program.
