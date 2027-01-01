# ODD+D: The Augmented Developer

[Studies guide](studies.md) ·
[Developer behavior evidence catalog](developer-behavior-evidence.json) ·
[Testing effectiveness ODD](testing-effectiveness.md) ·
[AI trust and delegation ODD](ai-trust-odd.md) ·
[Modeling ownership and measurement boundaries](../modeling-inventory.md)

## Overview

### Purpose and research question

This model asks how repeated coding-agent interaction may change both software
delivery and the developers who later direct, verify and maintain that work.
The core comparison is between initially similar developers performing matched
work with different access and interaction strategies. Productivity, delivered
quality, immediate mastery, delayed retention, independent performance,
confidence, verification, autonomy and specialization are separate outcomes.

The model preserves competing hypotheses: agent assistance can improve,
degrade or redistribute capability. No annual skill-decay rate or universal
productivity bonus is implied by a short task study.

### Entities, state and scale

Entities include developers, coding agents, repository components, work items,
test assets, reviews and development activities. Existing RepoTown simulation
time, calendars, job state machines, testing ledgers and Actions execution
remain authoritative for elapsed time, work ownership and costs.

The developer profile tracks normalized capabilities in implementation,
comprehension, debugging, architecture, specification, decomposition,
verification, agent operation, coordination and metacognition. Existing
component-specific organizational knowledge remains separate. Current
capability values are latent model state; an independent capability claim
requires an independently executed and scored task, not direct access to a
profile value. Activity definitions supply the weights used for learning;
`learningOpportunities` recorded with an event is evidence metadata, not an
override of those weights.

### Processes and scheduling

`game.simulation.developerModel` enables organization support and creates
profiles for human actors. A completed personal job records manual practice
even if its owner prefers a tutor. A delegated job records machine editing,
human briefing, clarification and verification from their separate clocks.
Tutor splits verification between explanation and verification. Repair counts
as correction, not implementation. Only completed activity earns practice;
all scheduled non-travel engineering time, even for unfinished jobs, counts
towards labor. Lifetime totals outlive the 64-row activity trace. Restoring an
older profile starts supervision at restore time and reconstructs participation
only for the retained rows. Disabled organization saves need no profile.

When enabled, normalized implementation capability also scales active human
implementation/correction effort by an assumed maximum of ±15% around the
population midpoint. Human participation in the configured activity weights
that effect; agent implementation effort is unchanged. This is an uncalibrated
mechanism, not a strategy bonus.

PR checks continue to use the testing model's conditional detection
decomposition:

\[
P(D)=P(T)\cdot P(O\mid T)\cdot P(R\mid O,T)
\]

The developer's verification capability influences human recognition
\(P(R\mid O,T)\); it does not change triggering or observation. The model
defaults off, preserving behavior for legacy simulation configurations.

## Design concepts

### Decisions, activities and emergence

Development is decomposed into problem comprehension, requirements
clarification, architecture and design, decomposition, context preparation,
implementation, explanation, inspection, verification, diagnosis, correction
and knowledge consolidation. Each activity records its actor class,
participation, engagement, effort, feedback, challenge and capability
transfer. The interaction strategies (Manual, Autocomplete, Interactive,
Tutor, Supervisor, Delegator, Parallel delegation and Hybrid) are compositions
of these assignments; a strategy contains no direct productivity or learning
multiplier.

Enable the longitudinal activity and verification mechanisms explicitly with
`game.simulation.developerModel: true`. Assign a strategy per developer through
`game.simulation.developers.<id>.interactionStrategy`; playbooks and Actions
remain responsible for assigning and executing work. The activity trace
records actor, required capabilities, context availability, task context,
dependencies in the declared composition, activity effort, human participation,
learning opportunities, resulting job evidence, evidence type, cost treatment
and strategy. Elapsed duration per activity, repeated activity attempts and
interruption/resume traces are not yet represented; the existing job state
machine still owns task interruption and resumption. Learning is recorded only
for completed job effort.

Capabilities, independent performance and perceived capability are distinct.
Personal confidence is initialized separately and updates modestly from
observable human-authored merges and review rejections; it can influence
delegation preference but is not a calibrated estimate of skill. Agent
reliability, testing signal trust and component familiarity retain their
existing meanings and update through their existing evidence paths. Measured
confidence error is reported in I; cross-belief causal attribution remains open.

