# The Price of Success (ODD+D)

## Purpose and patterns

When the same team becomes more popular, does it keep more users or just
acquire more work? The primary contrast is **Viral minus Growth** in active
users and unfinished issues plus pull requests after four weeks. More users
without a larger queue would count against a simple overload story. Fewer
users despite more merges would count against using throughput as success.
This is a synthetic mechanism study, not a forecast about GitHub.

## Entities, state and scales

One repository has three residents, review and repair queues, CI and a
finite market of 10,000. The engine's occasional, active, power, enterprise
and downstream cohorts (35%, 35%, 15%, 10% and 5%) have different needs,
usage, switching costs, tolerance, reporting and contribution propensities.
Users are not GitHub accounts. Stars, acquisitions, activations and active
users are distinct.
Measure open issues and PRs (including drafts), review hours, investment
seconds, credits spent, debt principal in minutes, delivered and realized
value separately. A release is not a merge. Only the three production arms
simulate a live service, on-call work and detected incidents.

## Processes and scheduling

Start Monday at 09:00, with two roadmap issues, no warm-up or work in
progress. Before each subsequent weekday add two more (one feature
targeting export or API, one core bug fix), choosing their UI
region from the model seed and issue ID, not the residents' random stream.
Apply scheduled decisions before new claims. Advance 80 quarter-second
game ticks (one board day), then observe at 09:00. Production uses 96
quarter-hour samples per day. Do not drain queues, discard stalls or force
deployment, reports, failures or a recovery at the cutoff.

At the calendar boundary the [population model](../../src/engine/playbooks/adoption.js)
publishes eligible [package changes](../../src/engine/playbooks/product.js),
checks responses and samples discovery, usage, transitions and reports.
New trials cannot activate until a subsequent day. The engine uses
cohort/day-specific random streams and stochastic rounding of group flows,
not independent draws for each person. Demand is capped at eight reports
per day across cohorts. Count outside arrivals (`incomingIssues` and
`incomingPulls`) separately from user `reports` and `contributions`.
The [production host](../../src/engine/production-host.js) supplies actual
deployment and service observations instead of a package release clock.

## Decisions, learning and emergence

The [town scenario](../../public/cracktro/studies/success-town.js) assigns
the same code, review and repair playbooks and seeded heterogeneous skills.
Users can respond to what reaches them, not pending work. Their reports
and contributions can displace roadmap work; changes in turn affect use.
Residents follow assigned policies; no optimizer sees future results.
Documentation and support reserve a resident's time rather than adding
staff. On Mondays Ada sets aside two hours for each scheduled investment,
pausing other work. Track completed investment, agent calls and token cost.
See the [model specification](adoption.md) for measurement units and
limits and the [adoption literature](adoption-literature.md) for the distinction
between motivation and calibration.

## Initialization and inputs

All numerical inputs are pedagogical. Launch with 500 active users,
organic discovery 150 and imitation 2,200 per 10,000 per day before
modifiers, capacity 10,000 requests per interval, competition 10,
quality 93, documentation 40, onboarding 50, reporting 10 and contribution
15 on 0–100 scales. Default to weekly releases without production.
Each row below is treatment minus control. Reuse controls rather than
treating shared runs as independent.

| Comparison | Change from control |
| --- | --- |
| Growth − External | Endogenous demand instead of an external community process (12 issues and 2 PRs per week in expectation). Not matched on realized volume. |
| Reliability − Features | Reliability-first instead of feature-first decisions. |
| Viral − Growth | Raise imitation to 8,000 with the same three maintainers. |
| Docs − Features | Offer documentation work every Monday instead of leaving that time for feature-first development. |
| Rapid − Conservative | Deliver eligible changes every day instead of every 14 days. |
| Leaky − Viral | Lower starting quality to 35 under the same strong acquisition pressure. |
| Early storm, Late storm − Clear; Late − Early | Use the real production model. Change weather from clear to storm for two days starting on day 3 or 17 (stress coefficient 3). Check actual audience size and incidents; the exposure is not a guaranteed outage. |
| Copilot − Viral | Enable prioritised delegation for the same residents, credits and review rules. |
| Community − Viral | Raise contribution propensity to 90, without increasing review capacity. |
| Recovery − Decline | Both start with 7,500 active, quality 40, organic 20 and imitation 400. Switch to reliability and offer weekly support from day 8 only in Recovery. Compare the common first week and subsequent change. |

## Submodels, observation and validation

Use Node 26.15.1+ and a built checkout. The [recipe](../../public/cracktro/studies/price-of-success.json)
and [worker](../../public/cracktro/studies/price-of-success.js) run in both
hosts. The [analysis](../../scripts/price-of-success.mjs) runs the same
recipe plus sensitivity and held-out panels. Save outputs with the checkout
revision. The full analysis includes arm inputs, daily means and contrasts.

