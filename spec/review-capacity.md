# Review capacity in a synthetic town

Exploratory, not calibrated to GitHub populations. Freeze all arms before
opening `extensions-v1-capacity-0` through `-31`. Use the standard five-day
working week, one observation per town and arm, 1,000 paired town bootstrap
draws, descriptive two-sided 95% intervals and pooled ratios. No PR-level
resampling, holdout claims or multiplicity-adjusted inference.

## Design and decision rules

Cross 1/2/4/8 parallel external agent slots per daily dispatch (0.5/1/2/4x),
1/2/4 equally skilled reviewers (low/baseline/high), 1/2/4 runners, three
dispatch rules and two routes. Six agent PRs open Monday at 09:00. Each
morning 6–10 more tasks arrive as a batch during the first 108 minutes.
At 11:24 take oldest tasks up to the slot count. Unbounded has no further
gate; fixed caps open plus dispatched work at eight; adaptive admits at
most `max(0, 2 * reviewers - waiting requests)` new tasks. No refill before
tomorrow. Count delay on undispatched work through Saturday 09:00.

This is an external submission workload, not NPC delegation. Each task
has 1–3 distinct regions worth one point each and takes 18 minutes per
region, in parallel. Submit via the normal world input with no supplied
checks. Stateless tickets key arrival time/count by day and complexity,
agent health and diff size by immutable task ID. RepoTown keys review
service by reviewer, seat, episode, head and rule, CI detection by
defect/reach/assertion and flakes by check identity and attempt. Changing
dispatch cannot consume the next task's draw. Different integration groups,
reviewers, revisions and debt can legitimately change outcomes.

One sponsor handles repairs. The mixed route posts a preliminary bot
comment after two minutes, before timed CI (30 minutes plus overhead);
both routes require a human vote. No bot vote, automatic rerun, extra
submission stimulus or assumed human time saving. A separate timed merge
group must pass; pushes also consume slots. Base flake probability 2%.

- **H1:** compare adjacent doublings at baseline review, two runners,
  unbounded human. Require initial value gain, then a plateau (upper
  bound below one additional point/week), increasing backlog growth and
  capped p90, with a steeper increase than the preceding doubling.
- **H2:** adaptive minus unbounded at 4x in that same town. Require lower
  capped p90 and backlog growth, nonnegative value difference and no
  increase in escapes per managed merge. Inspect fixed WIP alongside it.
- **H3:** mixed minus human at that 4x reference. Compare active human
  service and service plus bot reading, delivery and comments. This tests
  comment overhead, not an unmodeled expansion of demand.
- **H4:** four minus one runner there. Require evidence of review pressure
  and an upper value bound below one point/week, not just a nonsignificant
  difference.

Require favorable paired intervals and reject apparent wins explained by
less exposure, displacement to dispatch, CI, repair or integration, lower
starting completion or substantive coverage, higher silent share, escaped
risk or debt. A one-point margin is the smallest task, not an empirical
equivalence threshold.

## Accounting

`arrivals` includes starting PRs; `submissions` counts new PRs, `offered`
counts upstream tasks. Accepted delivered value credits only merged PRs
with zero modeled escapes; report all merges separately. This is acceptance
at integration, not production deployment. Starting p90 uses nearest rank
and assigns all nonmerges the 120-hour horizon; served-only p90 is secondary.
Starting `unserved` means not merged; `unservedPulls` means no human verdict
across all PRs. Keep closed-unmerged, still open and undispatched separate.

Review queue entry is green CI on each head, exit is claim or withdrawal
for repair. Include unfinished waits. Growth is the net waiting-stock
change per day from first dispatch to cutoff. Offered load is expected
service seconds demanded by all green requests divided by scheduled
reviewer seconds (40 hours each). Demand uses the rule's 15/120/240 minutes
with weights 20/60/20%, kernel diff-size factor and 15 minutes verification.
Utilization instead uses actual active review seconds including partial
jobs; setup, travel, off-hours and recovery are not active review.
Interarrival and completed-service coefficients of variation are descriptive.
Concentration is the sum of squared human verdict shares.

Queue observations keep several different states separate:

- `reviewRequired` and `humanSeats` count outstanding managed approvals,
  including heads blocked by checks or repair and heads with a review claim.
- `readyForRereview` is the repair playbook's re-review predicate; it is not
  general review readiness or a dispatchability signal.
- Per-reviewer `reviewers[id]` values come from `evaluateReview`: they expose
  reviewer-specific, pre-arbitration eligibility and its first blocker.
