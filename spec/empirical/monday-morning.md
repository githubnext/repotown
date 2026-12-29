# The Monday Morning Problem (ODD+D)

## Purpose and patterns

Does continuous production shift work into Monday review, or does unfinished
work grow from week to week? Compare continuous operation with restricted
dispatch on the same synthetic organizations. A smaller Monday queue without
more completions can just mean work moved upstream. Report both; zero or
negative paired differences in Monday requests count against accumulation.

## Entities, state and scales

One [enterprise](enterprise.md), two repositories, three installed apps,
one shared runner and two human reviewers. A step is one UTC hour. Sam also
owns planned work. Lee and River share customer discovery. All work, CI,
approvals, interruptions and rest persist across Friday boundaries.

## Processes and scheduling

Use the [portfolio scheduler](../portfolio.md): intake, management, offers,
shared dispatch, CI and completion. A closed window suspends service, not
intake or ongoing checks. A passing check opens review at the end of its last
slot. Approval consumes an eligible non-author's hour. Count Monday queues
at 09:00 UTC **before** that hour's dispatch. Stop without draining.

## Decisions and emergence

Apps observe their window or the scheduler's eligible-reviewer signal, not
future approvals. The signal reserves no capacity. Humans take eligible offers
under the existing allocation and switching rules. No automatic fixes or
substitute approvals. A separate preliminary build screen can reject a
change, but cannot approve it. The matched human-only treatment routes the
same maintenance items to Lee instead of apps, competing with customer work.

## Initialization

Start empty Friday 2026-12-18 16:00 UTC. Run 12 weeks with two weeks of
warm-up. Retain unfinished work; measure flows after warm-up and stocks at
the observation instant. Shortened runs up to two weeks illustrate raw
cumulative activity. The [interactive weekend](../../public/portfolio.html?weekend)
uses seed 42 with a Sunday incident and rest; compare it at step 65, not
with the full panel mean.

## Inputs and provenance

All rates are pedagogical, not fitted. Repeat the weekend intake pattern
each week with a new deterministic seed: nine batches of three two-hour
changes eight hours apart, nine customer requests two hours later, one
planned item. Each change costs one app credit, draws its repository and a
15% test-failure flag independently of dispatch. A second seeded 5% build
fault is invisible to test-only CI; a configured build step exposes it.
Give all arms the same 12-week credit ceiling. Only incident arms add the
Sunday 23:00 emergency, alternating primary weekly. Compare recovery against
the same incidents without rest, not against a different incident tape.
Four days means Mon–Thu 09–17, not compressed hours. Distributed review
shifts Bea to UTC+4 or UTC+8; neither provides 24-hour coverage. Holiday
stress closes both reviewers for one measured week. No host clock or locale.

## Submodels and observations

[Recipe](../../public/cracktro/studies/monday-morning.json) ·
[worker](../../public/cracktro/studies/monday-morning.js) ·
[model](../../public/cracktro/studies/monday-morning-model.js).
Run `node scripts/study.mjs run monday-morning --jobs 2`. Use all ordered
seed pairs, one organization per seed, no optional stopping. Compare arm
minus continuous, resampling whole paired seeds (1,000 draws, exploratory
95% intervals). `node scripts/monday-morning.mjs --record YYYY-MM-DD-slug`
archives a fresh panel from committed source. `node scripts/experiments.mjs
show YYYY-MM-DD-slug` also lists nondominated policies: maximize completions
and minimize escapes, open stock, Monday demand, credits and human hours,
excluding holiday and incident shocks. This is a finite search on the same
seeds, not an independently validated optimum. Report weekly Monday review stocks and final minus initial
measured open stock, excluding failed checks and future intake. Ten weeks
of observations cannot prove stationarity. Report failures separately.

Review latency is elapsed time from CI success through approval, and the
same interval intersected with the **approving actor's** calendar (not net
of contention or recovery). Only approved changes contribute; report count
and both totals. Unit value is one completed maintenance item; escaped
faults are completed items with the synthetic build fault, **not** observed
production defects. Human hours include switching. Overtime and rest are
capacity costs, not measures of health. Incidents are operational tickets,
not a production outage model. The preliminary check is a proxy for a
machine screen, not a simulation of semantic code review.

## Recorded comparison

The [paired panel](../experiments/2026-12-27-monday-morning.json) contains
eight seeds per arm. Inspect the archive with `node scripts/experiments.mjs show
2026-12-27-monday-morning`. Counts below are organization means over ten
measured weeks; Monday is a weekly mean. Hours per approval pool all
observed approvals, including planned work.

