# Learning Dividend: historical checks and policy search

The [model](learning-dividend.md) asks whether the **same enterprise** benefits
from learning. Historical records can constrain the model, not identify that
counterfactual. The two runnable decision recipes below use **synthetic**
inputs, **not** an estimate of any customer's return.

## Reproduce

Use Node 26.15.1+ in a built checkout (`npm run build`). All commands run
locally. Results go to stdout; no collection, upload or policy installation.

```sh
node scripts/empirical/learning-example.mjs | node scripts/empirical/learning-calibration.mjs -
node scripts/empirical/learning-calibration.mjs private-panel.json
node scripts/study.mjs forecast spec/empirical/learning-forecast.json --jobs 2 --optimize > projection.json
node scripts/study.mjs optimize spec/empirical/learning-optimization.json --jobs 2 > proposal.json
node scripts/study.mjs optimize --replay proposal.json --jobs 2
node scripts/study.mjs forecast --replay spec/empirical/forecast/v1/learning.json --jobs 1
node scripts/study.mjs optimize --replay spec/empirical/optimization/v1/learning.json --jobs 1
node --test test/learning-calibration.test.mjs
```

The second command is optional. Keep private input and outputs outside
version control. The [invented example](../../scripts/empirical/learning-example.mjs)
prints the complete import format. Its three training cases give a crude
repeat-minus-first contrast of −3 elapsed hours but −26 after matching
two cases. The two recurrence settings tie. Neither is identified; the
exercise tests the pipeline, not software productivity.

## Historical evidence

