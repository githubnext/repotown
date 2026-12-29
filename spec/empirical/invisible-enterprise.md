# The Invisible Enterprise · Registered study

## Overview

**Purpose and patterns.** Can a synthetic enterprise estimate active security
debt from the telemetry its employees and governance systems actually receive?
The main comparison evaluates eight estimators and seven decision policies on
matched histories. The prespecified counterexamples ask whether declining
alerts can accompany rising debt, whether a second source is independent, and
whether buying information can outperform spending the same limited budget on
prevention and repair. An observation regime that returns a precise estimate
but misses its nominal interval target counts against that regime. Lower alert
counts alone are not evidence of improvement.

The study is a simulation experiment, not an estimate of any real enterprise.
It operationalizes the questions about invisible debt, instrumentation,
declining alerts, independent measurements, uncertainty cost, measurement
versus repair, and non-identifiability as synthetic outcomes and limitations
below.

**Entities, state and scales.** One worker represents eight repositories with
16 components each, for 128 components. Time is 182 daily steps. Condition
episodes arrive, recur, are discovered, can be remediated, can remain
unverified, or retire with a component. Each active episode has a synthetic
severity from 1 to 5; actual debt is the sum of open severity points and
residual unverified exposure. Condition count and severity debt are distinct:
capture estimators estimate counts, which are scaled by an assumed mean
severity of three for a debt estimate. Credits, investigator-hours,
developer-hours and delivered changes are model units. Repository IDs and
condition labels are synthetic.

**Processes and scheduling.** Initialize the component population and
conditions from a deterministic seed. Each day: introduce or recur conditions;
sample the two baseline sensors; optionally buy audit samples; deliver only
observations whose reported arrival time is at or before the current day;
estimate from the available prefix; make a governance decision; attempt
repairs within budget and capacity; then record outcomes. The 14-day forecast
and retrospective smoother use only measurements available at the current
step. Delayed observations arriving after day 182 are scored as censored only
at the terminal cutoff; they are never fed back into a prior decision.

## Design concepts

**Decisions and emergence.** Policies see observed alerts, observed backlog,
estimates and uncertainty summaries, measurement spending and remaining
credits. Except for the explicitly labelled offline omniscient benchmark,
condition objects, true severity, latent incidence and unseen identifiers
are not decision inputs. The estimator receives opaque capture keys and source
names; event time, repository, family, severity, true status and internal
sequence are stripped before fitting. Keys are seed-randomized and do not
encode condition family or ordering. Public experiment states include
aggregate ground truth for scoring, not as evidence to the estimator.

The fixed-step model separates passive estimation (`closedLoop: 0`) from
closed-loop governance (`closedLoop: 1`). A closed-loop policy may influence
repair work, which changes later conditions and observations. Raw alerts,
observed backlog, estimated mean, upper bound, robust bound, adaptive
measurement and offline omniscience are distinct policies. The omniscient
decision has zero in-sample classification loss by construction; it is a
lower-bound benchmark, not an achievable policy or held-out optimum.

**Historical evidence boundary.** The [Phase 9 Governor results](security-governor.md)
show the fixed one-review-per-staffed-day policy productive and within budget
on all eight 182-day seeds while debt still grew; every seed breached by day
365. The [Phase 10 learning confirmation](digital-immune-system.md) compared
Adaptive/1 with the same Governor without learning: delivery differed by −5.08,
introductions increased by 8.75, repeat hazard by 0.64 and days over budget by
70.75, even as alerts fell by 14.08. These are published aggregate outcomes,
not telemetry for fitting this model. They remain separate retrospective
benchmarks; this study does not reconstruct unarchived day-level evidence or
feed those future outcomes into historical decisions.

## Details

**Initialization.** The 182-day reference recipe runs four matched development
seeds (7, 19, 23, 31) across 27 arms (108 trials). Calibration uses separate
seeds 89, 97, 103, 107 and 109. Held-out validation uses 101, 113, 127, 131
and 137. Structural stress uses 211, 223, 227 and 229. Seeds are uint32,
workloads are generated deterministically, and every arm starts with a fresh
world. No result or seed is replaced after completion.

**Inputs.** All rates, sensitivities, costs, budget limits, severities and
decision-loss weights are pedagogical assumptions. The two baseline sensors
have configurable sensitivity and reporting propensity, 99% specificity,
incomplete coverage, up to 30 days of latency, duplicates, and a shared
outage ancestry. `mcar`, `mar` and `mnar` change availability or reporting;
MNAR suppression is deliberately not identified by the observed data. Audit
measurements use 95% sensitivity, 99.5% specificity, cost two credits and
one-quarter investigator-hour per draw. Repairs cost three credits and one
developer-hour per attempt. A finite shared budget makes information and
repair compete for real simulated resources. Independent audits use a
separate outage ancestry only when configured as independent.

