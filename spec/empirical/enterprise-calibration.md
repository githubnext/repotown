# Scientific enterprise calibration and validation

Research specification. This is the requested scope, not a claim that
every method has been implemented or independently validated. See the
[reference study and implementation status](calibrated-enterprise.md).

Create a pull request that introduces a scientific enterprise calibration
and validation framework for RepoTown, combining pattern-oriented
modeling, process mining, history matching, Approximate Bayesian
Computation with Sequential Monte Carlo (ABC-SMC), and independent
intervention validation.

The research objective is to infer populations of plausible simulated
enterprises from observed engineering telemetry, quantify behavioral
discrepancies, and establish the predictive validity of RepoTown under
previously unseen conditions and interventions.

Extend the existing empirical, study, forecasting, population, experiment,
Monte Carlo, ODD/TRACE and Feature Grower infrastructure. Preserve the
existing empirical benchmark as a historical regression fixture.

## 1. Common observation model

Introduce a versioned observation contract shared by empirical enterprise
telemetry and simulated event streams.

- Support object-centric events linking multiple issues, PRs, reviews,
  commits, workflows, jobs, deployments, incidents and actors.
- Preserve temporal ordering, object relationships, resource availability,
  organizational hierarchy and observation provenance.
- Model missing observations, incomplete histories, censoring, sampling,
  aggregation, identity uncertainty and observation resolution.
- Apply equivalent observation transformations to simulated and real data.
- Support anonymized event logs and aggregate-only enterprise fingerprints.
- Keep privileged simulator ground truth separate from observable telemetry.

Support three evaluation modes:

- Historical replay — reconstruct observable state.
- Conditional simulation — initialize from observed state and inject
  observed exogenous demand while simulating endogenous behavior.
- Generative simulation — generate both demand and endogenous behavior.

Explicitly declare the exogenous/endogenous boundary for each study.
Prevent double-counting injected and internally generated work.

### Observation compatibility checkpoint

The [repository observation reducer](../../scripts/empirical/observations.mjs)
uses a single-repository creation cohort in a half-open UTC window. The
[enterprise telemetry lens](../../scripts/empirical/telemetry.mjs) is a
separate object-event contract: it bins and samples supplied events and
preserves declared coverage and censoring. The enterprise calibration path
applies that lens to both supplied logs and simulated events. These two
contracts are not automatically interchangeable, and neither supplies
unrecorded workplace activity.

| Simulated quantity | Potential observation | Compatibility and limitations |
| --- | --- | --- |
| Submission arrival | PR creation | Creation can precede readiness; the repository reducer does not infer a ready-for-review event. Its creation cohort excludes carry-in work. |
| Review eligibility | Ready-for-review event | Potential mapping only. Informal readiness and changes before that event remain unobserved; do not substitute creation without declaring the different clock. |
| Review waiting | First submitted non-author review | The reducer measures from PR creation, including off-shift time, and distinguishes missing, none and censored reviews. It is not necessarily eligibility-to-service waiting. |
| Inspection effort | Review interactions | Interactions do not measure active inspection or its absence. Active effort is not recovered by the repository reducer. |
| Rework | Subsequent commits | The reducer can use commits beyond the first as a revision proxy, not a count of rework attempts or pushes. Post-window snapshots may be unavailable. |
| Acceptance | Merge event | A merge is an observable lifecycle event, not evidence that the change is correct or economically valuable. The reducer's merge fraction conditions on resolved pulls. |
| Defect escape | Linked issue, revert or incident | Potential indicators have incomplete attribution and detection; an absent link is not proof of no escaped defect. |
| Agent involvement | Authorship or activity metadata | Actor classification is heuristic; hidden assistance and human supervision are not reliably observed. |
| Supervision | Intervention traces | Usually unavailable in repository activity; missing traces do not imply zero human labor. |
| Compute cost | Actions usage and billing records | Attribution and pricing may be incomplete. The repository reducer's workflow duration is latest-attempt start to last update, not billed compute cost. |

