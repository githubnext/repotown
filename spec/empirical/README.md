# Empirical calibration: first public benchmark

**The fit did not reliably beat the default town.** In the first benchmark it lowered average error
on two active repositories and increased it on a quiet one. A weekday average
beat both simulators on two of three holdouts. Every paired interval spans
zero. This is an exploratory stress test, not evidence of predictive or
causal validity. See the [ODD model and TRACE checks](odd.md) and
[machine-readable evidence](evidence.json).

To author a model that doubles as an interactive illustration, see
[JavaScript studies and the dummy ODD](studies.md). That synthetic example
is separate from this benchmark and its evidence.

The [GitHub Model Feature Grower](feature-grower.md) uses paired experiments
to propose opt-in corrections without tuning on these holdouts.

For a separate, opt-in enterprise calibration workflow, see
[The Calibrated Enterprise](calibrated-enterprise.md). Run
`node scripts/study.mjs calibrate benchmark` to inspect the frozen results
and compare weekday distributions without refitting or replacing this fixture.

[The Reconstructed Enterprise](reconstructed-enterprise.md) uses a separate
object history to resume work at historical origins and compare conditional
and generated forecasts. Its one-day improvement did not persist at a week.

[The Enterprise Digital Twin](enterprise-digital-twin.md) applies this boundary
to historical CAO configurations. The synthetic benchmark recovered the sign of
a dispatch-cap change but did not establish predictive or decision fidelity.

## Current-engine replay (2026-12-28)

Repeating the 16-candidate search on Node 26.15.1 at `110a3194` selected
[six outside issues per week](recipe-2026-12-28.json) rather than zero,
still with zero outside PRs and seven reviewers. The direction of the
changes held, but two intervals no longer span zero. The weekday baseline
still beat both simulated policies on two repositories.

| Reused window | Default loss | Fitted loss | Weekday loss | Fitted minus default, paired 95% interval |
|---|---:|---:|---:|---:|
| got | 1.189 | 1.403 | 0.737 | +0.172 to +0.235 |
| runner-images | 1.370 | 1.320 | 0.586 | −0.138 to +0.025 |
| dependabot-core | 1.250 | 1.095 | 1.328 | −0.182 to −0.138 |

These [scores](results-2026-12-28.json) use the same training data,
windows and three paired test seeds, **not independent validation**.
The intervals quantify seed variation only. The undated files and
discussion below describe the first benchmark.

## Reproduce offline

Run from the checkout on Node 26.15.1+. Historical results were recorded
with Node 26.13.1. No browser, GitHub access or gameplay changes are involved.
The small synthetic tests do not fetch data or repeat the search.

```sh
node --test test/empirical*.test.mjs test/replay.test.mjs
out=$(mktemp -d)
node scripts/empirical/benchmark.mjs spec/empirical/cohort.json "$out" 16
diff -u spec/empirical/recipe-2026-12-28.json "$out/recipe.json"
diff -u spec/empirical/results-2026-12-28.json "$out/results.json"
```

The third argument is the number of distinct candidate towns. Append
`--full` after the budget to include every histogram, interval, matrix and
time-series diagnostic in the output. To replay just the versioned
[study recipe](recipe-2026-12-28.json), pass its policy to the same runner:

```sh
node --input-type=module -e '
  import recipe from "./spec/empirical/recipe-2026-12-28.json" with { type: "json" };
  import { simulate } from "./scripts/empirical/benchmark.mjs";
  console.log(simulate("test-a", recipe.policy));'
```

This is an opt-in `playbook-study` recipe, not a live town import. It uses
the [paired experiment workload](../../scripts/playbook-study.mjs) shared
with `scripts/experiments.mjs`: ten residents, 24 existing issues, 20
existing PRs, a limited payroll, review, repair, coding and delegation.
The default arm supplies no overrides. Both arms count `issue:filed` and
`pull:built` events, not initial stock. Only newly built PRs contribute to
merge throughput and end-of-day open backlog. Work on carry-in items still
consumes capacity. A community PR can also file an issue. Copilot openings
count as one shared agent identity. Review latency runs to the first
non-author review; collaboration counts distinct such reviewers per PR.
The clock bins 24-hour periods starting Monday 09:00 simulated time at
18-minute tick resolution, versus UTC calendar days on GitHub.

## Population and split

[Frozen GitHub REST sample](cohort.json), collected 2026-12-18. November
dates below are inclusive, 2026. Windows in JSON are half-open. The
purposive sample spans a quiet library, application tooling, infrastructure
automation and dependency maintenance. Activity and bot counts informed
cohort selection; this was not a blind random sample.

| Repository | November | Use | Issues | PRs | Identified authors | Bot or Copilot openings |
|---|---|---|---:|---:|---:|---:|
| expressjs/express | 2–6 | Fit | 1 | 6 | 3 | 0 |
| cli/cli | 2–6 | Fit | 32 | 30 | 34 | 7 |
| sindresorhus/got | 9–13 | Test | 0 | 0 | 0 | 0 |
| actions/runner-images | 9–13 | Test | 22 | 30 | 23 | 17 |
| dependabot/dependabot-core | 9–13 | Test | 22 | 54 | 40 | 7 |

