# Can we predict how many people will review a PR?

**Not reliably.** On both active holdouts, a two-rate participation model
tied a simple frequency table. The default synthetic town missed every
observed first-review time bin with positive mass. This is a negative
result about **observable review activity**, not a test of what people
thought. Neither the town comparator nor the count model runs the new
decision protocols. The [literature and hypotheses](deliberation-literature.md)
explain what evidence would be needed to distinguish those mechanisms.

## Reproduce without credentials or network access

```sh
node --test test/deliberation-validation.test.mjs
node scripts/deliberation-validation.mjs --frozen --town
```

The [evaluator](../../scripts/deliberation-validation.mjs) defaults to the
archived [cohort](cohort.json); omit `--town` to skip simulation. Results
below used Node 26.13.1, the runtime available for this check. Use the
repository's recommended Node version for new runs.

**Measured.** The [existing benchmark](README.md#population-and-split)
sampled public GitHub REST creation cohorts on 2026-12-18. Train on
expressjs/express and cli/cli, 2–6 November 2026 UTC; evaluate separately
on sindresorhus/got, actions/runner-images and dependabot/dependabot-core,
9–13 November. Both repository and time change. These holdouts have been
published before; this is a retrospective comparison, not blind confirmation.
No tuning uses the later counts.

| Window | Distinct reviewers: 0 / 1 / 2 / ≥3 | First review: <5 / 5–<60 / ≥60 minutes | Merged / closed unmerged / still open |
|---|---:|---:|---:|
| express | 5 / 0 / 0 / 0 | 0 / 0 / 0 | 0 / 6 / 0 |
| cli | 0 / 3 / 2 / 0 | 2 / 2 / 1 | 14 / 6 / 10 |
| got | — | — | — |
| runner-images | 0 / 2 / 2 / 1 | 4 / 1 / 0 | 19 / 4 / 7 |
| dependabot-core | 0 / 2 / 2 / 1 | 2 / 3 / 0 | 15 / 3 / 36 |
| **Synthetic**, three pooled default-town runs | 47 / 18 / 0 / 0 | 0 / 0 / 18 | 16 / 0 / 49 |

The [projection](../../scripts/empirical/observations.mjs) counts distinct
non-author submitted reviewers through closure or cutoff, including
automation. Review data cover **10 of 36** training PRs and **10 of 84**
holdout PRs (at most five sampled per repository). The 100 missing review
histories are not zeros. Latency is opening to first such review **given
one occurred**. It excludes unresolved waits. An observed zero reviewers
means none by cutoff, not permanent nonparticipation. Outcome covers all
created PRs including right censoring. No PRs opened in got; its scores
are `null`, not perfect. The source does not link these marginal arrays
to each other. Do not join them by index.

**Synthetic comparator.** `--town` calls the existing five-day
[playbook benchmark](../../scripts/empirical/benchmark.mjs) with no overrides
and seeds `test-a`, `test-b`, `test-c`. It pools **new** simulated PRs,
not initial stock, using final backlog for still open. It does not sample
only five reviews or reproduce GitHub's automation mix, permissions or
clock resolution. Its timing error is not a per-person response estimate.
In particular the design study's review *effort* is not first-review
*elapsed time*, nor is a proposal ballot a GitHub review.

## Fit, ablations and sensitivity

**Assumed.** As a low-dimensional alternative to the pooled training
frequencies, let a PR get a first reviewer with probability `p`, then
another distinct reviewer with probability `q` at each step. This yields
`[1−p, p(1−q), pq(1−q), pq²]` in the four count bins. This geometric
tail is a simplifying statistical assumption, not an assignment rule.
For counts `[z,a,b,c]`, let `s=a+b+c`. Binomial maximum likelihood gives
`p=s/(z+s)`, `q=(b+2c)/(s+b+c)`: ≥3 records two successful continuations
but no observed stop. `q` is unidentified without a start. Ablate the
distinction between starting and continuing by tying both rates to
`(s+b+2c)/(z+2s+b+c)`; alternatively disallow additional reviewers.
There is no analogous ordering assumption for outcome or time bins.

**Inferred.** `p=5/10`, `q=2/7`, tied rate `7/17`. Scores are total
variation distance `½ Σ |observed share − predicted share|`, from zero
(same binned distribution) to one (disjoint); no weights mix endpoints.

| Endpoint | Holdout | Pooled frequencies | Two rates | Tied rate | No additional reviewer | Default town |
|---|---|---:|---:|---:|---:|---:|
| Reviewers | runner-images | .500 | .500 | .588 | .600 | .723 |
| Reviewers | dependabot-core | .500 | .500 | .588 | .600 | .723 |
| Time | runner-images | .400 | — | — | — | 1.000 |
| Time | dependabot-core | .200 | — | — | — | 1.000 |
| Outcome | runner-images | .244 | — | — | — | .521 |
| Outcome | dependabot-core | .389 | — | — | — | .087 |

Leaving out express changes the reviewer score to .314 (two rates) vs
.200 (frequencies); leaving out cli changes both to 1.000 and leaves no
training latency. These are sensitivity checks, **not confidence bounds**.
Both active holdouts have the same reviewer counts; five observations per
window cannot distinguish small effects. Even on training data the share
reviewed by cutoff among *all* PRs is only bounded by 5/36 to 31/36
without assumptions on missing reviews. If a response required both
exposure and action, `p=.5` fits exposure/action pairs `(.5,1)` and
`(1,.5)` equally well. Reviewer counts identify neither variable, much
less expertise, trust, dissent, independent evidence or consensus. Changing
those NPC parameters until review counts match would not identify them.

## Optional local comparison

```sh
node scripts/deliberation-validation.mjs --frozen model.json ablation.json
node scripts/deliberation-validation.mjs observed.json model.json ablation.json
```

The first file replaces the cohort with an array of anonymous, half-open
UTC windows. Each subsequent file is **one histogram object**, e.g.
`{"comments":[2,3,1,4]}`, representing one synthetic arm across matched
seeds. Example input below is invented solely to show the format:

```json
[
  {"split":"training","start":"2025-01-01","end":"2025-02-01","counts":{"comments":[4,3,2,1]}},
  {"split":"validation","start":"2025-02-01","end":"2025-03-01","counts":{"comments":[1,3,3,3]}}
]
```

Supply nonnegative integer counts, not probabilities. `reviewers`,
`participants` (distinct public commenters), `comments` (public issue
and inline review comments), `rounds` (distinct heads with a non-author
review), `revisions` (post-opening head updates) and `reopens` (reopen
events) all use 0/1/2/≥3 per PR. `responseMinutes` (first non-author
comment) uses the same conditional bins as `reviewMinutes`. `outcome`
uses the table order. Omit unavailable metrics. Tests reject extra fields,
invalid counts and overlapping training/validation periods. Validation
rows and synthetic scores follow input order; `omit*` omits each training
window in turn. Only count endpoints use the two-rate alternative.

Aggregate **before** import. Provide no actor, repo, item or message
identifiers, text, traces or exact timestamps; suppress rare slices upstream.
Schema checks do not guarantee anonymity or disjoint projects. Freeze
exposure, inclusion of bots, observation horizon, bins, held-out projects,
decision policy and seeds before looking at later data. Report coverage
and missingness alongside any comparison. The archive lacks comment trees,
actual review rounds, reopens, pushes, argument sources, decisions and
long-term quality. Commits minus one cannot stand in for discussion rounds.
For those questions use new authorized aggregates and fresh validation
windows; for private beliefs use controlled synthetic contrasts only.