### Learning candidates and epistemic scope

The engagement alternative uses the candidate update:

\[
\Delta K_{i,k} =
\eta_i E_{i,k} F_{i,k} G_{i,k} (1-K_{i,k}) - D_{i,k}
\]

where \(K\) is a normalized capability, \(\eta\) is an individual learning
rate, \(E\) combines human participation and cognitive engagement, \(F\) is
feedback quality, \(G\) combines task challenge and transfer, and \(D\) is
forgetting toward the initial prior. The implementation uses bounded,
seeded individual priors; these values are assumed and uncalibrated. Sensitivity
must include three configurable per-developer alternatives: `engagement`
applies the candidate update, `neutral` suppresses activity-driven learning,
and `offloading` applies the candidate update while reducing acquired gains
toward the initial prior in proportion to low human participation. Each
developer's learning and daily forgetting rates can also be explicitly
configured, including a zero-forgetting control. The offloading term and
configured rates are assumptions, not measured skill-decay estimates. The
model does not infer a lifetime trajectory from the 2023 novice study or the
2026 immediate mastery study.

## Details

### Initialization and evidence

Initial capability dimensions share a seeded common factor plus individual
variation. This encodes a correlated-prior assumption; the correlation is not
estimated from an empirical developer population. Per-profile learning and
forgetting rates are also assumed, unvalidated parameters.

Sources, populations, observation windows, experimental designs, treatments,
controls, observed effects, uncertainty, applicable tool generations, transfer
assumptions, calibration targets and limitations are recorded in
[`developer-behavior-evidence.json`](developer-behavior-evidence.json). It
distinguishes empirical mechanism evidence from evidence that can calibrate a
specific parameter. All reported literature results remain scenario-scoped.
For Peng, Cui and METR, the catalog records what was checked against indexed
primary-source excerpts and identifies details requiring full-text verification.
These observations have different tasks, populations and outcome denominators;
none establishes a fitted RepoTown productivity or learning coefficient.
Cui's completed-task contrast and METR's task-time contrast are candidate
empirical targets only, pending the catalog's listed source-verification gaps;
they are not classified as calibrated parameters.
The same catalog records review and interruption studies separately: their
comment, latency, defect and first-edit observations do not identify a universal
review-detection rate, active-effort duration or interruption penalty.

The literature does not resolve why coding-agent productivity results diverge.
The model therefore keeps developer experience, repository familiarity, task
novelty, tool generation, interaction strategy, supervision cost and delivery
gates separate. A task-level speedup is not substituted for release-level
delivery, and voluntary adoption is not treated as randomized assignment.

### Accounting and epistemic boundary

Developer activity effort is a partition of existing NPC productive seconds.
The testing ledger remains the single-entry owner of test design, manual
testing, test generation, compute, environment, triage, maintenance and
incident cost. Capability updates do not charge labor or inference again.
Existing organization practice, calendars and attention state machines remain
the source of work time.

NPC beliefs must use observable checks, review findings, reported incidents,
and completed investigation evidence (`recordActorBelief` and
`updateTestingBeliefs`).
Latent check causes and unconfirmed defects are available only to privileged
scientific evaluation; merging a pull request with an undetected latent defect
never broadcasts a silent `escaped-defect` belief update until an observable
post-merge regression, check failure, or incident confirms it. Triage
references the causal check identifier, pull request and revision; unrelated
recent checks are not candidates for attribution. Each retry has its own ID.
An unknown diagnosis need not change signal trust; a plausible diagnosis may be
wrong. Learning updates deduplicate by `(actorId, activity, workKey)` across all
7 participant roles (`author`, `sponsor`, `implementer`, `reviewer`,
`investigator`, `fixer`, `verifier`) and derive component familiarity from
canonical `knowledge.js` expertise without altering the 480 archived Study H v2
terminal measurements. Multiple detectors can supply evidence without creating
another defect or paying avoided incident credit twice.

### Concurrent supervision