| Policy | Monday | Open stock change | Completed maintenance | Elapsed / working hours per approval |
| --- | ---: | ---: | ---: | ---: |
| Continuous | 12.91 | 0 | 230.38 | 31.58 / 6.62 |
| Business hours | 2.09 | 0 | 230.75 | 12.74 / 2.23 |
| Friday cutoff | 1.28 | −0.13 | 230.50 | 8.61 / 2.20 |
| Human only | 1.90 | +190.75 | 66.63 | 22.69 / 1.60 |
| Follow the sun | 7.56 | 0 | 230.38 | 25.68 / 5.73 |
| Holiday | 15.64 | 0 | 230.38 | 55.39 / 9.40 |

Continuous automation produced a recurring queue, not persistent growth
under this load. Business hours reduced Monday demand by 10.83 requests
(paired 95% bootstrap interval for the reduction: 10.63–11.01), but left
three open items at cutoff versus zero. Both spent 270 credits. The small
human-only review queue hides increasing upstream work. The holiday spike
cleared by cutoff. With Sunday incidents, compensatory rest took 28.38
staff-hours on average and elapsed time per approval rose from 31.83 to
34.94 hours. No inference about worker wellbeing follows from these counts.

## Current-engine replay and exploratory operator constraint

```sh
npm run build
node scripts/study.mjs run monday-morning --jobs 1 > monday-replay.jsonl
node scripts/incident-sensitivity.mjs monday-morning monday-replay.jsonl
```

The 112 trials at `84e69f2c` (Node 26.15.1) reproduced every archived
Monday stock, stock change and completion count. Continuous still averaged
12.91 requests versus 2.09 with business hours. **Timing did not replay
exactly.** Weekend-only elapsed time changed, and the two incident arms
also differed in labor and review timing. Pooled elapsed hours per approval
were 31.39 without rest and 34.84 with rest, which took 28.50 staff-hours
per organization. Use the table above as historical evidence, not a
bit-for-bit expectation for the current scheduler.

**Exploratory, 16 additional trials.** Require Sam or Bea to operate
each Sunday repair deployment on their shared calendars. Only incidents
have a deployment step. Compared with the same seeds without that
requirement, human hours including switching rose in every pair: 857.50
to 877.13 without rest and 856.13 to 880.00 with rest. Both schedules
still averaged 13.91 Monday reviews waiting, 230.38 completions and zero
open-stock growth. The queue alone misses the added work; these trials
do not model operator time on every maintenance change.

## Research basis and calibration limits

- Devanbu et al., [Timezone and Time-of-Day Variance in GitHub Teams](https://doi.org/10.1145/3121257.3121261)
  (SWAN 2017): team size as well as geographic dispersion matters. Compare
  aggregate weekly/hourly histograms at fixed population size, separating
  bots, unknown offsets, irregular activity and censored windows. Commit
  timestamps are not hours worked. Never infer an individual's employment,
  contract or health. No public timestamp sample was fitted here.
- Carmel, Espinosa and Dubinsky, [“Follow the Sun” Workflow in Global
  Software Development](https://doi.org/10.2753/MIS0742-1222270102)
  (JMIS 27, 2010): handoff quality limits coverage gains. This arm shifts
  reviewers, not implementation ownership. See also Parnin and Rugaber
  (2011) in the [interruption review](../developer-flow.md); a one-slot
  switch cost is a scenario assumption, not a universal resumption time.
- [Need for Sleep](https://ieeexplore.ieee.org/abstract/document/8357494)
  (IEEE TSE, 2020) concerns novice developers after a night without sleep.
  Do not transfer that effect size to professionals responding to pages.
  [Being On-Call](https://sre.google/sre-book/being-on-call/) motivates
  separate response and recovery accounting, not a mandatory rest ratio.
- Green, Kolesar and Whitt, [Coping with Time-Varying Demand](https://academiccommons.columbia.edu/doi/10.7916/D8RR29QB):
  a stationary average can hide a periodic bottleneck. Lewis and Shedler,
  [Simulation of Nonhomogeneous Poisson Processes by Thinning](https://ideas.repec.org/r/wly/navlog/v26y1979i3p403-413.html)
  (1979), describe stochastic intensity sampling. This study instead uses
  fixed batch times for matched comparisons; it does not fit a Poisson rate.
- Parasuraman and Riley, [Humans and Automation: Use, Misuse, Disuse,
  Abuse](https://doi.org/10.1518/001872097778543886) (Human Factors, 1997):
  machine screening and human acceptance are separate. The simulation
  cannot estimate trust, vigilance or semantic review quality.
