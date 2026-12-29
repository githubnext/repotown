# The Endless Pull Request — ODD+D

[Try it](https://githubnext.github.io/repotown/cracktro/#com-endless-pull-request) ·
[Study](https://githubnext.github.io/repotown/studies.html#endless-pull-request) ·
[Recipe](../../public/cracktro/studies/endless-pull-request.json) ·
[Worker](../../public/cracktro/studies/endless-pull-request.js) ·
[Scenario](../../public/cracktro/studies/endless-town.js) ·
[Analysis](../../scripts/endless-pull-request.mjs)

## Overview

**Purpose and patterns.** Should a maintainer pay to investigate a disputed
consumer dependency before committing to a string-ID migration? Predict
which design each participant will back and what would change their mind.
Separate finding a fact from choosing among competing objectives. Against
the hypothesis: a test improves neither understanding nor subsequent cost,
or any apparent gain vanishes at equal delivery and quality. A unanimous
decision, fewer messages or a zero bill alone is not evidence of success.

**Entities, state and scales.** Start with [The Cost of Change](cost-of-change.md):
one repository, eight components, three workers, one runner, one initial
issue, then two external changes per 30-day month through month 24. The
title names a design-review scenario; the argument precedes coding on
`identity`. No pull is actually opened until work is pushed. The discussion
has two claims, three proposals, directed argument links, evidence provenance,
private beliefs, commitments and an accountable decision record. Discussion
clocks and effort are seconds; delivery and merged work are minutes.

**Processes and scheduling.** Step 0 conducts the review, in order:
publish three alternatives; clarify the requirement; hear a client objection;
optionally gather new evidence; hear a recommendation; form simultaneous
ballots; deliver before tally. Individual consideration skips the social
rounds. RFC and deadline arms wait to the review deadline. Otherwise stop
after the first tally, even without a choice. At the deadline stop sending
and count only delivered votes and evidence; charge already scheduled work.
The worker advances
the actual town from 09:00, withholding the migration program's playbooks
until the first 18-minute native frame boundary at or after elapsed review
and documentation. If unresolved, `identity` remains unplaced with no design
assigned. Other requests arrive and can be implemented by the same playbooks.
The deployment clock runs regardless. No clearing of
unfinished jobs or forced repair. Assess the accepted design only if it
landed, after 24 monthly cutoffs. The slide's separate live town illustrates
the selected design; the worker and Explore replay own the measured clock.

## Design concepts and decisions

**Decision makers, information and emergence.** Ada, the maintainer, values
short-term delivery. Bea, CLI maintainer and designated approval owner,
flags a private dependency. Cam, the API developer, proposes compatibility;
an architect favors encapsulation. The product manager wants rapid delivery;
the database engineer worries about risk. An AI author, unaware of a private
client, proposes a direct change. A new contributor suggests testing it.
Requirement: accept string IDs. Disputed dependency claim: no caller imports
the private representation. Priors and noisy reception differ. The contributor's test
checks the starting graph for a private serializer edge; it does not simulate
future demand or guarantee compatibility elsewhere. A test answers the
factual objection but cannot settle preferences. AI advisers share one noisy
signal and lineage, not independent observations. Only the scorer and
observation generator see reference truth. The actor's
[recommendation](../../src/engine/playbooks/deliberation-beliefs.js) uses
read proposals and beliefs, not future engine outcomes. For equal benefits,
cost, maintenance and risk estimates are respectively 20/40/45 (direct),
58/47/10 (adapter) and 108/8/6 (encapsulate). These subjective estimates
are not the realized costs. Maintenance/risk weights: Ada .3/.7, Bea .7/1.3,
Cam .8/.8, product .1/.4, architect 2.1/1.3, database .7/1.6, newcomer
.65/.9. These are assumptions, not fitted traits.

**Collective decision.** Compare all 14 [rules](../../src/engine/playbooks/deliberation-governance.js)
in the recipe. Ada holds individual/maintainer/commit authority, the architect
expert authority, the product manager leadership authority. Seven humans vote;
the weighted arm gives Bea four votes, architect three and database two.
Majority, unanimity, rough consensus, consent, owner approval, deadline,
RFC and experiment apply their own quorum, objection and evidence rules.
Six more maintainer variants:

- **AI review** adds two advisers sharing a noisy signal and provenance;
  **Independent AI review** uses separate seed keys and roots, with the
  same count and reliability. Compare those two directly (`independence`).
- **AI summary** routes discussion turns through a digest for Ada. She
  sees proposals directly but receives the cited evidence only at digest
  delivery, with original provenance. The digest omits the objection
  without erasing it from the other participants' histories.
- **Independent estimates** forms seven recommendations from the alternatives
  and private priors before broadcasting the AI's assertion and debating.
- **Human only** has Ada propose the change and write the code rather
  than delegate. Compare this bundle against mixed Maintainer.
- **AI alternative** replaces the architect's counterproposal with an
  AI-generated encapsulation estimate (40–129), competing with its direct fix.
The worker exposes `minorityLost`, `humanVerification`, `aiMessages`,
`participants`, `networkDensity`, `outstanding` and `calibration` alongside
the full, synthetic-only `discussion` trace. A synthetic reviewer is not a
GitHub identity and a commitment is not a GitHub approval.
`intervention: "experiment"` adds evidence under the current protocol.
`direct`, `adapter` and `encapsulate` instead give the player an explicit
individual ballot, optionally with `probe: true`. No ballot bypasses Git,
checks, review or deployment. Compare the designs on a fresh matched replay,
not by editing an already-merged change.

## Details

**Initialization.** No warm-up. The catalog uses fixed seeds 101–104, modular
leaky interfaces, churn demand and an agent author at 3× generation speed.
All policy arms begin with the same topology, roles, workload, skills and
budget within a block. The sole starting liability is the serializer's
60-minute mixed responsibility. See the [native schedule](../../public/cracktro/studies/change-town.js)
for the demand generator, internal maintenance, CI and production routing.

**Inputs.** Entirely synthetic. Defaults: cost scale 1, one-day review
period, expertise .95 for Bea, trust .5, no conformity, no AI reviewers.
The separately declared factor panel varies one input per block. Rerun
Maintainer and Experiment on each identical block. For each seed, difference
that block's Experiment − Maintainer effect against the default block's;
resample those whole contrasts to measure effect modification. This does
not estimate higher-order interactions. Policy labels never enter demand
or prior draws. Demand may vary across, but not within, demand regimes.
The larger team adds five human voters; ambiguity moves priors and the
requirement answer toward .5. Weak evidence lowers both test accuracy and
reported reliability from .96 to .55. Short planning horizon quarters
future maintenance weights. Independently vary the evaluator's future
window: `horizons` pairs cumulative engineering cost, delivery, maintenance
and failures after 1, 6, 12 and 24 months of the same complete trials.

**Submodels and measurements.** [Communication](../../src/engine/playbooks/deliberation.js)
charges gathering, writing, reading, comprehension, interruption, meetings
and documentation. Capture pairwise belief similarity, squared error and
requirement interpretation **at decision**, before later memory decay.
Similarity is not correctness. Count independent roots separately from
messages. The decision record's actual outcome covers the entire program.
`totalCost` adds discussion effort/60 to merged engineering minutes; report
maintenance, verification, review and subsequent costs as overlapping
breakdowns, not further additions. Neither queueing nor unmerged engineering
effort is in that total. Cap unresolved decision and unmerged identity lead
at observation time. Check open work, escapes and failed traffic separately.
Compare against the [literature review](deliberation-literature.md) for
plausible mechanisms and the [observable holdout](deliberation-validation.md)
for the limits of inference from public GitHub activity. Neither supplies
numerical calibration for these fictional participants.

## Fixed analysis plan

```sh
npm run build
node scripts/study.mjs run endless-pull-request --jobs 2
node scripts/endless-pull-request.mjs --quick --jobs 2
node scripts/endless-pull-request.mjs --quick --factor 'Fast generation' --jobs 1
node scripts/endless-pull-request.mjs --factors --jobs 2
node --test test/endless-pull-request.test.mjs
```

Use the same 24 months even for quick checks. No early stopping or selection
on results. Reject missing/duplicate rows, wrong cutoffs or configurations,
nonfinite measures and unmatched request tapes. Restore recipe order.
Quick limits the baseline to Maintainer and Experiment. `--factor` selects
one named block, `--factors` runs them all; these reports are separate from
the base archive. Set `--seeds N` (1–64) for fixed consecutive seeds starting
at 101. On a busy machine reduce `--jobs` to 1; do not drop timed-out rows.
An [optional optimization](../../public/cracktro/studies/optimize-deliberation.json)
uses separate population, scenario and seed panels; its selection scores
are not observations in the fixed comparison.

For each alternative minus Maintainer, report means, paired differences,
2,000 whole-seed bootstrap percentile intervals (95%, seed `endless-v1`),
and two-sided paired sign-flip tests (exchangeability assumption). Apply
Holm correction across policy comparisons of total cost within each block.
No tests or intervals from a single seed. Four pairs are a demonstration,
not adequate power to establish superiority. Keep blocked cases visible;
restrict the Pareto comparison to fully delivered programs. No scalar
winner and no inference from a single interactive example. On the frontier
no other eligible policy is weakly lower in mean total cost, discussion
effort, maintenance, escapes, failed traffic, decision time, identity lead
and belief error, and strictly lower on at least one. Tied points stay.

`tradeoffs` uses completed arms only. `costRegret` is the average extra
total minutes over the cheapest observed policy on the same seed delivering
at least as much with no more escapes or failed requests. It is conditional
on this comparison set, not the cost of a globally optimal design. Served
requests are a value proxy, not willingness to pay. Avoided engineering and
maintenance minutes are relative to the reference; maintenance is already
included in engineering. `netMinutesSaved` also subtracts discussion cost.
These contrasts bundle institutional and information changes; they do not
estimate the causal effect of one additional message.

## Matched rerun and sensitivity results: 28 December 2026

**The base panel reproduced exactly; the apparent cost saving did not
generalize across scenarios.** On `84e69f2cb2f0c4764ba1825af7bb616c5176c70e`
(Node 26.15.1), all 80 terminal observations and the four demand tapes
matched the [20-arm archive](../experiments/2026-12-27-endless-governance.json).
Its two quick arms also matched the eight archived quick observations.
Experiment minus Maintainer again averaged −778.30 minutes (median +42,
95% interval −2,418.91 to +42); 18 policies completed all work.

```sh
npm run build
node scripts/endless-pull-request.mjs --jobs 1 --factors
```

The same run exercised **all 14** one-factor blocks, including 13 not
reported previously. Each uses four matched pairs (112 additional runs,
not 112 independent towns). The last column subtracts the base paired
effect within each seed. Negative cost differences favor Experiment
only if comparable work was delivered.

| Factor | Mean total minutes, Experiment minus Maintainer [95% interval] | Change from base |
| --- | ---: | ---: |
| Coupled | −773.2 [−2,403.6, 42] | +5.1 |
| Stable | −6.7 [−104.2, 42] | +771.6 |
| Expensive communication | −694.3 [−2,334.9, 126] | +84.0 |
| Low expertise | −1,873.1 [−3,307.3, −439.0] | −1,094.8 |
| High trust | −778.3 [−2,418.9, 42] | 0 |
| Conformity | −778.3 [−2,418.9, 42] | 0 |
| Fast generation | −599.0 [−1,881.0, 42] | +179.3 |
| Larger team | −770.8 [−2,411.4, 49.5] | +7.5 |
| Ambiguous requirement | +42 [42, 42] | +820.3 |
| Weak evidence | −778.3 [−2,418.9, 42] | 0 |
| Short planning horizon | +42 [42, 42] | +820.3 |
| Short deadline | +205.8 [−846.9, 1,876.1] | +984.1 |
| AI advice | +45 [45, 45] | +823.3 |
| Feature demand | +79.9 [42, 155.6] | +858.2 |

Maintainer delivered all 47 requests throughout. Experiment left the
decision unresolved once under Stable and on all four seeds under Short
deadline. In Low expertise both delivered everything, but Experiment
averaged 1.50 escapes vs 1.25. Even there the exact two-sided cost
p was .125, the smallest possible with four pairs. Intervals are
pointwise, not corrected across factors; a constant difference on four
seeds does not imply certainty. Feature demand changes the request mix,
so its comparison with base is not on identical work.

## Historical observations: 27 December 2026

The [dated record](../experiments/2026-12-27-endless-pull-request.json)
covers **only the quick comparison**: eight worker runs, two policies × four
seeds, 24 months each. It was produced with Node 26.13.1 on the working tree;
`commit` identifies the base, not a revision containing the study. Use
`node scripts/experiments.mjs show 2026-12-27-endless-pull-request`
or replace `show` with `replay`.

| Four-seed means | Maintainer | Experiment |
|---|---:|---:|
| Decision elapsed minutes | 57.5 | 94 |
| Discussion person-minutes | 208 | 250 |
| Mean squared belief error | .1081 | .0596 |
| Initial merged engineering minutes | 201 | 166.25 |
| Total minutes including discussion | 13,382.15 | 12,603.85 |
| Delivered / open | 47 / 0 | 47 / 0 |
| Escaped faults | 1.5 | 1.5 |
| Failed requests of 1,105,920 | 22,075 | 22,046.5 |

The test cost 42 extra person-minutes. On seeds 101–103 both chose the
adapter. On 104 only Experiment chose the adapter; Maintainer changed the
public schema directly. Mean paired total minutes were −778.3 [−2,418.9,
42.0], median +42, p = 1. Both policies remained on the two-arm frontier.
Belief error fell on every seed (mean −.0485 [−.0598, −.0414]), but even
four same-sign pairs have two-sided exact p = .125. Do not read a small
bootstrap interval as confirmation. For a stall, replay Unanimity on 101:
the disputed issue stayed open while 46 other requests landed.

The fast-generation sensitivity command above produced four complete pairs
at 12× speed. Both arms delivered 47 requests and averaged 1.75 escapes.
Experiment minus Maintainer in total minutes was −599.0 [−1,881.0, 42.0],
an interaction with generation speed of +179.3 [0, 537.9]. This is **not**
evidence of a reliable saving: the median difference remained +42 minutes,
the paired sign-flip p was 1, and all of the observed interaction was
concentrated in one seed. The faster profile accelerates AI writing and
implementation, not human reading, independent testing or review.

**Does agreement dominate?** In this panel it depends on the denominator.
For Maintainer at 3×, the ratio of mean discussion to discussion plus
initial engineering minutes was 208 / (208 + 201) = **50.9%**. At 12× it
was 207.63 / (207.63 + 173) = **54.6%**. Over the entire program the same
discussion was only **1.55%** and **1.88%** of total cost respectively
(Experiment: **1.98%** and **2.40%**). A single debate precedes 47 requests;
the study does not assume an identical debate for each subsequent change.
These are ratios of means, not wall-clock shares or estimates for GitHub.

### Comparing all 20 arms

The [full panel](../experiments/2026-12-27-endless-governance.json) covers
80 worker runs on the same four seeds. Inspect it with
`node scripts/experiments.mjs show 2026-12-27-endless-governance`. The
quick columns match exactly; these are **not** eight independent seeds.
Eighteen arms delivered all requests on all seeds. Unanimity left the
migration open four times, rough consensus once. The nine nondominated
arms were Expert, RFC, Experiment, Individual, Leadership, AI review,
Human only, Independent AI review and AI alternative.

Expert always chose encapsulation. At the same 208 discussion minutes
and .981 mean belief similarity as Maintainer, it averaged 7,384 total
minutes and .25 escapes, versus 13,382 and 1.5. It also recorded six
dissenting voters on average, versus 2.75. This is a counterexample to
using agreement as a quality score, not a recommendation to centralize
authority (paired cost p = .125; Holm-adjusted p = 1).

At equal 291 person-minutes, shared and independent AI reviews supplied
two and three distinct evidence roots respectively, including documentation.
Mean squared belief error was .072 versus .094; more independent signals
did not guarantee better inference in four draws. With the digest, Ada
missed the CLI objection and chose direct on every seed. The digest changes
both exposure and timing, so it cannot isolate the value of that one
objection. The original report covered only the fast-generation sensitivity.
