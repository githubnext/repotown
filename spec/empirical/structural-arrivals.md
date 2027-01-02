# Public opening forecasts: a spent time pseudo-holdout

**Abstain. Simplest survivor: none.** Each law fails the joint screen
in **all three** spent development weeks (one per repository, the same
calendar week). The best joint hit count for Express was one in 256
generated paths. This reanalysis changes diagnostics, not the forecasts,
fit thresholds, engine or evidence split.

The [reducer](../../src/studies/structural-arrivals.mjs) freezes hourly
opening counts recollected on 2027-01-01 with GitHub REST `GET /search/issues`,
`q=repo:OWNER/NAME is:pr created:START..END sort:created-asc`, `per_page=100`.
For each public repository below and each UTC Monday starting 2026-10-19,
2026-10-26 and 2026-11-02, query Monday–Thursday and Friday–Sunday
separately, inclusive. Require `incomplete_results=false`, returned count
equal to `total_count`, and timestamps inside each range. Count `created_at`
by UTC hour including drafts and bots. Retain only counts (one base-36
digit per hour; `f` = 15). The final week's daily totals agree with the
[earlier GraphQL snapshot](adoption-congestion.md); histories can change.

Each repository supplies its own first two complete weeks for estimation.
Forecast all 168 subsequent hours from a single origin, with no observed
updates, target normalization, model search or selection. Day four is a
prefix, not another replicate. These repositories and November outcomes
were already inspected; this is neither blind nor cross-organization.

* **Replay:** use each complete training week as one possible future.
* **Renewal:** resample positive gaps between occupied hours and the
  batch count at occupied hours independently. Initialize with the forward
  residual at a uniform hour in the complete gaps. This excludes edge gaps
  and drops calendar structure.
* **NHPP:** independent Poisson hours with expected weekday volume times
  pooled hour-of-day share. Unseen hours get zero rate.
* **Self-exciting:** Poisson with 65% of that calendar rate plus 0.35
  times the previous generated hour's count, initialized with the final
  training hour. This stable lag is an assumption, not inferred contagion.

## Joint decision

Use 256 paths per stochastic alternative from a deterministic stream keyed
by repository. The table shows MAE of daily predictive means in PRs/day
and, in parentheses, path counts passing **volume / burstiness / both**.
Volume requires daily-count Wasserstein-1 ≤ 25% of observed daily mean
floored at one; burstiness requires absolute gap burstiness error ≤ .20.
Both must hold on the **same** path. Missing comparisons cannot pass and
remain in the denominator; none were missing for the full weeks.
These are exploratory screens, not likelihoods or independent trials.
As a development screen only, require a strict majority of paths to
pass jointly in **every** full week; prefer replay, renewal, calendar
Poisson, then calendar plus feedback. This requires **2/2** or **129/256**,
not 1/2 or 128/256. `decision.failedWeeks` identifies the misses and
`decision.simplestSurvivor` is null. Do not select a path using the target.

| Repository | Replay /2 | Renewal /256 | NHPP /256 | Self-exciting /256 |
|---|---:|---:|---:|---:|
| cli/cli | 2.86 (0/0/0) | 3.49 (5/5/2) | 2.85 (26/33/9) | 2.86 (32/95/23) |
| expressjs/express | 2.93 (0/2/0) | 2.75 (0/193/0) | 3.00 (0/153/0) | 2.88 (1/230/1) |
| nodejs/node | 5.57 (1/2/1) | 5.48 (121/256/121) | 5.67 (123/256/123) | 5.60 (116/254/115) |

## Observable falsifiers

`falsifiers.impossible` records the first zero-probability hour of the
observed sequence under each literal law, indexed from Monday 00:00 UTC.
Null means no such contradiction, **not** a good forecast. This check
uses the observed prefix only after generating the paths.

* Replay runs out of matching training prefixes by hour 12 in every repo.
* Renewal cannot draw the observed batches of 3 (CLI), 5 (Express) and
  5 (Node) at hours 14, 12 and 61. It also rules out unseen positive gaps
  and waits longer than the largest training gap, accounting for the
  initial residual and not requiring a complete final gap.
