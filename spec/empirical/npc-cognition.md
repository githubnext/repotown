# NPC cognition (ODD+D)

Run `node scripts/study.mjs run npc-cognition --jobs 1` or open the
[interactive comparison](https://githubnext.github.io/repotown/studies.html#npc-cognition).
The [slide](https://githubnext.github.io/repotown/cracktro/#com-npc-cognition)
reruns a matched pair; its illustrative town has an independent clock.
See the [recipe](../../public/cracktro/studies/npc-cognition.json),
[worker](../../public/cracktro/studies/npc-cognition.js) and
[shared town](../../public/cracktro/studies/cognition-town.js).

## Purpose and patterns

Does paying for more observations deliver more issues through a departure
without more defective merges? Compare Decisions with Playbooks, Hybrid and
the two category omissions. Recorded must reproduce model choices without
inference. Equal or worse delivery, more escaped defects, or an inconclusive
small panel do not support enabling cognition by default.

## Entities, scales and initialization

Start at 09:00 with four residents, four UI issues, one PR workflow and
review, repair, implementation and delegation playbooks. Only Dev delegates.
Use the community resilience delivery scenario, including outside PRs, with
no warm-up. Run six 24-hour intervals (80 fixed steps per day) on each of
seeds 101–108. Add four matched issues each weekday, remove Ada from active
work before day four, stop at the common cutoff without draining work.
The team, skills, outside arrivals and calendar are matched, not outcomes.

## Processes and scheduling

Repository and board events mark changed targets or a change in staffing,
workload or incident status. A microtask coalesces them, projects current
evidence, and schedules high-priority questions within least-recently-served
actors. Questions about the same record can share a request. A public answer
is reusable across actors. Actor answers stay private. The board never waits:
it can use only a fresh observation at the next eligible selection. The worker
yields **between** steps until local batches settle to remove wall-clock
jitter; the live game does not. No model retroactively interrupts a claim.

## Decisions, interaction and emergence

The [projection](../../src/engine/playbooks/cognition-evidence.js) uses
public issue/PR fields, the actor's own traits, domain skill, playbook goals,
rapport, retained knowledge, commitments and incident assignment. No private
defect counts, future draws, other minds, raw code or hidden quality enter
the classifier. Binary preferences contribute four score points (negative
for postponement or continuing work marked for replacement), capped at eight
in either direction, after eligibility and willingness checks. A TownByte
rule reading cognition inputs supplies its own preference instead. Claims,
focus changes, review findings, CI, permissions and merges still use the
ordinary simulation. Changed choices compare to the unassisted board at that
instant, not to a different arm's history.

## Inputs and submodels

All assumptions are pedagogical. The model is a local linear classifier with
hand-specified heads, not calibrated Copilot output. Charge $0.00002 per
question, $0.10 per rolling wall and simulated hour, $0.10 per run or $0.005
for Hybrid (then rules). Recorded builds the matched source trace offline
and reports replay cost only. Version, target, actor, evidence digest and
request time identify each observation; simulation availability gates use.
Omit verification/mentoring/risk/interrupt heads together or delegation
alone for the marginal contrasts. No tuning or optional stopping.

## Observations and limits

Report paired means and paired bootstrap intervals, not population claims.
Merges measure throughput; completed counts linked issues delivered; tasks
counts completed jobs. Count reviews and defective merges (not all defects),
delegated handoffs and collisions. Component coverage and redundant expertise
are knowledge proxies, not proof of teaching. Count merges after departure,
changed claims and answer reversals on refreshed evidence. Tokens are
conservative serialized byte estimates plus output choices. Divide the
paired gain in delivered issues by additional modeled spend only for a
positive difference in spend. These experiments do not estimate real-world
latency, prices, trust calibration or transfer to other towns.

## Matched rerun: 28 December 2026

**Full inference still bought no additional delivery over Hybrid.** The
[new observations](../experiments/2026-12-28-npc-cognition.json) use
`84e69f2cb2f0c4764ba1825af7bb616c5176c70e`, Node 26.15.1 and the original
eight seeds, not eight more independent towns. Means at day six:

| Policy | Delivered | Defective merges | Merges after departure | Questions | Estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| Playbooks | 7.250 | 1.500 | 2.375 | 0 | 0 |
| Decisions | 7.125 | 1.125 | 2.500 | 4183.750 | 0.083675 |
| Hybrid | 7.125 | 1.125 | 2.500 | 250 | 0.005000 |
| Recorded | 7.125 | 1.125 | 2.500 | 0 | 0 |
| Without review | 7.125 | 1.125 | 2.500 | 2295.250 | 0.045905 |
| Without delegation | 7.500 | 1.500 | 2.500 | 3739.375 | 0.074788 |

Both Decisions and Playbooks delivered 0.375 more than in the original
run. Decisions minus Playbooks was still −0.125 delivered (paired 95%
bootstrap interval −1.125 to +0.75) and −0.375 defective merges (−1.125
to +0.25). Splitting merges around Ada's departure gives −0.25 before
and +0.125 after (−0.5 to +0.75 after). Ada left in every arm, so this
does not isolate the effect of losing her.

Hybrid averaged 3,910.375 fallbacks and cost $0.078675 less. It matched
Decisions on delivery, defective merges and post-departure merges in
**each** town, despite different counts of changed claims on seeds 104
and 107. Recorded matched all measures except questions, tokens and cost.
Removing delegation advice added 0.375 deliveries (−0.75 to +1.875);
seed 103 alone contributed five extra deliveries. These small, synthetic
contrasts do not justify enabling inference by default.

```sh
npm run build
node scripts/study.mjs run npc-cognition --jobs 1
node scripts/experiments.mjs show 2026-12-28-npc-cognition
```

## Historical results: 27 December 2026

Eight matched seeds, six days per arm. Means per town:

| Policy | Delivered | Defective merges | Merges after departure | Questions | Estimated USD |
| --- | ---: | ---: | ---: | ---: | ---: |
| Playbooks | 6.875 | 1.375 | 2.125 | 0 | 0 |
| Decisions | 6.750 | 1.000 | 2.250 | 4291.625 | 0.08583 |
| Hybrid | 6.750 | 1.000 | 2.250 | 250 | 0.00500 |
| Recorded | 6.750 | 1.000 | 2.250 | 0 | 0 |
| Without review | 6.750 | 1.000 | 2.250 | 2354.125 | 0.04708 |
| Without delegation | 7.000 | 1.375 | 2.000 | 3865.250 | 0.07731 |

Decisions minus Playbooks: −0.125 delivered (paired 95% bootstrap interval
−1.125 to +0.75) and −0.375 defective merges (−1.125 to +0.25). The extra
$0.08083 over Hybrid bought **zero added deliveries per dollar** in this
panel. Omitting the review group saved $0.03875 with no observed difference
in delivery or defective merges. Delegation was less clear: adding its
advice changed delivery by −0.25 (−1.5 to +0.75) with fewer defective
merges on average. The full policy changed only 0.75 claims per town.
This is weak evidence for spending more; keep cognition off by default.

Compared with Playbooks, Decisions averaged 33.125 vs 33.25 completed
tasks, 14.875 vs 14.625 delegated handoffs and 2.625 vs 3.125 collisions.
Expertise coverage was 47.1% vs 47.7%; redundant expertise was 31.7% vs
31.6%. Decisions averaged 260 answer reversals on changed evidence vs
127.375 for Hybrid. These are not counts of abandoned or interrupted jobs.

Recorded matched every non-billing measure on all eight seeds. To inspect
the [paired observations](../experiments/2026-12-27-npc-cognition.json),
use `node scripts/experiments.mjs show 2026-12-27-npc-cognition`.
`replay` checks exact equality against the running engine; use the new
record for that check on the refreshed revision.