The runner rejects overlapping repositories (case insensitive), non-later
holdouts and missing daily counts. Only training windows determine the
fit, scales and statistical baselines. Holding out repository and time
together does not distinguish repository differences from calendar drift.

## Estimation and results

Pool the ten training days and compare them with two five-day runs per
candidate on common seeds. For each of issue arrivals, PR arrivals, merges
and backlog, divide empirical Wasserstein-1 distance by one plus the
training mean (3.3, 3.6, 1.4 and 4.4 respectively). Average the four losses
equally. This distributional score ignores ordering; serial and joint
diagnostics are separate. Use eight seeded random candidates then eight
bounded coordinate probes, not holdout results, to select the minimum.

| Parameter | Integer search bounds | Selected | Near-best range | Mean absolute loss change per unit (matched pairs) |
|---|---:|---:|---:|---:|
| Outside issues/week | 0–50 | 0 | 0–0 | 0.015 (3) |
| Outside PRs/week | 0–40 | 0 | 0–1 | 0.029 (3) |
| Residents assigned `town.review` | 1–10 | 7 | 7–7 | 0.032 (2) |

Training loss was **1.105**. The two boundary estimates are a warning:
resident coding already produces a large early PR burst and persistent
backlog. Adding outside arrivals can worsen several objectives even though
the fit misses all new issues. Zero is not an estimate of real community
participation. Only two candidates were within 5% of the sampled loss span
above the best. The identifiability score measures how much of the search
range that set excludes (zero for flat matched responses, null without
support). Narrow ranges here do not establish identification or represent
confidence intervals. Roster size also changes which residents review.

Held-out losses below average three fresh paired seeds per repository,
scored separately to avoid stitching time series together. Constant uses
each training mean every day; weekday uses the training mean for each
weekday. Both are count forecasts only. Lower is better. Change is fitted
minus default; intervals resample seed pairs, not repositories.

| Holdout | Default | Fitted | Constant | Weekday | 95% paired change |
|---|---:|---:|---:|---:|---:|
| got | 1.200 | 1.215 | 0.737 | 0.737 | −0.001 to 0.032 |
| runner-images | 1.435 | 1.415 | 0.841 | 0.586 | −0.073 to 0.014 |
| dependabot-core | 1.296 | 1.264 | 1.333 | 1.328 | −0.073 to 0.018 |

The fit improved PR arrival error on both active holdouts. Backlog
error worsened on runner-images and got; merge error worsened on
dependabot-core. Even the quiet window accumulated simulated backlog.
The [per-seed failure report](results.json) separates threshold violations
from unavailable comparisons. No fitted run cleared every threshold.

## Interpretation and data quality

- Practical screening limits, not significance tests: Wasserstein at most
  25% of the observed mean floored at one unit, KS distance 0.20, absolute
  differences of 0.30 for Pearson correlations and lag-one autocorrelation,
  0.20 for burstiness and 0.10 for author HHI. Burstiness is the difference
  between sample SD and mean divided by their sum. These tolerances are
  assumptions, not validated tolerances for deployment.
- Full diagnostics include quantiles and descriptive 95% percentile
  intervals for means from 1,000 seeded bootstrap draws. Daily blocks use
  floor square root of sample size capped at seven; other samples assume
  independent units. Five days, three seeds, repeated authors and
  unresolved PRs sharply limit precision. Undefined comparisons and
  failure to reject a hypothesis are not evidence of validity.
- Search sees visible creations, not deleted work. Final close timestamps
  cannot reconstruct reopen intervals. Merge probability conditions on
  resolved PRs. Review latency excludes unreviewed PRs rather than
  assigning zero. Missing details are not negative reviews. Snapshot
  sizes and commit counts are excluded for known post-window updates;
  commits minus one is a revision proxy, not a count of pushes.
- Actions coverage is the first (newest) page only, e.g. 100 of 2,500
  reported runs for dependabot-core. Latest-attempt start to last update
  approximates duration; cancelled and neutral conclusions do not enter
  failure rates. All workflows are included, not just required CI.
  CI, revisions, sizes, bot mix and within-week seasonality are descriptive,
  not independently fitted or validated. Longer windows, better coverage
  and fresh holdouts are needed before further model selection.

## Optional recollection

With authenticated `gh`, run `node scripts/empirical/collect.mjs 5 > "$out/cohort.json"`.
Use `100 --full` instead of `5` for up to 100 detailed PRs per repository
and retained joint samples, interarrival gaps, UTC hour/weekday counts
and complete-pair correlations. Run the offline command on that file.
Live results may change. The collector checks public visibility, rejects
incomplete or over-100 search results per item type and samples evenly
spaced ranks in creation order. Review pages reaching 100 are treated as
missing. It exports no names of contributors, stable actor keys, item
numbers or text. Keep detailed samples local: timing and rare combinations
can still identify activity. The committed benchmark keeps only the
columns and coverage summaries needed for analysis.

For authorized historical mining, pass `empirical: true` to
`mineRepository` in [replay-github.mjs](../../scripts/replay-github.mjs)
with UTC midnight boundaries. Use only its `observations` member, never
the replay payload, for analysis. It projects the same REST fields from
issue lists, PR details, timeline reviews and run pages without additional
requests. The ordinary replay path is unchanged. Neither extraction path
replays observed decisions into the simulated town.
