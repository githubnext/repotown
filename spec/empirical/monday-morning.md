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