The sampling policies are uniform rotating, randomized, risk-weighted and
adaptive. Risk weights use only previously reported components. Sampling is
with replacement, and the inclusion probability for each sampled component
is retained. The inverse-probability estimator uses only that day's audit
records, deduplicates repeat copies, applies the recorded inclusion
probability, and corrects for the audit sensitivity and false-positive rate.
The ordinary capture estimators do not treat targeted audits as exchangeable
captures; the risk-weighted selection is therefore excluded from their
multiple-source fit.

**Submodels.** The reusable implementation is
[`latent-estimation.js`](../../src/engine/latent-estimation.js). It provides:

- observed distinct-count baseline and two-source Chapman
  capture-recapture, with an explicit no-overlap abstention;
- Poisson main-effects log-linear multiple-systems estimation, with
  convergence status and failure as no point estimate;
- same-day Horvitz–Thompson-style estimation for known audit inclusion
  probabilities;
- a causal Gaussian-approximation state filter, retrospective RTS-style
  smoothing and a 14-step process forecast;
- a seeded sequential Monte Carlo filter with effective sample size and
  systematic resampling;
- repository-level empirical-Bayes shrinkage; and
- an assumption envelope over sensitivity, specificity and reporting ranges.
  The envelope is not a sampling confidence interval and deliberately has no
  point estimate.

The Bayesian filter uses a random-walk count approximation, not a fitted
Bayesian state-space model. The particle model uses Poisson arrivals,
binomial recovery and a Poisson observation likelihood. The log-linear
estimator assumes no source interactions. The hierarchical method shrinks
observed rates but does not estimate a learned population distribution.
Capture-recapture assumes a closed population and independent, homogeneous
detection; this simulation violates closure through arrivals, repairs,
recurrence and retirement, and violates independence through shared outages.
No estimator is guaranteed to identify latent conditions under unknown
sensitivity, selective reporting or an uninstrumented component family.

**Statistical validation.** The model reports absolute and squared debt
error, interval width and coverage, point-estimate availability, particle
effective sample size, information gained per credit, false reassurance,
unnecessary escalation, operational loss and cumulative debt-days. Calibration
and validation seed blocks are disjoint from development and stress blocks.
The held-out recipes are executable selection files:

```sh
npm run build
node scripts/study.mjs run invisible-enterprise --jobs 2
node scripts/study.mjs run public/cracktro/studies/invisible-enterprise-calibration.json --jobs 2
node scripts/study.mjs run public/cracktro/studies/invisible-enterprise-validation.json --jobs 2
node scripts/study.mjs run public/cracktro/studies/invisible-enterprise-stress.json --jobs 2
```

**Executed panels.** The registered recipes completed 213 trials: 108
development, 35 calibration, 30 validation and 40 stress. At day 182, observed
count mean absolute debt error was 22.5 across the four development seeds,
37.2 across five calibration seeds, and 27.4 across five validation seeds.
Capture-recapture error was 23.4 and 39.1 in the first two panels, respectively;
these small seed blocks do not establish a general advantage for either
estimator. In stress runs, the high-prevalence/quiet arm averaged 46.75 alerts
with 286.75 debt, while low-prevalence/visible averaged 65.5 alerts with 107
debt. Suppressed reporting yielded only 25% coverage for its stated assumption
range (actual debt was inside it for one of four seeds). These synthetic
outcomes show why alerts alone and assumption-based intervals can mislead; they
do not calibrate estimates for real enterprises.

