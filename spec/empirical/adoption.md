# ODD+D: software use and demand

## Purpose and boundaries

Can a release attract enough users to overwhelm the people maintaining
it? Can a team ship faster while fewer users stay? The
[paired study](price-of-success.md) tests these questions. The
[evidence review](adoption-literature.md) identifies observations that
could discriminate between mechanisms. **All rates, coefficients, costs
and starting populations here are synthetic assumptions**, not estimates
from GitHub. A user is one unit of the configured addressable market,
not a GitHub account, star or installation.

### Delivery and adoption: three distinct ledgers

| Observation | Boundary | Not evidence of |
 --- | --- | --- |
| `world.economy().adoption` | A factory safe output takes effect at its destination. A decision on that output is recorded separately. | A release, installation or satisfied user |
| `world.playbooks.delivery()` | The team's simulated work and delivery score | Acceptance of a safe output or access to a capability |
| `world.playbooks.adoption()` | Market discovery, trial, use and response to the editions actually available | A human decision on a workflow output or attributed operational value |

The [gh-aw reference](https://github.github.com/gh-aw/reference/delivery-adoption/)
and [rule registry](https://github.com/github/gh-aw/blob/main/pkg/lifecycle/rules.go)
(`gh-aw-adoption-v1`) distinguish dispatch, applied effect and output-specific
decision. A preview, staged request, failed or skipped handler, or successful
run alone is not delivery. For proposals the decision concerns the **exact**
delivered issue or PR. Some publication, delegation and mutation rules
accept at delivery. Fallback is not verified human acceptance. Pending,
unknown and not-applicable outcomes are not rejections.

RepoTown's [factory ledger](../../skills/repotown/references/city.md#ai-credits-economy)
simulates a first decision. It does not implement GitHub actor verification,
all automation and legacy categories, reversals or survival windows.
Its decided denominator is adopted plus rejected. A factory PR can be
accepted at merge, wait behind a deployment freeze and then reach only a
canary. Conversely, users can file issues without any factory running.
Neither `deliveredValue` nor `realizedValue` below satisfies gh-aw's
independent measurement, attribution and survival requirements.

## Entities, scales and initialization

Omit `game.simulation.adoption` or use `null` to disable. `{}` starts on
the first assignment in a simulated town. It enables the existing
[community](../community-model.md) and [organization](community-resilience.md)
if absent, with no scheduled outside arrivals or random departures by
default. No live-repository playback, GitHub API or per-user timer is
involved. The authoritative board owns decisions; multiplayer clients
receive ordinary lots, not a second population or private board.

The [settings](../../src/engine/playbooks/adoption-settings.js) define
integer ranges and defaults. Allocate 10,000 people, 5% initially active,
by cumulative rounding of relative weights. Each cohort has one primary
need, a routing class, ability, intensity, risk tolerance, switching
friction, reporting and contribution propensities, and activation, churn
and return scales. Default occasional, active, power, enterprise and
downstream profiles have weights 35:35:15:10:5. Profiles are not stages:
an enterprise user can be in trial. Potential, trial, active, dormant and
former stocks always sum to cohort size. Initial beliefs are satisfaction
0.6, expectation 0.65, confidence 0.5 and zero frustration.

## Processes and scheduling

1. Ordinary board and workflow events change work in progress. Merging a
   mapped PR updates **the next edition**. A mapping targets its ID,
   closing issue or completed feature stack. A report carries its own
   mapping; duplicates do not introduce a second fix. An edition records
   the latest responsible PR and issue per capability. Initial availability
   is 100% for core, zero for export and 50% for API. Features enable,
   deprecations withdraw, breaking changes remove compatibility and
   compatibility fixes restore it. Bug fixes add 5 quality points and
   regressions subtract 30, with half the change's reliability deficit
   deducted. Documentation and support changes add 15 points. Clamp to
   the unit interval.
2. Without an airport, a published release or the next configured package
   day (default every three days, only with new merges) promotes the
   edition. With an airport, publication is an announcement, not activation.
   Builds capture an immutable edition at dispatch. Failed builds, held
   deployments and unexposed cohorts do not receive new capabilities.
   Weight actual routed versions by requests **before** the gate reviews
   them, including aborted canaries. Rollback restores the previous edition.
   Every quarter-hour sample contributes even when batched by the worker.
3. At each board midnight after community settlement, process feedback,
   discovery and experience on the old stocks, then transition and
   generate demand. Rotate the first cohort each day. Discovery, usage,
   lifecycle, reporting and author streams are keyed by seed, repository,
   day, cohort and channel. Round expected counts stochastically with a
   uniform draw, not a binomial draw per person. This conserves integers
   but understates within-cohort variance. There is no imposed growth curve.
4. Actual assignments, responses, reviews, CI, merge and publication close
   the loop. No population transition grants approval, fixes a failure or
   promotes an author. The next daily observation can reflect a response
   before it reflects a fix.

## Decisions, learning and interaction

**Discovery.** Apply `1 - exp(-hazard)` to remaining prospects, discounted
by `1 - competition/125`. Hazard is `(organic * outreach + imitation *
peers) / 10000` per day (defaults 150 and 2,200). `bass` uses cumulative
reach as peers, `independent` uses zero and `network` uses 60% own-cohort
and 40% market active shares, weighted by reputation from satisfaction and
response. This is mixing, not an explicit social graph. Outreach combines
documentation, onboarding, announcement intensity and extra channels
for `enterprise` and `downstream`. Competition is an outside option, not
a simulated second repository.

**Experience.** Daily visit probability is `1 - exp(-intensity/50)` for
active users; trial users evaluate daily. Fit is availability times
compatibility. Reliability combines intrinsic quality and actual request
success; performance penalizes latency above 100 ms and overload. Utility
weights fit, reliability, performance, usability and documentation at
36%, 24%, 12%, 13% and 15%, less price/500 and switching/1,000. Delivered
value is sessions times fit; realized value discounts this by reliability
and utility. Both are cumulative synthetic session equivalents, not money.

**Retention.** Expectations move 6% toward experienced utility, satisfaction
30% and confidence 20% toward reliability. Disappointment and failures
accumulate as frustration with 72% carryover. Assignment or linked work
can restore confidence; unanswered and declined reports hurt, with the
total daily feedback bounded to six points each way. Cohorts do not see
latent faults directly. Preferences combine satisfaction, confidence,
onboarding and competition. Trials can activate or reject, active users
can lapse depending on frustration, tolerance and switching costs,
dormant users return or leave, and former users may retry after publicity.
See the [transition functions](../../src/engine/playbooks/adoption.js)
for exact probabilities and ordering.

**Demand.** Intrinsic failures, missing capabilities, incompatibility,
documentation gaps and support needs can overlap. Recognition depends
on ability. Reporting depends on cohort propensity, `reporting`, recent
releases (40% carryover) and recent reports (45% carryover plus 0.06 per
filed issue, capped at one). This is a discrete excitation hypothesis,
not a fitted Hawkes process. Group by problem type and capability, attach
reactions and subscriptions to open originals, and let some users file
duplicates. A willing, capable reporter may submit a linked outside PR
through the ordinary author, review, patience and contributor lifecycle.
Repository reputation, learning, relationships and promotion still use
the existing organization model. `exogenous` records experience but only
schedules outside arrivals; `endogenous` replaces those clocks; `hybrid`
runs both. `community().arrivals` counts only scheduled arrivals.

**Operations.** Load per 15 minutes is the sum of `(active + trial/4) *
intensity/100`, rounded once. Capacity starts at 10,000. Multiply the
airport failure intensity by one plus squared excess load ratio (excess
capped at ten). The daily cost index is `(96 * load + 4 * capacity) /
1000000`, not a charge to AI Credits. The rollout policy controls the
standard/batch request split. Within each route, exposure is shared.
Exclude the production component from ordinary bug reports. At resolution
estimate contacts from actual failures during the detected incident,
apportioned by cohort load and capped by users, recognition and reporting.
Record them as `incidentReports` on the **one** reliability follow-up, not
new issue lots. This proxy can miss failures before detection.

**Management.** [Product decisions](../../skills/repotown/references/playbooks.md#model-software-adoption)
change offer scores or package cadence, or reserve two resident-hours.
They compete with existing jobs, meetings, on-call work and knowledge
investments. Infrastructure adds 50% capacity; other completed investments
add 15 points. There is no automatic policy selection or free staffing.

## Observation, bounds and validation

- `playbook:adoption` carries a daily point and metrics. `snapshot().adoption`
  adds cohorts, five satisfaction bins, capability use, reports and history.
  Velocity is daily net active change; saturation is the fraction ever
  reached. DAU counts visiting active users before transition. WAU and MAU
  estimate distinct visitors assuming independent visits over 7 and 30
  days on the current pre-transition active base. Survival multiplies
  daily non-churn fractions by profile, weighted by market size overall;
  it is not longitudinal tracking of individual acquisition vintages.
- Counts of visits, failures, recognized problems, filed reports and
  nonduplicate work are different units. `latentDefects` and
  `reportedDefects` count imperfect live capabilities without and with an
  outstanding bug report. Silent churn sums positive daily cohort churn
  minus filed issues, floored at zero per cohort. It is a lower-bound
  proxy, not linked exit interviews. Abandonment counts trial rejection
  and permanent exits per acquired or initially active user, including
  repeat spells. Zero denominators yield zero in product metrics.
- Stars and watchers are stocks with separate departure draws. Downloads
  include upgrades, installations depend on onboarding, and forks depend
  on activation and technical propensity. Conversion counts representative
  PR authors per acquired or initially active user; returning authors
  have multiple PRs. Representation limits bias conversion downward in
  large markets. Reports and non-feature maintenance seconds per active
  user use cumulative numerators. Pressure compares two hours per open
  original with mean daily team capacity, not measured completion time.
- Up to 100 million people, 16 profiles, 32 capabilities, 128 change
  mappings, 16 representative identities per profile, eight new issue
  lots per day and 1,024 report records. `dropped` includes attempted
  filings suppressed by bounds or admission. Keep 90 daily points, 30
  visit counts and 90 survival estimates per group. Dynamic rollout rows
  use at most 512 weighted fault samples each. Town entities, actor memory
  and actual work remain subject to their existing limits.
- JSON board saves retain cohort state, editions and projects. As with
  [other production scenarios](../simulation-extensions.md), a board save
  is not an airport checkpoint. Replay coupled worlds from initial inputs
  and ordered decisions; the rollout journal includes workload commands.
  Run `node --test test/adoption.test.mjs test/net.test.mjs` after building.
  For a load probe use `node test/random-town.bench.mjs --days 30 --seed 42
  --policy '{"adoption":{"population":1000000}}'`. Use the [study grader](../../scripts/price-of-success.mjs)
  for matched seed contrasts, not a single town or the number of users
  as the statistical sample size.