- `assignedReviewWork` counts review jobs; `activeReviewWork` counts jobs in
  cognitive review phases. Assignment and active work are not queue-wait clocks.

### Live dispatch cut

For an in-process operator, `world.playbooks.observeReviewDispatch(true)` opts
in. This is not a queue stock, a historical metric, or a counterfactual. A cut
is captured once in the real `decide` call, not the advisor baseline, status or
preview, and finalized after every choice in that round has been applied,
whether or not anyone was assigned.

Collection is pull-based. No callback runs during arbitration and no world
event is emitted, so NPC scripts, event listeners, traces and room replicas
never receive a cut, and observing does not change the simulation.

- `takeReviewDispatches()` returns `{ capacity, dropped, cuts }` and clears it;
  `cuts` are oldest first. It returns null while opted out.
- Retention is bounded to `capacity` rounds (default 256; set with
  `observeReviewDispatch(true, { capacity })`, 1 to 1024). When full, the oldest
  cut is discarded and `dropped` counts it, since opting in or the last take. A
  nonzero `dropped` means the cuts are incomplete.
- `reviewDispatch()` reads the latest cut without consuming it, or null. An
  assigning round can schedule another one simulated second later, within the
  same `world.step()`, so use `takeReviewDispatches()` to see assignments.
- Calling `observeReviewDispatch` again, with `true` or `false`, discards
  unread cuts and resets `dropped`.

The output contains the board time `at`, participating resident IDs, those
passing the actual availability callback and steering check (`available`),
and target rows with head and episode. IDs in each row are deduplicated:

- **Review-ready**, in the ordinary pull-level sense, means an open managed
  PR has outstanding human approvals, checks permit merge, and no known repair
  blocker. This is not a new reported gauge and does not imply a matching
  playbook, a free seat or an available, qualified reviewer. In particular,
  `readyForRereview` above additionally requires a revision.
- **Reviewer eligibility** from `world.playbooks.reviewEligibility(id, person)`
  is the reviewer-specific claim predicate before arbitration, not a promise
  of an offer. `world.playbooks.inspect(id).reviewEligibility` previews one
  resident at a time for open or draft pulls needing human approvals. It
  includes candidate rules, even if a resident's TownByte decision declines.
  The managed pull's wait explanation checks qualified, independent staffing
  against outstanding approvals, then reuses these previews. Multiple
  `offerAvailable` rows do not imply simultaneous capacity for one seat.
- The cut's `eligible` lists residents whose actual rules produced a priced,
  willing, focus-permitted, actionable review offer after same-seat deduplication.
  For sequential board policy each resident sees earlier reservations. It is
  not an exhaustive cross-product of reviewers and PRs.
- `selected` lists residents whose review offer was selected as their current
  bid in any arbitration round, including losing bids and retry bids.
  `competing` is the subset selected in a group with more than one bid for
  that seat, including competition against non-review work. Sequential board
  selections have no simultaneous competing group. These are not assignments.
- `assigned` records actual review job insertion after all board arbitration
  and organization gates, even if the job subsequently transitions or ends
  immediately. It is the observed dispatch, not completed review or service.
- `rejected` lists distinct reviewer/reason pairs actually encountered for a
  targeted review rule or bid. A rejection can be an outranked duplicate or
  lost seat, not necessarily a blocked PR; the same reviewer may also have an
  eligible offer. Early busy/availability exits, unmatched queries and gated
  rules do not enumerate target-level rejections, so absence is not evidence
  that a PR was unblocked.
- `noParticipantsAvailable` means no participating resident passed that
  availability and steering check. It includes an empty participant set; it
  does **not** establish that no qualified reviewer exists or that everyone
  passing the check can take review work (busy, WIP and other gates still apply).
  No decision cut is produced for globally off-duty, pending-check, overflow
  or clean steps. An old cut is not a current availability reading.

The cut is deliberately opt-in, local, and volatile. It is not saved,
replicated, published in pipeline samples, or restored from a save. Current
saved explanation rows are capped, coalesced and record selected claims or
limited rejections, not all arbitration rounds, availability and losing bids.
Consequently neither historical dispatch counts nor time-weighted queue
occupancy can be recovered honestly from them. Durable study/replay metrics
need a versioned save and wire schema, explicit retention and eviction,
decision-round identities and resume semantics; adding fields to the existing
validated pipeline stock would also change historical samples. Do not present
this bounded collector as such a metric.

#### Persistence gap and proposed contract

The current architecture does not provide a durable dispatch measure, even
when a world is saved while a review is active:

