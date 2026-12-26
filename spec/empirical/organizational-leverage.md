# The Automation Dividend: organizational leverage (ODD)

## Overview

**Purpose and patterns.** Can delegation save operations at equal delivery?
Does unattended intake leave obligations behind? Fewer clicks with fewer
completed requests is not sufficient evidence. Compare output, tested
output, cost, staffing, recovery and the longest productive streak together.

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
