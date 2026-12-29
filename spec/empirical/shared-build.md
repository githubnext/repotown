# The Shared Build — ODD+D

## Capacity refresh · 2026-12-28

The [128-trial rerun](defensive-policy/shared-build.json) reproduced
457,266 customer-minutes for Shared versus 75,941 for Isolated. Within
one pool, how should six slots be split between builds and verification?
At the same $98 infrastructure cost, changing Witness from 5+1 to 4+2
cut exposure by 103,326 customer-minutes (95% interval 61,873–132,820),
but started-job queue minutes rose from 1,288 to 2,498 and services
without verified recovery from zero to 0.25. At 3+3 those means rose to
5,544 and 0.875, with only 61,189 customer-minutes saved versus Witness.
The 14-hour cutoff excludes future loss and waits for unstarted jobs;
lower observed exposure need not mean completed recovery.

After `npm run build` ([paired methods](defensive-policy/README.md)):

```sh
node scripts/study.mjs run shared-build --jobs 1 | node scripts/defensive-policy.mjs shared-build
```

## Overview

**Purpose and patterns.** Does splitting a common build fleet cut correlated
loss, or just move the common dependency into caches and recovery queues?
Look for simultaneous exposure of unrelated services across organizations.
A flat or larger paired loss under segmentation counts against the hypothesis.
Never infer an incident rate for GitHub from a conditional incident simulation.

**Entities, state and scales.** Six repositories each own a service, a private
software library, a developer and a customer cohort. Three repositories per
organization, two teams per organization. One enterprise Actions clock in
seconds, production steps of 15 minutes, portfolio decisions and published
observations hourly. Stop after 14 hours, without draining queues. Resource
names include versions and fault domains. A job attempt, not a SHA or pool,
identifies an output. The same source can have several different histories.

**Processes and scheduling.** Start one build per repository and repeat at
hour one. Advance the [Actions runtime](../../src/engine/action-runtime.js)
through each production boundary. Record actual execution starts, reads,
attempt outcomes, successful uploads and attestations. Only successful
attempts populate empty cache entries. Invalidation fences late writers.
Admit up to two promotions per quarter-hour in repository order, through
[production](../../src/engine/production.js); count exposure of the previous
live version over the elapsed interval. A recovered runner doesn't recall
old artifacts. Advance the [portfolio](../../src/engine/portfolio.js) once
per hour. Only completed human tickets submit new work. At hour two deliver
a pool anomaly, choose an intervention, then measure. A hold does not
interrupt running jobs; taking infrastructure offline can fail them. Each
job explicitly permits one retry after 15 minutes.

## Design concepts and decisions

The [model](../../src/engine/ecosystem/shared-build.js) extends the
[blind investigation](blind-investigator.md) distinction between receipts
and private causal facts. Rather than changing a recorded upstream graph,
each arm runs its own scheduler. Passive never intervenes. The investigator
sees a suspected pool and retained build receipts, not condition intervals
or private material edges. Follow observed producer stamps transitively.
Selective holds promotion for those repositories, purges their cache keys
and requests uncached rebuilds. Broad includes every repository, withdraws
service and takes the fleet offline for an hour. Adaptive replaces the
suspect shared capacity with dedicated runners. Independent withdraws
scoped services until separately rebuilt outputs agree. With verification
capacity configured, any recovery requires a matching witness. Human
recovery work has priority over security patches, then ordinary work.
No automatic clearance on timeout. False alarms cost real simulated service.

## Details

**Initialization and inputs.** Start with healthy initial deployments and
empty queues and caches. Draw once per enterprise: 50–499 customers per
service, 30–75 minutes per job, independent hourly change opportunities
(58% at hours 1–11 except a guaranteed patch at hour 2). Each ticket costs
one developer slot. A separate seeded draw selects a repository's eligible
pool and a 30–105 minute incident starting at zero. Intervals are half-open;
conditions apply at consumption. Compare the same alert without a fault,
an ordinary outage, or a persistent runner environment. All times,
probabilities and costs are pedagogical assumptions, not production samples.

