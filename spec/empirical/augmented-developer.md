# ODD+D: The Augmented Developer

[Studies guide](studies.md) ·
[Developer behavior evidence catalog](developer-behavior-evidence.json) ·
[Testing effectiveness ODD](testing-effectiveness.md) ·
[AI trust and delegation ODD](ai-trust-odd.md)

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
profile value.

### Processes and scheduling

The canonical NPC path first assigns and performs existing work. When `game.simulation.developerModel` is enabled and an NPC
job completes, the activity model records a composition of cognitive
activities, partitions the job's already-counted productive seconds across
those activities, and updates the assigned human's capability state from
participation, engagement, challenge and feedback. It does not reserve
additional time, charge a second labor ledger or grant a delivery bonus.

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
confidence calibration and cross-belief causal attribution remain open work.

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

NPC beliefs must use observable checks and completed investigation evidence.
Latent check causes are available only to privileged scientific evaluation.
Triage references the causal check identifier, pull request and revision;
unrelated recent checks are not candidates for attribution.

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

### Study H: assistance productivity

[`developer-assistance-productivity`](../../public/cracktro/studies/developer-assistance-productivity.json)
uses the canonical AI-trust town worker with paired seeds and a four-day fixed
workload. The manual arm has no delegation playbook; the assisted arm enables
the same delegation playbook for all four developers. Both arms enable the
longitudinal model, with Manual and Delegator activity compositions,
respectively. Terminal observations include merged work, unfinished work and an
effort-weighted cognitive-participation index derived from the configured
activity compositions. That index is a model assumption, not measured human
attention or a labor-hours estimate.

The recipe is a short synthetic mechanism check, not an estimate of a real
productivity effect. Its short horizon does not establish skill formation,
longitudinal specialization or voluntary adoption. It does not estimate
human-leverage per labor hour. Reproduce
the registered paired comparison with `/studies run developer-assistance-productivity`.

The refreshed 8-seed run
`run-20261230085146-developer-assistance-pro-926ac3bc` rejected the delegated
arm on merged output: it averaged 4.500 merges and 7.875 open pull requests,
versus Manual's 5.875 merges and 2.125 open pull requests. This is the model's
synthetic result under assumed capabilities and confidence priors, not
empirical evidence that coding agents reduce productivity.

### Study I: skill formation and unassisted performance

[`developer-skill-formation`](../../public/cracktro/studies/developer-skill-formation.json)
uses the same canonical AI-trust town for three days of Manual, Tutor or
Delegator activity, then resumes the saved world with agent delegation removed,
the same developers assigned the ordinary `town.code` playbook, and fresh
matched work on day four. It follows that unassisted demand for three days
without injecting more issues. The resumed game preserves organizational and
capability state; the study does not read those latent values for its outcome.
It reports submitted and merged assessment pull requests, remaining
assessment issues and activity-derived human participation. The latter is not
measured attention, and completion does not prove mastery. This is a short
mechanism experiment, not evidence of long-term retention or a literature
replication.

The refreshed 8-seed run
`run-20261230085154-developer-skill-formatio-1e86926b` supported only the
synthetic submitted-PR contrast: Tutor averaged 3.250 submissions versus
Manual's 1.875 (paired 95% CI for the difference [0.625, 2.000]); Delegator
also averaged 3.250. No assessment PR merged in any arm, and modeled human
activity effort was higher in Tutor and Delegator than Manual. Therefore this
is evidence that the current assumed activity model can generate an
authoring-versus-delivery gap, not evidence that agents improve independent
developer capability or real-world productivity.

### Study J: supervision saturation

[`developer-supervision-saturation`](../../public/cracktro/studies/developer-supervision-saturation.json)
uses the canonical AI-trust town with matched delegation access and parallel
delegation activity assignments. One arm has low individual supervision
capacity and no coordination tooling; the other has higher capacity and
coordination tooling. The matched outcomes are merged output, backlog,
delegations, verified work, steering hours and effort-weighted cognitive
participation. Supervision load is physical agent-session demand divided by
effective human supervision capacity; it is not a human fatigue measurement.
The study exposes when concurrent delegation exceeds the configured canonical
supervision path, while preserving the same jobs, checks and accounting.

The first reproducible run
`run-20261230090119-developer-supervision-sa-88116aa2` was inconclusive on
merged output: unsaturated and saturated arms both averaged 4.500 merges and
7.875 backlog items. Both also averaged 14.125 delegations and 8.375 verified
work items. Modeled supervision load was 1.766 versus 14.125; deterministic
replay passed. This is a synthetic mechanism result and does not establish that
coordination tooling or supervision capacity changes release delivery.

### Known scope and validation limits

This initial implementation does not yet include a standardized multi-task
held-out assessment battery, delayed retention tests or autonomous adoption.
It now includes configurable effective supervision capacity and coordination
tooling, plus independently scored assessment records that never derive scores
from latent developer capabilities. Personal-confidence calibration and
cross-belief causal attribution remain open work. Studies H–J are bounded
canonical-path mechanism comparisons; Studies K–N are not yet registered.
Consequently, its capability values are latent mechanisms, not assessment
scores or evidence that a simulated developer learned. The activity trace is
observable, but it is not itself a measure of mastery.

Add remaining studies only when their treatments execute the same canonical
NPC mechanisms and their outputs include matched tasks, uncertainty, costs and
unfinished work. No disconnected aggregate worker or literature-reproduction
claim is registered by this ODD.

## TRACE checks

Run the focused model tests with:

```sh
node --test test/developer-model.test.mjs test/testing-effectiveness.test.mjs
```

These tests verify deterministic strategy composition, engagement-dependent
learning, retention behavior, verification's conditional-recognition effect,
causal triage attribution and the existing testing-study behavior. Passing
tests verifies implementation properties, not empirical calibration.
