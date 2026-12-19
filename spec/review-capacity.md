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
