# Agent adoption and verification — ODD, protocol 1

## Overview

**Purpose.** Does access plus delegation improve clean delivery when both
origins face the same review policy? Flat or lower paired clean merges
contradict an unconditional benefit. More submissions alone are not success.
Keep [Study H](verification-paradox.md) and the [bundled spatial comparison](cross-model-convergence.md)
as regression controls; do not pool them with this experiment.

**Entities, state and scales.** Four authors, two independent reviewers
and optionally two more work in one native repository with two runner
slots. A revision can create multiple approval obligations and several
inspection attempts. Count a merge once. Person-hours, request-hours,
execution-hours and dollars are different measures.

**Processes and scheduling.** Start at 09:00 without warm-up. Admit one
keyed maintenance issue per author before each of four native days. Run
the existing scheduler, calendars, code/delegation, test, review and repair
rules. Stop at the fourth boundary, not when queues drain. Retain partial
service, unfinished issues and pending verifications. The three panels
answer different questions:

* **Matched** (primary): identical sixteen issues, not identical submissions.
* **Endogenous**: same initial input; a submitting author can pull another
  keyed task at the next daily boundary. Subsequent admissions are outcomes.
* **Review-ready**: eight identical convergence revisions at 09:00, one
  six-hour shift in a week. Compare inspection only, never adoption, defect
  production or ROI.

## Design concepts

**Decisions and emergence.** Access enables delegation, not universal use.
Preserve the same perceived 15-minute cost even under sampled verification.
Quote changes can alter dispatch. Inspection, detection, trust, rework,
testing decisions and idle time remain endogenous. A short quote does not
establish comprehension or verification. Only observers can see latent
truth. Remote work uses scientific transitions, not map distances.

## Details

**Initialization.** A/C/E/G are manual and B/D/F/H enable delegation.
Use `guarded`: exactly one independent approval per revision for both
origins. A pre-replication audit found that the first diagnostic pilot
using `open` could request two approvals for agents. Exclude that run
from sizing; retain `open` only as an explicitly bundled sensitivity.
A/B/E/F sample the human review distribution and C/D/G/H use 15 productive
minutes per size unit, before architectural adjustments, for either origin.
E–H purchase two additional review-only peers. Keep existing repair and
testing assignments; contrast shared responsibilities separately.

**Inputs.** Synthetic seeded skills, domains and issue identities from
[AI trust](../../public/cracktro/studies/ai-trust-town.js); no enterprise
calibration. Pair by seed and exact exogenous inputs, not the display hash.
Draws keyed by realized identities may diverge after dispatch. Keep
7,19,41,73,101,137,163,223 for regression only. Pilot 2701–2704 estimates
paired clean-merge variance; use the largest variance across the six simple
contrasts and three interactions to plan a disjoint replication starting at
3701. Target one merge half-width with Bonferroni normal planning across
nine contrasts (2.78 standard errors); minimum eight, cap sixteen for the
initial publication. Report the uncapped requirement. A capped run below
target is exploratory, not evidence of equivalence.

**Submodels and analysis.** [Recipe](../../public/cracktro/studies/agent-adoption-verification.json)
and [worker](../../public/cracktro/studies/agent-adoption-verification.js).
Compute B−A, D−C, C−A, D−B, F−B, E−A, (D−C)−(B−A),
(F−E)−(B−A) and ((H−G)−(F−E))−((D−C)−(B−A)) within seed.
Use the convergence paired bootstrap (1,000 draws, deterministic analysis
keys); 95% intervals are pointwise descriptive, not simultaneous tests.
No selection of significant outcomes, composite paradox score or automated
winner. One clean merge per window is the practical margin. Ratios with
zero denominator are missing, not zero. Report pair counts and withhold
intervals with incomplete pairs. Open work could change the ranking;
report outstanding obligations alongside completed outcomes.

```
./repotown studies describe agent-adoption-verification
./repotown studies run agent-adoption-verification --jobs 2
./repotown studies results RUN_ID --fields adoption --json
./repotown studies explain RUN_ID
./repotown studies verify RUN_ID
```