```sh
npm run build
node scripts/study.mjs run price-of-success --jobs 2 > primary.jsonl
node scripts/price-of-success.mjs --jobs 1 > success.json
node --test test/price-of-success.test.mjs
```

Eight Monte Carlo seeds (101–108) × 16 arms × 28 days, fixed in advance.
Pair complete trials by seed within scenario, restore recipe order, reject
missing, duplicate, off-cutoff or mismatched roadmap observations. The
[paired estimator](../../scripts/policy/statistics.mjs) resamples whole seed
differences 1,000 times (analysis seed `price-of-success-v1`) for pointwise
95% percentile intervals. Days, reports and users are not independent
replicates. Intervals describe seed variability only; no multiplicity
adjustment, model uncertainty or reliable tail inference with so few seeds.
Sensitivity repeats Viral and Growth at reporting 5 and 20 or capacity
5,000 and 20,000 one factor at a time. Repeat all arms once under stronger
competition (40) and tighter capacity (6,500) with untouched seeds 901–904.
Do not pool this joint shift with the primary panel or select policies on it.

Inspect daily changes rather than fitting a curve to the terminal count.
Look for acceleration then deceleration of acquisition, peak daily reports
versus the average, late active change versus peak population, and days
when stars or merges rise while active use falls. A flat final week alone
does not establish equilibrium. Retention weights each cohort's cumulative
survival by market share. Silent churn is a proxy: the sum of positive
excesses of churn over reports in each cohort-day, not linked user histories.
A smaller loss than Decline is not itself a recovery.

