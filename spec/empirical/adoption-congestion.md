# Adoption congestion: visible queues versus service (D3–D4)

**The historical +81.0% is a change in summed request waiting hours, not
in first-review latency, inspection effort or a person's utilization.**
The [80-seed reference](adoption-mechanisms.md#before-and-after-recovering-the-denominators)
was 289.50 → 523.99 hours at four days. More PRs, more revisions and
longer waits can all move that total. Do not tune to it.

## Observable comparison

On 2027-01-01 we recollected public GitHub GraphQL aggregates for the two
[training repositories](README.md#population-and-split) and a higher-volume
example with repeated reviews. These are convenience samples, not three
independent tests of an adoption effect. No author text, identifiers, raw
timestamps or per-PR traces are retained. The four-day window is a prefix
of the seven-day window, both starting Monday 2026-11-02 00:00 UTC.

| Repository | Days | Daily openings | Gap burstiness | PRs with verdict | Closed without | Still outstanding | Mean outstanding | Reviewers / verdicts | Reviewer HHI |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| [cli/cli](https://github.com/cli/cli/pulls?q=is%3Apr+created%3A2026-11-02..2026-11-08) | 4 | 5,10,0,7 | .447 | 5 | 2 | 15 | 4.604 | 3 / 6 | .333 |
| cli/cli | 7 | 5,10,0,7,7,1,0 | .416 | 15 | 5 | 10 | 7.505 | 3 / 16 | .594 |
| [expressjs/express](https://github.com/expressjs/express/pulls?q=is%3Apr+created%3A2026-11-02..2026-11-08) | 4 | 5,0,0,1 | .380 | 0 | 6 | 0 | .013 | 0 / 0 | — |
| expressjs/express | 7 | 5,0,0,1,0,0,1 | .214 | 0 | 7 | 0 | .012 | 0 / 0 | — |
| [nodejs/node](https://github.com/nodejs/node/pulls?q=is%3Apr+created%3A2026-11-02..2026-11-08) | 4 | 7,16,25,12 | .070 | 31 | 10 | 19 | 12.341 | 22 / 55 | .089 |
| nodejs/node | 7 | 7,16,25,12,16,10,17 | .102 | 47 | 15 | 41 | 20.891 | 29 / 92 | .077 |

The [frozen REST cohort](cohort.json) counts **11**, not 10, Tuesday CLI
openings. A fresh single-day query returned 10. We cannot distinguish
deletions, transfers or indexing differences. Keep both snapshots; do not
splice the older count into these joint denominators. The older sampled
first-review measure includes comments; this one does not.

### Recollection and estimands

Check `repository(owner:…,name:…){visibility}` is `PUBLIC`. Run this
[GitHub GraphQL search](https://docs.github.com/en/graphql/reference/queries#search)
twice per repo with `q` = `repo:OWNER/NAME is:pr created:2026-11-02..2026-11-05 sort:created-asc`
then `2026-11-06..2026-11-08` in place of the date range. Require
`issueCount` equal to returned nodes, unique IDs across both pages, in-range
creation times, known authors and no truncated nested pages. Do not retain
the response. Public history can change.

```graphql
query Window($q: String!) {
  search(query: $q, type: ISSUE, first: 100) {
    issueCount
    nodes { ... on PullRequest {
      id createdAt closedAt author { login }
      reviews(first: 100) {
        pageInfo { hasNextPage }
        nodes { state submittedAt author { __typename login } commit { oid } }
      }
      timelineItems(first: 100, itemTypes: [CLOSED_EVENT, REOPENED_EVENT, MERGED_EVENT]) {
        pageInfo { hasNextPage }
        nodes {
          __typename
          ... on ClosedEvent { createdAt }
          ... on ReopenedEvent { createdAt }
          ... on MergedEvent { createdAt }
        }
      }
    } }
  }
}
```

Count all openings (including bots and drafts), no carry-in. Use first open
spell only: end at the earliest visible close, merge, `closedAt` or window
cutoff. Node had five reopen events through day four and six through day
seven; the others had none. Use [review state and submission time](https://docs.github.com/en/graphql/reference/objects#pullrequestreview):
non-author `User` approvals or changes requested through first closure and
strictly before cutoff. Account type does not prove human effort. Exclude
comments, pending and dismissed reviews; no missing verdict authors or
commit IDs and no in-window first-spell dismissals were observed. A later
dismissal could still change a historical measurement.

The [reducer](../../src/studies/adoption-congestion.mjs) compares each arm
to each equal-length reference separately, without fitting model parameters:

* **Arrival distribution.** Native initial review enrollment
  (`quality.production.pulls[].initialRequestedAt`), not issue intake,
  first readiness or assignment, approximates PR opening. Compare empirical
  and simulated daily counts (zero days included) by Wasserstein-1 in PRs/day.
  Native bins start at 09:00 simulated time, not UTC midnight. For sorted
  within-window gaps including ties, burstiness is (sample SD − mean) /
  (sample SD + mean), undefined without two gaps or a positive denominator.
  Do not concatenate gaps across towns or treat `readyBurstiness` as this series.
* **Elapsed latency and occupancy.** Time to first verdict on any head,
  only among PRs with a verdict. Bin elapsed hours at 1, 4, 8, 24, 48, 96
  and 168 (exclusive upper edges; final bin includes native cutoff).
  Sum time until first verdict, first closure or cutoff across **all** PRs,
  divide by window length to get mean outstanding PRs (including in-service
  and not-ready work). Also report open unreviewed PRs at cutoff. Native
  receipts must reconcile to merges plus open PRs without withdrawals.
  A fast closure without a verdict is not a fast review.
* **Revision and participation counts.** Per reviewed PR, count distinct
  verdict-bearing commit IDs (native heads) minus one. Per opened PR count
  distinct verdict authors, including zero. Both histograms use 0, 1, 2+.
  Only 2/47 reviewed Node PRs at seven days had a second reviewed head;
  26/103 had multiple reviewers. Neither extra commits nor review comments
  count as repairs. Native repair revisions are separate; unreviewed pushes
  are unidentified. Reviewer HHI sums squared shares of verdicts per actor
  within a window. It is concentration, not evidence of domain expertise.
* **Discrepancies.** Pool histogram counts and daily observations within
  each arm; `TV` is half the sum of absolute differences in bin shares.
  Report signed simulated-minus-observed differences for mean occupancy,
  gap burstiness and reviewer HHI using equal seed weights. An empty
  distribution or incomplete mean is `null`, not zero discrepancy. Express
  informs participation and occupancy but not verdict latency, reviewed
  revisions or HHI. No combined score, ranking or independent validation.

## Paired stress test

Use the [calibration panels](adoption-calibration.md), not the hazard grid
or holdout, on development seeds 830001–830004. Pass full native
`adoptionObservation` rows from audited Studies trials to
`adoptionCongestion(rows)`. Require natural testing, labor accounting,
defect lineage and verification demand for this design. Keep zero-uptake
assignments. Compare B−A, D−C, F−E and H−G separately per resolved control
set. Report mean paired differences and percentage change in **arm means**
(undefined at zero baseline). `minusHistoricalPercentagePoints` subtracts
the rounded 81% for scale, not as a null hypothesis across different
policies, populations or horizons. Pointwise 95% percentile intervals use 1,000
deterministic whole-pair resamples, withheld below four pairs or if a
resampled denominator vanishes. Four seeds are exploratory; even an interval
containing 81% cannot establish equivalence.

The [queue ledger](adoption-queues.md) accumulates waiting through cutoff
outside active service on every request, including re-reviews, competing
work, prerequisites and off-shift time. Inspect per-request waiting, assigned
service, inspection, unmet seats and unfinished demand separately. Reviewer
saturation uses all occupied time over scheduled qualified time; review
saturation uses review occupation only. Neither equals outstanding PRs,
and elapsed timestamps do not identify active inspection.

`arrivalOverlap` reports all pairs first, then descriptive subsets whose
**manual** opening gaps match each public burstiness within .20, with and
without a daily-count W1 limit of .25 times the observed mean floored at
one (the [benchmark screens](README.md#interpretation-and-data-quality)).
These thresholds are assumptions. Conditioning on a realized baseline
selects seeds; it is not exogenous replay or a causal arrival intervention.
Matched implementation changes nominal work, not timestamps. Drain versus
sustained changes Friday issue intake, not the weekend shifts.

Specialist restricts Eli to API work; shared lets additional peers repair
and test; cross-trained adds authors to the review roster. The light panel
combines cross-training and sustained seven-day intake; compare both
quotation regimes. These policies change routing, other work and sometimes
the denominator, not only utilization. [Sadowski et al., 2018](https://storage.googleapis.com/gweb-research2023-stg-media/pubtools/pdf/80735342aebcbfc8af4878373f842c25323cb985.pdf)
report mean **3.2** (median 2.6) hours reviewing per developer per week
at Google. Compare only seven-day `reviewHoursPerDeveloper` as context:
native review occupation including preparation divided by all developers,
not just assigned reviewers. This is not a transferable utilization target,
a per-PR price or an estimate of staff availability. Without schedules,
competing responsibilities, assignment eligibility and active-time data,
realistic utilization and the workplace waiting effect remain unidentified.