The [adapter](../../scripts/empirical/learning-calibration.mjs) reads the
[reconstructed enterprise's v2 receipt store](reconstructed-enterprise.md#import-contract-local-receipts-v2)
as `store`. Use authorized, minimized exports. Keep a private study key for
ingestion; the example's public key is for fictional data only. Use one
predeclared unit per **investigation**, not one row per comment, failing job,
consumer of a shared failure, retry or explanation. Include abandoned and
open cases. Do not use a sample of published postmortems as the risk set.

* Map an audited maintenance investigation to an enterprise `arrive` of
  kind `incident`. Supply one intake `labels` entry encoding a stable
  symptom/family, and initial `priority` for severity. Use versioned workflow
  changes, failed runs and linked repair PRs to audit these codes. An alias,
  coincidental text match, common dependency or repeated job alone does not
  prove common cause. Missing or ambiguous labels remain unclassified.
* `diagnoses` contains at most one adjudication per opaque incident object
  `id`: `at` is verified resolution time (including any correction),
  `observedAt` the receipt time, and `hours` actual recognition and diagnosis
  labor. Both clocks are UTC hours. `source` is the earlier diagnosed
  incident whose lesson was **applied**, `null` for verified independent
  work, omitted if unknown. `correct` is an independently checked outcome
  of that application. A link, view or successful job is not validation.
  Require a source within the study population, not one in a protected
  holdout. Preserve original receipt times, not retrospective backdating.
  Optional `maintainer` is a stable opaque assignee ID, `edits` a non-empty
  set (JSON array) of distinct normalized maintenance hunk IDs, and
  `workerRelease` a deployment ID attributed to this case (explicit `null`
  if none). Include a deployment only after its evidence becomes observable;
  date the composite adjudication accordingly. Keep all three identifiers
  private. `checks` reports elapsed and labor means by encounter among
  diagnosed cases in this window, a within-assignee comparison, the mean
  Jaccard overlap of successive non-overlapping edits to the same signature,
  and elapsed time from source diagnosis to verified cross-site application.
  The latter is conditional on adoption; count unreached repositories as
  censored, not instantaneous adopters. Only fit investigator concentration
  and unique worker releases when their respective fields are complete.
* `training` and each `holdouts` entry specify half-open `start`, `end`,
  pseudonymous `repositories`, whole 4–4–5 fiscal `months` (1–36, starting
  at a quarter boundary) and unique simulation `seeds`. Optional `ownership`
  contains matching `start`, `observedAt` before cutoff and observed
  `repairHours`, `versions`, `support` or `upgradeLatency` summaries per the
  [ownership adapter](../../scripts/empirical/ownership.mjs). Omit unsupported
  series; don't attribute periods without workflow history to zero change.
* Set `settings` to the historical ownership, staffing, intake and learning
  policy. `bounds` gives integer pairs for uncertain mechanisms (recurrence,
  transfer, quality, turnover, misleading signals, evolution or memory
  half-life); `trials` caps exploration and local refinement. Keep decisions,
  measured workload, future shocks and prices out of the fit.

**Observation and selection.** Reconstruct only the chosen repositories
and information known strictly before the cutoff. Preserve late reports as
unseen, unresolved durations as right-censored, carry-in cases as delayed
entries and abandonment as a competing exit. `timeToDiagnosis` uses the
existing product-limit estimator and preserves unresolved tail mass.
Inspect `selection` counts, missing family and attribution, repository
coverage, anomalies and conflicts. Incomplete arrival coverage, anomalies
or conflicts suppress incident targets. Missing resolutions or carry-in
suppress incident totals; elapsed means are conditional on a recorded
resolution, **not** censoring-corrected means. First means first observed
in the accessible history; left-truncation can hide prior experience.
Short windows, selective reporting and informative censoring can all bias
estimates. Compare matched observation windows, vary coverage and repeat
with longer follow-up before trusting a pattern.

**Targets and confounding.** Compare elapsed first and subsequent diagnosis
hours separately from labor, duplicate effort on repeats with no reuse,
application, transfer between repositories and correct/incorrect counts.
Contrast naive repeat-minus-first with the case-count-weighted difference
within repository × family × intake priority strata containing both.
Report unmatched cases, not a fabricated zero when there is no overlap.
Team skill, parallel initiatives, incident difficulty, workload, survivor
selection, maintenance drift and documentation decisions can still explain
the association. Review handoffs, owner departures, retained documentation,
training effort, customer impact and automated-worker changes need their own
dated evidence. Do not infer them from author counts, PR latency, a log-in,
or disappearance from Git history.

For GitHub and Actions, link each workflow modification to its parent
revision, failed check signature and first subsequent passing run. Measure
recurrence per eligible run *after* that pass; distinguish repeats while
still broken. For CAO and UAS use campaign and worker revision, target,
dispatch and outcome receipts. Collapse retries and distinguish a worker
release from a consumer pin update. Measure deployment frequency per
active worker-month, not per attempted run. For a diffusion curve, use all
eligible repositories as the risk set from verified discovery to first
verified deployment, accounting for retirement. For turnover use confirmed
owner exits divided by active leads at quarter start and follow the same
artifact IDs across succession. Missing roster, deletion, linkage or
eligibility evidence makes these additional audit targets unknown; the
adapter does not manufacture them from a correlation in logs.

**Validation.** Fit on training targets alone, equally weighting absolute
errors divided by the larger of one, observation and simulated mean.
Unobservable model means incur loss one. Inspect per-target errors,
near-optimal ranges and sensitivity, not just the winner. Before reading
evaluation outcomes freeze predictions for disjoint future windows or new
repositories of equal size and duration, with fresh seeds. Compare to
persistence (`persistenceError`), inspect `missing` and do not interpret
an empty intersection as a win. Simulations start from the declared
portfolio, not inferred private memories. This is a window-level check,
not a replay of individual incidents. Reject a poor fit; retire inspected
holdouts. To project a credible fit, copy supported mechanism values into
the forecast's `fixed`, removing the corresponding `factors`; alternatively
use a predeclared empirical mixture of plausible settings. Record provenance
under `calibration` when using `kind: "calibrated"`. Sampled ranges are
not posterior probabilities.

## Decision design and illustrative results

[Forecast](learning-forecast.json): compare federated with no new learning
under the same CAO migration and native execution. Six randomized blocks
each contain two Latin-hypercube points and two inner replications; arms
share population and environment seeds. Inspect months 3/6/12, downside,
the separate stale-advice stress, and contrasts in staffing, policy,
validation and refresh. The 193 trajectories are **not** 193 independent
enterprises. `--optimize` separately evaluates up to three local suggestions
on fresh panels, penalizing lower-tail losses and constraining the probability
of over three incorrect uses. It does not run the hill climb.

[Hill climb](learning-optimization.json): start from staffed federated
learning with automation and worker improvement enabled. Probe each axis,
then make local moves with two starts (32 challengers). Change knowledge
scope, staffing, documentation, training, automation, validation, refresh,
specialization, competing explanations, retirement or trust. Never optimize
lesson counts, observed task difficulty or random seeds. Rank by discounted
net benefit less terminal unserved labor liability in dollars. Require
positive paired score bounds and no adverse paired bounds on benefit,
repository-hours down, product hours, useful outputs, the ownership
clean-work proxy or incorrect applications. The latter measures observed
harmful reuse, not all defects.

Use four development replications, six validation draws with churn and
eight unseen draws each crossed with expert loss, stale guidance and a
shared outage. Only the frozen finalist and baseline reach these later
panels. Inspect `proposal.comparisons` by cohort, failure seeds, paired
bootstrap intervals and the Pareto set. Resample whole matched enterprises,
not the three stress cases independently. With so few blocks, intervals and
tail estimates are descriptive. Report rejection even when mean value rises.

In a development run of the synthetic recipes, the month-12 forecast
contrast was **−$11.9k** (paired interval −$18.7k to −$5.1k).
The 192-trial search selected `none` against its more expensive federated
baseline but **rejected** it: the held-out score rose $36.6k on average
(paired interval $20.1k to $52.8k), yet under the shared outage it
delivered 39.5 fewer useful outputs and added 37,128 repository-hours
of exposure. These are different comparisons, not independent evidence
for disabling learning. Never deploy a proposal from this screen.

## Software evidence informing the checks

* [Bacchelli & Bird, ICSE 2013](https://doi.org/10.1109/ICSE.2013.6606617):
  review supports understanding and knowledge transfer as well as defect
  detection. Observe application and outcome separately from discussion.
* [Faraj & Sproull, Management Science 2000](https://econpapers.repec.org/RePEc:inm:ormnsc:v:46:y:2000:i:12:p:1554-1568):
  expertise coordination in software teams motivates separating access
  to specialists from expertise stock and testing congestion.
* [Herbsleb & Mockus, TSE 2003](https://herbsleb.org/web-pubs/pdfs/Herbsleb-Empirical-2003.pdf):
  distributed modification requests differed in time and coordination
  demands. This motivates checking case mix, not a fixed transfer bonus.

None of these studies supplies the simulation's numerical rates or a causal
estimate for the proposed platform.
