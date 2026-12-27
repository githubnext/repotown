# The Fragile Ecosystem — ODD+D and matched protocol

[Catalog](https://githubnext.github.io/repotown/studies.html#fragile-ecosystem) ·
[Slide](https://githubnext.github.io/repotown/cracktro/#com-fragile-ecosystem) ·
[Recipe](../../public/cracktro/studies/fragile-ecosystem.json) ·
[Worker](../../public/cracktro/studies/fragile-ecosystem.js) ·
[Scenario](../../public/cracktro/studies/fragile-town.js) ·
[Analysis](../../scripts/fragile-ecosystem.mjs)

## Overview

**Purpose and patterns.** Does automating dependency updates reduce exposure
without moving the cost to downstream users or maintainers? The primary
contrast is Automated minus Manual in exposure minutes. Expect faster
discovery of available updates to reduce exposure but potentially increase
exposure to regressions. Non-negative differences or an interval spanning
zero do not support a reduction. Inspect unfinished work, incidents, affected
users, developer and CI minutes and cost alongside it. Fewer failures with
no upgrades is not evidence of safer delivery.

**Entities, state and scales.** One trial is an entire synthetic ecosystem,
not one independent observation per repository. A directed edge goes from a
consumer to a required package. Producers own version histories; consumers
have requirements, resolved, installed and deployed versions, users and
finite maintenance budgets. Pull requests, CI, deployment, reports,
contributions and repairs connect these states. One worker step observes
one 1,440-minute day. Stop at the end of day 14 without draining any queue.

**Processes and scheduling.** Advance the engine to each scheduled minute
before submitting the intervention, then through the daily cutoff. Events
at one time are handled in insertion order. Observe after all due work.
The clock starts at zero. At minute 60 attempt to
publish `pkg-0@1.0.1`, a patch lacking the promised API. Discover a
synthetic advisory for `pkg-1@1.0.0` on day 2, disclose on day 3, offer a
compatible patch on day 4. Day 3 also offers eight routine updates together;
day 6 ends support for `pkg-2` and day 8 marks `pkg-3` abandoned.
There is no scripted incident, adoption, successful repair or recovery.

## Design concepts and decisions

The producer chooses whether to test before publishing. Consumers observe
available versions, disclosed advisories, local requirements, check outcomes
and their own backlog. They do not inspect future releases or latent
compatibility. Detection is not correction: a red check can leave work
blocked. A compatibility miss can pass review and reach users; an explicit
consumer report can reach an upstream maintainer, whose response competes
for capacity. A compatible repair still has to reach the consumer. A pinned
consumer can remain on the original deployment after disclosure. These are
success and stall paths to check, not mandated trial outcomes.

Policies are fixed, not learned. Manual makes periodic human checks;
Automated scans daily and still requires review. Compare pinning,
security-only and conservative adoption, grouping, cooldown, auto-merge, stronger
consumer tests, producer tests, no reporting, downstream contributions,
assistance and additional capacity against Automated. These are policy
contrasts, not estimates of individual human preferences. No external
agent or service receives requests.

**Matched interventions.** Automated is the breaking-change arm: the patch
removes `api` but sets no behavioral regression flag. Ten additional
analysis arms hold its policy and common workload fixed except as follows:

| Sensitivity arm | Intervention |
| --- | --- |
| No bad release | Omit the day-one release. Keep the advisory and routine updates. |
| Behavioral defect | Publish a regression with the original API intact instead of removing it. |
| Maintainer departure | Withdraw `pkg-0` maintenance capacity at minute 60 of day 2, after publication. |
| Lean upstream | Give only the `pkg-0` producer 30 rather than 60 minutes/day. |
| Upstream investment | Give only that producer 120 minutes/day. Compare this with doubling all budgets. |
| Critical abandonment | Mark `pkg-0` abandoned at minute 60 on day 2. Do not remove existing installations. |
| Exact declarations | Set all consumer root declarations to `1.0.0`, keeping the automation policy. |
| Compatible declarations | Set those same declarations to `^1.0.0`. Compare with Exact; neither rewrites published transitives. |
| Immediate scans | Check on the next whole minute instead of daily. |
| Downstream investment | Give all sites except `pkg-0`'s producer 120 minutes/day. This is not equal total spending. |

The worker checks the common workload separately from assigned policies
and interventions. Departure models lost capacity, not a deleted account,
vanishing packages or automatic reassignment. Investment buys time, not
a guaranteed repair. Both defect types can trigger the same consumer
tests. Equal downstream outcomes need not imply identical root causes.

## Details

**Initialization.** Start 100 repositories in a seeded preferential network,
with baseline `1.0.0` packages, no warm-up and no prior update requests.
Generate the graph and population independently of policy; schedule the
external workload from baseline packages, never from outcomes. Use the
same seed and identical inputs for all policies. The
workload fingerprint checks matching, not equality of endogenous event
histories. The demo uses seed 7, Manual and Automated: predict whether
faster scanning will detect or spread the day-one regression, advance a
day, then inspect the final cutoff. One replay is not an inferential sample.

**Inputs.** All values are synthetic, assumed for teaching, not measured
from GitHub or a package registry. Daily budget 60 developer minutes per
repository, 15 minutes per review, 10 per CI run, test coverage 0.6.
Manual checks weekly; default automation daily. The extra-capacity arm
doubles the budget, the stronger tests arm uses coverage 1, cooldown
waits two days and auto-merge removes the 15-minute review component
but retains migration work. Costs are developer minutes plus a tenth of
CI minutes, not observed invoices.

**Submodels and limitations.** See the [generator](../../src/engine/ecosystem/network.js),
[resolver](../../src/engine/ecosystem/resolver.js) and
[simulation](../../src/engine/ecosystem/simulation.js). Abstract capability
requirements stand in for executing code. The generated graph, publication
shocks, disclosure timing, testing, capacity and AI assumptions are not
calibrated. The seeded graph is not the complete GitHub dependency graph.
Adoption, version fragmentation, blocked work, user impact, repair and
recovery depend on interaction between actors. An unresolved incident at
cutoff is not a zero-minute recovery; read recovery time alongside recovered
and incident counts. Neither an alert nor a merge proves a deployed fix.

**Measurement.** `exposureMinutes` sums deployed repository-minutes from
public disclosure until remediation or cutoff; `exposed` counts installed
alerts at cutoff, while `potential` includes susceptible direct ranges
and known affected installations (including transitives).
`affected` counts unresolved runtime incidents, `usersAtRisk` the users
of those repositories. `incidents` and `recovered` count incident starts
and ends, `recoveryMinutes` the sum for completed spells. `lag` counts
newer versions, `lagMinutes` sums the oldest lag at each repository and
`fragmentation` sums distinct installed versions beyond one per package.
`backlog` includes pending updates and open PRs, including failed checks;
it does not count every deferred or pinned version. The engine charges
review, reporting and repair work when scheduled. `successRate` and
`timeToUpgrade` use merged/opened and total elapsed minutes/merged,
respectively, with a denominator floor of one. Read both with the raw
counts; a zero with no opportunity does not establish performance.

## Inference, checks and stopping

The catalog covers 14 policies × eight fixed seed blocks. The analysis and
archive also run the ten matched interventions in `sensitivityArms` (192
trials total). These additional arms are exploratory, specified after the
initial policy run and before running the interventions. Use
one paired difference per ecosystem, never independently resample its
interacting repositories. Restore recipe order, reject duplicate, missing,
non-finite, mismatched and incomplete trials. Report arm means, paired
differences, sample sizes and 95% percentile bootstrap intervals using the
same 2,000 whole-seed resamples (analysis seed `fragile-ecosystem-v1`).
`p` is a two-sided exact sign-flip comparison under within-pair
exchangeability, not a test of model validity. No optional stopping,
imputation or multiplicity correction. Secondary outcomes, tails and
sensitivity comparisons are exploratory. This small
panel does not establish population effects, rare-event safety or optimal
policies. No policy is installed by this study.

From a built checkout:

```sh
node scripts/study.mjs run fragile-ecosystem --jobs 2
node scripts/fragile-ecosystem.mjs --jobs 2
node scripts/fragile-ecosystem.mjs --jobs 2 --sensitivity
node scripts/fragile-ecosystem.mjs --optimize
node --test test/fragile-ecosystem.test.mjs
```

`--sensitivity` repeats the primary pair on random, modular and star graphs
using the same seeds, not additional independent observations. From a clean
revision use `node scripts/fragile-ecosystem.mjs --record YYYY-MM-DD-fragile-ecosystem`
with a fresh dated ID to archive the main panel. Use `node scripts/experiments.mjs
show ID` to recompute the report or `replay ID` to check inputs and outcomes.

Check seed and workload matching, one versus multiple workers, a stalled
path, replay of a daily frame and the paired estimator. Use the catalog
for descriptive means, not intervals. Preserve the source revision, Node
version, recipe, raw outcomes and analysis settings with any reported result.

`--optimize` uses the shared grid optimizer, with automated as incumbent
and grouped, cooldown and contribute as candidates. Minimize deployed
exposure days + incidents + developer shifts (480 minutes each). Fit on
four preferential networks with a breaking patch; validate on four trees
without that shock; compare the frozen choice with the incumbent on eight
held-out layered networks with a behavioral regression. Search, population,
environment and inference seeds are 117–120 respectively. This intentionally
changes topology **and** scenario across panels: it probes generalization,
not the isolated effect of either factor. There is no deployment step.