Briefing, machine coding, clarification and verification count toward an
owner's demand. A blocked request is a subset of active sessions, not a
second session. CI waiting occupies a physical slot but contributes no
supervision load. Valid completions and abandoned jobs are historical exits.
For each scheduler interval, load is active demand divided by
`base capacity * (1 + tooling)`. The denominator of mean load and overload
fraction includes idle time. Overload means strictly above one. Peak is the
maximum individual interval load. `unattendedSessionHours` sums non-CI
session time not advancing, so concurrent waits can overlap. Steering P95
uses the last 256 serviced request delays in seconds, excluding pending
requests. Verification backlog counts sessions still in verification.

On entering clarification or verification above capacity, the owner must
reconstruct context for `ceil(setupSeconds * (1 - 1/load))`. This consumes
the same exclusive attention as ordinary engineering, investigation and
review. It does not buy practice, extra reviewers or another defect penalty.
Machines can edit concurrently; the human cannot. The scheduler may delay
service past cutoff or invalidate work. There is no forced abandonment rate.
Independent PR review is distinct from owner steering. The configured
exploratory detector uses actual review time and scales conditional human
recognition by `1 - exp(-4 * effectiveHours)`. Owner sign-off is not a second
independent review. None of these coefficients is estimated by ParallelPilot.