For comparison, declare the population, eligibility clock, coverage,
resolution, missingness and censoring of each source, and transform both
streams to the same observable before calculating a discrepancy. Generated
CAO workloads and simulated defect truth are not independent organizational
observations. The lens can enforce its own window, sampling and coverage
contract; it cannot establish that an imported event was classified
correctly, that private activity was captured, or that different observation
contracts measure the same construct.

## 2. Pattern-oriented modeling

Introduce a declarative registry of empirical behavioral patterns.
Every pattern declares its scientific interpretation, population,
aggregation, observation requirements, estimator, distance function,
uncertainty model and calibration/validation role.

Cover multiple levels of organization:

- Individual — activity rhythms, task selection, responsiveness,
  interruptions, inactivity and workload.
- Team — collaboration, specialization, ownership and review concentration.
- Repository — arrivals, throughput, backlog age, rework and abandonment.
- Infrastructure — runner contention, execution, retries and cancellation.
- Enterprise — cross-team dependencies, automation adoption, maintenance
  costs, correlated failures and incident recovery.

Include conditional response curves and joint behaviors, particularly:

- Review latency conditional on reviewer workload.
- Merge throughput conditional on CI congestion.
- Automation acceptance conditional on backlog and actor type.
- Incident recovery conditional on staffing and working calendars.
- Maintenance effort conditional on automation inventory and age.

Reserve independent patterns that cannot participate in calibration.
Avoid reducing all behavioral fidelity to one scalar score.

## 3. Process mining and behavioral conformance

Implement lightweight object-centric process mining over the common
observation model.

- Directly-follows graphs and transition probabilities.
- Path and temporal motif frequencies.
- Resource calendars, waiting-time and service-time distributions.
- Rework loops, abandonment, handoffs and concurrency.
- Cross-object relationships and workflow variants.
- Stochastic conformance between observed and simulated processes.
- Detection of observed transitions and execution paths that the simulator
  cannot reproduce.

Distinguish structural discrepancies from parameter discrepancies.
Emit machine-readable evidence describing missing, excessive and
impossible behaviors.

Implement reusable statistical discrepancies where appropriate:

- Wasserstein-1 and Jensen-Shannon divergence.
- Energy distance and Maximum Mean Discrepancy.
- Autocorrelation, seasonality and temporal distribution distances.
- Survival and competing-risk distribution comparisons.
- Graph and process conformance distances.
- Classifier two-sample tests with independent evaluation and permutation
  controls.

Estimate empirical real-versus-real variability to establish achievable
noise floors. Account for sample size, dependence and missing support.

## 4. Parameter space and identifiability

Introduce a declarative calibration parameter registry supporting:

- Existing simulator parameters, NPC decision parameters, population
  distributions, calendars, policies and resource constraints.
- Continuous, discrete, categorical and constrained parameters.
- Prior distributions, dependencies and hierarchical variation.
- Fixed observed inputs versus inferred latent parameters.
- Parameter groups scoped to enterprise, organization, team and repository.

Use space-filling experimental designs and Morris elementary effects for
initial screening. Support global sensitivity analysis for influential
parameters, reusing existing forecasting sensitivity infrastructure.

Detect insensitive parameters, confounding, compensating mechanisms,
boundary estimates, multimodality and practical non-identifiability.

Explicitly test whether different configurations reproduce the same
observations while predicting different intervention outcomes.

### Native adoption: research priorities

The [mechanism audit](../agent-adoption-mechanisms.json) owns the 15
`parameterEvidence.parameters` entries, including their scoped defaults,
units, implementation links and source limitations. This is an audit of
those entries, **not** an enterprise fit or a proposal to vary every input.
Eight have contextual references (seven in the [developer catalog](developer-behavior-evidence.json),
one in the [testing catalog](testing-evidence.json)); seven have no linked
empirical source. Context means a related observation, **not** a transferable
estimate. None has an applicable empirical range or prior, measured joint
correlation, calibrated value or independent validation revision here.
Implementation bounds, simulation defaults and
experimental contrasts cannot fill these gaps.