- `saveOf` saves the board, but `playbooks.save()` omits this collector.
  Restoring preserves the review job, not the cut which assigned it. An old
  save lacking the collector is indistinguishable from a save made with
  collection disabled or with unread cuts already taken. It is not evidence
  of zero dispatches. `observingSince` is the board's start, not a dispatch
  observation boundary.
- `autosave` writes only after a world, board or ecosystem version change.
  Collector opt-in, taking and eviction do not themselves advance those
  versions. Merely adding the buffer to the save would not ensure that its
  resets or last cuts are written.
- Studies checkpoint completed trial results, not the in-process board buffer.
  For example, the developer study publishes declared numeric observations;
  trajectory mode stores sampled states, not every internal decision round.
  A sample at a step boundary cannot place cuts within that step or recover
  missing rounds. Saved pipeline explanation rows likewise are not the cuts.
  Neither old artifacts nor a restored active job establish historical offers,
  competing bids, availability or the observation interval.

An independently mergeable future change must first establish the following
contract; this section is a proposal, not a description of a shipped format:

1. Use a separately versioned, explicitly opt-in diagnostic, outside world
   events, NPC inputs, room replication and existing pipeline samples. Persist
   a bounded buffer with both count and serialized-byte limits, validating
   untrusted saved data, version, identities, ordering and bounds on restore.
   Define behavior for a single oversized cut without silently truncating it.
2. Record an observation generation and an exact start boundary, a monotonically
   increasing round sequence independent of board time, and an explicit
   through-boundary tied atomically to the saved world or study cutoff.
   Specify the ordering of cuts and cutoff at equal simulation time. A cutoff
   is complete only through that boundary, never through an extrapolated step.
   Carry generation/sequence and provenance across a resumed save; forks must
   be identifiable and must not be concatenated as one continuous run.
3. Distinguish never enabled, enabled but empty, explicitly reset, disabled,
   missing historical data and invalid/unsupported data. A historical save
   without the extension starts a new observation only after explicit opt-in;
   never synthesize an earlier start or zero count. Re-enabling creates a new
   generation. Define `take` as either a durable acknowledgement or a read:
   it must not make data disappear across a crash without recording the gap.
4. Persist eviction/drop counts and the affected sequence range across saves,
   and distinguish intentional reset/acknowledgement from capacity loss.
   Consumers must mark any interval crossing a gap incomplete, not interpret
   missing rounds as no offers or use cuts as time-weighted queue occupancy.
   A cut count can only describe the retained, explicitly covered interval.
5. Ensure collector-only changes trigger the appropriate durable write, and
   make the board state, collector boundary and acknowledgement atomic. Define
   failed-write, crash, resume, duplicate retry and partial artifact behavior;
   checksums alone do not prove that observation was enabled or complete.
   Study artifacts require an explicit versioned field and cutoff/lineage
   metadata rather than a silent change to historical samples.
6. Test opt-out and opt-in paired seeded trajectories and NPC/event isolation,
   active-review save/resume, old saves, same-time boundaries, reset and take,
   both storage limits, gaps, fork/retry and interrupted writes. Verify that
   replay never assigns a past dispatch to a later observation window.

The focused characterization in `test/review-dispatch-isolation.test.mjs`
checks the present volatile behavior, including a productive review restored
from a save and the absence of its assigning cut after a new opt-in. The
contract deliberately does not assert that world saves or study artifacts
already implement the proposed boundaries.

Approval-only/silent is a proxy: approval with at most 30 active minutes
(shortest small review plus verification), not evidence of actual comment
content. Other approvals and all change requests are substantive. Coverage
counts distinct PRs with such a verdict over **all** PRs, silent share
uses all approvals. Bot seconds are configured post latency per completed
post, not human reading. Costs are resource-seconds, not dollars: external
production plus bot, busy CI and human review plus accepted bot reading.
Rework and debt are separate minutes. Runner wait includes queued ages;
merge queue residence includes checks until landing, removal or cutoff,
so do not add these clocks together.

## Exploratory results, 19 December 2026

216 arms ×
32 matched towns = 6,912 runs. **The baseline town begins accumulating
review work between 1x and 2x; additional value flattens between 2x and
4x. Neither throttle preserves delivery.** This is a transition band,
not a universal threshold or a recommendation to change defaults.

Unbounded, human only, two CI slots. Value is accepted points per workweek;
start is merges out of six; p90 is the mean of capped **town** p90s in
hours. Growth is requests/day, load is offered/scheduled, busy is active
review/scheduled, wait is pooled hours per green request through the cut,
coverage is substantive PRs/all PRs.