* CLI had an opening at hour 4 despite zero fitted calendar rate and
  no opening in the preceding hour. Neither calendar law permits it.
  Both permit the Express sequence, yet neither reproduces its tied-gap
  share within the predictive band.

`falsifiers.outsideBand` instead marks misses of inclusive empirical
5th–95th percentile prediction bands, null when unobservable. Use the
inverse empirical CDF on defined paths only, retaining missing counts;
means with missing values are null. Linear interpolation previously
excluded both endpoints whenever the two replay values differed. With
the correction, daily bands cover **8, 19, 12 and 17** of 21 repository-days
respectively (previously 6, 19, 12 and 16). These are not independent
coverage tests or additional model-selection rules. Renewal covered
all seven Express days individually but never passed the volume screen.

Daily W1 ignores day order. `weekdayTV` and `clockTV` compare normalized
opening counts by UTC weekday and hour of day using total variation
(half the sum of absolute share differences). `gapW1Hours` compares the
full distributions of consecutive gaps, including ties. Compute distances
within each generated path against the matching target, then summarize;
missing shares or empty gap distributions yield null. For example, on
Express, renewal's mean gap distance was 19.29 hours, weekday TV .642 and
clock TV .875 despite passing burstiness on 193 paths. On Node **every**
law missed observed lag-1 dependence, even though renewal and NHPP passed
burstiness on every path.

For comparability **all** gaps use hour bins, retaining ties. Burstiness is
(sample SD − mean)/(sample SD + mean), missing with fewer than two gaps
or a zero denominator. This differs from exact-timestamp #644. Native
manual A uses initial PR enrollment from 09:00 simulated time for four
days only; A–H validate the matched panel, not eight independent forecasts.
Public PR openings are not issue intake. Within-hour ordering, release
shocks versus endogenous excitation, latent labor, and counterfactual
effects on queues are unidentified. No generated timestamps are fed into
the engine and no efficiency coefficient is inferred.

Gap medians, 90th percentiles, tied fractions, one- and 24-hour Pearson
lags and weekend share retain missing denominators. Same-hour correlations
were −.021 (CLI/Express), −.037 (CLI/Node) and −.035 (Express/Node).
Compare aligned training weeks for replay and same-index paths from
repository-specific streams otherwise. All three observed correlations
fell outside replay's bands and inside all stochastic bands. Independent
simulations share calendar structure but cannot identify common shocks
from one week.

## How much of a demand burst survives implementation?

`scorecard.replay.timingPressure` uses the four spent parity towns at
15 minutes. Freeze issue IDs, owners and regions before simulation. Join
initial PR requests to those tasks and independently bin ordered task/PR
pairs into hours and days from the 09:00 origin. Reject pre-release requests,
duplicate origins or lost identities. Classify each issue exactly once as
opened on release day, opened later or unsubmitted at cutoff. Repairs and
CI retries are neither new demand nor new submissions.

| Route | Issues released | Mean PR openings by day | Same day | Later | Unsubmitted | Repairs |
|---|---|---|---:|---:|---:|---:|
| A manual | 4/4/4/4 | 2.25/2.50/2.75/3.50 | 5 | 6 | 5 | 2.75 |
| A manual | 4/8/0/4 | 2.25/2.75/2.75/3.00 | 4.50 | 6.25 | 5.25 | 2.75 |
| B access | 4/4/4/4 | 3.75/4.25/3.50/3.75 | 15 | 0.25 | 0.75 | 2.25 |
| B access | 4/8/0/4 | 3.75/6.75/1.00/4.50 | 14.25 | 1.75 | 0 | 2 |

Moving four tasks forward added only 0.25 manual openings on day two,
versus 2.50 with delegation available. Both policies still produced PRs
on the day with **no intake**. Fitting a task generator directly to public
PR timestamps would mistake this response for an exogenous arrival law.