In the [interactive study](https://githubnext.github.io/repotown/cracktro/#com-price-of-success),
predict which queue grows, step one day, then run Viral and Growth with
seed 101 to day 28. The first worker drives the comparison with the live
town; the other is a separate run. Reset or change the comparison to start
fresh. The [catalog](https://githubnext.github.io/repotown/studies.html#price-of-success)
can replay individual attempts. A single replay is not the sample.

## Replay and night paging: 2026-12-28

Engine `84e69f2c`, Node 26.15.1, one worker. The analysis command above
replays 128 primary, 64 sensitivity and 64 shifted trials. These are the
same designs and seeds as below, not independent replications. Day-28
paired means [95% intervals] count users and unfinished issues plus PRs.

| Treatment − control | Active users | Open work | Shifted active users |
| --- | ---: | ---: | ---: |
| Viral − Growth | 802 [670, 953] | 4.38 [0.88, 8.13] | 1711 [1490, 1933] |
| Growth − External | -219 [-292, -129] | -25.50 [-31.88, -18.00] | -214 [-303, -125] |
| Reliability − Features | 15 [-78, 133] | 2.50 [-0.63, 5.63] | 95 [-14, 233] |
| Docs − Features | 554 [437, 676] | -0.75 [-3.38, 2.25] | 562 [480, 712] |
| Rapid − Conservative | 1260 [1126, 1378] | 3.88 [0.25, 8.50] | 1171 [1061, 1259] |
| Leaky − Viral | -3727 [-3925, -3527] | 5.38 [2.63, 8.50] | -3678 [-3868, -3488] |
| Early storm − Clear | -293 [-394, -154] | 6.25 [3.50, 9.38] | -128 [-267, 35] |
| Late storm − Clear | -113 [-173, -63] | 5.00 [3.37, 6.88] | -43 [-164, 78] |
| Late storm − Early storm | 180 [53, 286] | -1.25 [-4.50, 2.13] | 85 [-119, 237] |
| Copilot − Viral | 603 [478, 693] | 9.75 [2.38, 17.50] | 637 [473, 800] |
| Community − Viral | 28 [-20, 81] | -0.63 [-2.75, 1.75] | 149 [52, 246] |
| Recovery − Decline | 242 [161, 332] | -1.38 [-4.88, 1.75] | 126 [56, 198] |

The Rapid and Copilot backlog intervals now exclude zero; the shifted
early-storm user interval no longer does. This does not isolate the cause
of the revision differences. Viral's extra open work was 0.38 [−1.88, 2.50]
at reporting 5 and 6.13 [3, 9.13] at 20; both capacity probes gave 4.38.

**New exploratory panel** (`paging`, 16 trials): repeat Early storm on
101–108 with `nightPaging` explicitly on or off. Off defers newly
detected pages from 22:00 to 07:00 local time; it does not suspend an
ongoing response. The paged arm reproduced the original daily means.
Deferred minus Paged added **10.53 incident-hours** [6.59, 15.06]
(31.09 vs 20.56), counting detection through resolution or cutoff,
not staff labor. Neither arm ended with an unresolved incident. Active
users changed by −57.88 [−110.65, 2.77] and merges by 0 [−1.75, 1.50].
Longer incident exposure did not establish a user loss in this small
panel; the incident sequence itself can change with response policy.

## Recorded synthetic results (historical)

The full run used Node 26.15.1 and two workers. Below are day-28 mean
paired differences with 95% bootstrap intervals, rounded after reduction.
The last column repeats the active-user contrast under the held-out shift.
Open work includes issues and PRs, not hours of effort.

| Treatment − control | Active users | Open work | Held-out active users |
| --- | ---: | ---: | ---: |
| Growth − External | −218 [−294, −125] | −25.63 [−32.75, −18.37] | −216 [−297, −136] |
| Reliability − Features | −6 [−110, 123] | +3.50 [−0.25, 7.63] | +75 [−54, 221] |
| Viral − Growth | +799 [666, 950] | +5.25 [1.25, 9.63] | +1,711 [1,510, 1,912] |
| Docs − Features | +548 [430, 671] | −0.38 [−3.75, 3.38] | +561 [479, 712] |
| Rapid − Conservative | +1,280 [1,132, 1,431] | +1.38 [−1.50, 4.63] | +1,175 [1,077, 1,255] |
| Leaky − Viral | −3,733 [−3,945, −3,529] | +6.25 [2.88, 10.00] | −3,655 [−3,867, −3,443] |
| Early storm − Clear | −283 [−392, −159] | +6.63 [3.38, 10.25] | −100 [−179, −5] |
| Late storm − Clear | −91 [−140, −46] | +4.75 [2.38, 8.13] | −14 [−73, 46] |
| Late storm − Early storm | +192 [61, 323] | −1.88 [−5.25, 2.00] | +86 [−64, 217] |
| Copilot − Viral | +602 [479, 692] | +8.13 [−0.26, 16.00] | +664 [521, 808] |
| Community − Viral | +14 [−32, 56] | −0.63 [−2.63, 1.25] | +146 [65, 227] |
| Recovery − Decline | +294 [187, 419] | −1.13 [−4.00, 1.88] | +188 [78, 297] |

**Growth and overload.** Viral acquired 356 people on day 1, 748 on
day 7 and fewer than five on day 28. Cumulative acquisition looked
S-shaped (3,464, 8,085, 9,369 and 9,488 at weekly cutoffs). Active use
did not simply follow it: 6,091 at week three fell to 5,818 at week four.
Viral averaged 20.75 reports in 28 days but peaked at 3.25 in a single
day per run. The cap matters most in Decline (mean peak 7.75). External
received 49.75 scheduled issues and 7.88 PRs, while Growth generated
16.13 reports and 0.88 contributions. Its smaller queue is not an estimate
of a source effect at equal volume.

**Bursts.** Both weekly arms released on days 7, 14, 21 and 28. Subtract
successive cumulative report counts (start at zero) and average over those
days versus the other 24. Viral averaged 0.88 versus 0.72 filings per day;
Growth averaged 0.59 versus 0.57. This is a small descriptive difference,
not evidence of a general release effect: weekday, saturation, change
content and recent activity are not held fixed. Viral ended with 47.5
minutes of debt versus Growth's 21.4; the stronger acquisition mechanism
did not isolate debt from the changing mix of work.

**Sensitivity.** Viral's extra open work fell to −0.88 [−3.38, 1.38]
at reporting 5 and rose to +5.88 [2.50, 9.00] at 20. At capacities 5,000
and 20,000 it remained +5.25; active differences were +771 and +799.
Under the joint held-out shift the queue difference was +6.25 [2.50, 10].
Reporting behavior, not just service capacity, matters to this finding.

**Retention and popularity.** Leaky still acquired 8,596 people but
ended with 2,086 active. Survival was 17.5% versus Viral's 58.8%.
Leaky's final-week gain of 66 could look like stable maturity, but 2,511
of 2,538 churn events were silent by the proxy. Decline gained stars
while losing users on 16.88 days per run, and merged PRs while shrinking
on 15.13 days. Recovery spent six support hours and ended above Decline
but below its own day-7 level (2,405 versus 5,163). **No sustained
rebound or stable equilibrium was demonstrated.**

**Delivery and costs.** Reliability merged 2.75 fewer PRs than Features
[−5.13, −0.50] without a clear active-user advantage. Docs cost eight
resident hours and changed merges by −1.50 [−4.25, 1.25]. Rapid averaged
15.5 releases versus two, with 57 versus 20 minutes of outstanding debt.
Copilot made 59.75 calls, consumed 806,625 token-cost units and increased
merges by 17.13 [13.88, 21.00]. Review time rose from 99 to 182 hours;
active use fell on 4.88 days with merges. Community raised contributions
from 0.75 to 6.25 and review time to 119 hours, without clear additional
backlog. More review work is not by itself evidence of overload.

**Timing.** Storms began with 569 versus 4,260 active users on average.
The early and late exposures added 4.88 [4.00, 5.88] and 4.25 [3.63, 4.75]
detected incidents versus Clear. The larger early active-user penalty
did not clearly replicate in the held-out panel. Timing changes both
audience size and remaining time for feedback, not just exposure.