| Reviewers | Intensity | Value | Start | p90 h | Growth | Load | Busy | Wait h | Coverage |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|1|0.5x|10.94|4.50|117.5|-0.34|0.88|64%|31.5|64%|
|1|1x|11.69|3.81|120.0|0.52|1.20|62%|40.8|46%|
|1|2x|10.91|3.09|120.0|2.35|1.84|62%|50.0|29%|
|1|4x|11.06|2.50|120.0|5.48|2.94|63%|56.2|16%|
|2|0.5x|14.25|5.63|83.0|-0.63|0.46|43%|5.9|81%|
|2|1x|18.41|5.50|89.1|-0.57|0.62|58%|9.2|75%|
|2|2x|21.81|4.94|105.7|0.59|0.93|61%|23.6|54%|
|2|4x|22.13|4.19|115.9|3.61|1.46|62%|39.3|33%|
|4|0.5x|14.50|5.59|73.2|-0.24|0.23|22%|0.8|83%|
|4|1x|19.97|5.53|80.7|-0.23|0.32|30%|0.9|80%|
|4|2x|29.44|5.25|87.4|-0.17|0.47|45%|2.0|74%|
|4|4x|39.50|4.97|94.2|0.57|0.74|60%|10.1|61%|

### Paired decisions

Treatment minus reference, 32 pairs throughout; brackets are 95% intervals.
All 4x comparisons below use two reviewers. Unless varied explicitly,
use unbounded human dispatch with two runners.

1. **Cliff: suggestive, not established.** Value gains by doubling were
   +4.16 [3.25, 5.03], +3.41 [1.91, 5.06], then +0.31 [-0.75, 1.44].
   The last gain shrank by 3.09 [0.69, 5.47] versus the preceding gain,
   but its upper bound exceeds the one-point plateau margin. Growth
   accelerated by +1.85 [1.60, 2.10] requests/day. Capped p90 increased
   by 10.2 [2.1, 18.1] hours at the last doubling, **not** demonstrably
   faster than before (second difference -6.3 [-18.9, 6.0] hours).
   Starting completions fell by 0.75 [0.47, 1.06]. With six PRs p90 is
   the maximum: 30/32 towns reached the cap at 4x. Served-only p90 fell
   from 66.1 to 52.2 hours as slow work dropped out.
2. **Adaptive: trade-off, not supported.** Capped p90 fell 32.0 [20.7,
   43.6] hours, growth fell 3.90 [3.67, 4.13] requests/day and starting
   completions rose 1.28 [0.91, 1.69]. But submissions fell 24.75
   [23.88, 25.56], upstream wait rose 1,832 [1,759, 1,902] task-hours
   and accepted value fell 2.88 [1.44, 4.31]. Escapes per 100 changed
   +2.87 [-1.11, 6.61]; safety is unresolved. Fixed WIP also lost 2.34
   [0.78, 3.88] points and raised escapes per 100 by 3.89 [0.25, 7.28].
3. **Preliminary bot: overhead observed, conditional benefit untested.**
   +50.81 [50.00, 51.72] comments, unchanged submissions, -0.001
   [-0.138, 0.140] active human hours, +0.85 [0.71, 0.99] human hours
   including reads, -0.09 [-0.38, 0.09] value. This bot posts rather
   than fixing defects. We cannot infer what a bot that saves later work
   or induces more submissions would do.
4. **No CI gain: not supported.** Four versus one runner gained 0.91
   [0.09, 1.75] points. CI wait fell 1.44 [1.39, 1.49] hours over
   2,693/2,858 attempts and integration residence fell 1.64 [1.53, 1.75]
   hours over 469/484 requests. Review wait rose 1.50 [0.72, 2.24]
   hours over 1,272/1,322 requests; revisions rose 2.13 [1.53, 2.75].
   Faster CI did not remove the review bottleneck.

### Exposure and displacement

Pooled counts across the same towns, not independent PR samples. Risk
uses managed merges; affected counts distinct merges with any escape.

| 4x arm | PRs | Substantive | Silent/approved | Merges | Escapes | Affected | Open | Changes | Revisions |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
|Unbounded|1409|461|90/474|466|107|94|943|90|219|
|Adaptive|617|407|78/432|422|109|92|195|91|190|
|Fixed|626|433|74/444|432|116|100|194|98|194|
|Mixed|1409|461|91/474|466|108|95|943|90|217|
|One runner|1409|462|91/469|459|105|92|950|88|175|
|Four runners|1409|463|101/484|476|108|93|933|90|243|