The main recipe is
[`invisible-enterprise.json`](../../public/cracktro/studies/invisible-enterprise.json);
its worker is
[`invisible-enterprise.js`](../../public/cracktro/studies/invisible-enterprise.js).
The interactive, blinded measurement challenge is
[`com-invisible-enterprise`](https://githubnext.github.io/repotown/cracktro/#com-invisible-enterprise).
The observable game challenge is deterministic for its seed and withholds its
ground-truth counts until a diagnosis is committed.

## Control-room investigation

Open **Automation control room → [The Invisible Enterprise](https://githubnext.github.io/repotown/invisible-enterprise.html?seed=7)**.
In **Episodes**, pick a report to follow its delivery, daily collection,
assessment and escalation. A direct report → repair edge identifies which
receipt earned a queue slot; the separate decision → repair edge records
authorization. Attempts consume credits but imply neither success nor recovery.
Collection separates receipts by source and delivery day. A point decision
traces only the chosen estimator's inputs: for example, weighted audits use
only today's audit findings, capture-recapture uses static and runtime, and
particles trace the last completed update. Upper-bound and alert policies
trace the retained counts used by those rules instead. A receipt used only
to choose a repair has no path to the assessment. The estimate and range on
the dashboard are context, not additional decision inputs. Duplicates can
appear in collection without inflating the distinct backlog.
Static and runtime checks share an outage path; changing audit ancestry also
changes verification independence in this model.

Commit a diagnosis at the latest observed day, or abstain. The reveal scores
that day's **pre-repair** severity debt against the governor's 26-point limit,
including prior unverified residuals once. Its estimate is the one used for
the decision, before the study's end-of-day filter update. Scrubbing backward
does not allow a new prediction with hindsight. Replay with no audits or
shorter retention to compare the same seed and cutoff against the previous
policy; changed actions can change later evidence.

[`invisibleReplay`](../../src/engine/ecosystem/invisible-enterprise.js)
advances the same synthetic model on demand. `view(day)` returns a detached
prefix, `commit(day, claim)` binds `above`, `below` or `uncertain`, and
`telemetry(day)` exports the observed prefix for the enterprise
[`observe` and `replay`](../../scripts/empirical/telemetry.mjs) pipeline.
The download uses v1 hours (`[0, day × 24)`), with daily review objects and
case aliases assigned only at delivery. Raw reports expire by delivery day;
historical decision summaries and charges remain. The export is incomplete
by design: it never includes pending reports, latent condition IDs, repair
outcomes or grades, even after reveal. This is simulated telemetry, not a
connection to production systems or a refit of earlier studies.

## Limitations

The synthetic prevalence, reporting, cost and severity
parameters are not calibrated to production repositories. Interval coverage
and posterior scores are measured over small seed blocks and are not
probabilities about an actual organization. The state-space filter is an
approximation; the partial-identification envelope is assumption-based, not a
formal Manski bound; SMC is not simulation-based calibration of a correct
posterior; and the risk-weighted policy is only corrected for its recorded
same-day sampling probabilities. Deliberate structural stress is not an
exhaustive misspecification analysis. The separate paired-dashboard challenge
does not supply evidence to the control-room replay.
If an observation contradicts the sensitivity/specificity envelope, the study
marks it infeasible and reports the full population range rather than collapsing
inconsistent bounds to a falsely precise endpoint. Probability metrics are emitted only for the Gaussian approximation to the
Bayesian and particle-filter distributions; their Brier and log scores do not
validate posterior calibration. This study does not refit the Phase 9 or Phase
10 policies: their prior registered results remain separate evidence, and
combining their histories with this model would require an explicit, time-safe
observation adapter rather than treating aggregate results as raw telemetry.

## Research foundations

- Multiple-systems estimation and capture-recapture: Fienberg, *The
  Multiple Recapture Census for Closed Populations and Incomplete
  2k-Contingency Tables* (1972).
- Unseen species and Good–Turing: Good, *The Population Frequencies of
  Species and the Estimation of Population Parameters* (1953).
- Imperfect detection and occupancy: MacKenzie et al., *Estimating Site
  Occupancy Rates When Detection Probabilities Are Less Than One* (2002).
- Missing data: Rubin, *Inference and Missing Data* (1976), and MCAR/MAR/MNAR
  as distinct assumptions, not facts inferable from silence.
- Partial identification: Manski, *Partial Identification of Probability
  Distributions* (2003).
- Simulation-based calibration: Talts et al., *Validating Bayesian Inference
  Algorithms with Simulation-Based Calibration* (2018).
- Value of information: Howard, *Information Value Theory* (1966). Information
  acquisition is charged against the same modeled resources as remediation.
- Sequential decisions: Kaelbling, Littman and Cassandra, *Planning and
  Acting in Partially Observable Stochastic Domains* (1998).

## Questions answered by this model

1. **How much debt is invisible?** `hidden` and `actualDebt - estimate` are
   scored in each synthetic regime. There is no single enterprise-wide
   percentage: it depends on prevalence, coverage, sensitivity, reporting and
   how stale evidence is.
2. **When does instrumentation help?** When it increases coverage or adds
   information with different failure ancestry and its sensitivity and
   selection probabilities are known well enough to interpret the result.
   Duplicating a correlated feed need not resolve ambiguity.
3. **Can declining alerts conceal deterioration?** Yes by construction in the
   gradual-deterioration and abrupt-coverage-loss stress arms; compare alerts
   with estimated coverage and the hidden terminal outcome.
4. **Which measurements are independent?** Those with distinct sensor
   ancestry, outage and reporting paths. A different tool or vendor alone is
   not modeled as independent.
5. **What does uncertainty cost?** Compare false reassurance, unnecessary
   escalation, repair throughput and resource spend with the omniscient
   decision's in-sample lower bound.
6. **When measure rather than repair?** The equal-budget measurement and
   repair arms compare the choice under matched seeds; value depends on how
   much uncertainty can change a later decision, not on information gain
   alone.
7. **What remains unidentifiable?** With unknown detection sensitivity,
   suppression, correlated blind spots or unseen condition families, latent
   prevalence and the unseen population are not point-identified by these
   observations. The challenge permits an explicit “indistinguishable”
   diagnosis.
