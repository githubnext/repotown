# Neural NPC policies: validation, qualification and governance

The [policy runner](../skills/repotown/references/policy.md) studies bounded
preference changes among **already eligible** offers in synthetic towns.
Training produces a checkpoint. Validation selects a revision. An untouched
test measures prediction. Paired towns measure behavior. Only a confirmatory
revision with all mandatory evidence can qualify. Qualification gives it **no
authority** until shadow evaluation and explicit, bounded activation.

The [composable skills experiment](empirical/npc-skills.md) uses this
feature schema, trainer and paired simulations. Its synthetic use gate is
not registry qualification and confers no deployment authority.

Sections 1–29 are stable requirements (R1–R29), not a list of passed tests.
The [lifecycle runner](../scripts/policy/lifecycle.mjs) covers V0–V20 in
synthetic towns. See [implementation and evidence](#implementation-and-evidence),
[remaining work](#remaining-work) and the [formal models](#formal-models)
checked separately from the implementation.

All validation, statistical analysis and reporting must be implemented without additional dependencies.

A model must not be considered better merely because it achieves lower training loss or increases town productivity.

## 1. Validation lifecycle

Implement the following explicit phases:

| Phase | Objective | Deliverable |
| --- | --- | --- |
| V0 — Experiment design | Define hypotheses and success criteria | Experiment manifest |
| V1 — Data acquisition | Collect representative decision traces | Versioned raw dataset |
| V2 — Data validation | Verify correctness and completeness | Data quality report |
| V3 — Exploratory analysis | Understand distributions and relationships | Statistical report |
| V4 — Dataset partitioning | Prevent evaluation leakage | Immutable split manifest |
| V5 — Baseline establishment | Establish comparative performance | Baseline scorecard |
| V6 — Training | Fit candidate policies | Training checkpoints |
| V7 — Model selection | Select architectures and hyperparameters | Validation scorecard |
| V8 — Independent testing | Measure generalization | Held-out test report |
| V9 — Simulation validation | Measure downstream behavior | Paired simulation report |
| V10 — Robustness testing | Identify failure conditions | Stress-test report |
| V11 — Numerical qualification | Verify inference backends | CPU/WebGPU equivalence report |
| V12 — Shadow deployment | Observe policies without executing decisions | Shadow evaluation report |
| V13 — Controlled activation | Introduce bounded model authority | Deployment qualification |
| V14 — Monitoring | Detect degradation and distribution drift | Monitoring scorecard |
| V15 — Retraining | Produce and requalify improved revisions | New candidate model |
| V16 — Challenge | Compare with the serving revision | Paired scorecard bound to the incumbent |
| V17 — Incident | Quarantine and roll back safely | Incident and replay evidence |
| V18 — Retirement | Withdraw a revision without releasing exposed data | Withdrawal and holdout record |
| V19 — Revalidation | Expire incompatible evidence | Environment audit |
| V20 — Synthesis | Generate exploratory hypotheses | Pinned study comparisons and mining targets |

Each phase must produce machine-readable, versioned artifacts.

Failed mandatory validation gates must prevent a model from being marked as qualified.

## 2. Experiment design

Before collecting data or training a model, define an experiment manifest containing:

* Research hypothesis.
* Intended NPC behavior.
* Primary and secondary objectives.
* Baseline policies.
* Candidate architectures.
* Training budget.
* Simulation budget.
* Workload families.
* Population sizes.
* Random seeds.
* Evaluation horizons.
* Primary statistical comparisons.
* Minimum practically meaningful improvement.
* Acceptable regressions.
* Mandatory invariants.
* Qualification thresholds.

Register these criteria before evaluating candidate models to avoid selecting metrics retrospectively.

Distinguish exploratory experiments from confirmatory experiments.

Exploratory experiments may generate hypotheses. Confirmatory experiments must evaluate previously declared hypotheses against untouched data and scenarios.

## 3. Data quality validation

Implement a reusable dataset validator.

Validate:

* Feature schema identity and compatibility.
* Record completeness.
* Numerical finiteness.
* Valid feature ranges.
* Valid action encodings.
* Missing-value representations.
* Label consistency.
* Candidate grouping.
* Decision identifiers.
* Timestamp ordering.
* Outcome attribution.
* Duplicate records.
* Conflicting labels.
* Dataset provenance.
* Sampling metadata.
* Scenario and seed integrity.
* Feature availability at decision time.

Detect and report:

* Constant features.
* Near-constant features.
* Excessive missing values.
* Outliers.
* Imbalanced actions.
* Underrepresented NPC roles.
* Underrepresented scenarios.
* Excessively correlated observations.
* Sampling bias.
* Incomplete delayed outcomes.
* Unexpected changes in feature distributions.

Distinguish invalid data from unusual but legitimate simulation conditions.

Do not silently remove valid extreme observations, since they may represent important failure scenarios.

## 4. Exploratory data analysis

Implement a lightweight statistical analysis library using native JavaScript and typed arrays.

Support:

* Count and frequency distributions.
* Mean and variance.
* Standard deviation.
* Median and quantiles.
* Interquartile range.
* Histograms.
* Covariance.
* Pearson correlation.
* Spearman rank correlation.
* Entropy.
* Missing-value rates.
* Class imbalance.
* Conditional distributions.
* Bootstrap confidence intervals.
* Effect-size calculations.
* Distribution distance metrics.

Produce exploratory reports grouped by:

* NPC role.
* NPC personality.
* Proficiency.
* Repository.
* Action type.
* Workload family.
* Population size.
* Town maturity.
* Economic conditions.
* Technical debt pressure.
* Agent delegation intensity.
* Simulation phase.

Surface redundant features and suspicious correlations.

Include visualizations through the existing dashboard system and expose underlying numerical results through diagnostic endpoints.

Exploratory analysis must not automatically modify the dataset or feature schema.

## 5. Leakage prevention

Treat data leakage as a mandatory validation failure.

Prevent:

### Temporal leakage

Features must reflect only information available when the decision was made.

Exclude future events, eventual work completion, eventual review outcomes, undiscovered defects and future resource availability from input features.

Future information may be used as a training label, but never as a decision-time feature.

### Scenario leakage

Do not distribute decisions from the same simulation trajectory across training and test datasets.

Keep related counterfactual branches and duplicated scenario variants within the same partition when they share substantial underlying state.

### Preprocessing leakage

Fit feature normalization, clipping thresholds, imputation parameters and other learned transformations using training data only.

Apply the frozen transformations to validation and test datasets.

### Identity leakage

Avoid features that allow models to memorize specific NPC identifiers, repository identifiers or scenario identifiers instead of learning behavioral relationships.

Evaluate generalization to previously unseen NPCs and repositories.

### Selection leakage

Never use the independent test dataset to tune hyperparameters, select features, choose architectures or set decision thresholds.

If test results influence subsequent model development, retire that test set as a final qualification set and create a new independent one.

## 6. Dataset partitioning

Provide reproducible grouped dataset splitting.

Default development partition:

| Dataset | Suggested allocation | Purpose |
| --- | --- | --- |
| Training | 60% | Fit model parameters |
| Validation | 20% | Select models and hyperparameters |
| Test | 20% | Independent qualification |

These proportions are configurable starting points, not mandatory statistical requirements.

Partition by complete simulation runs and scenario groups rather than individual candidate rows.

Keep all alternatives belonging to a decision in the same partition.

Support:

* Grouped random splits.
* Grouped K-fold cross-validation.
* Leave-one-scenario-family-out validation.
* Leave-one-personality-family-out validation.
* Leave-one-population-range-out validation.
* Chronological validation.
* Forward-chaining validation for online adaptation.

Maintain an additional out-of-distribution scenario suite independently of ordinary development partitions.

Persist split membership, grouping rules, dataset hashes and seeds in immutable split manifests.

## 7. Representative dataset coverage

Track whether training data covers the intended deployment conditions.

Construct a coverage matrix across:

* Action types.
* NPC personalities.
* Skill levels.
* Population sizes.
* Repository counts.
* Workload intensities.
* Payroll availability.
* Technical debt levels.
* CI failure rates.
* Delegation capacity.
* Collaboration patterns.
* Early, mature and overloaded towns.
* Different player intervention strategies.

Measure both marginal and important joint coverage.

For example, having many high-debt examples and many low-payroll examples does not guarantee sufficient examples where both conditions occur simultaneously.

Implement coverage-driven scenario generation to fill identified gaps.

Preserve a separate unbiased evaluation dataset even when training examples are intentionally oversampled.

Report sampling weights and distinguish naturally occurring distributions from artificially balanced distributions.

## 8. Baseline establishment

Require every neural policy experiment to include appropriate baselines.

Support:

1. Existing RepoTown utility policy.
2. Random selection among eligible offers.
3. Hand-authored contextual utility policy.
4. Learned linear residual policy.
5. Tiny neural residual policy.
6. Previously qualified production policy.

All comparisons must use equivalent eligibility constraints, information availability, simulation horizons and workloads.

Include simple baselines even when developing sophisticated models.

Do not qualify a larger neural network merely because it outperforms random selection or reproduces existing behavior.

Require evidence that additional model complexity provides meaningful benefits over simpler alternatives, or that it delivers a distinct and valuable behavioral trade-off.

## 9. Training diagnostics

Collect the following metrics during training:

* Training loss.
* Validation loss.
* Gradient norms.
* Parameter norms.
* Learning rate.
* Prediction distributions.
* Residual adjustment distributions.
* Activation distributions.
* Dead ReLU units.
* Gradient clipping frequency.
* Non-finite numerical values.
* Training throughput.
* Validation throughput.
* Epoch duration.
* Generalization gap.

Detect:

* Overfitting.
* Underfitting.
* Divergent optimization.
* Exploding gradients.
* Vanishing gradients.
* Saturated output adjustments.
* Excessive weight growth.
* Premature convergence.
* Training instability across initialization seeds.

Support early stopping based on validation performance.

Restore the best eligible validation checkpoint rather than automatically selecting the final training epoch.

## 10. Hyperparameter selection

Implement dependency-free hyperparameter search.

Support:

* Grid search.
* Seeded random search.
* Successive halving.
* Seeded evolution of discrete action preferences and neural grid entries,
  with gradient descent inside each new configuration.
* Bounded SPSA campaigns with bias-corrected Adam updates in log-scaled
  hyperparameter space. Use common training and development seeds for both
  probes; skip incomplete pairs. Freeze the best eligible trial before
  independent evaluation and never retry based on qualification results.
* Configurable training budgets.
* Early elimination of poor candidates.

Evaluate:

* Hidden layer dimensions.
* Learning rate.
* Batch size.
* Weight decay.
* Gradient clipping.
* Feature normalization.
* Loss functions.
* Residual authority.
* Maximum preference adjustment.
* Training duration.
* Personality conditioning.

Use validation data exclusively for model selection. For evolutionary search,
preregister separate development simulation seeds. Rank by goal attainment
against matched utility towns with guardrails, never by qualification runs.
Keep generation lineage, per-seed outcomes and gradient evaluation counts.

Support nested grouped cross-validation when dataset size and computational budget justify it.

Record every attempted configuration, including unsuccessful experiments.

Report total model-selection cost, not only the cost of training the winning model.

## 11. Learning curves and sample efficiency

Generate learning curves using increasing amounts of training data.

Suggested training fractions: 1%, 5%, 10%, 25%, 50%, 75%, 100%.

Evaluate each fraction using a consistent validation protocol and multiple seeded repetitions.

Measure:

* Training performance.
* Validation performance.
* Generalization gap.
* Training duration.
* Performance improvement per additional sample.
* Performance improvement per additional simulation run.

Generate model-capacity curves comparing linear and increasingly large neural policies.

Determine whether performance is limited by:

* Insufficient data.
* Insufficient feature quality.
* Model capacity.
* Optimization.
* Label noise.
* Inadequate training objectives.

Use these findings to guide further data mining rather than blindly increasing model size or training duration.

## 12. Decision-level validation metrics

Support metrics appropriate to each training objective.

### Behavioral cloning

* Top-1 decision agreement.
* Top-K agreement.
* Action-specific precision and recall.
* Confusion matrices.
* Macro and micro averages.
* Agreement by NPC role.
* Agreement on ambiguous decisions.
* Agreement under resource contention.

### Preference and ranking learning

* Pairwise ranking accuracy.
* Kendall rank correlation.
* Spearman rank correlation.
* Mean reciprocal rank.
* Normalized discounted cumulative gain.
* Ranking regret when valid reference utilities exist.
* Agreement on the highest-ranked eligible offer.

### Outcome prediction

* Mean absolute error.
* Root mean squared error.
* Median absolute error.
* Quantile-specific errors.
* Residual distributions.
* Error by action and scenario.
* Error by prediction horizon.

For probabilistic outputs, additionally support:

* Brier score.
* Log loss.
* Reliability diagrams.
* Expected calibration error.

Do not interpret an arbitrary neural preference adjustment as a calibrated probability.

## 13. Counterfactual validation and causal attribution

Distinguish predicting historical decisions from learning better decisions.

Mined observations reveal the outcome of the selected action, not the outcomes of every rejected alternative.

Use the simulator to create counterfactual evaluation branches:

1. Capture a decision-time state.
2. Fork the simulation.
3. Execute the baseline decision in one branch.
4. Execute an alternative eligible decision in another branch.
5. Preserve equivalent external workload schedules.
6. Run both branches to a declared evaluation horizon.
7. Compare downstream outcomes.

Use independent, event-keyed random streams where possible to preserve meaningful paired comparisons when trajectories diverge.

Account for resource contention, downstream policy decisions and interactions between NPCs.

Distinguish:

* Immediate action effects.
* Longer-term consequences.
* Population-level effects.
* Effects attributable to subsequent decisions.

Support multiple evaluation horizons.

Where logged-policy evaluation is used, record action-selection probabilities and verify sufficient support for the evaluated alternatives.

Do not apply inverse-propensity scoring to deterministic logs that lack exploration support.

Counterfactual simulation results establish effects within the simulator, not necessarily causal effects in real software engineering organizations.

## 14. Simulation-level validation

Evaluate complete town trajectories independently of training loss.

Use the existing playbook study and tuning infrastructure.

Measure:

* Merge throughput.
* Review latency.
* Issue age.
* Technical debt accumulation.
* Defect escape rates.
* CI recovery time.
* Agent delegation effectiveness.
* Payroll consumption.
* Developer attention utilization.
* Workload concentration.
* Coordination failures.
* Behavioral diversity.
* Strategy oscillation.
* Recovery after disruption.
* Player control and intervention effectiveness.

Measure short-, medium- and long-horizon outcomes.

Include warm-up periods where appropriate and distinguish transient effects from steady-state behavior.

Report outstanding work and unresolved outcomes at the end of a simulation.

Do not treat missing defect observations, uncompleted tasks or zero exposure as evidence of successful outcomes.

## 15. Statistical validation

Implement a lightweight statistical evaluation toolkit.

Support:

* Paired experiment comparisons.
* Paired bootstrap confidence intervals.
* Permutation tests.
* Effect-size calculations.
* Seed-level variance.
* Scenario-level variance.
* Statistical power and sample-size estimation.
* Multiple-comparison corrections, including Holm correction.
* Non-inferiority and equivalence comparisons using declared margins.

Use independent simulation runs or appropriately defined scenario groups as the primary experimental units.

Do not treat thousands of correlated decisions from a single town as thousands of independent experimental observations.

For comparisons between models, report:

* Number of independent runs.
* Number of scenario families.
* Baseline mean and median.
* Candidate mean and median.
* Absolute difference.
* Relative difference.
* Confidence interval.
* Effect size.
* Relevant statistical test result.
* Practical significance.

Where appropriate, use hierarchical or grouped bootstrap resampling.

Determine sample sizes from expected variability and minimum practically meaningful effects.

Do not continue adding experimental runs solely until a favorable statistical result appears.

If sequential experimentation is supported, define stopping rules and statistical error controls in advance.

## 16. Multi-objective model qualification

Do not collapse all simulation quality into one undocumented reward.

Define three types of evaluation criteria:

### Hard constraints

Examples: no invalid actions; no illegal claims; no payroll violations; no unauthorized state mutations; no feature leakage; no non-finite outputs.

Any hard-constraint failure disqualifies the model.

### Primary objectives

Examples: reduce review latency; improve coordination; reduce technical debt growth; improve developer–agent collaboration.

### Guardrail objectives

Examples: preserve behavioral diversity; avoid excessive workload concentration; preserve player control; avoid increased defect escape rates; maintain acceptable simulation performance.

Use Pareto analysis to identify policies that offer different desirable trade-offs.

Allow multiple models to qualify for different NPC personality families.

Document why each model is selected and what behavior it is intended to produce.

## 17. Robustness and out-of-distribution validation

Create a dedicated scenario suite containing conditions excluded from ordinary training.

Include: empty towns; very small towns; very large populations; sudden workload bursts; exhausted payroll; severe technical debt; widespread CI failures; high contributor turnover; unusual skill distributions; limited review capacity; agent delegation saturation; rapidly changing priorities; unseen playbook combinations; unseen player behavior; previously unseen repository structures; long-duration simulations.

Test combinations of extreme conditions, not only isolated stressors.

Measure average performance, worst-case performance and recovery behavior.

Implement feature perturbation tests to detect excessive sensitivity to small input changes.

Verify that model adjustments remain bounded and that mandatory invariants hold even under distribution shift.

## 18. Feature ablation and model explainability

Support systematic feature ablation experiments.

Compare models trained with and without: town-wide context; repository context; NPC personality; existing utility components; technical debt features; economic features; collaboration features; temporal trends; delegation features.

Implement: permutation feature importance; feature-group ablation; input sensitivity analysis; local perturbation analysis; partial dependence summaries where meaningful.

Identify which feature groups produce measurable improvements.

Remove unnecessary features when doing so improves efficiency, robustness or generalization.

Distinguish predictive feature importance from causal importance, particularly for correlated features.

Expose results through dashboards and agent-readable reports.

## 19. Numerical and backend qualification

Treat numerical validation as a separate qualification phase.

Compare CPU and WebGPU inference across: randomized valid feature vectors; actual mined feature vectors; extreme valid inputs; missing-value representations; different batch sizes; different model architectures; different numerical precisions; near-tie decisions; quantization boundaries.

Report: maximum absolute error; mean absolute error; relative error where meaningful; output quantization disagreement; ranking disagreement; final arbitration disagreement; fallback frequency.

A small numerical difference can still change the selected action when competing offers have nearly equal scores.

Measure behavioral disagreement in addition to numerical tolerance.

Require deterministic replay using recorded applied adjustments.

## 20. Shadow deployment

Before activating a qualified candidate policy, support shadow inference.

During shadow deployment: the existing policy retains full decision authority; the candidate model receives equivalent observations; candidate adjustments are computed but not applied; baseline and candidate rankings are recorded; potential decision changes are identified; inference latency and memory use are measured.

Report: decision disagreement; adjustment saturation; feature distribution shift; unexpected action preferences; potential contention changes; computational overhead.

Shadow deployment must not modify town behavior or simulation randomness.

Do not claim downstream improvements from shadow observations alone. Validate those improvements through controlled simulations or counterfactual branches.

## 21. Controlled model activation

Introduce qualified policies through configurable authority levels.

Suggested experimental progression: 0% shadow mode; 10% minimal residual authority; 25% limited adaptation; 50% moderate adaptation; 100% full configured residual authority.

Full authority still means the bounded residual adjustment, not unrestricted control over NPC behavior.

Evaluate each authority level against the same declared objectives and guardrails.

Support activation in selected NPC cohorts, repositories or synthetic towns.

Automatically disable the policy or fall back to a previously qualified revision when mandatory runtime constraints fail.

Do not automatically promote a newly trained model into active use.

## 22. Distribution drift and behavioral drift

Implement monitoring for deployed neural policies.

Track: feature drift (changes in input distributions); prediction drift (changes in neural preference adjustment distributions); behavioral drift (changes in selected actions, rankings and NPC behavioral patterns); outcome drift (changes in downstream simulation outcomes).

Support statistical measures including: Jensen–Shannon divergence; population stability index; Kolmogorov–Smirnov statistic; Wasserstein distance for numerical features; mean and quantile shifts; categorical frequency changes.

Define reference distributions from qualified datasets.

Document histogram bins, minimum sample requirements, smoothing rules and alert thresholds.

Use persistence requirements or appropriate statistical controls to avoid repeatedly alerting on ordinary random fluctuations.

Distinguish expected changes caused by player actions from unexpected model degradation.

Distribution drift alone does not prove that a policy has become worse.

## 23. Active learning and targeted mining

Use validation results to improve subsequent training datasets.

Identify: high-disagreement decisions; near-tie offers; underrepresented actions; poorly performing NPC personalities; out-of-distribution observations; failed coordination scenarios; high-error outcome predictions; decisions with large downstream consequences.

Generate additional simulation runs targeting these conditions.

Support selective counterfactual branching around valuable decision points.

Compare targeted mining against uniform random mining under equivalent simulation budgets.

Keep independent qualification datasets separate from actively mined development datasets.

The objective is to improve data efficiency rather than indiscriminately accumulating millions of redundant observations.

## 24. Model cards and dataset cards

Generate machine-readable and human-readable model cards for every candidate revision, including: intended purpose; intended NPC populations; supported feature schema; architecture; parameter count; training method; training data provenance; evaluation methodology; baselines; statistical results; known limitations; failure scenarios; supported inference backends; runtime costs; qualification status; recommended authority bounds.

Generate dataset cards describing: source scenarios; collection method; feature definitions; label definitions; sampling strategy; coverage; known biases; dataset size; missing data; split methodology; intended and unsupported uses.

Make both artifact types accessible to Clover and other agents.

## 25. Experiment registry and reproducibility

Implement a local experiment registry.

Store immutable references to: engine revision; experiment manifest; dataset revisions; dataset splits; feature schema; model architecture; hyperparameters; training seeds; simulation seeds; training checkpoints; validation reports; benchmark results; model cards; qualification decisions.

Support comparing and reproducing previous experiments.

Use content-addressed artifacts and deterministic experiment identifiers where practical.

Prevent accidental overwriting of previously qualified results.

Store failed and inconclusive experiments alongside successful experiments.

## 26. Validation CLI

Extend the neural policy CLI with operations equivalent to:

```
policy experiment create
policy experiment reproduce
policy dataset validate
policy dataset analyze
policy dataset coverage
policy dataset split
policy train
policy cross-validate
policy tune
policy learning-curve
policy evaluate
policy counterfactual
policy ablate
policy stress-test
policy benchmark
policy shadow
policy activate
policy deploy
policy drift
policy mine
policy retrain
policy serving
policy challenge
policy incident
policy quarantine
policy deprecate
policy retire
policy audit
policy synthesize
policy qualify
policy model-card
policy dataset-card
policy compare
```

Support JSON output and deterministic report generation.

All validation operations must be callable by agents and existing automation infrastructure.

## 27. Qualification state machine

Implement an explicit model qualification state machine:

Draft → Data validated → Trained → Validation passed → Independent test passed → Simulation passed → Robustness passed → Numerical qualification passed → Qualified → Shadow → Active → Deprecated

Support additional states: Rejected, Quarantined, Retired, Requalify.

Persist qualification evidence for every transition.

A model that fails an applicable mandatory gate must not transition to Qualified or Active.

Any modification to the model weights, feature transformations or architecture invalidates previous qualification for the resulting revision.

Training checkpoints are not deployable qualified models.

## 28. Validation dashboards

Implement declarative dashboards covering: dataset quality; dataset coverage; feature distributions; feature correlations; training loss; validation loss; learning curves; hyperparameter comparisons; baseline comparisons; confidence intervals; Pareto frontiers; robustness results; backend equivalence; inference performance; model drift; qualification progress.

Run statistical calculations in Web Workers or the existing simulation worker infrastructure.

Keep the rendering thread responsible only for presentation.

Expose dashboard data snapshots and qualification artifacts through diagnostic endpoints so agents can inspect experiments, explain failures and propose subsequent research.

Use accessible visualizations and preserve the existing extension architecture.

## 29. Updated acceptance criteria

In addition to the original acceptance criteria:

* Zero additional dependencies for the entire data science lifecycle.
* Versioned, validated and reproducible datasets.
* Explicit leakage prevention.
* Grouped training, validation and independent test partitions.
* Reproducible baseline comparisons.
* Learning curves and model-capacity analysis.
* Hyperparameter selection independent of test data.
* Statistical confidence intervals and practical effect sizes.
* Counterfactual simulation validation.
* Multi-objective policy evaluation.
* Independent robustness scenarios.
* Feature ablation studies.
* Numerical CPU/WebGPU qualification.
* Shadow deployment.
* Controlled model activation.
* Drift monitoring.
* Model cards and dataset cards.
* Immutable experiment provenance.
* Qualification gates enforced before deployment.
* Agent-accessible diagnostics and experiment reports.

The system must distinguish between a model that trains successfully, a model that predicts decisions accurately, a model that improves simulated behavior, and a model that is qualified for deployment.

These are four different levels of evidence, and none may be substituted for another.

## Implementation and evidence

The [regressions](../test/policy.test.mjs) exercise these requirements:

| Requirements | Acceptance check |
| --- | --- |
| R2–R6, R10, R16 | Reject undeclared acquisition seeds and attempts to override mandatory comparison metadata. Report errors at each decision cut, even after an earlier invalid record. |
| R5–R6, R10 | In chronological studies, use expanding prefixes for both levels of nested validation. Exclude future targeted runs. Report an inconclusive fold if no trial survives every inner halving round. |
| R7–R18, R23 | Compare equally budgeted mining arms with the original checkpoint and simple baselines. Freeze the validation winner before the child's independent test. Report paired uncertainty, failed comparisons and unobserved outcomes by cohort. |
| R20–R29 | Exercise explicit replacement, stale wins, quarantine, fallback failure, retirement, expiry and retraining without inherited authority. Positive routing fixtures substitute upstream scorecards and numerical evidence; they are not qualification results. |

**Reproducible negative result.** Use `experiment template` with prefixes
`review-exploration-202` and `review-confirmation-202`, `workloads: ["standard"]`
and `populations: [6]`. Register the first as exploratory. For the second,
set `kind: "confirmatory"`, cite the first as `prior`, set `simulation.budget`
to 750 and use `review-confirmation-202-town-0` through
`review-confirmation-202-town-44` as `seeds.simulation` (45 independent
blocks from `samplePlan`). Leave the other defaults unchanged.

The frozen candidate agreed on 84.9% of held-out choices with alternatives.
It **failed V9**: versus utility, mean capped first-review time changed by
−0.19 hours (95% paired interval −0.53 to +0.15), not a demonstrated
0.5-hour improvement. None of the four required comparisons met the primary
criterion. Stress tests and float32 checks on SwiftShader passed, and all
45 adjustment logs replayed. Those results did not override the rejection.

### Policy contributions

The [version 1 catalog](../scripts/policy/catalog.contributes.json) and
[external declarations](../skills/repotown/references/policy.md#contribute-policy-definitions)
share typed validation and resolution. Supported points cover workloads
and cohorts, candidate architectures, primary objectives and guardrails,
authority ladders and drift alerts. Resolve stable IDs and same-point
inheritance at V0. Reject duplicates, missing references, cycles, invalid
overrides and incompatible versions. Freeze the selected definitions and
their digest. Reproduce from the snapshot; audit changed definitions before
using new evidence. The engine retains eligibility, arbitration and gates.

### Governance after retraining

V15 ends with a separate candidate, not a replacement. These are explicit
operations, not automatic steps after retraining. Each appends evidence
linked to the revision, environment, cohort and prior decision. The registry
has one serving chain. V0 reserves fresh comparison blocks and the audit
cadence; monitoring audits each due window and the final window.

| Phase | Decision rule | Evidence and failure case |
| --- | --- | --- |
| V16 — Champion–challenger comparison | Requalify independently, then compare against the serving revision on matched workloads and seeds. Require the registered primary effects and guardrails. | Paired scorecard naming both revisions. If the incumbent changes, repeat the comparison. A win never promotes automatically. |
| V17 — Rollback and incidents | Rehearse a runtime failure. Quarantine the faulted revision and restore only a compatible, previously qualified fallback; otherwise disable the residual. | Incident record with trigger, last safe decision, affected cohorts, resulting authority and replay. Verify the faulty revision cannot serve again. |
| V18 — Retirement | Deprecate superseded revisions. Do not retire a serving fallback. Permanently exclude exposed holdouts from future qualification. | Append retirement reasons and affected model and holdout IDs. Preserve history and reject attempts to reuse exposed data. |
| V19 — Revalidation | Register the audit schedule and invalidate stale evidence on engine, schema or contribution changes. Require fresh independent evidence before restoring authority. | Audit report with previous and current environment digests, expired gates and replacement evidence. Serve utility while no compatible revision is available. |
| V20 — Exploratory synthesis | Compare studies, including failures and null results, to propose hypotheses and mining targets. | Synthesis report linking source experiments and limitations. It cannot qualify, promote or supply a new independent test. Start again at V0. |

## Remaining work

* **R19:** repeat the boundary, near-tie and replay probes on physical
  adapters, including float16 where supported. Record adapter and precision.
  Software results cannot qualify hardware.
* **R20–R29:** demonstrate a successful end-to-end deployment on a fresh
  confirmatory study before claiming readiness. Retain negative and
  inconclusive evidence. Never relax a registered gate after seeing results.
* Additional catalog points for sampling plans, feature groups, coverage
  targets, baseline and search settings, stress scenarios, backend probes,
  reporting and dashboard series remain proposals. They must not relax
  required comparisons, enable leakage or grant authority.

## Formal models

| Model | Scope and bounds | Safety properties |
| --- | --- | --- |
| [PolicyRegistry](PolicyRegistry.tla) · [config](PolicyRegistry.cfg) | Two writers, five designs and a four-operation history; abstracts [registry publication](../scripts/policy/registry.mjs). | Registration precedes results, confirmations cite the same hypothesis, seeds remain exclusive, stale writers cannot replace evidence and reproduction is read-only. |
| [PolicyQualification](PolicyQualification.tla) · [config](PolicyQualification.cfg) | Two experiments, two revisions and four nonzero authority steps; abstracts `transition` and lifecycle prerequisites. | No checkpoint or exploratory qualification, no promotion after failure, no shadow authority, no skipped activation steps and no inherited child evidence. |
| [PolicyGovernance](PolicyGovernance.tla) · [config](PolicyGovernance.cfg) | V16–V20: three revisions, one synthesis, three holdouts and one environment upgrade. | A single active champion, fresh holdouts, explicit replacement, safe fallback, expiry and no serving synthesis. `Evaluate` abstracts the qualification gates; `Upgrade` models invalidation, not a scheduler. |

[Policy.lean](Policy.lean) checks integer residual bounds, ordering, eligible
selection, transitive grouping, Holm adjustment, rounding and the distinction
between evidence levels. `postFallback` assumes a bounded numerical error and
a sound boundary detector. It does not establish either assumption for a GPU.

Run `lean spec/Policy.lean` with Lean 4. For TLC, use the
[verified jar](../CONTRIBUTING.md) and run from the repository root:

```sh
(
  set -e
  cd spec
  for model in PolicyRegistry PolicyQualification PolicyGovernance; do
    java -Xmx2g -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup "$model"
  done
)
```

These are safety checks, not proofs of JavaScript conformance, liveness,
filesystem crash recovery, statistical validity or improved behavior.
Gate results are inputs to the state models. Check their computation separately
in the [policy tests](../test/policy.test.mjs) and registered experiments.

## Joint history calibration

The offline [`fit` command](../scripts/policy/fit.mjs) answers a
different question from a deployment study: **which set of playbooks, acting
together, most closely reproduces several observed response curves?**
See the [command and input contract](../skills/repotown/references/policy.md#fit-a-playbook-to-repository-history).
It neither estimates the benefit of faster work nor runs the V0–V20 gates.

The separate [repository fitter](repository-fit.md) extends this approach
to contributor personas, LLM-proposed playbooks and whole-town trajectories.
It is not part of the current `fit` command.

### Why fit rules together?

Delegating an issue can remove it from the coding queue. Two rules that
match history in isolation may therefore miss both targets when combined.
Timing and priority also interact: the best timing under a neural policy
need not be the best under utility. `fit` searches all rules together and
optimizes the standalone and neural configurations independently.

The [response curves](../scripts/policy/history.mjs) include nonresponses
and exclude incomplete follow-up at the time split. The network learns
from **synthetic utility decisions**: repository
events do not reveal rejected offers. The network is not a fitted model of
individual developers' choices.

The separate [campaign optimizer](../scripts/policy/campaign.mjs) tunes
continuous hyperparameters against goal attainment, not these discrete
response-curve targets.

### Alternatives and choice

| Published approach | Relevance to this fit |
| --- | --- |
| [Hansen (1982), generalized method of moments](https://www.jstor.org/stable/1912775) and [McFadden (1989), simulated moments](https://doi.org/10.2307/1913621) | A fraction responding before a deadline is a moment of an indicator. Compare observed and simulated moments without writing a likelihood for every path. Efficient quadratic weighting needs a credible covariance estimate; nested deadlines can be nearly redundant and histories small. We use absolute discrepancies, not an efficient GMM estimator or its asymptotic inference. |
| [Yapo, Gupta & Sorooshian (1998), multi-objective model calibration](https://doi.org/10.1016/S0022-1694(97)00107-8) and [Deb et al. (2002), NSGA-II](https://doi.org/10.1109/4235.996017) | Retain trade-offs rather than assuming one optimum serves every purpose. Population search can approximate a frontier on large spaces, but it needs a budget and still leaves the choice of one export unresolved. We compute nondominance directly over evaluated tuples, not an evolutionary approximation on small grids. |
| [Ogryczak (1997), lexicographic minimax](https://doi.org/10.1016/S0377-2217(96)00154-3) | A weighted sum allows one badly matched rule to be offset by several easy ones. Minimax alone can tie a dominated setting. Comparing successive worst errors resolves that problem without inventing exchange rates. Equal protection of rules is a design preference, not a statistical theorem. |
| [Kleywegt, Shapiro & Homem-de-Mello (2002), sample average approximation](https://doi.org/10.1137/S1052623499363220) and [Bergstra & Bengio (2012), random search](https://jmlr.org/papers/v13/bergstra12a.html) | Approximate the expected response rates on a fixed development sample. Enumerate small discrete products; otherwise sample whole configurations under a fixed budget. Random search avoids a product-sized allocation but gives no optimality certificate. |

### What the optimum means

For each rule and horizon, first **average the simulated rates across
towns**, then take the absolute difference from the empirical rate.
Average those differences within each rule. This fits a population curve,
not the average distance of individual towns to that curve. All rule errors
are fractions between zero and one; adding deadlines does not give a rule
more votes. Deadlines are not independent observations. A noisy, rare rule
can drive the result: inspect the counts, censoring and per-rule discrepancies.

For each joint configuration sort the rule errors largest first and minimize
that vector lexicographically. For example, errors of 0.30 and 0.40 beat
0.60 and 0.00 despite a larger sum. Any strict Pareto improvement reduces
at least one sorted component without increasing another, so a winner cannot
be dominated among the evaluated configurations. Exact ties preserve trial
order. This does not establish uniqueness, identification or a global optimum
over neural weights, unseen settings or the underlying population.

All searches use the same development towns. The shared neural grid holds the
utility-trained weights and original priorities fixed; the portable grid
searches timings again under utility. Neither chooses its settings using the
other's holdout. In each panel all books share the same residents, eligible
offers, clock and payroll. The engine, not the optimizer, applies repository
rules. Invalid simulations abort the fit.

The optional per-NPC comparison trains a separate bounded residual for
each stable roster slot, pooling its decisions across training seeds and
opportunity panels. The choice set contains the highest-utility offer of
each eligible playbook, not one vote per target. Apply the same adjustment
to all offers in that book so its internal ranking remains unchanged.
Slots without a choice between books retain utility in the local-only arm.

The hybrid arm trains one town selector on the union of these same
playbook-choice records. This differs from the offer-level shared policy.
Following the model interpolation idea of [Mansour et al. (2020)](https://arxiv.org/abs/2002.10619),
average the town and local bounded adjustments before quantization and
add utility just once. The 50/50 split is fixed before fitting, not a
learned or provably optimal weight. With no local examples use only the
town selector; with no competing book use utility. This is imitation of
synthetic choices, not an estimate of a person's preferences. Freeze
the networks before sampling the same priority and timing proposals as
standalone. Compare the resulting systems on matched towns: a difference
between independently chosen winners need not isolate the selector's
effect if they selected different settings.

The ensemble adds the shared offer-level model, including its action
preferences selected on development towns. Freeze that model before
searching the ensemble's priority and timing grid. For each offer, average
its own shared adjustment with the town and resident adjustments for its
playbook. Give each active model equal weight, quantize once and add utility
once. Omit a missing resident model and omit both book selectors when
there is only one book. Only the shared component can reorder targets
within a book. This two-stage search is conditional on the shared winner;
it is not a joint optimum over preferences, priorities and timings.

For a fixed development panel, a previously dominated tuple cannot become
nondominated merely by adding more tuples: its dominator, or a better one,
is still available. Thus each search can carry just its own prior frontier
into the next sample. Rebuild those settings on the original feasible grid,
rescore on matched towns, deduplicate and rerank before opening the holdout.
This argument assumes unchanged simulation and scoring semantics; start a
fresh archive after changing them. If a rerun changes the shared preferences,
the ensemble rescores its retained settings but previously discarded settings
may no longer be dominated. The proposal seed can change independently
of training and evaluation seeds. The resulting frontier summarizes evaluated
settings, not statistically distinguishable population optima.

### Sampling and uncertainty

Use [common random numbers (Glasserman & Yao, 1992)](https://doi.org/10.1287/mnsc.38.6.884):
match town seeds across arms, keeping training, selection and evaluation
streams distinct. Pairing helps when the outcomes covary positively; it need
not reduce variance. Freeze all winners before evaluation against later
history, following the distinction between selection and testing in
[Varma & Simon (2006)](https://doi.org/10.1186/1471-2105-7-91).
Each held-out rate change uses the sample standard deviation of within-seed
differences divided by the square root of the number of seeds. The unit is
the town, not the number of issues or NPC decisions.

Conditional on fixed history and frozen candidates, assume independent
town draws across seeds within each panel. For `M` reported arm/rule/horizon
rates and `n` held-out seeds per panel, [Hoeffding's bounded-mean inequality
(1963)](https://www.jstor.org/stable/2282952) and a union bound give a
simultaneous 95% radius `min(1, sqrt(log(2 M / 0.05) / (2 n)))`. No independence
between arms or deadlines is needed. A perturbation of every rate by at most
this radius changes each mean absolute error and each sorted error by at
most the same radius. Clip bounds to [0, 1]; a difference of two such errors
can move by twice the radius. This conservative bound can be uninformative
for small panels. It does not cover adaptive reuse of the holdout, historical
sampling error, time drift, missing events or a mismatch between real and
synthetic workloads. A repeated run with the same seeds is not replication.

## Research background

These sources motivate the design, not the choice of game-specific thresholds.
See also the [NPC tuning review](npc-tuning.md) and [paired study archive](experiments/README.md).

| Requirements | Background and application |
| --- | --- |
| R2, R25 | Nosek et al. (2018), [The preregistration revolution](https://doi.org/10.1073/pnas.1708274114). Separate hypothesis generation from confirmation. |
| R3–R6 | Kaufman et al. (2012), [Leakage in data mining](https://doi.org/10.1145/2382577.2382579); Roberts et al. (2017), [Cross-validation strategies for data with temporal, spatial, hierarchical, or phylogenetic structure](https://doi.org/10.1111/ecog.02881). Respect observation time and shared trajectory history. |
| R8–R11 | Varma and Simon (2006), [Bias in error estimation when using cross-validation for model selection](https://doi.org/10.1186/1471-2105-7-91). Evaluate selection outside the tuning folds. |
| R12–R14, R23 | Ross, Gordon and Bagnell (2011), [A reduction of imitation learning and structured prediction to no-regret online learning](https://proceedings.mlr.press/v15/ross11a.html). An acting policy changes the observations it will encounter. |
| R15–R16 | Efron (1979), [Bootstrap methods: another look at the jackknife](https://doi.org/10.1214/aos/1176344552); Holm (1979), [A simple sequentially rejective multiple test procedure](https://www.jstor.org/stable/4615733). Resample independent paired blocks and account for multiple primary tests. |
| R24–R25 | Mitchell et al. (2019), [Model cards for model reporting](https://doi.org/10.1145/3287560.3287596); Gebru et al. (2021), [Datasheets for datasets](https://doi.org/10.1145/3458723). Document intended use, provenance, subgroup results and limitations separately. |
