# Reading community health

`world.playbooks.organization()` returns `null` without the organization model.
Otherwise `metrics` describes the snapshot at `now`, in simulated time.
`organizationMetrics(snapshot)` derives the cross-section without advancing
the town or supplying scores to its actors. Rates are fractions, not percentages;
an empty denominator or no observations gives `null`, not zero. These are
descriptions of simulated behavior, **not** estimates of real contributors'
skill, reliability or intentions.

## Who joins and stays?

The population is registered humans (residents and outsiders, not agents).
Registration includes unsuccessful onboarding attempts. An available human
is neither dormant nor departed. Participation starts at `first`, the first
recorded non-merge activity, including reports, reviews and community work.
Consequently a contributor need not be a PR author.

- `acquisition` counts registered humans; `activated` counts those who
  participated, and `activation` is their fraction. Of the activated,
  `active` are available, `dormant` are temporarily inactive and `departed`
  have permanently left. `retention` and `churn` divide active and departed
  respectively by activated. These are cumulative shares, not weekly hazards;
  they need not sum to one. `cohorts` repeats these fields by zero-based
  `week` of registration. Younger cohorts have had less time at risk.
- `survival` is a Kaplan–Meier curve from **first participation** to permanent
  departure. At each distinct duration `days`, `atRisk` precedes `departed`
  events and `censored` observations. Multiply prior survival (initially 1)
  by `1 - departed / atRisk` before removing both groups. Humans still in
  the town, including dormant ones, are right-censored at `now`.
- `firstContributionDays`, `firstMergeDays` and `independentDays` average
  elapsed days **from registration** among those reaching each milestone
  (`activated`, `merged` and `independent` people, respectively). They are
  conditional means, not survival-adjusted. First observed entry to `core`
  proxies sustained independent productivity: the engine records a merge
  threshold, not unaided work. People who bypass this stage or whose 24-entry
  career log might have rolled over are not counted for this proxy.
- `newcomers` counts active contributors registered less than 30 days ago;
  `returning` counts active contributors who have reengaged after dormancy.
  These groups can overlap. `reactivationRate` is the fraction of ever-dormant
  humans who ever returned. `promotionRate` is the fraction ever promoted
  among humans with at least two PRs and one merge (the invitation threshold).
- `maintainers` counts available role holders, even before first participation.
  `maintainerReplacement` is the fraction of resignations and departures
  while holding office matched to promotions at or after the vacancy. Each
  promotion fills at most one existing opening; role loss precedes promotion
  on ties. This measures headcount replacement, not handoff quality. It is
  unavailable when a full career log makes the role history ambiguous.

## Where is knowledge at risk?

Each tracked repository/domain/region path counts once. An expert is an
available human with retained path skill **at least 0.3**. Neither stale
skills for evicted paths nor agent knowledge substitute for human coverage.

- `coverage` and `redundancy` are shares of all paths with at least one
  and at least two experts. `criticalDependencies` lists `{path, owner}`
  for paths with exactly one. `truckFactor` is the fewest people whose
  loss would uncover **another** path: minimum positive expert count,
  zero if none are covered and `null` if there are no paths.
- `concentration` is the Herfindahl index (sum of squared shares) of expert
  assignments by human. A sole expert scores 1; specialists can yield low
  concentration but no backups. Read it alongside redundancy.
- `documentation` is the share of paths with an explicit documentation
  source, not tests, decisions or other artifacts. `freshness` averages
  retained source strength on those paths; it includes initial accuracy,
  age and version changes, not the probability of successful retrieval.

## Who works together?

The directed graph uses active contributors, including isolates. A tie
requires retained `collaboration >= 0.1` (half the first positive increment).
It is not enough to have encountered someone.

- `density` divides ties by possible directed non-self pairs; `reciprocity`
  is the fraction of ties with a reverse tie. `centralization` is Freeman
  in-degree centralization: sum of deficits from maximum in-degree divided
  by `(active - 1)²`. `fragmentation` is the fraction of pairs in different
  weakly connected components, computed from component sizes.
- `persistence` is the fraction of ties with at least seven days between
  first and latest contact, not continuous engagement. `mentoring` is the
  fraction of active contributors with an incoming mentorship weight of
  at least 0.1 from another active contributor. `newcomerIntegration` is
  the fraction of newcomers linked in either direction to an established
  contributor. Edge eviction and decay can remove past contacts.

## What does the evidence support?

Use active humans and pooled (`*`) rows with positive decayed evidence.
Domain rows would double-count the same observations. `evidenceCoverage`
is the fraction of people with evidence. `reputation` and `uncertainty`
average posterior means and standard deviations respectively, first across
observed criteria per person, then across people with evidence. Missing
evidence is not a confident negative judgment.

- `reputationConcentration` is the Herfindahl index of public standing,
  here the person's average `mean × confidence` across observed criteria
  (zero visibility without evidence). `newcomerDisadvantage` is the positive
  part of established minus newcomer mean visibility. Both groups and some
  evidence must exist. This descriptive gap does not control for tenure,
  task mix or opportunities and cannot identify discrimination.
- `trustCalibrationError` averages absolute differences between each
  directed trust value and its target's observed reliability success share
  in **that domain**, across `trustComparisons` matched active-person edge
  domains, including non-collaborative contacts. `reputationError` compares
  pooled delivery posterior to lifetime merged/opened PR fraction across
  `reputationComparisons` authors with both measures and valid counts.
  Lower is closer in each case. These are in-sample proxies: observations
  overlap, merges depend on reviewers, open PRs can still merge, and the
  snapshot has neither independent competence labels nor pre-outcome beliefs.

The snapshot wrapper adds `expertiseRecovery` and `evidenceRecovery` using
weekly history and the current observation of `coverage` and `reputation`.
`loss` is the gap below the retained peak, `recoveryDays` the last completed
interval from first observed decline to regaining that peak, and
`belowPeakSince` the simulation timestamp (seconds) of an ongoing decline.
These are aggregate, sampling-dependent changes: roster and path turnover
can change the denominator. A cross-section alone cannot reconstruct past
losses, exact recovery times or changes between samples. A disabled submodel
can also leave no recorded skills, ties or evidence; compare like settings.