Adaptive coverage rose 33.2 [29.8, 36.7] percentage points despite **54
fewer** substantively reviewed PRs. Affected merges per 100 changed +1.63
[-1.88, 4.97], silent share -0.9 [-6.0, 3.7] points and principal -0.72
[-12.78, 14.16] minutes. Mean unserved PRs fell 26.88 to 4.28 but
undispatched tasks rose 1.63 to 26.38. Oldest pending request fell
116.2 to 21.2 hours. Mean concentration was 0.51 in both arms, recorded
interruptions zero, recovery 1.47 versus 1.29 hours. Total resource hours
fell 116.1 to 84.9 with less exposure. No PR was abandoned anywhere:
this workload has no abandonment pressure, not evidence of retention.

### Queueing consistency, not a causal fit

At two reviewers, wait rose 14.3 [13.1, 15.6] hours approaching nominal
load 0.93 (578/855 requests), then 15.7 [14.2, 17.4] hours reaching
1.46 (855/1,304). Active utilization leveled near **62%, not 100%**:
scheduled hours also pay for travel, setup, focus and shift boundaries.
At 4x, doubling reviewers to four gained 17.38 [15.63, 19.44] points
and reduced wait 29.2 [27.7, 30.6] hours (1,304/1,323 requests), stronger
evidence of review pressure than utilization alone. Escapes per 100
changed +1.83 [-1.26, 5.22] over 466/831 merges; no safety claim.

The [controlled kernel fixture](../test/playbook-study.test.mjs) holds
the offer span and nominal work fixed: clustering offers at hours 0/0/4
instead of 0/2/4, or front-loading size factors 4/1/1 instead of 2/2/2,
each increased waiting. In the actual 4x town, across-seed Spearman
correlations of mean wait with interarrival and completed-service CV were
0.50 and 0.02 respectively. The latter is not a clear field signal:
unfinished service is censored. Bursts, time off and finite cohorts make
steady-state extrapolation inappropriate. No Little's Law constraint.

### Reproduction and confirmation proposal

The generated result JSON is not checked in. From a clean checkout with
Node 26.15.1, regenerate it locally once (the original study used
`e80ec22872850851a4c54c8333c9493424790113`):

```sh
node --input-type=module -e 'import { extensionDesign } from "./scripts/extension-design.mjs";
import { measure, saveExperiment } from "./scripts/experiments.mjs";
saveExperiment(measure({ ...extensionDesign("capacity"), id: "2026-12-19-review-capacity",
  question: "When does human review constrain agent delivery, and can dispatch backpressure help without quality loss?" }))'
node scripts/experiments.mjs show 2026-12-19-review-capacity
```

`show` reports 215 reference contrasts, pair counts and rate denominators;
substitute `replay` to rerun. The [shared statistics engine](../scripts/policy/statistics.mjs)
reuses whole-town bootstrap draws across endpoints and uses nearest-rank
intervals for this archive. Pooled rates are recomputed on each draw;
a draw without exposure makes the interval unavailable. For the extra
contrasts use the following from the checkout with `node --input-type=module`:

```js
import record from "./spec/experiments/2026-12-19-review-capacity.json" with { type: "json" };
import { unpack } from "./scripts/experiments.mjs";
import { contrast } from "./scripts/playbook-study.mjs";
const rows = unpack(record);
const arm = (x, slots = 2, capacity = "baseline") =>
  rows[`${x}x-${capacity}-${slots}-unbounded-human`];
console.log(contrast(arm(2), arm(4), arm(1), arm(2)));
console.log(contrast(arm(4, 1), arm(4, 4)));
console.log(contrast(arm(4), arm(4, 2, "high")));
```

**Not run:** preregister a separate adaptive versus unbounded 4x comparison
on 600 fresh paired towns, same two reviewers, two runners and human route.
Use five endpoints, two-sided alpha .01 each and 90% marginal power.
With `planSamples` and pilot paired SDs, a six-hour p90 improvement
(SD 33.57 h) needs 466 pairs, 0.5 fewer waiting PRs/day (0.64) needs 25,
and noninferiority at true parity within one value point (4.05), 0.25
starting completions (1.14) and two escapes/100 (11.87) needs 245, 311
and 524 respectively. For pooled risk use paired differences of the
town influence `100 * (escaped - pooledFraction * managedMerges) /
meanManagedMerges`. Round up for pilot uncertainty; not a joint-power
guarantee. Freeze margins and policy before sampling, retain upstream
delay, exposure and quality vetoes, and require a new panel after any tuning.