**Submodels.** [Build lineage](../../src/engine/build-lineage.js) appends to
the existing provenance DAG. Source, execution, stored output, attestation
and deployment are separate judgments. Arbitrary named resources can
represent future agent, MCP, model or factory invocations. These are
non-executable integrity labels, not attack models. The external dependency
cache is scoped by risk tier or repository; the build cache by repository.
This does not relax GitHub Actions' own repository cache boundaries.
An independent witness must use disjoint execution resources, store and
signer, with no cache or prior artifact inputs. Agreement compares abstract
output identities, not real bytes. Ground truth additionally checks for
common faults. Query `buildImpact(lineage, seconds, resource)` for historical
co-location, confirmed artifacts, consuming services, still-live exposures,
rebuild obligations by revision, independent evidence and common origins.

## Prespecified comparison and replay

Run `npm run build`, `node scripts/study.mjs run shared-build --jobs 4`,
`node scripts/experiments.mjs record public/cracktro/studies/shared-build.json`
(new archive only), `node scripts/experiments.mjs show 2026-12-28-shared-build`
and `node scripts/study.mjs forecast shared --jobs 4`. Use `replay` instead
of `show` to verify the matched archive. [Recipe](../../public/cracktro/studies/shared-build.json),
[worker](../../public/cracktro/studies/shared-build.js),
[slide](https://githubnext.github.io/repotown/cracktro/#com-shared-build)
and [case](https://githubnext.github.io/repotown/studies.html?cityTime&arm=Shared&seed=6#shared-build).
Seed 6 is an illustration, not a sample estimate.

Pair eight enterprise seeds across 16 arms. Compare Isolated minus Shared
first; use whole-seed bootstrap intervals for exploratory contrasts.
Hold six slots fixed for topology comparisons. Compare Private caches
against Organizations. Equal spend trades one of six runners for a second
pool. Charge $1 per reserved runner-hour including witnesses and $1 per
ordinary pool-hour, $50 per labor hour and $0.02 per receipt. The forecast
uses a separate 200 independent Monte Carlo blocks (seed 528), one enterprise
each, matched over one, two and three pools and one vs two witnesses.
Report worst-decile mean loss (20 enterprise equivalents), not a p99 from
eight seeds. Test diminishing returns by second difference around two
pools. Divide the negative forward contrast by $14 for avoided customer-
minutes per added infrastructure dollar. No adaptive stopping.

Count unique affected repositories and organizations, ever and currently
exposed services, common origins affecting multiple repositories, sum of
squared pool assignment shares, compromised and withdrawn customer-minutes.
Track unnecessary interventions against affected builds at decision time,
recovery attempts per affected output (denominator at least one), pending
and peak recovery work, elapsed minutes from first exposed deployment to
independent recovery across affected services, and unresolved services.
Exclude censored or inapplicable times and undefined recall, not their
other metrics. Report started queue minutes, unfinished runs, occupied
fraction of reserved seconds, completed ordinary revisions and capped patch
delay including pending patches. These distinguish prevention from simply
shipping less. The experiment omits network latency, realistic pricing,
content-dependent build nondeterminism and adaptive adversaries.

## Research foundations

[SLSA provenance](https://slsa.dev/spec/v1.1/provenance) and
[in-toto](https://in-toto.io/) motivate separating builder, materials,
subject and signed statement. [Reproducible Builds](https://reproducible-builds.org/docs/definition/)
motivates comparison with an independent builder. [Build systems à la carte](https://doi.org/10.1145/3236774)
motivates explicit consumed dependencies rather than adjacency.
[Common-cause failure modeling](https://www.nrc.gov/reading-rm/doc-collections/nuregs/contract/cr5485/)
and [interdependent networks](https://doi.org/10.1038/nature08932) motivate
shared origin IDs and cross-layer cascades. [Fault tolerance](https://doi.org/10.1109/TDSC.2004.2)
motivates separating a fault containment region from successful restoration.

## Recorded results: 2026-12-28

The [matched archive](../experiments/2026-12-28-shared-build.json) and
[forecast paths](forecast/v1/shared.json) use Node 26.15.1 and model revision
`8b72894b44b6845050807f10831753ce729edb17`. All 128 terminal observations
matched the worker at two and four jobs. The intervals below resample whole
enterprise pairs 1,000 times (`review-bootstrap`), not jobs within an incident.

| Eight matched enterprises, means at hour 14 | Affected repos | Compromised customer-min | Started queue min | Patch delay min | Infrastructure $ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Shared | 6.00 | 457,266 | 173 | 1,464 | 98 |
| Organizations | 3.63 | 275,848 | 201 | 1,286 | 112 |
| Isolated | 1.13 | 75,941 | 261 | 1,142 | 168 |
| Organizations, private caches | 3.00 | 247,740 | 201 | 1,271 | 112 |
| Organizations, equal spend | 3.75 | 280,043 | 803 | 1,359 | 98 |
| Shared, one runner reserved for verification | 6.00 | 730,868 | 1,288 | 2,231 | 98 |
| Shared, passive | 6.00 | 1,385,490 | 81 | 1,076 | 98 |
| Shared, broad quarantine | 6.00 | 109,200 | 446 | 1,502 | 98 |

Repository isolation reduced affected repositories by **4.875** (95% interval
4.625–5) and compromised customer-minutes by **381,324** (333,276–422,648),
but added 88 started queue minutes (30–144). Mean pool concentration fell
from 1 to 0.171 and utilization from 65% to 59%. One of eight isolated
enterprises still had a common cause across repositories. Splitting caches
within the organization comparison removed the residual cross-organization
material route. With equal infrastructure spend, the smaller segmented fleet
still reduced loss, but had much longer queues.

At 45% receipt coverage, mean affected-output recall fell from 100% to 29%
and loss rose to 803,348. A broad shutdown traded exposure for **359,351
withdrawn customer-minutes**. The benign twin incurred six unnecessary
rebuilds; ordinary outages caused no integrity exposure. All six Shared
services lacked independent recovery evidence even when no longer exposed.
The reserved verifier closed that evidence gap in 604 minutes on average
but prolonged exposure while live services awaited clearance. These numbers
are not a ranking of safety policies: loss alone rewards shutting down.

**Forecast.** All 200 exogenous seeds were distinct. At two pools and one
extra verifier, mean loss was 373,895 compromised customer-minutes and the
empirical worst-decile mean was 602,798. The latter was 889,315 for one
pool and 508,739 for three. No extrapolation beyond the observed tail.
Paired block-normal 95% intervals for mean contrasts:

| Additional resource | Avoided customer-min | 95% interval | Avoided per $ |
| --- | ---: | ---: | ---: |
| Third pool, six build runners unchanged | 118,403 | 104,741–132,064 | 8,457 |
| Second verifier, two pools unchanged | 35,918 | 32,639–39,197 | 2,566 |

Moving from one to two pools avoided 288,220 minutes, **169,817 more**
than moving from two to three (147,040–192,594). This is evidence of local
diminishing returns under the assumed one-pool shock, **not** a universal
scaling law. The third pool also changes membership across organization
boundaries. Another verifier sped up clearance but did not change the mean
0.675 services still lacking independent evidence; a verifier cannot find
an untraced consumer. Refit with `node scripts/study.mjs forecast --replay
spec/empirical/forecast/v1/shared.json --case 0` for the first matched block,
or omit `--case 0` for all 800 paths.

**Walkthrough.** At hour two of Shared, seed 6, compare `north/beacon` and
`south/ember`. Their libraries and runners differ, but both receipts name
`lane-0`. Follow an input stamp to its producer, then commit a scope and
response. Scrub after commitment to see the consequences. Reveal to compare
each policy on the same arrivals; independent mode pays for a dedicated
verifier if none was reserved. At hour 14 the slide shows 6 vs 1 affected
repositories, 573,855 vs 119,340 customer-minutes, and 105 vs 285 queue
minutes. [Tests](../../test/shared-build.test.mjs) exercise distinct outputs
of the same source, late cache writers, historical consumption, disjoint
verification, outages and the pre-commit boundary.
