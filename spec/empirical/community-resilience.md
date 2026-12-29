# Who knows the code? Community resilience (ODD+D)

## Purpose and patterns

Can a team afford to teach, document and spread reviews before its most
knowledgeable maintainer leaves? More surviving expertise alone does not
establish better delivery: compare defective merges and the unfinished queue.
No rule requires a crisis, recovery, power law or sustainable team.
This is an exploratory synthetic experiment, not a forecast or a ranking of people.

[Recipe](../../public/cracktro/studies/community-resilience.json) ·
[worker](../../public/cracktro/studies/community-resilience.js) ·
[town and interventions](../../public/cracktro/studies/resilience-town.js) ·
[interactive illustration](../../public/cracktro/deck/com-community-resilience.js) ·
[catalog](https://githubnext.github.io/repotown/studies.html#community-resilience)

## Entities, state and scales

One synthetic repository owns a saved actor register. IDs join resident work,
outside arrivals, agent output, directed relationships and public evidence.
Employment is not participation, a responsibility is not write access, and
expertise is not a GitHub permission. A career records up to 24 transitions;
first contribution, first merge, departure and cumulative totals survive log
rotation. A simulated day is 86,400 s. Time spent teaching counts for both
participants. No real user data or protected attributes enter the model.

The [register](../../src/engine/playbooks/organization.js) holds at most
4,352 actors, 64 concurrent investments, 512 component keys (repository,
domain, region), 64 recently practiced keys and 32 recent outgoing ties per
actor. Each component keeps one current source per kind. Skill, source,
edge and evidence decay are evaluated lazily. Daily survival visits actors,
not actor pairs. Sparse graph traversal and sorted survival times are for
observations, not bid generation. Weekly telemetry retains the last 260
samples; incomplete recoveries are censored, not instantaneous.

## Processes and scheduling

Use the [playbook scheduler](../../src/engine/playbooks/simulation.js), not
a second clock. The [attention interval](../../src/engine/playbooks/attention.js)
advances projects during available shifts, blocking competing resident work.
The board processes day boundaries, settles completed or invalidated projects,
processes arrivals and outside follow-ups, and arbitrates eligible work.
The study advances at most two simulated days per worker request to keep
growth runs within the simulator's per-request deadline. The observation
cutoff and paired trials are unchanged.
Assignments determine who may bid. A winning rule can invest instead of
claiming a seat. The original checks, reviews, authorization and merge gates
still apply. For example, a reported finding can elicit a reply, a new
author-owned head, new checks and fresh approval. A flaky red check with
no actionable feedback and no rerun rule can stay red through abandonment.
Departures remove available expertise and end participation, not artifacts.
Only an active outside author can abandon their own PR. The patience clock
continues during dormancy, but the author cannot act until they return.
Maintainers can still settle the PR while the author is absent.

## Decisions, learning and emergence

* [Lifecycle](../../src/engine/playbooks/organization.js): a prospective
  contributor can observe, try the repository, report, open a first or repeat
  PR and reach core status (four merges by default). Maintainers can be
  invited and promoted by explicit decisions, or resign. Role flags overlap.
  Admission depends on motivation, competing commitments and accessible
  guidance; return after settlement depends on outcome, delay, recognition
  and affinity. Daily departure hazard is the configured rate times
  `0.5 + commitments + 3*burnout + 1 - motivation + min(4, idle/dormantDays)`,
  divided by 1.5 for maintainers and clipped to one. Burnout keeps 85% of
  yesterday's value and adds 30% of workload above 55% of eight hours,
  clipped to [0,1]. Dormancy is reversible, departure terminal. Random draws
  are keyed by repository, seed, actor, event and time; arrivals keep the
  [community process](../community-model.md).
* [Knowledge](../../src/engine/playbooks/knowledge.js): exposure closes
  `1 - exp(-exposure * learning * learningPercent/100)` of the remaining gap.
  Retention multiplies by a half-life factor and by `1 - obsoletePercent/100`
  per intervening landing. Reading and rediscovery take time. A guide, example
  or decision costs a writing shift segment even for a refresh. Tests, public
  discussions and fixes reuse work already done. Discovery times retained
  accuracy times retrieval ability is a source's hit probability; multiply
  independent misses. AI cannot read discussion; private decisions need write
  access. Retrieved context and practice improve effective competence, not
  innate skill. Expertise affects bids, coding effort, review and repair.
* [Relationships](../../src/engine/playbooks/relationships.js): direct
  experience updates familiarity, collaboration, reciprocity, mentorship,
  reliability, affinity, conflict and domain trust in the observer's direction.
  Positive experience closes a fraction of each gap and halves conflict;
  broken commitments erode trust. Ties modify teammate/buddy preferences;
  trust in an agent comes from the [AI model](ai-trust-odd.md), not a second
  learned score.
* [Reputation](../../src/engine/playbooks/reputation.js): separate aged
  success/failure counts per criterion, both domain-specific and pooled.
  Add Beta prior counts, report posterior mean and standard deviation,
  and discount policy preferences by evidence mass divided by posterior
  mass. No evidence gives no bonus. Decisions use one's own experience,
  public outcomes, review receipts, queue state and direct relationships,
  not undiscovered defects or future departures. Only known defects that
  survive a merge count as negative quality evidence. A reviewer can find a
  problem without the author ever fixing it; credit requires a confirmed fix.
  At merge, each contributor who resolved a finding gets maintenance credit
  once. Each affected component retains its most recent confirmed fix and
  the contributor who made it, even if someone else pushed the final head.
  No contribution count buys approval.

## Initialization and inputs

Start Monday 09:00 with four residents (two designated maintainers), no
prior experience or warm-up, two UI tasks, review/repair/code rules, one
delegator, CI and 110 weekly coins. Ada has UI skill 94, peers draw integer
62–80. Independently keyed uniform grids of 1,001 values give motivation
0.4–1, learning 0.5–1 and commitments 0–1. All coefficients, priors, caps,
workload and thresholds are **assumptions**, not estimates. Defaults and
ranges are in [settings](../../src/engine/playbooks/settings.js).
Outside PR demand is six/week, 60% newcomers, patience centered at 72 h.
Supply two additional tasks per weekday from four seeded regions, independent
of policy. No discretionary departures in the main panel except the specified
shock; inactivity is ten days. The study boundary excludes production traffic.

## Submodels, observation and validation

```sh
npm run --silent build
node scripts/study.mjs run community-resilience --jobs 2
node scripts/community-resilience.mjs --jobs 1 > resilience.json
```

Observe at the end of each 24 h interval; retain all open work at day 28.
The browser and CLI advance the same worker in batches of at most seven
days so the higher arrival rate in Growth fits the per-request deadline.
Predict what will happen on day 15 for seed 101, Expert versus Departure,
before stepping the illustration. The primary panel is seeds 101–108. Fix
these treatment minus control contrasts before observing the results:

1. Mentoring vs Delivery (first-time author pairing vs immediate work).
2. Distribute vs Expert (review coverage vs expertise).
3. Document vs Delivery (paid guides vs coding).
4. Departure vs Expert (remove the highest summed-skill maintainer after day 14).
5. Fast response vs Delivery (prefer unanswered outside work vs ordinary board).
6. Reputation vs Lottery (confirmed review outcomes vs keyed random arbitration).
7. Succession vs Departure (distributed vs expert routing under the same shock rule).
8. AI guide vs Human guide (same initial guide, then assisted reading vs pairing).
9. Growth vs Delivery (24 vs six offered outside PRs/week, same staff).
10. Remediation vs Incident (same witnessed AI regression at hour 168,
    additional credible remediation report at hour 240, not a forced recovery).

Report raw paired differences and 95% percentile intervals from 2,000
whole-seed resamples (analysis seed 731), not independent PRs. Reject missing,
duplicate, unmatched or wrong-cutoff trials. Exclude undefined pairs per
metric and report denominators. Guardrails: day-seven and terminal merges,
defective merges, unfinished work, person-seconds, retention, active people,
coverage, redundancy, documentation, truck factor and trust. Probe knowledge
half-lives of 30 and 180 days against 90; reserve seeds 901–904 with three
tasks/weekday for a separate out-of-sample panel. No optional stopping,
automatic policy installation or multiple-comparison correction.

The [analysis script](../../scripts/community-resilience.mjs) also runs a
91-day extension of Delivery and Mentoring on seeds 101–108 with daily
baseline exit probability 3/10,000 before modifiers. This exploratory panel
lets an established cohort form; it is not a second independent sample.
See [metric definitions and censoring](organization-metrics.md). The worker
uses `-1` for missing observations in unsigned-scale **double** fields;
the grader excludes these, not zeros. Weekly losses refer to the retained
peak, not the causal effect of a particular departure.

Track silo risk by single-owner dependencies and coverage after shocks;
look for concentration of incoming collaboration and reputation, cross-cohort
connections, fragmentation, loss and return of active contributors, and
whether text can replace human teaching. Small networks and short windows
cannot establish power laws, causal effects, stable cliques or long-term
survival. Preferential selection of returning authors is an **input**.
Use the long-run probe with nonzero hazard for burnout, exits and revival.

## Replay and mentoring after a departure: 2026-12-28

Engine `84e69f2c`, Node 26.15.1, one worker. The analysis command above
repeated 120 primary, 32 half-life, 60 shifted-load and 16 longitudinal
trials. At day 28 the largest merge loss was still Departure versus Expert:
−7.625 [−11.25, −4.125], or −6.5 [−16, −0.5] at higher load on 901–904.
The smaller coverage estimate (−4.59 percentage points [−12.04, +1.56])
does not separate lost knowledge from lost labor.

| Day 28, treatment − control (8 pairs) | Merges [95% interval] | Open | Investment hours |
| --- | ---: | ---: | ---: |
| Mentoring − Delivery | −0.375 [−4.375, 5.375] | +2.875 | +6 |
| Distribute − Expert | −0.125 [−3, 2.75] | +2.25 | 0 |
| Document − Delivery | +1.125 [−2.5, 4.75] | −2.75 | +15.375 |
| Departure − Expert | −7.625 [−11.25, −4.125] | +14.25 | 0 |
| Fast response − Delivery | +0.5 [−3.25, 5.878] | +4.25 | 0 |
| Reputation − Lottery | +1.625 [−0.5, 4.003] | −2.125 | 0 |
| Succession − Departure | +0.5 [−2.5, 3.625] | −0.625 | 0 |
| AI guide − Human guide | +3.625 [0.247, 7.5] | −5.25 | −1.5 |
| Growth − Delivery | −0.5 [−6.375, 5.625] | +55.875 | 0 |
| Remediation − Incident | +2.875 [0.5, 5.375] | −6.25 | 0 |

Fast response reduced unanswered abandonments by 3.875 [1.875, 6] despite
more open work on average. Succession's backup coverage changed by −1.85,
−0.66 and −0.04 percentage points at 30, 90 and 180 days; **all three**
intervals now include zero. At day 91, Mentoring raised backup coverage
by 4.59 points [1.87, 7.07] but retention by only 0.60 [−2.88, 4.29].
Both arms retained two maintainers and averaged a truck factor of one.

**New exploratory panel** (`succession`, distinct from the review-routing
arm `primary.contrasts.Succession`): apply the day-15 departure rule to
both Delivery and Mentoring, with board routing, ordinary load and the
original eight seeds. Mentoring runs throughout, not just after the shock.
At day 28 each arm had one maintainer. An extra 5.25 person-hours reached
2.625 learners on average. Mentoring minus Delivery changed merges by
+0.375 [−3.5, 4] and backup coverage by +1.23 points [−2.54, 5.08].
This short panel does not show that mentoring offsets a departure. The
removed maintainer is selected by current skill, not a fixed identity.

## Synthetic results and limits (historical)

Day 28, eight paired seeds. Changes are **treatment minus control**. The
first two columns of numbers count PRs and unfinished issues plus PRs.
Hours count both participants in a mentoring session. The final column
reports a selected contrast and its paired 95% interval; pp means percentage
points. The recipe and analysis above reproduce all measures and intervals.

| Treatment vs control | Merges | Open | Investment hours | Selected outcome [95% interval] |
| --- | ---: | ---: | ---: | --- |
| Mentoring vs Delivery | -2.38 | +2.88 | +6.75 | Merges -2.38 [-7.13, +2.75] |
| Distribute vs Expert | +2.00 | -2.50 | 0 | Backup coverage -0.09 pp [-3.22, +3.25] |
| Document vs Delivery | +0.25 | -2.63 | +15.19 | Documented coverage +15.23 pp [+13.14, +17.74] |
| Departure vs Expert | -7.25 | +13.00 | 0 | Merges -7.25 [-9.00, -5.25] |
| Fast response vs Delivery | +1.25 | -0.38 | 0 | Unanswered abandonments -2.13 [-3.63, -0.75] |
| Reputation vs Lottery | +2.63 | -3.88 | 0 | Network centralization +0.019 [-0.022, +0.058] |
| Succession vs Departure | +2.00 | -3.38 | 0 | Defective merges +1.00 [-0.13, +2.63] |
| AI guide vs Human guide | +1.88 | -2.00 | -1.50 | Retention +0.86 pp [-5.21, +8.35] |
| Growth vs Delivery | -1.75 | +57.63 | 0 | Fragmentation +42.52 pp [+24.85, +62.19] |
| Remediation vs Incident | +2.75 | -4.13 | 0 | Trust +6.98 pp [-0.51, +14.71] |

Removing a maintainer reduced coverage by 6.90 pp and throughput by 7.25
merges. The shock removes capacity **as well as** knowledge. In held-out
towns the merge difference was -6.75 [-11.00, -2.50]. Spreading reviews
was not a reliable hedge: the Succession backup-coverage differences at
30, 90 and 180 days of knowledge half-life were -0.45, -0.78 and -1.73 pp.
Only the 180-day interval excluded zero [-3.49, -0.04]. The held-out difference was -0.93 pp
[-2.79, 0]. A request or assignment does not guarantee learning.

At day 91, Delivery averaged 10.13 active people, 4.63 reactivated and
still active, and 23.57% retention. Both arms retained both maintainers.
Mentoring reached 7.50 distinct learners on average but the difference in
newcomer integration was -6.25 pp [-27.08, +16.67], and in retention
+0.24 pp [-1.76, +2.55]. These runs show neither a self-sustaining pipeline
nor a burnout cascade. Single-owner paths persisted (mean truck factor 1).
Falling coverage can also reflect new components, not just forgetting;
fragmentation does not establish cliques or deliberate exclusion. The
incident test measures an observed report, not proof of remediation. A
single assisted reading cannot establish dependence on AI. No arm
demonstrates community collapse followed by revival.

## Bibliography and evidence boundary

See the [community evidence table](../community-model.md#what-the-literature-says)
for Zhou & Mockus (ICSE 2012, outcomes and retention), Steinmacher et al.
(CHASE 2013, newcomer barriers), Tsay, Dabbish & Herbsleb (ICSE 2014,
[social signals and acceptance](https://doi.org/10.1145/2568225.2568315))
and Avelino et al. (ICPC 2016, [truck factor](https://arxiv.org/abs/1604.06766)).
Our minimum number of available experts on a covered path is **not** their
authorship estimator. Additional evidence:

* Rigby & Bird, [Convergent contemporary software peer review practices](https://doi.org/10.1145/2491411.2491444),
  ESEC/FSE 2013. Review broadens file exposure; a reviewed file does not
  prove mastery.
* Bacchelli & Bird, [Expectations, outcomes, and challenges of modern code review](https://doi.org/10.1109/ICSE.2013.6606617),
  ICSE 2013. Interviews, observations and surveys support knowledge transfer
  beyond defect discovery, not a particular learning rate.
* Qiu et al., [Going Farther Together: The Impact of Social Capital on
  Sustained Participation in Open Source](https://cmustrudel.github.io/papers/icse19social.pdf),
  ICSE 2019. Longitudinal survival analysis and survey motivate bonding
  and bridging measures. Associations do not identify a causal tie bonus.
