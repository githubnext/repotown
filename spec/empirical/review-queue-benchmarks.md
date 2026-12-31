# Controlled review queue benchmarks

These are synthetic implementation controls, not empirical validation. They
are separate from the adoption factorial and do not change its worker or
historical results. Run `node --test test/review-congestion-benchmark.test.mjs`
from a source checkout.

## Fixed review batch

For each seed 7, 19, 41, 73, 101, 137, 163 and 223, replay the existing
native, twin and portfolio reviewer-service adapters with one qualified
independent reviewer and four or eight immediately eligible requests at
Monday 09:00. Every request has a one-hour inspection quote. The only
review shift is 09:00–15:00, and the half-open observation window ends at
the following Monday 00:00 (168 hours). There is no warm-up, no subsequent
intake and no drain after cutoff. The four-request batch offers four hours
against six scheduled hours; the eight-request batch offers eight against
six. These are finite **under-capacity and saturated batches**, not evidence
of a stable or unstable stationary process.

For an ideal one-server FIFO reference with no overhead, each first
assignment is one hour after the preceding one, up to shift close. In the
four-request batch all four complete and total queue residence to first
assignment is 0+1+2+3 = 6 request-hours. In the eight-request batch six
complete, two never start, and residence including their cutoff-censored
159 hours each is 0+1+2+3+4+5+159+159 = 333 request-hours. Divide by 168
for time-weighted queue occupancy. The reference measures quoted inspection,
not comprehension. It is exact for these stated finite batch rules, not a
stationary queueing formula.

The twin uses the existing one-seat service slices; the portfolio reports
weekly charges without sub-week timing. Its queue residence and true
inspection are therefore **unknown**, not zero. The native replay retains
its preparation, focus, transit and dispatch mechanisms, so it need not
equal the ideal reference even with the same quote and calendar. Report
native inspection and occupied reviewer time separately, along with
first-assignment residence, completed verdicts, unstarted requests and
partial inspection at cutoff. Completed verdicts include changes requested.
An unstarted request remains censored; an assigned but unfinished review is
work in progress, not an unstarted request. Fixed unit-rate inspection makes
quote minus inspection meaningful in this panel only.

The eight seeds are fixed regression cases, not a random sample from an
enterprise. Present per-seed values or descriptive ranges; do not attach
inferential uncertainty or tune the benchmark to native outcomes.

## Stationary reference for aggregate service only

Separately, exercise the twin's one-seat service slices with a synthetic
FIFO M/M/1 queue. Separately seeded pseudorandom streams generate exponential
arrival and service draws, with mean service one hour and arrival
rate 0.5 per hour. Use the same eight fixed seeds, 10,000 arrivals per
seed, the first 1,000 as warm-up, and stop at the last arrival without
draining. Measure queue residence and total system time on post-warm-up
arrivals that finish by cutoff, and report unfinished and unstarted counts
separately. Their completed-only means are finite-window estimates and can
be biased by censoring. The infinite-horizon M/M/1 references are one hour
of waiting and two hours in the system; the prespecified regression check
is that the mean of the eight seed-level completed-only means is within
20% of each reference. This tolerance is a diagnostic, not a confidence
interval or equivalence claim.

Repeat with arrival rate 1.25 per hour and 2,000 arrivals, no warm-up and
the same cutoff convention. There is no stable M/M/1 mean in this regime.
For each seed require terminal unfinished stock greater than its
midpoint stock and greater than 10% of arrivals. Also verify the exact
finite-window sample-path identity: the integrated waiting queue equals
the sum of each item's queue residence clipped to the measurement window,
including carry-in and unstarted work. This identity is not the
completed-only stationary approximation.

The stationary reference is **not** compared as a native prediction:
native uses scheduled shifts, finite batches and distinct preparation,
transit and attention. It does not establish real arrival or service laws,
calibration, reviewer independence or organizational productivity.

## Bounded observations

On Node 26.13.1 with the eight fixed seeds above, the finite reference and
twin agreed exactly in both batches. Portfolio charged four and six hours,
respectively, without reporting inspection or waiting. In every seed the
native under-capacity batch completed two verdicts, left one request
unstarted, inspected 2.913 hours and occupied the reviewer for six hours;
clipped queue residence was 165.087 request-hours. The saturated batch
also completed two, left five unstarted, inspected 2.913 hours and occupied
six, with 801.087 request-hours of clipped queue residence. This difference
is a measurement of the configured native service and its censored tails,
not evidence that the extra time is a real-world travel cost.

For the stable aggregate control, the mean of the eight seed-level
completed-only waiting means was 1.006 hours (seed range 0.890–1.092),
and mean system time was 2.007 hours (range 1.884–2.090). Each seed had
one to five censored cases, including zero to four unstarted cases. In
the overloaded control, midpoint unfinished stock ranged from 134 to 234
and terminal stock from 305 to 444; every seed grew. The largest absolute
finite-window queue-area identity residual across both controls was below
`8e-10` request-hours. The ranges describe only these seeds; they are not
confidence intervals.
