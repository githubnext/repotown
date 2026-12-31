# ODD: a repository town under observed demand

## Overview

The [Actions execution ODD](actions.md), [Runner Commons ODD+D](actions.md#oddd-who-gets-the-next-runner)
and [enterprise capacity ODD+D](enterprise-capacity.md)
specify the shared CI resource, service-time accounting, experimental dispatch,
trigger semantics, cost and calendar assumptions, synthetic congestion
experiments and queueing controls. Those projections are not fitted to this
observed repository cohort.

**Purpose.** Can a synthetic town reproduce daily patterns of incoming work,
merges and backlog in repository windows not used to fit it? This study
compares populations of work items, not individual developers. It does not
recommend staffing levels or estimate the causal effect of adding reviewers.

The [modeling inventory](../modeling-inventory.md) records current mechanism
owners, measurement boundaries and known execution-path differences. It does
not establish that the models or their approximations are empirically valid.

The [forecast ODD and rolling-origin check](forecast/README.md) reuse
this training partition and score one-day predictive distributions on
later repository windows. The four decision pilots are separate synthetic
projections; none is calibrated by this cohort.

**Entities, state and scales.** A town contains residents with assigned
playbooks, outside contributors, issues and PRs. Claims reserve work. PRs
carry a revision, check state, review decisions and disposition. The
[engine](../../skills/repotown/references/city.md#engine) advances simulated
time; arrivals use seven-day rates, observations use daily counts and a
study window covers five weekdays. A reviewer is a resident allowed to
review, not a vote required for each PR.

**Processes and scheduling.** On a [board update](../../src/engine/playbooks/simulation.js),
due arrivals and scheduled work can change eligibility. Residents choose
among offers from assigned playbooks. Coding can turn an issue into a PR;
outside PRs bypass that step. Checks and reviews act on revisions. A failed
check does not heal on a timer, and a passing check does not guarantee a
merge. Work can remain open at the observation boundary.

The opt-in [recovery ODD+D](recovery-policy.md) extends these entities with a
failure episode, shared incident windows, investigator decisions and a ledger
of attempts and human work. Its paired intervention and predictive abstention
rules are separate from fitting daily demand. The base study does not enable it.

The opt-in [automation lifecycle ODD+D](automation-economics.md) tracks local
workflow ownership, protected deployment, maintenance decisions and the
labor displaced by upkeep. Its matched shocks are not empirical estimates.

The [enterprise ODD+D](enterprise.md) extends the portfolio, not the
observed-demand calibration. Shared identities, functional units, contracts
and management choices compete for resources across repository towns.
The [Friday-to-Monday scenario](../portfolio.md#friday-to-monday) adds
hourly calendars, app service windows, a shared runner, backup on-call
coverage and compensatory rest. Intake and checks continue independently
of human schedules; the review-capacity policy observes eligibility, not
private intent or future service. The scenario is not part of the fit.
The [Monday Morning Problem](monday-morning.md) repeats this intake over
12 weeks in 14 matched scheduling and staffing treatments.

The optional [decomposition ODD+D](decomposition.md) adds an immutable
objective, child issue contracts and typed dependency edges. Claims fork
only on eligible children. A validated upstream head can make an input
available or invalidate speculative work. The parent joins required outputs
and earns value once at activation. Neither a child merge nor the number
of open branches is a delivery measure for this intervention.

The [rollout ODD+D](rollout-policy.md) separates applied builds, concurrent
versions, observed cohort evidence, authorization and full activation. It
uses its own synthetic release panel, not the demand-fitting cohort.

The opt-in [software adoption ODD+D](adoption.md) generates demand from
user experience and deployed versions. It is off for the observed-demand
fit. [The Price of Success](price-of-success.md) compares both processes.

The opt-in [assessment runtime](../../skills/repotown/references/playbooks.md#city-wide-issue-intelligence)
is not part of this demand-fitting study. Its recorded traces are observations,
not evidence that any assessment or downstream policy improves outcomes.

## Design concepts

Queues emerge from competition for attention, eligibility and repository
gates. A change in the review roster can also change coding capacity.
Seeded draws control stochastic events such as outside arrivals. The
calibrator searches across towns, not inside a resident's decision loop.
It compares distributions of daily values: two different sequences can
score equally well. Agreement does not establish faithful event timing.

## Details and evidence

The [study runner](../../scripts/playbook-study.mjs) starts with ten
developers, 24 issues and 20 PRs. The [recipe](recipe.json) sets outside
arrival rates and assigns `town.review` to the first `reviewers` residents.
All ten can code, delegate and repair. Initial work consumes capacity even
though it is not a new arrival. See the [study procedure](README.md) for
seeds, inputs and reproduction. The
[cohort](cohort.json) identifies repositories, dates and splits. Count new
issues and PRs from the start date up to but excluding the end date (UTC).
Merges and end-of-day PR backlog cover only PRs opened in that window;
earlier work is not carried in. Observations are comparison targets, not
instructions to replay historical decisions.

| Submodel | What is fitted | Mechanism |
| --- | --- | --- |
| `community` | `issuesPerWeek`, `pullsPerWeek` | [Outside arrivals, patience and return](../community-model.md) |
| `coding` | Nothing | [Task ownership and handoff](../CityCoding.md) |
| `review` | `reviewers` | [Seats, revisions and votes](../CityReview.tla) |
| `ci` | Nothing | [Check scheduling](../CityCheckTime.tla) |
| `merge` | Nothing | [Repository gates](../../skills/repotown/references/playbooks.md#repository-checks-and-merge-rules) |

The [evidence registry](evidence.json) keys records by parameter and
submodel ID. Every record uses `study` for cohort provenance, population,
observation windows, joint calibration and held-out validation. Local
`source` and `implementation` identify the mechanism's origin; parameters
link to it by `model`. Local methods, uncertainty and limitations supplement
the study-wide fields. References are relative to the registry; fragments
are JSON Pointers. For example, follow `parameters.reviewers.uncertainty`
to the sampled range, not to a count of observed reviewers. In each
validation window, select `scores` by `study.validationArm` to separate
the fitted policy from default and statistical baselines.

`measured` means directly observed, `inferred` estimated through a model,
`assumed` a fixed structural choice, and `pedagogical` an illustrative
simplification. Fitting an input does not promote its mechanism to measured
status. No submodel has an independent validation score.

## TRACE credibility checks

For the optional [quality submodel](testing-effectiveness.md#135-paired-reassessment-trace-v2),
incident reports measure observable symptoms, not the latent defect population.
Use attributed, versioned confirmations for behavioral traces and privileged
counts only for simulation scoring. Neither repository activity nor a
successful recovery establishes a defect cause or an independent oracle.

[Phase 2 reconstruction](reconstructed-enterprise.md) has its own receipt
clocks, terms of observation, snapshot checks, frozen forecasts and evaluation
cohorts. This benchmark lacks the object history required by that protocol.

- **Problem and data evaluation:** use the purpose above and the cohort's
  source and window boundaries to judge applicability. Check coverage and
  censoring before interpreting five weekdays as typical demand.
- **Conceptual model and implementation verification:** compare the linked
  mechanisms with the registry's implementation paths and the
  [playbook tests](../../test/playbooks.test.mjs). A correct transition
  rule is not evidence that real contributors follow it. The modeling
  inventory documents which extracted operations have characterization or
  differential tests and which ownership and replay boundaries remain open.
- **Calibration and model analysis:** inspect the [results](results.json)
  for objective losses, sensitivity, identifiability and near-optimal
  ranges. A narrow range may reflect sparse search or tight bounds.
  Missing comparisons are not evidence of zero sensitivity.
- **Output verification and corroboration:** compare the frozen fit with
  the held-out results, including temporal, concentration and collaboration
  diagnostics. The [validator](../../scripts/empirical/validation.mjs)
  distinguishes practical threshold failures from unavailable comparisons.
  Neither is a pass. If discrepancies guide a revision, use fresh holdouts
  before claiming independent evidence for the revised model.

## Optional decision layer

The [NPC cognition ODD+D](npc-cognition.md) describes the opt-in event
schedule, actor information boundary, inference budgets and matched replay.
Without an explicit host configuration the playbook board is unchanged.

[The Silent Dependency](silent-dependency.md) adds a synthetic enterprise
observation model and an offline integrity grader. A maintainer may act on
their own information or a public notice, never on a private fault label.
The matched incident study is exploratory, outside the fitted cohort.