The [quality evidence contract](testing-effectiveness.md#61-observations-diagnosis-and-replay)
separates an identified reviewer from independent information. A human reading
an agent's explanation may share its oracle. An eligible verification needs
actual component coverage, not just time on the PR. A failed check supports
triage effort, not automatic personal blame. Incident response teaches
operations practice; an unverified component does not earn component knowledge.
Only supported findings affect escape and agent-reliability beliefs. Compare
matched public worlds, including archived escapes, before attributing changes
in decisions to learning.

### Submodels and implementation

| Mechanism | Implementation | Epistemic status |
| --- | --- | --- |
| Activity taxonomy and named strategy assignments | `src/engine/developer-model.js` | Assumed composition |
| Correlated initial capability profiles and configurable learning/forgetting alternatives | `src/engine/developer-model.js`, `game.simulation.developers.<id>.learningAlternative` | Uncalibrated parameters |
| Completed NPC task activity traces | `src/engine/playbooks/simulation.js` | Canonical job path; effort is not charged twice |
| Capability-dependent human implementation/correction effort | `src/engine/developer-model.js`, `src/engine/playbooks/attention.js` | Assumed ±15% effect; no empirical parameter fit |
| Human verification competence in conditional recognition | `src/engine/playbooks/testing.js`, `src/engine/testing-model.js` | Assumed transfer into \(P(R\mid O,T)\) |
| Component-specific expertise and retained knowledge | `src/engine/playbooks/knowledge.js` | Existing RepoTown mechanism |
| Personal-confidence evidence and delegation influence | `src/engine/developer-model.js`, `src/engine/playbooks/ai-trust.js` | Observable merge/review evidence; uncalibrated update strength |
| Agent reliability and use decisions | `src/engine/playbooks/ai-trust.js` | Existing distinct belief, not equated with personal confidence |
| Testing signal trust and testing economics | `src/engine/playbooks/testing.js`, `src/engine/testing-model.js` | Existing Studies A–G mechanisms |

### Matched design and observation

Measurement v2 uses four authors, fixed reviewer staffing within each study,
two runner slots, the same calendar, seeded population, tasks, agent quality,
defect process, initial beliefs and infrastructure across matched arms.
Traditional CI and exploratory review are explicit. The *process* is matched,
not realized defects or work order: policy changes which work gets done.
`unfinishedDemand` counts unresolved issues, including those with pending
PRs. `openPulls` includes drafts. `backlog` is only eligible PRs waiting for
review. These overlap; do not sum them. Work unfinished at cutoff is censored
for eventual delivery, not evidence of permanent failure. `verified` counts
delegations independently reviewed, not approvals or defect-free merges.
Review and steering hours are subsets of human hours. Agent hours are
machine execution, inference is token cost divided by 100,000 in town coins.
Clean merges and severity summed over escaped defects use privileged truth.

The Studies planner allocated H/I pilots to 223, 227, 229. The corrected
comparisons below rerun all eight registered seeds, including the reserved
233, 239, 241, 251, 257, with no arm pruning. J retains every factorial cell.
Intervals are paired 95% seed bootstrap intervals; pooled results include
pilot seeds and are not independent confirmation. The reserved five alone
give H -0.4 merges and I zero difference in assessment merges. Neither
simulation replication nor a held-out seed validates a human effect.

### Study H: assistance productivity

The catalog's fidelity profiles for H–J describe the registered recipes and
workers, not a population calibration. All three execute native RepoTown
towns with synthetic developers and demand; the developer model and AI Trust
choices are enabled, but neither a simulated capability nor a structured
assessment is an observed human outcome. The profiles distinguish H/J's
four-day recipes from I's training and fresh assessment forms, including its
modeled 28-day no-practice interval.

[`developer-assistance-productivity`](../../public/cracktro/studies/developer-assistance-productivity.json)
compares no delegation playbook with access for all four authors, two
reviewers and four days. Use is endogenous. In
`run-20261230092928-developer-assistance-pro-f29965da`:

| Arm | Merges / clean | Unresolved / open PRs / waiting | Delegations / verified | Human / review / steering h | Agent h / coins | Escaped severity | Participation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Manual | 5.875 / 4.875 | 10.125 / 4 / 1.875 | 0 / 0 | 141.79 / 20.82 / 0 | 0 / 0 | 2.125 | 1.000 |
| Access | 4.625 / 3 | 11.375 / 10.875 / 8.625 | 14.375 / 9.125 | 62.31 / 6.63 / 3.84 | 18.43 / 1.94 | 3.25 | 0.324 |

Access reduced human hours by 79.47 [70.63, 86.50] but also reduced merges
by 1.25 [0.125, 2.375]. The severity difference of +1.125 [-0.375, 2.878]
is uncertain. Seed 239 gained two merges; seed 233 lost one. The older
`run-20261230085146-developer-assistance-pro-926ac3bc` reported 5.875 vs
4.500 merges and mislabeled 2.125 vs 7.875 waiting PRs as open PRs.
Neither the old queue comparison nor these results measure releases.

### Study I: skill formation and unassisted performance

[`developer-skill-formation`](../../public/cracktro/studies/developer-skill-formation.json)
crosses Manual, Tutor and Delegator with engagement or neutral learning.
Three training days and one reviewer are the default. Only author capability
values transfer to equally staffed, empty manual towns. Learning and further
forgetting are frozen for assessed authors. Three separate three-day forms
measure immediate delivery, the same tasks after 28 no-practice days, and
transfer to new UI components with baseline API skill. Each assigns one issue
per author. Score submitted and merged by cutoff from the resulting PR, never
from latent skill or a link that disappears on merge. Each form starts fresh.

Three additional half-hour synthetic probes use conditional detection on
unfamiliar regressions and generated patches. The scorer compares submitted
component and finding category to a held-out key. These test structured
diagnosis, explanation and incorrect-suggestion recognition, not free-form
debugging or validated mastery. Probe effort is outside training accounts.
Signed calibration is pre-test personal confidence minus immediate binary
delivery. Missing assessments are excluded, not scored zero. Trial `metrics`
retains per-author responses as scores and separate latent trajectory means.

In `run-20261230092954-developer-skill-formatio-a8215d56` all six arms
submitted 4 and merged 1.375 assessment PRs on average (paired differences
0 [0, 0]). Immediate and delayed success were both 34.375%, transfer 43.75%;
diagnosis, explanation and recognition were 9.375%, 3.125% and 6.25%.
The coarse outcomes did not discriminate learning alternatives. They do not
establish equivalence. Manual/Tutor/Delegator latent implementation means
were .6112/.6069/.6069, verification .5987/.5925/.5929, versus neutral
.6059/.5888. Signed confidence errors were +.185/+.171/+.171.

Training merges averaged 2.125/4.25/4.25 (Delegator minus Manual +2.125
[0.875, 3.5]); human hours 90.95/32.70/32.70 and escaped severity
1.75/4.25/4.25. This contrasts with H under different staffing and duration;
it does not identify which difference caused the reversal. Retract the
earlier Tutor submission advantage and zero-merge claim from
`run-20261230085154-developer-skill-formatio-1e86926b`: training queues
survived and selecting by `closes` excluded successful submissions.

### Study J: supervision saturation

[`developer-supervision-saturation`](../../public/cracktro/studies/developer-supervision-saturation.json)
uses `fleet` with four physical slots and three arrivals per author per workday
in week one. The trial preserves individual `supervisors` before averaging.
In `run-20261230092927-developer-supervision-sa-b86b0810`:

| Arm (base, tooling) | Mean / peak load | Overloaded | Steering / reconstruction / unattended h | Merges / clean | Unresolved / waiting | Verified | Human / review / agent h | Coins / severity |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A (1, 0) | .269 / 3 | 8.85% | 19.94 / 7.22 / 11.66 | 10.75 / 6.50 | 37.25 / 33.625 | 12.125 | 69.13 / 6.38 / 61.66 | 6.43 / 7 |
| B (1, 1) | .126 / 1.5 | 5.39% | 15.38 / 2.60 / 9.43 | 9.25 / 5.625 | 38.75 / 35.5 | 11.25 | 63.48 / 5.97 / 61.90 | 6.46 / 5.375 |
| C (4, 0) | .060 / .75 | 0% | 12.73 / 0 / 7.46 | 8.875 / 5.875 | 39.125 / 35.625 | 10.875 | 62.46 / 5.73 / 61.61 | 6.45 / 5.125 |
| D (4, 1) | .030 / .375 | 0% | 12.73 / 0 / 7.46 | 8.875 / 5.875 | 39.125 / 35.625 | 10.875 | 62.46 / 5.73 / 61.61 | 6.45 / 5.125 |

All four A authors experienced overload in every seed. High minus low main
effects average over the other factor. Capacity changed steering by -4.93 h
[-5.21, -4.60], tooling by -2.28 h [-2.40, -2.15], interaction D-C-B+A by
+4.56 h [4.30, 4.79]. Merge effects were -1.125 [-2.875, .438], -.75
[-1.563, .125] and +1.50 [-.375, 3.125]. None survived Holm correction.
The reducer abstains from empirical claims and distinguishes incomplete
cells, no overload, overload without reconstruction, fewer than four exposed
blocks (a replication floor, not a power calculation), and inconclusive effects.

The [v1 recipe](fixtures/developer-supervision-saturation-v1.json) requires
revision `34d4eca`. In `run-20261230090119-developer-supervision-sa-88116aa2`
both arms averaged 4.5 merges. The single physical slot precluded overload;
1.766 vs 14.125 was cumulative team delegations divided by individual
capacity. Discard that comparison, not just its units.

### Known scope and validation limits

H–J share native town attention, AI Trust choices, review, testing and
learning. AI Trust alone does not opt in. Testing A–G share conditional
detection, evidence and economics but model weekly investment, not individual
town schedules. Their primary and marginal tracks use the same Actions runtime.
Do not add testing-ledger estimates to observed human hours. Going Viral
retains its pinned gameplay configuration without the developer model;
its gameplay outcomes are not longitudinal assessments. Migrating historical
scenarios and designing K–N are separate work.

## TRACE checks

Reproduce from revision `ee5108d` with the registered recipes:

```sh
./repotown studies run developer-assistance-productivity
./repotown studies run developer-skill-formation
./repotown studies run developer-supervision-saturation
./repotown studies results RUN_ID --json
./repotown studies verify RUN_ID
node --test test/developer-model.test.mjs test/testing-effectiveness.test.mjs
```

Use `--param horizonDays=84` rather than changing worker steps. Defaults are
four days for H/J, three training days plus assessment for I. For 7, 28, 84,
182 and 364 days use the same first week followed by one issue per author
each Monday. These horizons probe immediate delivery, coordination, practice,
dependence and organizational outcomes respectively. Later intake is lighter
to bound town size; do not assume continuous saturation. Longer checks used
seed 223 only: H at 7 days had 20 issues, I at 28/84/182 had 32/64/120
training issues and four immediate submissions each, J arm A at 364 had
252 merges and 12 unresolved of 264. These are execution checks, not powered
longitudinal comparisons. The measured H–J runs above replayed deterministically.

These tests verify deterministic strategy composition, engagement-dependent
learning, retention behavior, verification's conditional-recognition effect,
causal triage attribution and the existing testing-study behavior. Passing
tests verifies implementation properties, not empirical calibration.
