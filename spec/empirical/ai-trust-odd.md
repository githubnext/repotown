# Who still delegates after a failure? ODD and TRACE

## Overview

### 1. Purpose and patterns

Can frequent use coexist with strong negative expectations? When does more
delegation cost more than it delivers? Distinguish a shortage of opportunities
from refusal, and visible symptoms from unobserved errors. The
[evidence review](ai-trust-research.md) motivates constructs, **not** a
calibrated psychology of programmers. The [experiment plan](../../public/cracktro/studies/ai-trust-design.json)
gives directional predictions and disconfirming observations. A null or
opposite contrast is a result, not a failed test.

### 2. Entities, state and scales

One synthetic home repository; developers, assigned playbooks, issues,
Copilot sessions, PR heads, workflows, runners, reviewers and repair jobs.
Time is board seconds from Monday midnight, starting at 09:00. Cost is in
payroll coins, productive seconds and token equivalents, not dollars. RepoTown
owns work, policy, defects, health, attention, CI, debt and settlement.
An optional resident record owns disposition, sparse beliefs by producer and
implementation domain, dated choices and observations. Only actual executable
issue domains (e.g. `test` versus `api`) are used. This does not imply that an
agent can deploy, triage issues or perform human reviews.

### 3. Processes and scheduling

At an event boundary, deliver due scenario observations to their named
recipients. Settle due work and CI in normal scheduler order. Attribute
newly discovered findings, not red checks. Record completed independent
reviews before the PR can leave the board. Update the calendar and only
then rank eligible offers and reserve winning seats. Pauses, renders, previews
and diagnostic reads cannot teach residents. Changing a policy does not
cancel a job already held. Observe at exact daily cutoffs, leaving unfinished
work open. A report due exactly at an interval's end is handled at the start
of the next interval, like a due job.

## Design concepts

### 4. Decisions, interactions and emergence

Audit: `playbooks/board.js` checks skills, ownership, occupancy, payroll,
session and WIP limits. It compares integer utility numerators by cross
multiplication, collapsing alternatives for the same seat **after** scoring.
`attention.js` charges briefing, clarification and sponsor sign-off even
without independent verification. `review-path.js` takes the maximum of
the human route and required votes; a bot comment is not an approval.
`quality.js` draws latent defects and imperfect discoveries. Sponsors and
contributors cannot vote. Findings can require real repair, a new head,
fresh CI and another paid review. A missing actor, runner or budget may
stall work permanently. A merge is not a learning signal.

**Transition contract.** The issue episode, sponsor, submission, head and
finding identify work. A willingness refusal consumes no resources. A
delegation claim holds the existing issue seat and session, never a future
reviewer's time. Stronger review requests can leave the pull waiting.
An eligible review holds payroll and the PR seat; a negative verdict costs
the same as a positive one. A superseded head cancels its claim without an
earned payment. A visible finding teaches the sponsor and discovering
reviewer once; a teammate may hear one discounted report, not a chain of
copies. The learning function has no world mutation capability. The
evaluation ledger, which can see simulated correctness, is not an input
to scoring or belief updates.

## Details

### 5. Initialization

Start without warm-up or outstanding sessions. The
[scenario factory](../../public/cracktro/studies/ai-trust-town.js) supplies
matched demand, profiles, explicit assignments and policies. Independent
keyed draws separate population, workload, quality, detection, choice and
communication. Identical demand does not imply identical exposure: which
tasks reach an agent or reviewer is endogenous. The small
[interactive recipe](../../public/cracktro/studies/ai-trust.json) is not
the replication panel.

### 6. Inputs and analysis plan

All numeric inputs are synthetic. No participant data or fitted trust
coefficients. Compare arms within seeds, then resample whole towns (all
developers and teams together), never PRs as independent replicates.
Use an independent four-pair pilot; target a 95% normal-approximation
half-width of 0.10 on the E1 delegation fraction difference, with a
12-town floor and a 32-town computation cap. Freeze this count across
exploratory contrasts before the panel. Report achieved paired percentile
intervals (2,000 bootstrap draws), distribution, missing pairs and costs.
No family of significance tests or confirmatory claims. Do not pool missing
denominators as zero or count censored recovery as instantaneous.

### 7. Submodels and limits

[Learning](../../src/engine/playbooks/ai-trust.js) uses bounded evidence
updates and elapsed-time relaxation. [Measurement](../../src/engine/playbooks/ai-metrics.js)
summarizes behavior separately from correctness. Controls are not a magical
reliability increment. Draft-only submission needs explicit ready work;
required review needs independent actors. Editing assignments, cancellation
on invalidation and repairs use existing mechanics. No new autonomous
revert or fabricated incident is introduced. Defects not found by the
simulated detection process remain invisible to NPCs. External incident
and remediation observations are declared experimental stimuli, not claims
that the engine actually shipped or fixed a bug.

## Replay and TRACE

### Catalog recipe fidelity boundary

The catalog's `fidelityProfile` summarizes the runnable four-day recipe, not
the longer research panel: it uses the native RepoTown scheduler and AI Trust
choices for four synthetic authors, but does not enable the longitudinal
developer model. The ten-day, 37-arm panel is a separate script-driven
protocol. Beliefs, task quality and failure reports are assumed inputs; the
town does not model a measured developer population, and replay consistency is
not empirical validation.

```sh
npm run build
npm run --silent study -- public/cracktro/studies/ai-trust.json --jobs 2
node scripts/ai-trust-study.mjs --pilot
node scripts/ai-trust-study.mjs
node skills/repotown/scripts/statebyte.mjs --json spec/AITrust.sb.json
node --test test/ai-trust*.test.mjs
```

The [shared worker](../../public/cracktro/studies/ai-trust.js) and
[panel runner](../../scripts/ai-trust-study.mjs) use the same scenario.
At seed 7, step 4, 15 minutes with the API report, the optional and required
arms respectively have 12 and 11 delegations, 7 and 7 verified, 5 and 7
merges, 53 and 53 debt minutes, and 30 and 50 value. Ada's displayed
trust/distrust are 39/69% and 44/65%. In the required arm she moved from
one voluntary delegation at the first cutoff to two at the second, while
her trust fell from .531 to .435. The observation affected the API belief;
her second assignment concerned the database. The [browser check](../../test/ai-trust-slide.browser.test.mjs)
compares both columns to the CLI and the required column to the live town,
including reset, expensive review and removal of the report.

The [StateByte model](../AITrust.sb.json) explores one head, one paid
review and one report (20 reachable configurations, 30 transitions). It
checks permission and capacity before holding the seat, independence and
funding before payment, visible evidence before learning and inert duplicate
delivery. A replaced head cannot receive payment. It is a finite abstraction,
not a proof of the entire JavaScript engine. The [integration tests](../../test/ai-trust.test.mjs)
also compare identical choice traces with a concealed defect versus a clean
head, exercise a paid miss and a paid rejection, and reject an injected
hidden-learning transition.

Open the [study slide](https://githubnext.github.io/repotown/cracktro/#com-ai-trust).
Compare the same seed, arm and cutoff, not wall-clock frames. See the
[statistical report](ai-trust-results.md) for the recorded panel and
limitations. Replay, state-machine exploration and boundedness checks test
implementation consistency, not human validity.
