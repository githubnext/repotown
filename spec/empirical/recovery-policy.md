# Recovery policy: ODD+D and comparison protocol

## Overview

**Purpose and patterns.** Does a same-head rerun recover more deliveries
than it displaces? More eventual greens with fewer merges, more escapes,
more reviewer time or more unresolved failures argues against using final
green alone. Do not assume a crossover exists.

**Entities and scales.** One simulated repository, its runners, developers,
agent sessions, branch pushes, checks, issues and PR heads. One FailureEpisode
per original workflow suite, including successes for the denominator. Its
ordered attempts carry a runner serial, eligibility, start and end in simulated
seconds. A new head is new work, not a successful retry. Linked sessions,
repairs and attention costs form the recovery ledger.

**Scheduling.** Start Monday 09:00, no warm-up. Run five days at step 0.25,
including nights. Check completed runs, publish actual evidence, let assigned
investigators decide and reserve retries, then grant eligible FIFO work on the
existing pool. A deadline limits admission, not the duration of a running job.
Keep unfinished jobs, open PRs and costs to cutoff; never drain for scoring.

## Design concepts and decisions

The player changes policy or staffing between trials. NPCs choose eligible
tasks under payroll, attention and playbook constraints. A `rerun` report,
not the latent cause, gives authority. Workflows decide what events to test.
Policies see the noisy label and queue, not a future draw. Neither quarantine
nor escalation turns a required check green. Repair consumes ordinary work,
invalidates the old head and requires fresh evidence and review. Delivery,
queue pressure and interruptions emerge, not scripted lesson outcomes.

## Details

**Initialization and inputs.** Use the existing [extension design](../../scripts/extension-design.mjs)
and [paired workload](../../scripts/playbook-study.mjs): ten residents, 20
unverified PRs, 24 issues. Cross six policies with 1, 2 and 4 slots and two
joint stress profiles (flake and incident frequencies, classification quality,
agent limit, assigned humans and effect risk). Compare within cells. These
are configurable synthetic assumptions, not empirical estimates. Joint profile
interactions cannot identify individual factor effects.

**Submodels.** [CI](../../src/engine/playbooks/attention.js) retains independent
attempt tickets and debt. [Recovery](../../src/engine/playbooks/recovery.js)
adds one seeded, bounded infrastructure window per active period, sampled at
service start. Tests in the same window share a cause. Existing production
incidents and on-call attention remain distinct: a deployment outage is not
evidence that Actions is down. Local debug still fixes at most one file.

**Counterfactual and stopping rule.** Freeze the 32 exploratory seed names
before comparing. All arms see the same ordered seeds, population, workload
and latent ticket functions; different start times can expose different
incidents. No early stopping. Compare each policy with fail-fast in its own
cell. Resample whole matched seeds (1,000 percentile bootstrap draws,
`review-bootstrap`), never PRs or attempts. Report marginal quantiles,
paired mean differences, storm minus normal differences in differences, and
the first observed slot interval where the sign of the merge effect changes.
These are exploratory grid crossings, not fitted thresholds or independently
confirmed effects. Keep missing denominators null.