The audit classifies **numeric defaults**, not publications: nine hypothetical
and six convenience assumptions. None is directly observed, indirectly
estimated, literature-informed by an explicit transfer, calibrated or of
unknown class. Ten potential estimation targets lack the required evidence.
The other five (the session cap and four valuations) are fixed scenario
inputs, not targets for fitting against delivery. Identifiability is unknown
for 14; aggregate escapes alone cannot identify oracle quality. Each record
describes a specific limitation and the evidence needed. Before proposing
any numeric range, verify the primary source, units, population, estimand,
uncertainty and transfer assumptions.

**Research-priority matrix.** The [frozen Morris design](fixtures/agent-adoption-morris-screen-v1.json)
varies one audited parameter and six policies or modes. Sensitivity below is
the [recovered screen's](adoption-qualification.md) balanced **clean merges**
mean absolute effect per unit of prior quantile, followed by valid steps out
of four. The [receipt](fixtures/agent-adoption-qualification-v1.json) also
reports the other twelve outcomes. Strength describes the evidence for
transferring the setting, not whether its implementation works. Priorities
are next research actions, not an ordering of effects.

| Factor | Parameter | Sensitivity | Evidence strength | Identifiability | Research priority |
| --- | --- | --- | --- | --- | --- |
| `implementation` | None (demand matching mode) | 0.875 (2/4) | Task-time context only | Matching demand does not isolate duration weights or speed. | First: measure active manual work and machine service separately on matched attempts. |
| `defects` | None (generation mode) | 1.000 (2/4) | Synthetic control only | Matching first production cannot separate quality, density and repair. | First: adjudicate distinct introductions by size, producer and revision. |
| `staffing` | None (deployment policy) | 0.188 (1/4) | Synthetic control only | Reviewer count is in the arm mask; deployment also changes other work. | Replicate: trace capacity, displaced work and unassigned seats at fixed demand. |
| `strategy` | None (testing policy) | Unsupported (0/4) | Testing context only | A strategy change cannot isolate the generic oracle fallback. | Exposure first: verify candidate generation and observe each detection stage on known faults. |
| `verificationMinutes` | `game.simulation.aiTrust.verificationMinutes` | 0.719 (2/4) | Hypothetical; no linked estimate | One setting can change both expected cost and quoted inspection. | First: elicit expectations and time active inspection separately by size and route. |
| `reviewPair` | None (quotation policy pair) | 0.500 (2/4) | Review context only | Changing routes does not estimate baseline inspection demand. | Review-specific: compare quotes with active service and waiting by revision and seat. |
| `delegation` | None (interaction policy) | 0.000 (2/4) | Supervision context only | Strategy is not a session cap, stage duration or overload threshold. | Replicate: record blocked claims, concurrent load and steering events at fixed tooling. |

These steps have different trajectory support. The ordering can change when
one trajectory is omitted; a measured zero on two steps does not establish
insensitivity. Revisit priorities by outcome, population and horizon.
Investigate influential, weakly supported inputs first; if they are
not separately identifiable, prioritize a discriminating measurement over
fitting. Missing effects are not zero. Even a complete policy contrast does
not estimate its underlying coefficients. Never convert ranks into priors.

## 5. Wave-based history matching

Implement iterative history matching to eliminate implausible regions
before Bayesian inference.

For each observable calculate an implausibility measure using the
difference between simulated and observed behavior normalized by
appropriate uncertainty components:

- Observation uncertainty.
- Intrinsic simulator stochasticity.
- Structural model discrepancy.
- Emulator uncertainty, when applicable.

Support replicated simulations, multivariate discrepancies, configurable
rejection rules and successive space-filling waves.

Persist the not-ruled-out-yet (NROY) region, rejection reasons, retained
parameter volume, uncertainty decomposition and wave diagnostics.

Allow optional surrogate models when simulation cost warrants them.
Validate surrogate accuracy independently and confirm important decisions
against the actual simulator.

An empty plausible region is a valid scientific outcome. Produce a
structural discrepancy report instead of silently relaxing thresholds,
inflating uncertainty or selecting the least-bad configuration.

## 6. ABC-SMC inference

Implement likelihood-free posterior inference over plausible configurations.

- Prior sampling and explicit proposal densities.
- Sequential populations of weighted particles.
- Adaptive decreasing discrepancy tolerances.
- Appropriate perturbation kernels for mixed parameter types.
- Importance-weight correction and effective sample size.
- Resampling, rejuvenation and diversity diagnostics.
- Replicated stochastic simulation and bounded execution budgets.
- Checkpointing, deterministic replay, cancellation and distributed shards.

Preserve the target prior when using history matching as a proposal
accelerator. Explicitly document any truncation of the inference target.

Expose posterior distributions, correlations, credible intervals,
multimodal solutions, acceptance rates and convergence diagnostics.

Make posterior populations consumable by existing forecast, Monte Carlo,
hill-climbing and policy experiment engines. Distinguish parameter
uncertainty from scenario uncertainty and intrinsic simulation noise.

Never promote a single maximum-scoring configuration as a representative
enterprise without reporting the alternatives.

## 7. Independent scientific validation

Introduce immutable study partitions established before fitting:

- Calibration observations.
- Calibration-independent behavioral patterns.
- Future temporal holdouts.
- Unseen repository and team holdouts.
- Unseen enterprise holdouts.
- Operational regime holdouts.
- Intervention holdouts.

Implement:

- Synthetic parameter recovery with known generating configurations.
- Simulation-based calibration of inference algorithms.
- Prior and posterior predictive checks.
- Rolling-origin forecasting.
- Cross-population transfer evaluation.
- Paired comparisons against default towns, persistence, seasonal
  bootstrap, empirical queueing and simpler statistical models.
- CRPS, Brier scores, interval coverage, sharpness and appropriate
  distributional discrepancies.
- Blocked and clustered uncertainty intervals.

Detect leakage through normalization, initialization, parameter selection,
feature discovery and repeated use of confirmation datasets.

Report inconclusive or unsupported results explicitly. Distinguish
implementation correctness, descriptive fidelity, predictive skill,
external validity and causal validity.

## 8. Independent intervention validation

Introduce a versioned historical intervention study contract.

Represent intervention timing, exposure, adoption, affected populations,
comparison populations, pre-intervention observations, outcome definitions,
confounders and potential spillovers.

Calibrate exclusively on pre-intervention information. Freeze the model
and predict outcomes with and without the intervention.

Compare simulated effects with independently estimated empirical effects,
supporting appropriate designs:

- Randomized rollouts.
- Staggered difference-in-differences.
- Event studies.
- Interrupted time series.
- Synthetic controls.

Require each estimator to declare its identification assumptions,
diagnostics and limitations. Account for shared infrastructure,
cross-team interference, anticipation and concurrent policy changes.

Evaluate effect direction, magnitude, uncertainty, heterogeneous effects,
response dynamics and unintended consequences.

Start with interventions involving:

- Runner capacity increases.
- Mandatory review and merge policy changes.
- Automated dependency maintenance.
- Coding agent adoption.
- Centralized versus repository-local automation.

Synthetic intervention recovery validates the experimental machinery.
Reserve real-world causal validity claims for independently supported
empirical interventions.

## 9. Discrepancy-driven Feature Grower

Integrate unresolved discrepancies with the existing Feature Grower.

For each discrepancy produce:

- Observed and simulated evidence.
- Statistical uncertainty and empirical noise floor.
- Parameter combinations already explored.
- Candidate missing behavioral mechanisms.
- Competing explanations.
- Falsifiable predictions.
- Proposed minimal simulator changes.
- Independent confirmation requirements.

Evaluate new mechanisms through paired experiments, ablations,
complexity penalties and fresh confirmation data.

Prevent Feature Grower from optimizing directly against protected
intervention or final validation holdouts.

## 10. Study artifacts and dashboard

Extend existing study specifications, CLI and dashboard with:

- Observed versus simulated behavioral fingerprints.
- Process conformance and missing transition views.
- Parameter sensitivity and identifiability.
- History matching waves and exclusion reasons.
- Posterior parameter distributions and correlations.
- Posterior predictive distributions.
- Independent validation scorecards.
- Intervention effect comparisons.
- Structural discrepancy inventory.

Persist a reproducible calibration artifact containing dataset fingerprints,
observation model, ODD version, simulator revision, parameter priors,
experimental design, partitions, seeds, execution budgets, posterior
particles, validation evidence and known limitations.

Support offline execution without enterprise credentials. Keep raw
enterprise telemetry local and support exporting aggregate evidence
without identifiable actors.

## 11. Reference study

Deliver an end-to-end study named "The Calibrated Enterprise".

Construct a synthetic enterprise with heterogeneous teams, repositories,
reviewers, shared Actions runners, automation maintenance costs, working
calendars and hidden behavioral parameters.

Generate observable telemetry, remove privileged state and introduce
controlled missingness.

Demonstrate:

1. Recovery of identifiable parameters.
2. Detection of non-identifiable parameter combinations.
3. Rejection of implausible configurations.
4. Detection of a deliberately omitted behavioral mechanism.
5. Posterior prediction on unseen teams and future windows.
6. Prediction of a withheld runner-capacity intervention.
7. Comparison against simpler statistical baselines.
8. Propagation of calibration uncertainty into policy optimization.

Apply compatible portions of the framework to the existing frozen public
GitHub benchmark. Preserve negative results and distinguish synthetic
recovery from empirical enterprise evidence.

## Scientific references

- Grimm et al. (2005), Pattern-Oriented Modeling of Agent-Based Complex
  Systems: Lessons from Ecology.
  https://doi.org/10.1126/science.1116681
- Calibrating Agent-Based Models Using Uncertainty Quantification Methods.
  https://jasss.soc.surrey.ac.uk/25/2/1.html
- Platt (2020), A Comparison of Economic Agent-Based Model Calibration
  Methods.
  https://www.sciencedirect.com/science/article/pii/S0165188920300294
- Chapela-Campa et al. (2023), Can I Trust My Simulation Model? Measuring
  the Quality of Business Process Simulation Models.
  https://arxiv.org/abs/2303.17463
- SIMOD: Automated Discovery of Business Process Simulation Models.
  https://www.sciencedirect.com/science/article/pii/S2352711025001244
- Toni et al. (2009), Approximate Bayesian Computation Scheme for
  Parameter Inference and Model Selection in Dynamical Systems.
  https://doi.org/10.1098/rsif.2008.0172
- Talts et al. (2018), Validating Bayesian Inference Algorithms with
  Simulation-Based Calibration.
  https://arxiv.org/abs/1804.06788
- Calibrating Agent-Based Models to Microdata with Graph Neural Networks.
  https://arxiv.org/abs/2206.07570
- Callaway and Sant'Anna, Difference-in-Differences with Multiple
  Time Periods.
  https://arxiv.org/abs/1803.09015

## Definition of success

A researcher can supply observed enterprise telemetry, infer a weighted
population of plausible RepoTown configurations, explain which behaviors
remain incompatible with the simulator, and independently evaluate
predictions about previously unseen enterprise interventions.

A scientifically defensible failure to calibrate must be as reproducible,
inspectable and useful as a successful calibration.
