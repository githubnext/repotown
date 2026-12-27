# Developer communities: evidence and RepoTown fit

**RepoTown modeled a closed, salaried team; real repositories are open.**
Before this change every issue and pull request in a simulated town came from
the roster, its program managers or a scripted burst. Residents worked 09:00 to
17:00 on weekdays and nobody outside the town ever arrived, waited, gave up or
came back. The empirical literature on open source communities describes
almost the opposite shape: a small core does most of the work while a large,
mostly one-time periphery contributes at all hours, and whether those people
return depends partly on what happens to their first contribution.

This document reviews that literature, compares it with RepoTown's policy and
features, records the mechanism added to close the largest gap and lists the
gaps that remain. Like the [developer-flow](developer-flow.md) and
[review](review-simulation.md) specs, the studies inform structure and
plausible ranges. They are not parameters fitted to any repository.

## What the literature says

| Evidence | Finding | Implication for RepoTown |
| --- | --- | --- |
| Mockus, Fielding & Herbsleb, [Two case studies of open source software development: Apache and Mozilla](https://doi.org/10.1145/567793.567795) (TOSEM 2002) | A core of roughly 10–15 developers produced most new functionality; a much larger group reported problems and contributed fixes. | Separate a small resident core from a large outside periphery. |
| Crowston & Howison, [The social structure of free and open source software development](https://doi.org/10.5210/fm.v10i2.1207) (First Monday 2005) | The "onion" model: core developers, co-developers, active users and passive users, with centralization varying across projects. | Do not assume one structure; make the periphery's size and churn configurable. |
| Agrawal et al., [We don't need another hero?](https://arxiv.org/abs/1710.09055) (ICSE-SEIP 2018) | In over 77% of 661 public and 171 enterprise projects, 20% of contributors made 80% of contributions; heroes did not slow issue closing. | Report the top-fifth share of merged work so towns can be compared with the 80/20 pattern. |
| Pinto, Steinmacher & Gerosa, [More common than you think: casual contributors](https://www.ime.usp.br/~gerosa/papers/saner2016.pdf) (SANER 2016) | 48.98% of contributors in 275 GitHub projects made a single contribution but they accounted for only 1.73% of commits; casual changes are often tiny. | Most outside contributors should appear once; outside changes should be small. |
| Madey, Freeh & Tynan, [The open source software development phenomenon: an analysis based on social network theory](https://aisel.aisnet.org/amcis2002/247/) (AMCIS 2002) | SourceForge developer–project networks show power-law degree distributions consistent with preferential attachment. | Draw returning contributors in proportion to their previous contributions. |
| Riehle et al., [Paid vs. volunteer work in open source](https://dirkriehle.com/wp-content/uploads/2014/01/hicss-47-paid-vs-volunteer.pdf) (HICSS 2014) | About half of open source work happened Monday–Friday 09:00–17:00, the rest outside office hours. | Outside work cannot follow the residents' shift. |
| Gousios, Pinzger & van Deursen, [An exploratory study of the pull-based development model](https://pinzger.github.io/papers/Gousios2014-pullbasedmodel.pdf) (ICSE 2014) | 84.73% of studied PRs were eventually merged, 60% were processed within a day; merge time correlated with the contributor's track record. | Use merge share and first-response time as observed comparison points, not targets. |
| Tsay, Dabbish & Herbsleb, [Influence of social and technical factors for evaluating contribution in GitHub](https://doi.org/10.1145/2568225.2568315) (ICSE 2014) | Social connection to the project and prior interaction were strongly associated with acceptance, as were included tests; long discussions were associated with rejection. | Use social signals in optional task preferences, never as an approval. |
| Steinmacher et al., [Why do newcomers abandon open source software projects?](https://users.ime.usp.br/~gerosa/papers/CHASE2013.pdf) (CHASE 2013) | Newcomer retention in Hadoop was 18% on the mailing list and 13% in the issue tracker. Inadequate answers mattered; lack of an answer had little measured influence. | Do not make retention depend on response speed alone. |
| Zhou & Mockus, [What make long term contributors: willingness and opportunity in OSS community](https://mockus.org/papers/willingness.pdf) (ICSE 2012) | Over 70% of Mozilla and Gnome joiners contributed once; joiners whose first report was fixed more than doubled their odds of becoming long-term contributors. | Make the chance of returning depend on the outcome of the previous contribution. |
| Khatoonabadi et al., [On wasted contributions: contributor-abandoned pull requests](https://arxiv.org/abs/2110.15447) (TOSEM 2023) | Abandoned PRs were more complex, came from less experienced contributors and had longer reviews. Reasons included difficulty addressing comments, lack of review, CI failures and merge conflicts. | Let outside authors give up on PRs that stop moving, whatever the cause. |
| Wessel et al., [Should I stale or should I close?](https://www.researchgate.net/publication/331718820) (2019) | Projects configure stale bots to label and close inactive issues and PRs, with shorter windows for PRs. | A stale workflow is a configurable repository policy, not engine behavior (gap). |
| Lin, Robles & Serebrenik, [Developer turnover in global, industrial open source projects](https://ieeexplore.ieee.org/abstract/document/7976690) (ICGSE 2017) | In five projects, developers stayed longer when they started early, mainly modified rather than created files and mainly coded rather than documented. | Compare cohorts; do not treat documentation as causing departure. |
| Miller et al., [Why do people give up FLOSSing?](https://www.cs.cmu.edu/~ckaestne/pdf/oss19.pdf) (ICSE 2019) | Established contributors most often disengage after a life or job transition; office-hours contributors have higher disengagement risk. | Disengagement is mostly exogenous; a retention probability is an abstraction, not a cause. |
| Avelino et al., [A novel approach for estimating truck factors](https://arxiv.org/abs/1604.06766) (ICPC 2016) | 65% of 133 popular GitHub systems had a truck factor of at most two. | Measure sole-owner dependencies separately from aggregate concentration. |

## Comparison with RepoTown before this change

| Real-world pattern | RepoTown before | Status now |
| --- | --- | --- |
| Open inflow of issues and PRs from outside the team | Only PM planning, production follow-ups and harness bursts | **Added:** a seeded Poisson arrival process |
| Large one-time periphery, preferential return | Fixed roster of residents | **Added:** outside contributors drawn by preferential attachment |
| Work outside office hours | All work on the 09:00–17:00 weekday shift | **Added for outside work**; residents still work one shift |
| Retention depends on the outcome of a first contribution | Not modeled | **Added:** separate return chances after success and failure |
| Contributors abandon stalled PRs | Only a resident's `rewrite` repair policy closes PRs | **Added:** each outside author has a patience window |
| Core concentration (80/20) | Not reported | **Added:** `heroShare` in the perf probe, `topFifthShare` for outside contributors |
| Review latency, CI and findings decide merges | Modeled | Unchanged; outside PRs go through the same checks and reviews |
| Social signals in acceptance | Not modeled | Optional relationships influence who bids, not acceptance rules |
| Authors fix their own PRs | Any resident may repair any PR | Optional lifecycle enables outside authors to respond and revise |
| First-time contributor workflow approval | Not modeled | Gap |
| Stale bots | Not modeled | Gap: should be an Actions workflow, not engine behavior |
| Resident turnover and knowledge loss | Policy-simulator stress test only | Optional daily survival and persistent component knowledge |
| Identity attributes (e.g. gender) that studies link to acceptance | Not modeled | Excluded by design: RepoTown never infers or assigns personal attributes |

## Baseline without `organization`

Set `game.simulation.community` to model people outside the roster. Absent
or `null` means no outside community. All values are integers.

| Setting | Default | Range | Meaning |
| --- | ---: | --- | --- |
| `issuesPerWeek` | 0 | 0–1000 | Mean outside issue arrivals per simulated week |
| `pullsPerWeek` | 0 | 0–1000 | Mean outside PR arrivals per simulated week |
| `issueHourlyPercent` / `pullHourlyPercent` | omitted | 168 integers, 0–1000 | Optional UTC weekly intensity percentages, Monday 00:00 first |
| `newcomerPercent` | 50 | 0–100 | Chance an arrival is a first-time contributor |
| `patienceHours` | 336 | 1–2160 | Median wait for maintainer progress before an author abandons a PR |
| `mergedReturnPercent` | 50 | 0–100 | Chance a contributor stays active after a merge or resolved issue |
| `unmergedReturnPercent` | 25 | 0–100 | Chance after a closed, abandoned or unplanned contribution |

**Contract.** The [community module](../src/engine/playbooks/community.js)
runs on the board clock once a playbook is assigned, never in history or
replicated views. Every draw is keyed by seed, `owner/repo`, kind and index,
so the arrival stream is identical across policy arms and saves.

1. **Arrivals.** Issues and PRs arrive as two independent seeded Poisson
   processes. Omitted profiles give the original homogeneous process. An
   hourly profile scales the baseline intensity in each UTC hour and repeats
   weekly; its mean percentage also scales the expected weekly count. An
   all-zero profile stops that stream. Arrival times round up to a second and
   processing follows the board clock, so recorded times may fall just after
   an intensity interval ends. These are configurable hypotheses, not fitted
   demand or evidence about individual contributors. Up to 64 arrivals per kind are processed per board
   step; arrivals beyond town capacity or 1,024 tracked items are counted as
   `dropped`, never queued.
2. **Authors.** With probability `newcomerPercent`, or when no contributor is
   active, a new `contributor-N` appears. Otherwise an active contributor is
   drawn with weight `contributions + 1`. Outside authors are not residents:
   they never claim offers, review or repair.
3. **Work.** An outside issue gets a random domain, area and priority
   (maintenance 50%, UX 40%, security 10%). A PR goes to the author's own open
   issue if any; otherwise, with even odds, to a random open issue that is
   placed, unassigned, unlinked, unclaimed and not an epic, or to a new issue
   the author files first. One arrival is one contribution. Sizes are 8, 60,
   200 or 600 lines with weights 40/35/20/5. Outside PRs carry `work.authorId`
   and enter the same checks, findings, review and repair flow as resident
   work; quality uses the existing seeded 60–95 outside ability.
4. **Patience.** Each PR draws a patience uniformly between 0.5 and 1.5 times
   `patienceHours`. A completed review or repair revision is progress and
   restarts the window. When it expires the author closes the PR. A merge or
   maintainer close before any review counts as the first response.
5. **Return.** When an item settles, its author stays active with
   `mergedReturnPercent` after a merge or completed issue, otherwise
   `unmergedReturnPercent`. Inactive contributors are never drawn again.

The defaults are uncalibrated except `newcomerPercent`: across ten 90-day
seeds it produced a one-time contributor share of 0.50, close to Pinto et
al.'s 0.49. The 2:1 return ratio follows Zhou and Mockus' "more than doubled"
odds, not a fitted rate. Patience is a gameplay choice.

`world.playbooks.community()` and `snapshot().community` report arrivals,
drops, contributors, active, one-time and returning counts, the top-fifth
share of outside contributions, outcomes (`merged`, `closed`, `abandoned`,
`unanswered`, `resolved`, `unresolved` and open items) and the median and 90th
percentile first-response hours. The board trace records `community` and
`abandoned` events.

## Study

Ten seeded random towns (six developers and a PM each, starter playbooks, CI
on), 90 simulated days, the same seeds in every arm. The open community adds 6
issues and 8 PRs per week. Mean paired differences with 95% percentile
intervals from 1,000 resamples of seeds:

```sh
npm run --silent perf -- --seed 1-10 --days 90 --ci
npm run --silent perf -- --seed 1-10 --days 90 --ci --policy '{"requiredReviewers":1,"community":{"issuesPerWeek":6,"pullsPerWeek":8}}'
npm run --silent perf -- --seed 1-10 --days 90 --ci --policy '{"requiredReviewers":2,"community":{"issuesPerWeek":6,"pullsPerWeek":8}}'
npm run --silent perf -- --seed 1-10 --days 90 --ci --policy '{"requiredReviewers":1,"community":{"issuesPerWeek":6,"pullsPerWeek":8,"patienceHours":72}}'
```

The reviewer contrast differs only in `requiredReviewers`. Starter towns
default to one required reviewer, so the first open arm matches a run without
that key seed for seed. The `--playbooks paired` preset gives the same results
because it only sets `requiredReviewers: 2` before applying `--policy`.

| Contrast | Merges | Outside merges | Abandoned share | Hero share |
| --- | ---: | ---: | ---: | ---: |
| Open vs closed town | +11.3 [2.2, 19.5] | 51.1 vs 0 | 0.42 | −0.12 [−0.15, −0.09] |
| Two required reviewers vs one (open) | −76.2 [−85.0, −67.6] | −25.8 [−28.4, −23.1] | +0.28 [0.25, 0.31] | −0.05 [−0.07, −0.04] |
| 72-hour vs 336-hour patience (open) | +1.6 [−5.6, 9.6] | −25.2 [−27.8, −22.0] | +0.32 [0.29, 0.36] | +0.11 [0.10, 0.12] |

**Reading.** The closed town already shows a hero pattern (top fifth of
authors: 86% of merges). Outside contributors spread merges more widely and
add throughput, but residents submit 17.8 [9.2, 26.3] fewer of their own PRs:
review of outside work competes with resident coding. A second required
reviewer halves outside merges and pushes most outside PRs to abandonment.
Impatient contributors barely change total merges because residents fill the
freed review time with their own work. The lower median first response of
the impatient arm (33 vs 69 hours) is survivorship: slow responses are
censored by abandonment, so compare abandonment and response time together.

**Fidelity check.** 42% of settled outside PRs were abandoned with default
settings, far above the roughly 15% unmerged share reported by Gousios et al.
for projects that use PRs. The random-town staff is saturated by PM-generated
work (utilization 0.87–0.93), and residents receive no signal to prioritize
outside work. This is a finding about the starter town, not a tuned result.
Fit arrival rates and staffing to a repository with the
[repository-fit](repository-fit.md) workflow before drawing conclusions.

These are exploratory, unadjusted comparisons on one synthetic workload; PRs
within a seed are not independent samples.

## Optional persistent population and remaining gaps

[Community resilience](empirical/community-resilience.md) extends this baseline
with delayed outside replies and author revisions, career transitions,
knowledge loss, directed social ties and evidence-sensitive assignments.
See [metric definitions](empirical/organization-metrics.md) for denominators
and limits. These mechanisms do not change the baseline results above.

1. **Schedules and forks.** Residents still share one shift. Separate fork
   permission settings and per-person working hours are not modeled.
2. **Repository policy as workflows.** First-time contributor workflow
   approval, stale bots and `good first issue` labeling belong in configured
   Actions workflows and PM playbooks, consistent with the core policy.
3. **Bursty, growing inflow.** Real arrivals cluster around releases and grow
   with popularity. The homogeneous process is a baseline only.
