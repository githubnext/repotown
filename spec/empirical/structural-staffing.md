# Staffing: where does the added reviewer time go?

The [structural reducer](../../src/studies/structural-staffing.mjs) compares
E−A, F−B, G−C and H−D within each of four spent development towns
(830001–4), then averages the differences. These are mechanism checks, not
a refit or new coverage test of the [historical forecast](adoption-fit.md).
That forecast uses different seeds and hazard assumptions. Its six endpoints
are retained in the native contrasts; the service approximation does **not**
predict PR production, defects or clean delivery.

## Controlled service comparison

Freeze the smaller roster's first-ready revisions, release times, task
domains, issue assignees and prices. Compare both rosters on **that same
tape**. Never drop unstarted requests. Use `twinReviewService` in slices
bounded by release times, shift changes and cutoff. The alternatives are
cumulative, not independent contributions:

1. **Fluid:** the full pool can serve one job together. Each ready head
   costs one nominal review unit: the starter playbook's expected 3.1 hours
   or the fixed policy's 15 minutes.
2. **Indivisible:** earliest-free individual FIFO lane in scheduled time.
   An inspection can pause overnight but cannot use two reviewers at once.
3. **Heterogeneous:** vary effort by first assigned scheduler quote, rescaled
   to preserve total quoted work. **Realized prices** then removes the
   normalization. This is retrospective: native dispatch selects the known
   quotes. Unknowns receive the nominal unit only in these scenarios;
   reported native unassigned effort remains unknown.
4. **Qualified:** restrict lanes by the actual roster's domain support and
   exclude the issue assignee. This is not the full native willingness,
   contributor, competing work or repair policy.
5. **With preparation:** add the starter's mean 1.9-hour delay as setup on
   each job. Actual native occupation also includes context and overhead.

`fixedIntakeMAE` averages absolute within-town effect errors, not absolute
mean biases. `fixedIntakeResidual` is native minus prepared-lane effect.
Switching to the larger roster's own observed tape (including changes in
price selection) gives `changedIntake`; subtract this from the fixed-tape
residual for `residual`. No causal allocation of the remaining error.
The approximation does not remove superseded requests or regenerate
revisions. Native first-assignment residence stops at assignment, removal
or cutoff, whichever applies. It differs from [request waiting](adoption-queues.md),
which also includes prerequisites, interruptions and later waits. A verdict
need not satisfy an approval seat. Partial inspection counts as work, not
a completion, even if the entire quote was inspected.

## Projection onto the original forecast misses

`scorecard.replay.inspectionErrors` decomposes the frozen forecast's
**inspection hours** residual twice. Use seeds 830101–2 with #644 weights
and subtract that prediction from the parity, 15-minute mean on 830103–4.
`occupation` starts with added scheduled hours and subtracts idle, blocked,
competing, preparation, context and overhead; the last term bridges allocated
time to the service clock. `service` uses successive differences from fluid
through the prepared lanes above, changed intake, then unexplained hours.
Each decomposition must independently sum to the original signed error.
Do not add the two together. Other endpoints retain their own errors.

`queue` reports accompanying differences in saturation, partial hours,
interruptions, inspection runs beyond the number of distinct inspector/head
pairs, and assignment order. Count an assignment once if it passes at least
one earlier-ready, still waiting request in a domain the assignee covers,
excluding their own tasks. Ties do not count. This is not a FIFO violation
test: eligibility at that instant can depend on other rules. These are
diagnostics, **not** additional additive hours or identified causal effects.

## Observed discrepancies

Native sampled-review adoption (F−B), four-town means. Times are summed
hours per town; positive values mean more under staffing.

| Service on frozen B tape | Verdict revisions | First-assignment wait | Inspection | Partial inspection |
| --- | ---: | ---: | ---: | ---: |
| Fluid | +0.75 | −47.21 | +1.66 | −0.67 |
| Indivisible | +1.25 | −41.52 | +1.92 | −1.95 |
| Heterogeneous, fixed total | +2.00 | −53.42 | +3.07 | −2.94 |
| Realized prices, also qualified here | +1.75 | −49.15 | +2.97 | −2.15 |
| With preparation | +5.25 | −244.29 | +14.96 | −0.87 |
| **Native, endogenous tape** | **+4.25** | **−273.32** | **+18.10** | **+3.10** |

The prepared-lane inspection residual is +3.14 hours **but −0.83 when
both sides discard partial inspection**. The staffing change also consumed
20.12 more hours of native preparation. Changing the tape leaves −0.75
verdict revisions and −34.83 hours of first-assignment wait unexplained.
Against fluid service, preparation plus restricted heterogeneous lanes
reduces first-assignment wait MAE from 226.11 to 71.28 hours and verdict
MAE from 3.50 to 2.00, but worsens partial inspection MAE from 4.81 to
5.02 hours. The closer mean is not uniform accuracy or a fitted correction.

Native F−B summed request waiting fell 215.19 hours with +2.50 clean
merges. Restricting Eli to API gave −281.13 hours and +4.25 clean merges;
shared repair/testing gave −220.15 and +3.00, including +1.31 additional
peer repair hours. Cross-training gave −27.78 and +0.50: the nominal
review roster already includes four authors, whose inspection fell by
2.83 hours. These policies can change upstream work as well as dispatch.
Matching implementation gives −147.46 hours and +2.50 clean merges.
Extending the native window through the weekend gives −489.54 hours and
+2.75 clean merges without Friday intake (drain), versus −580.97 and
+3.75 with Friday intake (sustained). Both add one working day; weekend
residence is not extra service capacity.
