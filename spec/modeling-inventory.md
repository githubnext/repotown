# Modeling consolidation: inventory and migration

This is the first, descriptive increment of the consolidation requested in
the modeling audit. It records current owners and unresolved boundaries; it
does **not** assert that different models already have equivalent semantics.
The [C4 architecture](architecture-c4.md) retains four separate ownership
boundaries: repository entities and projections, world orchestration,
independent domain models, and software architecture graphs and change impact.
Persistent study lifecycle and provenance belong to `src/studies/`.

## Current ownership and intended direction

“Direction” is a proposed ownership boundary, not a claim that the migration
has happened. Each row points to an existing owner or protocol. A model's
configuration, random draws, transitions and observations remain defined by
its implementation and cited protocol until they are explicitly versioned and
characterized; this inventory does not create a second parameter registry.

| Mechanism | Current owner / consumers | Direction and unresolved overlap |
| --- | --- | --- |
| GitHub entities, approvals and checks | `src/engine/model.js`; world and playbooks | Repository state remains authoritative; review decisions must not bypass GitHub state transitions. |
| World time and lifecycle | `src/engine/world.js`; workflow, playbook and production hosts | World orchestrates steps. Workflow schedules, playbook calendars and production elapsed time still need cross-clock characterization. |
| Work and assignments | `src/engine/playbooks/simulation.js`, `attention.js`, `resource-claims.js`, `src/engine/picker.js` | The playbook board stores jobs and assignments; `resource-claims.js` shares pure six-stage claim evaluation, human execution/inspection availability predicates and idempotent reservation/release guards without introducing a universal scheduler. |
| Attention, flow and supervision | `src/engine/playbooks/attention.js`, `human-accounting.js`, `flow.js`, `supervision.js` | `human-accounting.js` and `observeScheduledHumanWork` partition scheduled human capacity across `interval()` and `idle()` into mutually exclusive `occupied`, `blocked` and `idle` intervals ($T_{\text{scheduled}} = T_{\text{occupied}} + T_{\text{blocked}} + T_{\text{idle}}$, $\sum_i a_i(t) \le 1$), reconciling fractional production allocation ($1 - \text{capacity}$) against playbook claims with zero residual while preserving historical execution trajectories. |
| Developer capability, practice and confidence | `src/engine/developer-model.js`, `playbooks/attention.js`, `organization.js` | The opt-in profile owns capability, practice, retention and confidence. Its productivity adjustment currently covers selected manual code and correction paths, not all work. Cancelled jobs retain partial productive effort in `humanAccounting.cancelledProductiveSeconds` without fabricating completion-only learning evidence. Preserve actor attribution and the eight interaction strategies. |
| Familiarity, skills and reliability beliefs | `playbooks/knowledge.js`, `skills.js`, `ai-trust.js`, `ai-metrics.js` | Component knowledge, skill-specific proficiency, ordinal playbook proficiency, confidence and trust are not interchangeable. Characterize each consumer before replacing any representation. |
| Review eligibility, lifecycle and effort | `playbooks/review-requirements.js`, `review-ledger.js`, `review-queue-measurement.js`, `board.js`, `ai-trust.js`, `attention.js`, `architecture.js`, `simulation.js`; developer and AI-trust studies | `review-ledger.js` indexes revision requests and per-seat approval obligations in $O(1)$, records 13 explicit lifecycle timestamps (preserving `firstReviewAt` as first verdict), attributes waiting residence across 14 blocker categories separately from active inspection and service occupation, bounds retained terminal history with archived aggregates, and reconciles $Q_{\text{end}} = Q_{\text{start}} + A - C - W - S$ independently for PRs, revisions and obligations. |
| Defects, tests, evidence and repair | `src/engine/defect-identity.js`, `src/engine/testing-model.js`, `src/engine/testing-validation.js`, `playbooks/testing.js`, `quality.js`, `repairs.js`; `spec/empirical/testing-effectiveness.md`, `spec/repair-research.md` | `defect-identity.js` owns canonical `DefectIdentity` and keyed native-to-testing resolution (with zero positional joins); `testing.js` and `quality.js` conserve orthogonal 7-dimension defect lifecycles, structured `DetectionEvidence`, `InvestigationRecord` and `RepairAttempt` causal lineage, and strict observable-vs-latent epistemic separation while keeping security advisories and technical debt distinct. |
| Software architecture impact | `src/engine/playbooks/architecture.js`, `src/engine/software/`; `spec/empirical/architecture-networks.md` | Architecture owns component graphs and change impact, not repository entities or general defect truth. |
| Actions and imported workloads | `src/engine/workflow.js`, `src/engine/action-resources.js`, `src/studies/workload.mjs`; `spec/empirical/actions.md` | Actions execution and provisioning share service-model precedence; provisioning uses a mean while execution may sample. Imported fixed service times and endogenous agent work are different interventions; source provenance and exclusions must remain explicit. |
| Agent sessions and inference | Playbook session and supervision state; `workflow.js`, `action-runtime.js`, `economy.js` | Sessions own agent activity; supervision occupies human intervals. Actions owns runner execution. The wallet records charged inference separately from runner service, even on failure. |
| Economic transactions | `src/engine/economic-accounting.js`; domain journals and claims | Shared identity, lifecycle, quantities and valuation. Preserve currencies and estimate boundaries. Testing break-even v1 checks charge ticks only; v2 also detects crossings between charges. Both distribute final avoided benefit retrospectively, not as observed savings. |
| Automation operations | `src/engine/automation-lifecycle.js`, `automation-economics.js`, `centralization.js`; Actions, workflows and campaigns | Share deployed-revision availability and lifecycle observations. The host owns transitions, installation, rollout, permissions, reliability, repair and retirement. |
| Enterprise allocation | `src/engine/enterprise.js`, `enterprise-management.js`, `campaign-portfolio.js`, `enterprise-twin.js` | The organization model and digital twin are different models. Campaign portfolio and twin use the CAO coordinator; the twin uses reconstructed state and sampled outcomes, not full individual town execution. |
| Trial execution and observation | `public/cracktro/sim.js`, `src/studies/`, `src/engine/playbooks/study-observations.js`, `src/engine/enterprise-measurement.js`, `public/study-metrics.js` | CracktroSim executes trials; Studies owns persistent lifecycle and provenance. `study-observations.js` centralizes town study projections, unit conversions, cognitive participation and operator diagnostics; `public/study-metrics.js` and `src/studies/semantics.mjs` attach stable metric IDs, units, populations, intervals, missing-data rules, versions, source mechanisms and scoped limitations. |
| Gameplay and presentation | `src/engine/gameplay-definition.js`, `gameplay.js`, `gameplay-graders.js`; `spec/empirical/going-viral.md` | Game definitions own objectives, difficulty, progression, crisis scheduling, feedback and acceptance. All three games compose the same portfolio, automation and reduced delivery models. A live slide town and a study worker are separate even when seeded alike. |

### Mechanism contracts to characterize

These are inventory-level contracts, not a promise that every caller exposes
every field. The owner and protocol in the preceding table remain the source
for parameter defaults, versioned assumptions and random-key definitions.
An empty or unknown field in a protocol must not be filled by inference from
another execution path.

| Mechanism | Inputs and mutable state | Transitions, resources, randomness and observations |
| --- | --- | --- |
| Repository and world | Entity state, events, configuration and simulated time | The world steps hosts; repository transitions update GitHub entities and emit events. Domain adapters own their draws and resource claims; projections do not themselves authorize actions. |
| Work and human attention | Assigned jobs, calendars, sessions, availability and interruption state | Jobs consume elapsed, occupied and productive time differently; supervision and travel have separate observations. Agent execution and CI waiting need not occupy human attention. Reconcile all owners before adding their counters. |
| Developer and organization | Profile, actor, task, participation, evidence and component context | Completed activity can update practice and confidence; elapsed time can update retention. Capability priors and some decisions use seeded draws. Profile state is latent and assessments are separate observations. |
| Knowledge, trust and preferences | Component history, personal or external outcomes, skill and policy settings | Knowledge, confidence, trust and preference update or influence decisions through different adapters. A belief is not a defect or performance observation. Units and evidence strength are domain-specific. |
| Review | Current pull/head, review route, required human goal, contributors, reviewers, checks and work state | Offer eligibility, sampled inspection, findings and votes are separate transitions. Human review occupies time; review jobs may use seeded duration and detection draws. The board and study metrics observe different queue concepts. |
| Testing and quality | Defect identity and latent discoverability, assets, revision, strategy and available effort | Tests and reviews produce evidence through their documented conditional detection channels. Testing assets can deteriorate and need maintenance; discovery and repair update distinct records and ledgers. Unchanged deterministic tests do not redraw. |
| Software architecture | Component/dependency graph, proposed change and architecture policy | Impact analysis supplies constraints and effort to work and review. Graph changes and impact observations are not themselves a repository merge or a defect finding. |
| Actions and agent execution | Workflow attempt, dependencies, labels, service model, runner pool, session and configuration | Runners queue and consume service; agent execution and inference are distinct from human supervision. Seeded service draws differ from imported fixed durations. Attempts, queue waits and costs are separate observations. |
| Economic and enterprise allocation | Resource claims, funding, staffing, work and valuation policies | Domain ledgers and CAO allocation update their own balances and receipts. Human hours, credits and runner service retain their units; counterfactual avoided cost is not expenditure. Aggregate outcomes may be sampled rather than individually simulated. |
| Studies and observations | Catalog definition, protocol, parameters, seeds, trial outputs and run manifest | CracktroSim executes trials; the Studies service records lifecycle and provenance. Reducers report metric definitions, cutoffs and limitations, not new behavioral decisions. Paired seeds alone do not guarantee common mechanisms. |
| Gameplay and operators | Player choices, configured playbooks, study results and projections | Gameplay and Clover present and influence available operations; study projections do not silently apply interventions. Presentation consumes observations rather than owning simulation truth. |

## Execution contracts and scientific limitations

| Path | Resolution and workload | Interpretation and compatibility |
| --- | --- | --- |
| Native town | Individual playbook jobs, world ticks, GitHub events and optional domain models | The reference for the mechanisms it actually enables, not a reference for disabled models. |
| AI trust and developer H–J | Native town playbooks with study-specific treatments and measurements | Developer profiles and attention are opt-in. The [developer protocol](empirical/augmented-developer.md) describes the versioned assumptions and synthetic evidence. |
| Testing A–G | Weekly testing investment and effectiveness | The [testing protocol](empirical/testing-effectiveness.md) defines conditional trigger, observation and recognition, correlated blind spots and model validation limits. Do not count repeated observations as independent discoveries. |
| Enterprise twin and campaign portfolio | Aggregated campaign, resource and sampled outcome models | [Twin](empirical/enterprise-digital-twin.md) and [portfolio](empirical/campaign-portfolio.md) approximations are not full town executions. Equal seeds alone do not prove equivalence. |
| Offline Actions replay | Imported attempts with fixed service times | Recomputes scheduling against runner capacity; it cannot establish endogenous agent behavior or real-world accuracy by itself. |
| Going Viral | Versioned educational scenario over Automation Tax | Preserve game, underlying model and measurement versions; do not pool historical outputs whose definitions changed. See its [protocol](empirical/going-viral.md). |

Study metadata and provenance already reside in the catalog and Studies
service. Comparisons carry explicitly recorded limitations by run; Enterprise
Campaign Surge also declares measurement-scoped limitations. Catalog fidelity
profiles now describe adoption, the enterprise twin, campaign portfolio, Going
Viral, Campaign Surge, Actions Capacity, AI Trust and developer Studies H–J,
Testing Studies A–G, Automation Tax, Coordination Tax, Price of Success,
Fragile Ecosystem, Centralization Dividend, the Calibrated Enterprise
illustration and Enterprise Temporal Resolution.
These profiles are current discovery
metadata, not historical run provenance. All 93 current catalog Studies now
have question-specific profiles covering execution path, granularity, time,
workload, resources, interventions, limitations and evidence basis. This
catalog-coverage milestone does not establish empirical accuracy, applicability
or validated operating ranges. General mechanism-level propagation and
complete per-measurement coverage remain open. Explicit `metricDefinitions.dependsOn` links propagate scoped
limitations transitively to dependent measurements, preserving the source in
`propagatedFrom`; undeclared dependencies are unknown, not absent. Cycles and
unknown metric references are rejected. Existing protocols remain authoritative. Where a protocol lacks a
unit, clock, random-stream owner, observation cutoff, resource constraint or
validation scope, report it as unknown rather than infer equivalence. A failed
mechanism validation should eventually qualify only conclusions depending on
that mechanism, not unrelated accounting observations.
`./repotown studies search review --parameters` and MCP `study_list` with
`parameterQuery` expose matching existing Study parameter metadata; they do
not establish mechanism ownership.

### Question-specific applicability and credibility

These are bounded **candidate uses**, not a model selector or a declaration
of interchangeable results. The linked protocols own versions, inputs,
mechanisms and estimands. Their absence from a cell below is not evidence
that a mechanism is disabled. Computational cost depends on the selected
design and host; use `./repotown studies estimate` and report unknown costs
as unknown. No independently validated workplace operating range is claimed
for the candidate adoption conclusions.

| Path and authoritative protocol | Candidate question and intervention | Resolution, required inputs and outcomes | Important boundary |
| --- | --- | --- | --- |
| [Native adoption town](empirical/agent-adoption-verification.md), with [source-linked mechanism parameter evidence](agent-adoption-mechanisms.json) | Agent access and delegation, review quotation and review-only staffing; native supervision, review, repair and Actions | Individual jobs, review seats, actors and Actions over a bounded cutoff; keyed issues, schedules, policy and seed. Reports service and delivery; defect truth is latent. | Four-day and exploratory seven-day results have different exposure and censoring. Neither validates workplace effects. |
| [Enterprise twin](empirical/enterprise-digital-twin.md) | Aggregate enterprise dispatch and campaign forecasts under specified daily capacity policies; reconstructed queues and sampled worker outcomes | Hourly dispatch and daily summaries; imported or synthetic starting state, demand and capacity. Credits, queues and delivery are distinct; hidden state is inferred or simulated. | Reduced reviewer and outcome models are not individual developer trajectories; its held-out limitations do not validate adoption effects. |
| [Campaign portfolio](empirical/campaign-portfolio.md) | Campaign allocation, ownership and reserved review capacity; competing credit, reviewer and runner resources | Weekly activity within monthly reporting; campaign demand, credits, review and runner capacity. Reports deliveries, alerts, resource use and exposure. | Aggregate charges lack native per-attempt inspection and waiting; do not compare missing quantities as zero. |
| [Gameplay simulation](empirical/going-viral.md) | Educational staffing, automation and testing decisions under specified game policies | Scenario decisions and progression over game weeks; a fixed game, market and configuration. Reports gates, product, cash and synthetic incidents. | Simulated playability is not observed human learning; independent participant evaluation is needed. |
| [Actions execution](empirical/actions.md) | Runner contention and workflow execution under configured pool sizes, scheduling and service policies | Individual workflow attempts and runner service; triggers, workflow definitions, capacity and service distributions. Reports starts, queue waits, execution and billed quantities. | Runtime saturation does not establish developer productivity or GitHub-wide scheduling guarantees. |
| [Offline CAO replay](empirical/actions.md#opt-in-offline-gh-cao-workloads) | Counterfactual runner capacity and scheduling for retained, fixed attempts and their dependencies | Imported attempt identities, arrival times, service and configured capacity; reports replayed waits and service. | Fixed recorded work cannot generate endogenous adoption, unseen attempts or missing usage. |
| [Developer behavior](empirical/augmented-developer.md) | Synthetic skill, practice, assistance, learning and forgetting alternatives | Individual developers, tasks and playbook activity; profiles, calendars, tasks and seed. Reports observed activities and assessments; capabilities and recognition are latent. | Profile assumptions and selected code paths are not a validated general model of human productivity. |
| [AI trust and delegation](empirical/ai-trust-odd.md) | Trust-mediated delegation, reporting, review and supervision policies | Individual sessions and reviewer events at town resolution; trust rules, agent availability, work and seed. Reports delegation, occupied human time and reviews. | Trust is a modeled belief, not independently observed trust or independent review effectiveness. |
| [Testing effectiveness](empirical/testing-effectiveness.md) | Detection, test investment, flakiness and correlated-assumption scenarios | Test assets and defect populations over configured cycles; strategy, effort, latent defects and trigger/oracle assumptions. Reports evidence and cost; unseen defects remain latent. | Repeated observations are not independent discoveries; estimates and ledger costs need not be scheduled labor. |
| [Automation economics and gameplay](empirical/automation-gameplay.md) | Simulated hiring, assistance, outsourcing, automation investment, maintenance and break-even policies | Game weeks, workflows, demand and modeled valuations; reports charged costs, upkeep and product/service gates. | Counterfactual avoided cost is not cash revenue; synthetic outcomes and illustrative valuations are not an enterprise financial forecast. |

#### Assumptions, calibration, cost and version boundaries

The rows below extend the candidate paths above; their linked protocols, recipes
and implementations remain authoritative. “No independent range identified”
means this inventory does not identify a population and operating range in
which predictions from that particular implementation were independently
validated. Literature findings, fitted inputs, held-out **synthetic** seeds,
replay and accounting checks are not that validation.

Computational cost (wall time, peak memory and storage) is **unknown for every
path below** at a specified revision and host unless measured for the chosen
design. Use `./repotown studies estimate` on the resolved Study or imported
spec for an estimate, not a measured benchmark; the simulator's coins,
credits and modeled dollar costs are different quantities.

Versions below are current catalog measurement defaults, not proof of
historical run versions. The [metric resolver](../public/study-metrics.js)
uses a per-metric version when declared, otherwise the Study measurement
version or default 1. Read the actual resolved definitions and run manifest
before comparing runs; model, game and measurement versions are distinct.

| Candidate path and implementation | Assumptions and latent state | Calibration and independently validated range | Current measurement version / cost scope |
| --- | --- | --- | --- |
| Native adoption: [worker](../public/cracktro/studies/agent-adoption-verification.js) | Synthetic keyed issues and profiles; guarded one-approval routing and a fixed perceived delegation cost in the primary panel. Introduced and escaped defects and clean-merge truth are evaluator-only, not workplace observations. | No enterprise calibration; independent workplace range not identified. The [D1–D5 discrepancies](agent-adoption-mechanisms.json) remain unresolved. | Default 1; runtime cost unknown for each panel and horizon. |
| Enterprise twin: [host](../src/engine/enterprise-twin.js) | Recipe uses illustrative priors; reconstruction and sampled worker tuples do not represent individual human trajectories. Hidden opportunities and debt are inferred or simulated. | A separate bounded ABC/history-matching procedure can fit supplied history; the bundled Study is not that fitted cohort. Synthetic predictive cells failed locked baselines; no independent workplace range identified. | Default 1; synthetic Study and optional calibration have different, unmeasured runtime costs. |
| Campaign portfolio: [host](../src/engine/campaign-portfolio.js) | Local/central ownership, demand and review capacity are configured; hidden open work can be absent from observations. Quality risk and rebound are assumptions. | Optional receipt-based calibration requires matched observed statistics; held-out synthetic policies are not a workplace validation. No independent workplace range identified. | Default 1; cost depends on campaigns, horizon and trace, and is unmeasured here. |
| Gameplay: [Going Viral worker](../public/cracktro/studies/going-viral.js) | Synthetic market, detection, pricing and staffing rules govern simulated product and cash; latent faults are separate from discoveries. | Pedagogical rates, not company calibration. No independently validated player-learning or workplace range identified. | Going Viral game v3, `automation-economics@2`, measurement 3; computational cost unmeasured. |
| Actions: [runtime](../src/engine/workflow.js) and [worker](../public/cracktro/studies/actions-capacity.js) | Configured events, capacities and service laws; unobserved future arrivals and failure draws are model inputs, not measured production truth. Stable `github` ordering is an approximation, not a GitHub guarantee. | `calibrateActions` can collect completed service samples; censoring and selection remain limitations. No held-out real Actions range is supplied for the comparison. | `actions-capacity` default 1; computational cost varies with mode, jobs and workload and is unmeasured here. |
| Offline CAO: [adapter](../public/cracktro/studies/actions-offline.js) | Retained attempts and durations are fixed; omitted attempts and missing credits remain unknown, not simulated latent successes or zero usage. | Input records are not a scheduler calibration; the protocol supplies no held-out real Actions range for this replay. | `actions-capacity` default 1; one worker step can replay many imported jobs, so its computational cost is workload-dependent and unmeasured here. |
| Developer behavior: [model](../src/engine/developer-model.js) and [town worker](../public/cracktro/studies/developer-town.js) | Seeded correlated capability priors, learning and forgetting rates are assumptions. Capabilities and recognition are latent; activities and assessment results are separate observations. | Literature provides candidate targets, not fitted RepoTown productivity or learning coefficients. No independent workplace range identified. | Developer Studies H–J use measurement 2; runtime cost varies with town and horizon and is unmeasured here. |
| AI trust: [worker](../public/cracktro/studies/ai-trust.js) | Initial beliefs, task quality and failure reports are assumed; latent defects and modeled belief state are not independently observed human trust. The four-day catalog recipe does not enable longitudinal developer profiles. | Research motivates constructs, not a calibrated psychology; no independent workplace range identified. The separate ten-day research panel is not the catalog recipe. | Default 1; the catalog recipe and longer panel have different, unmeasured computational costs. |
| Testing: [shared model](../src/engine/testing-study.js) | Seeded defect calendar, trigger/oracle and maintenance assumptions; latent defects and undiscovered escapes differ from observed evidence. | The [evidence catalog](empirical/testing-evidence.json) separates measured sources, transferred proxies and hypotheses; executable calibration checks are scenario diagnostics, not independent validation of these estimands. No independent workplace range identified. | Studies A and C–G default to 1; B (`testing-automation-roi`) is 2. Recipe horizons and factors differ from parts of the ODD; computational costs are unmeasured here. |
| Automation economics and gameplay: [economic model](../src/engine/automation-economics.js), [gameplay host](../src/engine/gameplay.js) | Synthetic workload, prices, maintenance and valuation; realized simulation receipts and costs are not realized workplace savings. Latent-state coverage for the general economic model is not established by this inventory. | The Automation Tax's optional [offline adapter](empirical/automation-economics.md#offline-calibration) can prepare authorized observations, but no external data was used to fit those simulations. No independent workplace range identified. | Automation Tax defaults to measurement 1; Going Viral has game v3, model 2 and measurement 3. Other games and historical versions require their own manifests. Computational cost is unmeasured here. |

| Credibility level | What a passing check establishes | What remains separate |
| --- | --- | --- |
| Implementation verification | The specified implementation preserves the tested invariants or replay suffixes under stated fixtures. | Tests cover only exercised states and do not establish that the model represents reality. |
| Internal validation | Explicitly comparable estimands agree within declared synthetic controls or expose a discrepancy. | Matching labels, accounting or a shared seed does not prove semantic equivalence or empirical validity. |
| Empirical validation | Frozen model predictions reproduce independent observations for a defined population and range. | No such workplace range is established for the adoption case. |
| Intervention validation | Frozen predictions survive independent evaluation of organizational changes. | Neither in-sample fit nor synthetic interventions establish this. |

### Claim-level credibility at the Phase 2G checkpoint

These statuses concern the cited model, measurement and operating range, not
the general truth of a claim about software organizations. **Partially
supported** means the cited synthetic checks exercise only part of the
claim. **Inconclusive** means the evidence does not establish it.
**Unobserved** means the cited protocol does not contain an independent
evaluation of that claim; it does not mean relevant literature is absent.
The empirical and intervention columns do not inherit synthetic test results.

| Claim and evidence | Implementation | Internal | Empirical | Intervention |
| --- | --- | --- | --- | --- |
| Implementation acceleration: [adoption cohort](empirical/agent-adoption-verification.md#phase-2g-fixed-cohort-scorecard), D1 | Partially supported | Inconclusive | Unobserved | Unobserved |
| Submission amplification: [adoption cohort](empirical/agent-adoption-verification.md#phase-2g-fixed-cohort-scorecard), D1 | Partially supported | Inconclusive | Unobserved | Unobserved |
| Review congestion: [finite queue controls](empirical/review-queue-benchmarks.md) and adoption D3 | Partially supported | Partially supported | Unobserved | Unobserved |
| Inspection dilution: [adoption cohort](empirical/agent-adoption-verification.md#phase-2g-fixed-cohort-scorecard), D3 | Partially supported | Inconclusive | Unobserved | Unobserved |
| Defect amplification: [generation controls](empirical/agent-adoption-verification.md#exploratory-generation-controls), D2 | Partially supported | Inconclusive | Unobserved | Unobserved |
| Reviewer capacity benefits: [adoption cohort](empirical/agent-adoption-verification.md#phase-2g-fixed-cohort-scorecard) and [cross-model replay](empirical/cross-model-convergence.md), D4–D5 | Partially supported | Inconclusive | Unobserved | Unobserved |
| Economic return from adoption: [adoption protocol](empirical/agent-adoption-verification.md), D1–D5 | Inconclusive | Inconclusive | Unobserved | Unobserved |
| Enterprise campaign effectiveness: [portfolio protocol](empirical/campaign-portfolio.md) | Partially supported | Inconclusive | Unobserved | Unobserved |
| Automation investment effectiveness: [gameplay protocol](empirical/automation-gameplay.md) | Partially supported | Inconclusive | Unobserved | Unobserved |

Adoption results are through a four-day synthetic cutoff, except the
separately identified exploratory controls. In particular, inspection per
ready seat is not measured verification effectiveness; defect lineage has
unresolved attribution and censoring; and clean merges are not realized
economic value. The queue controls evaluate finite service and an
aggregate-only stationary reference, not workplace queue behavior.
Portfolio and gameplay outcomes use synthetic rates and valuations. No
independently validated workplace operating range, organizational
intervention, or causal economic return is established by these rows.

### Phase 2G consolidation checkpoint

The following counts compare `main` at `2589c57` with this checkpoint. They
are scoped inventories, not estimates of total repository-wide duplication.

| Measured item | Before | After | Scope and owner |
| --- | ---: | ---: | --- |
| Machine-readable D1–D5 discrepancy entries | 0 | 5 | `spec/agent-adoption-mechanisms.json`; all five remain unresolved. |
| Adoption inputs with parameter-evidence entries | 0 | 15 | `spec/agent-adoption-mechanisms.json`; empirical priors, sensitivity and independent validation remain unknown for these entries. |
| Catalog metrics with nonempty dependencies | 0 | 2 | `public/studies.json`: adoption escape probability and modeled cost per clean merge; three declared edges in total. |
| Supported audited multi-run adoption cohort operations | 0 | 1 | `src/studies/adoption-cohort.mjs`, exposed through Studies CLI, service and MCP. |
| Node Studies bootstrap forwarding wrappers | 1 | 0 | `src/studies/semantics.mjs` now calls the existing `public/study-metrics.js` implementation directly for arm and paired intervals. |
| Production Study local sum, mean and nearest-rank helpers | 3 | 0 | `scripts/production-study.mjs` now uses shared implementations in `src/engine/experiment-statistics.js`; its sample SD and interval remain local. |
| Shared series-local nearest-rank helper | 1 | 0 | `series()` in `src/engine/experiment-statistics.js` now calls the existing `nearestRank()` for its three percentiles. |
| Net tracked-file deletions | N/A | 0 | Net `git diff --name-status main...HEAD`; this does not prove that no redundant functions remain. |

Repository-wide duplicate implementation counts, runtime and memory overhead,
unqualified comparisons outside the migrated paths, protected holdout
enforcement, and final-head replay coverage have not been measured here.
The existing enterprise calibration adapter is reused, not replaced. The
above changes do not establish that the requested consolidation is complete.

#### Exploratory host-cost measurements

On the same shared host with Node 26.15.1, three sequential runs per
revision used `npm run --silent perf -- --seed 42 --repos 10 --clients 2
--rounds 100`: 20 replicas, 2,000 transactions and ten warmup rounds.
This exercises town ticks, in-process MessageChannel replication, issue
edits and reconciliation, not Studies execution, WebGL or WAN behavior.

| Revision | Wall ms median (range) | Round p50 ms median (range) | Round p95 ms median (range) | Peak RSS KiB median (range) |
| --- | ---: | ---: | ---: | ---: |
| `2589c57a6a0599dd64a720a5ac4ff207f87c70a4` | 1,743.078 (1,542.369–2,170.974) | 13.623 (12.746–17.636) | 34.156 (28.660–37.946) | 205,840 (203,904–207,528) |
| `e830164e2c7f6e410f58e4d5da5e1231f9498e65` | 4,874.910 (3,478.195–149,614.732) | 45.615 (31.817–128.451) | 83.135 (61.727–3,978.455) | 201,400 (144,436–202,292) |

Median client-prediction p50 was 4.414 versus 16.971 ms; upstream and
downstream byte counts matched. Available host memory fell to about 87 MiB,
with no swap, and load changed substantially. These results are exploratory,
not an attributable runtime or memory overhead estimate. A two-seed,
16-cell adoption Study attempt completed twice on the baseline and once
on the integration revision; further baseline attempts hit initialization
deadlines and the integration replay was interrupted. Thus neither Studies
execution nor replay has a defensible three-run comparison here.

For the scoped adoption parameter audit, `main` at `2589c57` has no
`parameterEvidence` section. The current [audit](agent-adoption-mechanisms.json)
records 15 inputs; eight link existing empirical-reference catalogs for
context, but none has an independently applicable empirical prior or
quantitative sensitivity estimate in this audit. These are counts of
documented entries, not estimates of all consequential parameters. The
number of protected independent workplace datasets and independently
validated interventions remains unestablished. The opt-in identity and
integrity checks described in [calibration](empirical/calibrated-enterprise.md)
do not themselves provide protected access or authenticated provenance.

### Phase 2G.1: native adoption measurement audit

The [catalog](../public/studies.json) declares the dependencies. The
[validator](../public/study-metrics.js) checks the recorded declarations
against an independently specified set of reducer requirements. It does
not reconstruct missing edges from those requirements. Run
`node --test test/study-limitation-scoping.test.mjs` to check the catalog,
browser snapshot, run metadata and adversarial mutations.

The [Phase 2G.1 assessment](empirical/adoption-qualification.md) keeps the
historical scorecard above separate from the new qualification receipts.
Across 93 catalog entries (1,644 metric occurrences), **one** template has
an audited version-3 graph; 92 remain unknown. Adoption went from 3/13 to
13/13 explicit `dependsOn` lists. Eleven are leaves **among catalog
measurements**. The three directed catalog inputs to two ratios have not
changed. Counting each typed reference once per metric and type gives:
40 mechanism (21 distinct [inventory IDs](agent-adoption-mechanisms.json)),
28 measurement, 48 derived, 43 treatment, 16 calibration (11 distinct
parameter-evidence identities), 43 observation and 54 qualification
references. These are not 272 independent effects. An empty calibration
list does not establish empirical support.

`dependsOn` points from an output to a **value used in its computation**.
Only these catalog edges propagate measurement caveats. Other dependencies
identify generating mechanisms, receipt fields, reductions, interventions,
assumptions needing calibration, observation rules and interpretation
gates. They do not claim an identified causal effect. For example, a quote
can change simulated service; the measured sum of assigned quotes is not
an input to the sum of active inspection seconds. Nor is the count of
introduced defects an operand of the count of escapes.

The [trial join](../public/cracktro/studies/adoption-trial.js) combines
[native observations](../public/cracktro/studies/convergence-verification.js)
with workload, staffing, review, quality and economic receipts. In
particular, the attempt-based inspection result replaces the earlier
request-ledger projection. The following are the final value sources:

| Catalog output | Authoritative calculation and boundary |
| --- | --- |
| `cleanMerges` | [Common observation](../src/engine/playbooks/study-observations.js): managed merges less defective merges. Acceptance and latent defect state are evaluated at cutoff, not inferred from review approvals. |
| `implementationHours` | [Human accounting](../src/engine/playbooks/human-accounting.js): implementation activity seconds / 3,600. Native versus matched implementation controls work demand, not measured human time; autonomous execution is excluded. |
| `supervisionHours` | Same accounting: human supervision activity seconds / 3,600, including answer and verify, distinct from delegation briefing and autonomous sessions. |
| `readyObligations` | [Review readiness](../src/engine/convergence-workload.js): count approval seats alive at revision readiness, not all requests. Review-ready uses the fixed input rows. |
| `requestedInspectionHours` | [Review exposure](../src/engine/adoption-exposure.js): sum assigned attempts' quoted minutes / 60. No quote for an unassigned seat. |
| `reviewInspectionHours` | Same exposure: sum active inspection seconds / 3,600 including partial service. Not preparation, residence or proof of effective verification. |
| `reviewWaitingHours` | Common observation: sum [request waiting](../src/engine/playbooks/review-ledger.js) seconds including archived residence, / 3,600. Review-ready sums its fixed request ledger. Open requests contribute only through cutoff. |
| `introducedDefects` | [Truth projection](../src/engine/testing-model.js) of introduced population, including unfinished work and new repair introductions. [Identity](../src/engine/defect-identity.js) and optional lineage distinguish new defects from repeated observations; a count does not establish attribution. |
| `escapedDefects` | Same truth projection of escaped population, checked against [quality receipts](../public/cracktro/studies/adoption-quality.js). Lifecycle status at cutoff does not resolve later escapes. |
| `escapeProbability` | Quality receipts: escaped / introduced defects **per trial**. Censored histories still limit interpretation. |
| `costPerCleanMergeUsd` | [Adoption economics](../public/cracktro/studies/adoption-economics.js) joins [accounting](../src/engine/economic-accounting.js) with valuation. Noncatalog `modeledCostUsd` = scheduled payroll + consumed runner service + token and inference charges + realized incident remediation + expected escaped liability. Divide by clean merges. Occupation is not added again, and delivery value is not a cost. |
| `verdicts` | Review exposure counts attempts with a non-null verdict time, including rejections but excluding unfinished attempts. |
| `unfinishedDemand` | Common observation counts open issue entities at cutoff; reconcile admitted issues against this backlog plus delivered units. Not open pulls or eventual failure. |

[Treatment resolution](../src/engine/adoption-treatment.js) precedes the
trial; the [report audit](../src/engine/adoption-report.js) checks resolved
controls, actual exposure, shared inputs and reconciliations before
contrasts. Four-day native and seven-day exploratory cutoffs are separate;
the six-hour review-ready panel has only the five service endpoints.
The [worker](../public/cracktro/studies/agent-adoption-verification.js)
serializes unavailable values, including zero-denominator ratios, as −1.
Zero counts remain observed. [Factorial reductions](../src/engine/adoption-factorial.js)
average available trial values, not pooled ratios. [Paired differences](../src/engine/paired-difference.js)
require complete pairs for intervals. The nine-contrast adjusted family
uses only the preregistered `cleanMerges` cohort.

Unknown provenance, incomplete declarations, a structurally complete DAG,
semantically audited coverage and invalid declarations are distinct. Only
the audited scope can yield `complete`; a self-assertion or all-empty lists
cannot. The audit is conditional on the stated implementation and graph
version, not authentication, statistical support, empirical validation or
intervention qualification. Version-1/2 records retain their historical
declarations and scores, not today's coverage.

### Measurement and assumption boundaries

The [developer evidence catalog](empirical/developer-behavior-evidence.json)
is version 2 and the [testing evidence catalog](empirical/testing-evidence.json)
is version 1. Both distinguish empirical support, calibrated parameters,
assumed mechanisms and unvalidated hypotheses; a shared category name does not
make populations, treatments or parameter values interchangeable. The
catalogs and their linked ODD documents, not this table, own the assumptions.

| Observation | Existing definition | Reconciliation boundary |
| --- | --- | --- |
| Developer human, review, steering and reconstruction hours | Scheduler seconds converted to hours, accumulated through the town cutoff | Review, steering and reconstruction are subsets of human time; adding these to total human hours double-counts them. |
| Developer agent hours and inference cost | Machine activity time and separately valued token consumption | These are not human labor or necessarily Actions runner service; concurrent elapsed times cannot simply be summed. |
| Developer capabilities and recognition | Latent profile dimensions and conditional recognition after a defect is triggered and observed | Capability is not an observed test score. The testing ODD owns the trigger and oracle conditions; verification is not a second independent defect. |
| Testing costs and avoided incidents | Manual and automated lifecycle cost ledger and modeled counterfactual incident value | Retained engineering estimates can identify hours, wage value and opportunity uplift. They do not establish scheduler occupation. Avoided incident value is not expenditure or revenue. |
| Enterprise review queue | Event-based occupancy over declared intervals and cutoffs | A time-weighted queue, a terminal snapshot, and a per-pull wait measure different populations and horizons. |

Testing-ledger conservation covers its category amounts and charge timeline.
It does not establish whether an engineering estimate overlaps scheduler
labor or attribute an avoided incident benefit to a particular labor charge.
Keep those observations separate until their work and benefit identities can
be traced.

For managed pulls without a saved `humanGoal`, the pipeline and AI metrics now
use `required` as the human quorum, matching the existing outstanding-seat
count. Earlier code could report such a pull ready despite outstanding human
approvals. Historical observations are not rewritten; comparisons involving
those snapshots must account for the corrected predicate.
The town's `world.playbooks.reviewEligibility(pullId, personId)` exposes the
same review-specific blocker as claim evaluation; it does not account for
board arbitration, rule filters or a person's overall availability.
`world.playbooks.inspect(pullId).reviewEligibility` instead previews each
candidate's offer separately. The wait explanation now reuses those previews
for outstanding reviews, including actor-specific TownByte rules. Previously
it could report a staffing shortage despite an available personal offer,
or start review without initializing the head's repair accounting. Enrollment
now requires a matching rule, including at least one accepting actor for a
personal rule. A candidate alone cannot authorize automatic landing. Before
enrollment, inspection projects the route minimum and first-offer gate
without initializing the head, running checks or consuming a decision.
Neither API reports [actual dispatch](review-capacity.md#live-dispatch-cut).

With AI trust enabled, the historical `verification` policy uses
`verificationMinutes` for an agent-authored pull in productive minutes per
size unit. The offer estimate and assigned review both use it; architecture
effort is added separately.
This is not elapsed service time. See the [parameter assumptions](empirical/ai-trust-parameters.md).
The `reviewEffort: "baseline"` intervention restores the playbook work
distribution without changing perceived delegation cost. AI Trust and
developer Studies H–J share the first eleven worker fields. H–J expose
the policy override; `./repotown studies search reviewEffort --parameters --json`
reports its choices and effective default without changing archived arms.
The [review effort characterization](review-effort-characterization.md)
records where quoted expectations and assigned work intentionally diverge.

Component familiarity, retrieval, reviewer coverage and profile capabilities
use different inputs and formulas; profile practice does not automatically
change component knowledge. Characterization tests preserve those boundaries
until an explicitly versioned model revision establishes a shared meaning.
Organization actors distinguish agents from same-named people. Previously, a
resident named `copilot` shared one actor with the engine, so a landing could
update the same actor twice. Legacy component skills with mixed attribution
remain shared history rather than being assigned to either participant;
other irrecoverable attribution and compatibility limits are documented in
`spec/organization-actor-identity.md`.
Likewise, playbook CI flake percentage and testing-model flakiness are
separately configured. Town `runnerSlots` and Actions pool capacity are
separate inputs: in particular, an Actions capacity of zero currently
corresponds to a playbook fallback of four slots while the Actions pool
retains zero. The Actions runtime owns physical capacity, so board checks
still wait when that pool is empty. The board setting also affects policy
heuristics; aligning their estimates with physical capacity remains open.

Testing ledger snapshots now retain charged entry IDs, so a restored ledger
does not charge a known entry twice. A historical snapshot without IDs still
loads and retains its totals, but cannot recognize an entry charged before
that snapshot; do not replay old charges against it. ID storage grows with the
number of distinct charges.

For clarification sessions that require travel, the current supervision
latency timestamp is cleared when travel starts, while answering starts after
arrival. Whether the reported latency is intended to mean response departure
or answer start has not been validated; compare it with travel and blocked
session measures only after specifying that boundary.

CracktroSim uses a seeded Mulberry32 stream and saves its generator state in
checkpoints. Its named statistics streams derive a seed without consuming the
worker stream. This does not imply every domain model uses a separate stream:
adding draws to a shared stream may change later behavior, so new observations
must be checked against seeded trajectories. Record the simulation time unit,
cutoff and treatment pairing for each comparison rather than assuming they
match across hosts.

Board-only snapshots retain economy, quality and Actions stream states, but
not NPC execution or production. Use the [Phase 2F host cut](#phase-2f-continuation-contract)
to resume script locals, waits, draws and fractional production capacity
together. Portal availability queries do not consume that credit; a resident
with less than full published production capacity cannot leave through a portal.

The browser and Node study summaries use linearly interpolated medians and
agree on ordinary finite inputs. Their historical implementations distinguish
signed zero in memory (`+0` versus `-0`); do not replace one with the other
without classifying that divergence. JSON serialization does not retain the
sign of zero.

## Migration sequence

Each increment must be independently reviewable and mergeable. It must retain
old artifacts and save behavior when the user's explicit compatibility
requirements apply, without silently relabeling historical results.

1. **Baseline and contracts.** Capture seeds, configurations, model and
   measurement versions, event sequences, resource totals and observation
   horizons for representative native, study and replay paths. Characterize
   save/restore of active work and reviews, and deterministic random streams.
2. **Human work and review.** Reconcile attention, supervision and production
   claims over the same human clock; then extract review requirements,
   reviewer-specific eligibility and reason codes, effort and versioned queue
   definitions. Preserve ranking separately from eligibility and distinguish
   estimated, occupied and productive review effort.
3. **Quality and developer behavior.** Trace defect identity and evidence
   across testing, review, repair and incidents. Preserve conditional and
   deterministic detection, hidden truth, actual actor attribution and
   independently versioned assumptions. Resolve capability and familiarity
   only after characterizing existing manual and delegated paths.
4. **Automation and economics.** Reuse the Actions scheduler where individual
   attempts are modeled. Reconcile resource quantities and transaction identity
   across testing, runner, agent, enterprise and portfolio ledgers; retain
   distinct valuation and counterfactual policies.
5. **Fidelity and scientific methods.** Declare profiles in existing Studies
   metadata, compare compatible reduced scenarios, and propagate relevant
   limitations into results and operator interfaces. Exact semantics require
   exact comparisons; approximations require predeclared tolerances and
   validation scope. Do not normalize unexplained divergence away.
6. **Remove duplication.** Delete an old mechanism only after its consumers
   migrate, seeded characterization and browser/Node contracts pass, and
   material differences are classified as refactoring, corrected defect or
   separately versioned scientific revision.

Before each behavioral change, test resource conservation, review eligibility,
latent-information boundaries, deterministic replay, persistence and the
relevant measurement denominators and cutoffs. Include representative town
and enterprise performance comparisons before claiming scale equivalence.
The [Studies protocol](empirical/studies.md) and each domain ODD/TRACE
document remain the scientific record; no new runner is introduced here.

### Ownership changes in this increment

| Mechanism | Before | After | Remaining boundary |
| --- | --- | --- | --- |
| Open/draft pull count | Separate AI Trust and developer Study predicates | One shared count consumed by both | Not a review backlog or a time-weighted queue |
| Human approval quorum and independence | Board, review path, pipeline and metrics evaluated overlapping conditions | Shared review requirements and contributor/reviewer exclusions | Other board blockers, assignment, bot paths and queue horizons remain distinct |
| Review explanations | Claim blockers were internal to board evaluation | The board's review-specific evaluation is also available to town operators | A positive result is not an offer or an availability guarantee |
| Discovery counters | Quality and testing incremented the same ledger counters separately | One counter update operation; each domain retains its evidence transition | No universal defect identity or cross-domain incident reconciliation |
| Actions service selection | Provisioning and execution repeated precedence rules | One service-model selection operation | Forecast means, sampled execution and historical null handling remain distinct |
| Supervision demand | Accounting repeatedly rescanned jobs for each owner | One owner grouping per interval using the shared demand calculation | Other human-clock and economic accounts still require reconciliation |
| Testing charge identity | Snapshot retained totals but not charged IDs | Snapshot retains IDs and totals | Pre-change snapshots cannot identify earlier charges |
| Studies context | Schema, planning, comparison and catalog exposed different subsets | Existing definition and declared limitations are available through schema, plans, comparisons and optional detailed catalog queries | Mechanism dependencies, calibrated fidelity and synthesized-default provenance are not fully represented |

This removes one duplicated open-count predicate, one repeated service-model
selection, one repeated discovery-counter update and overlapping quorum
calculations. No distinct capability formula or configuration default was
collapsed. The review readiness correction and missing-human-goal fallback
are behavior changes; the other extractions retain their characterized
semantics.

## Audit status

Eight independent read-only audits covered developer behavior, work
accounting, reviewing, testing and quality, automation, enterprise,
scientific methods and presentation. They identified distributed clocks,
review effort paths, distinct defect records, overlapping skill terminology,
and non-interchangeable economic valuations. These are investigation targets,
not proof that each represents a bug or is safe to delete. In particular,
review effort was already shared; its distinct pricing and assignment timing
is now characterized, not collapsed. The AI trust and developer studies now
share one count of open and draft pull requests; that count is not the
eligibility-based review backlog. Review eligibility and repair re-review
readiness now expose structured evaluations. Re-review readiness uses the
same human review goal as eligibility rather than the repository minimum;
this is an intentional correction and can change playbook choices for a
revised pull request when those goals differ. Earlier results retain their
original revision and must not be silently treated as corrected results.
The full cross-model consolidation, complete machine-readable fidelity
metadata, broader differential suite and mechanism-level limitation
propagation remain subsequent increments.

## Phase 2A–2B consolidation: human accounting, resource claims and review lifecycle

Phase 2A–2B completes canonical human interval accounting, shared resource
availability and claim invariants, and revision/obligation review lifecycle
reconciliation without altering archived historical simulation trajectories:

- **Canonical human interval accounting (`src/engine/playbooks/human-accounting.js`, `attention.js`):**
  Every scheduled engineering second across both active `interval()` steps and
  fast-forwarded `idle()` windows is partitioned into `occupied`, `blocked`, or
  `idle` across 14 primary responsibilities (`implementation`, `specification`,
  `delegation`, `supervision`, `review-preparation`, `inspection`, `testing`,
  `diagnosis`, `repair`, `production`, `organizational-work`, `meetings`,
  `travel`, `context-reconstruction`) with `learning` and `cognitiveEngagement`
  attributes. Under fractional production efficiency $c(t) \in [0, 1]$,
  $a_{\text{production}}(t) = 1 - c(t)$ and $a_{\text{playbook}}(t) = c(t)$
  reconcile `#602`'s 900 s / 450 s overlap to $450\text{ s} + 450\text{ s} = 900\text{ s}$
  with zero residual while keeping legacy `actor.seconds` and `job.productiveSeconds`
  intact.
- **Shared resource availability and claim invariants (`src/engine/playbooks/resource-claims.js`):**
  Execution (`interval`, `service`, `unavailable`) and inspection (`paused`,
  `status`, `measureReviewQueue`) share pure side-effect-free human availability
  predicates. Seat-keyed payroll reservation helpers enforce single-deduction
  idempotence per ledger, exact release on cancellation, and rejection of
  completion charges after release without introducing a parallel generic scheduler.
- **Extended review ledger and queue conservation (`src/engine/playbooks/review-ledger.js`):**
  Replaces linear request scans and full snapshots with `WeakMap`-indexed $O(1)$
  lookup and bounded archival compaction (`maxTerminalRequests = 512`,
  `maxEvents = 1024`), records 13 explicit lifecycle timestamps alongside
  historical `firstReviewAt`, separates `waitingSeconds`,
  `serviceOccupationSeconds`, and `activeInspectionSeconds`, attributes waiting
  time across 14 blocker categories, and verifies
  $Q_{\text{end}} = Q_{\text{start}} + A - C - W - S$ with zero residual across
  PRs, revisions, and per-seat approval obligations.
- **Study H and Verification K1–K2 reconciliation (`study-observations.js`, `developer-town.js`, `verification-k1`, `verification-k2`):**
  Preserves all 480 archived Study H v2 terminal measurements while reducing
  Study H's unreconciled human time from `5,181,183 s` to `0 s` and unattributed
  pending review obligations from `156` to `0`. Verification `K1` and `K2`
  advance to `measurementVersion: 3` consuming these reconciled fields; `K3–K8`
  remain unimplemented behavioral scaffolds.

### Cross-model 12-scenario resource characterization (`test/cross-model-resource-characterization.test.mjs`)

| Reference scenario | Exercised families | Classification | Characterized boundary |
| --- | --- | --- | --- |
| One developer, one task | Native town, AI Trust, Developer Study, Testing | `unsupported comparison` (Testing) | Individual scheduled seconds conserve to 0 residual in town/study families; Testing allocates weekly discretionary budgets rather than individual shifts. |
| One developer, two competing tasks | Native town, AI Trust, Developer Study, Enterprise twin, Campaign portfolio | `structural model difference` | Native town enforces exclusive personal seats per actor; twin and portfolio allocate pooled concurrency slots. |
| One human supervising multiple agents | Native town, Developer Study | `exact-equivalence` | Human steering and context reconstruction serialize on one human clock while background sessions run concurrently without multiplying human capacity. |
| Reviewer available, no work | Native town, AI Trust, Developer Study, Enterprise twin | `structural model difference` | Native town records exact `idleSeconds = scheduledSeconds`; enterprise twin observes zero queue occupancy without individual idle clocks. |
| Review pending, no eligible reviewer | Native town, Campaign portfolio, Enterprise twin | `structural model difference` | Native town blocks via contributor-exclusion or domain qualification; portfolio and twin block when aggregate review capacity is zero. |
| Review pending, busy reviewer | Native town, Enterprise twin | `intentional approximation` | Native town queues behind occupied reviewer seats with `competing-assignment` residence; twin drains hourly pooled review capacity. |
| Reviewer occupied with repair | Native town, Developer Study, Campaign portfolio | `structural model difference` | Native town shares individual reviewer shifts between `town.repair` and `town.review`; portfolio competes over shared wallet and runner pools. |
| Production incident during review | Native town | `unsupported comparison` (aggregates) | Native town models fractional monitoring and emergency incident preemption on the human clock; aggregate study models omit individual preemption. |
| Review interrupted by clarification | Native town, Developer Study | `exact-equivalence` | Clarification preempts personal review onto steering/travel while conserving scheduled capacity. |
| Zero runner capacity | Native town, Offline Actions, Campaign portfolio | `configuration difference` | `createActionRuntime(capacity: 0)` completes 0 jobs; `actionsWorkload(capacity: 0)` zeroes `linux` while retaining a 1-slot `gpu` pool; native town `simulation.runnerSlots` defaults to 4 policy slots while the physical Actions pool retains 0. |
| Superseded PR revision | Native town, Developer Study, Campaign portfolio | `structural model difference` | Native town supersedes revision-specific obligations, freezes prior residence, and releases payroll; portfolio cancels weekly cohorts. |
| Stop arrivals and drain | Native town, AI Trust, Developer Study, Enterprise twin, Offline Actions | `exact-equivalence` (town/trust/dev) | Matched town, AI Trust (`addDemand: false`), and Developer Study (`stopArrivals: true`) produce identical merges, backlogs, and zero human/queue residuals. |

### Persistence and observational purity (`test/persistence-observational-purity.test.mjs`, `test/testing-quality.test.mjs`)

Checkpoint save/restore mid-execution preserves `humanAccounting`,
`reviewLedger` (including obligations, blocker durations and reconciliation),
`payroll` reservations, `organization` developer profiles, supervision
intervals, and `testing` defect lifecycles, evidence provenance, investigations,
repair lineage, and charged entry IDs identically to continuous execution.
Historical `#604` review-ledger snapshots, pre-2C testing defect snapshots
(`migrateSavedTestingDefect` with `historicalAttributionUnknown: true`), and
v1 testing ledgers without charge IDs load without fabricating unobserved
timestamps, actors, or IDs, while `validateRestoredTestingReferences` rejects
forged or dangling cross-references. Two historical restart boundaries apply
to a board-only import: NPC scripts/RNG restart (`world.js`), and the city
`productionHost` restarts at `0` while standalone
`production.save()`/`restoreProduction()` replays exact command journals.
Repeated calls to `inspect`, `reviewEligibility`, `status`, `flow`, `snapshot`,
`testingSnapshot`, `qualitySummary`, `inspectTestingDefect`, `inspectTestingCheck`,
`inspectQualityBeliefs`, `measureReviewQueue`, `observeScheduledHumanWork`,
`observeHumanWorkIntervals`, `explainTownResourceState`, and
`explainTownQualityState` are verified to produce zero state mutations (even on
deeply frozen state), zero resource charges, and zero RNG draws.

## Phase 2C consolidation: defect identity, evidence, provenance and quality reconciliation

Phase 2C consolidates software quality identity, conditional detection evidence,
investigation and repair provenance, role-attributed learning, single-entry
economic attribution, and validation discrepancy accounting without altering
archived historical simulation trajectories:

- **Canonical defect identity and keyed native-to-testing resolution (`src/engine/defect-identity.js`, `playbooks/quality.js`, `playbooks/testing.js`):**
  Replaces all 5 positional `p.bugs[index]` cross-domain joins with canonical
  `DefectIdentity` (`id`, `originKind`, `originChangeId`, `originRevision`,
  `introducedAt`, `introducingActorId`, `introducingStrategy`, `componentIds`,
  `category`, `parentDefectId`, `originatingRepairId`, `sharedContextGroupId`)
  and $O(1)$ keyed `indexNativeDefects` / `resolveNativeDefect`, explicitly
  separating software defects from security advisories (`advisories.js`) and
  structural technical debt (`debt.js`).
- **Orthogonal lifecycle conservation and bounded provenance (`defect-identity.js`, `testing-model.js`, `playbooks/testing.js`):**
  Projects 6 orthogonal defect lifecycle dimensions (`existence`, `evidence`,
  `exposure`, `repair`, `verification`, `operationalImpact`), retires unmerged
  closed-PR defects explicitly (`retiredDefects`) instead of leaking dangling
  records, bounds per-defect `evidence` (`<= 64`), `checkLog` (`<= 96`),
  `resolvedDefects` (`<= 512`), and `retiredDefects` (`<= 512`) with
  `archivedTotals` preserving exact cumulative counts and latencies, and
  reconciles
  $\text{active}_{\text{end}} = \text{active}_{\text{start}} + \text{introduced} + \text{reopened} - \text{resolved} - \text{retired}$
  with zero residual across both repository and open-change populations.
- **Investigation attribution, repair lineage, and epistemic learning isolation (`developer-model.js`, `organization.js`, `quality.js`, `testing.js`):**
  Every `DetectionEvidence`, `InvestigationRecord`, and `RepairAttempt` carries
  causal check/revision/actor provenance, enforces component coverage and
  actor/context independence for repair verification, links repair-introduced
  regressions via `parentDefectId` and `originatingRepairId`, deduplicates
  learning updates by `workKey`/`practiceKey` across all 7 roles (`author`,
  `sponsor`, `implementer`, `reviewer`, `investigator`, `fixer`, `verifier`),
  rotates 4-engineer exploratory squad beliefs in `testing-study.js`, and
  removes silent merge-time latent `escaped-defect` belief broadcasts so paired
  worlds differing only in unconfirmed latent defects produce identical actor
  decisions, capability, confidence, and `signalTrust`.
- **Single-entry economic attribution and 17 declarative quality metrics (`testing-model.js`, `study-observations.js`, `public/study-metrics.js`):**
  `createTestingLedger` attaches structured causal entity metadata (`defectId`,
  `defectIds`, `assetId`, `checkId`, `investigationId`, `repairId`, `prId`,
  `incidentId`, `actorId`, `costKind`, `quantityHours`), deduplicates shared
  fixed incident base remediation costs across multi-defect incidents
  (`chargeIncident`), enforces at-most-once counterfactual avoided-incident
  credit per defect (`creditedAvoidedDefectIds`), reconciles against
  scheduler-observed human labor under explicit
  `separate-domain-valuation-do-not-sum` policy, and exposes 17 declarative
  `QUALITY_METRIC_DEFINITIONS` (with explicit right-censoring and epistemic
  gating) plus Clover `/testing inspect|check|trust|quality` queries.
- **Scientific validation discrepancy reassessment (`src/engine/testing-validation.js`, `spec/empirical/testing-evidence.json`):**
  Eliminating weak-oracle duplicate recognition redraws and single-person
  exploratory fatigue pooling resolves `weak-oracle-coverage-gap`
  (`generativeActualDetection: 0.775 -> 0.172` at `95%` code coverage vs.
  `exploratoryActualDetection: 0.148 -> 0.198`, advancing POM pass count from
  `4/7` to `5/7`) without tuning any empirical coefficient; the remaining 3
  discrepancies (`interface-volatility-maintenance`,
  `maintenance-starvation-decay`, and held-out
  `independent-review-plus-exploration-for-agents`) are preserved as
  machine-readable `TESTING_VALIDATION_DISCREPANCIES` entries for Phases `2D–2G`.

### Phase 2C consolidation scorecard

| Metric | Before Phase 2C | After Phase 2C | Notes |
| --- | ---: | ---: | --- |
| Independent defect identity mechanisms | 5 | 1 | Consolidated in `src/engine/defect-identity.js` across `quality.js`, `testing.js`, `repairs.js`, `testing-model.js`, and `testing-study.js` |
| Positional cross-domain joins | 5 | 0 | All `p.bugs[index]` joins replaced by keyed `indexNativeDefects` / `resolveNativeDefect` |
| Duplicate discovery operations | 3 | 1 | Single first-confirmation transition + shared `recordQualityFinding` and single-draw weak-oracle recognition |
| Unattributed findings | 4 | 0 | Every new finding records `evidenceId`, `defectId`, `actorId`, `channel`, `strategy`, `revision`; pre-2C imports flag `historicalAttributionUnknown: true` |
| Unreconciled defect identities | 3 | 0 | Zero population residual across open changes, unmerged PR closures, repair regressions, and `>512` settled compaction |
| Duplicate economic credits | 3 | 0 | Shared-incident base cost charged once via `chargeIncident`; avoided-incident benefit credited at most once per `defectId` |
| Duplicate learning updates | 3 | 0 | Idempotent `(actorId, activity, workKey)` deduplication across 7 roles, canonical `knowledge.js` familiarity, and 4-engineer squad beliefs |
| Unsupported restoration boundaries | 4 | 0 | Pre-2C migration, `validateRestoredTestingReferences`, bounded `64`/`96`/`512` compaction with `archivedTotals`, and frozen-state observer purity |
| Unresolved scientific validation patterns | 4 | 3 | `weak-oracle-coverage-gap` resolved by bug fixes without tuning; remaining 3 cataloged in `TESTING_VALIDATION_DISCREPANCIES` |
| Superseded implementations removed | 0 | 9 | Removed 5 positional bug joins, merge-time latent belief broadcast, duplicate incident base-cost charges, $O(N)$ linear scans, and observer `structuredClone` |

### Phase 2C matched 8-workload benchmark summary

| Workload | Runtime (ms) | Heap delta (KB) | Snapshot (bytes) | Retained evidence / checkLog | Reconciliation (ms) | Conserved |
| --- | ---: | ---: | ---: | --- | ---: | --- |
| 1. Small interactive towns | 62.34 | 11,082 | 242,772 | `0` / `4` | 1.06 | Yes |
| 2. Testing Studies A–G | 1,880.81 | 4,803 | 1,076,719 | `48` / `0` | 12.10 | Yes |
| 3. Archived Study H trials | 104.32 | 14,219 | 718,167 | `20` / `20` | 3.59 | Yes |
| 4. Verification K1–K2 | 439.77 | 1,435 | 78,694 | `47` / `0` | 8.79 | Yes |
| 5. High-defect-density simulations | 434.81 | 40,138 | 1,493,079 | `6` (max `1`/defect) / `43` | 0.81 | Yes |
| 6. Concurrent repair | 477.91 | 14,826 | 1,526,709 | `5` / `45` | 0.59 | Yes |
| 7. Long-running review & testing | 2,408.73 | 20,956 | 3,154,747 | `25` / `96` (bounded cap) | 1.00 | Yes |
| 8. Enterprise characterization fixtures | 37.90 | 14,026 | 3,064 | `9,974` / `0` | 9.87 | Yes |

## Phase 2C.10: quality evidence hardening

The preceding tables describe [#613](https://github.com/githubnext/repotown/pull/613),
not guarantees about later replay. This increment separates reports from
diagnoses, retained detail from exact receipts and detector diversity from
structural independence. See the [C4 ownership boundaries](architecture-c4.md#32-city-simulation-engine--in-game-clover-srcengine),
[ODD and replay contract](empirical/testing-effectiveness.md#61-observations-diagnosis-and-replay)
and [controlled comparisons](empirical/testing-effectiveness.md#135-paired-reassessment-trace-v2).

### Measured consolidation scorecard

Counts refer to the stated reproductions or code paths, not estimates of
defect rates in other models. Before is `2317378`, after is `cbf3e2e`.

| Measurement | Before | After |
| --- | --- | --- |
| Implicit incident attribution | 2 targetless fallbacks | 0; unknown reports remain visible |
| Storage-dependent cause selection | All retained vs first compacted match | 0 matches from symptoms in either store |
| Replay horizon per defect | 64 rows, 256 recent identities; 5,999 counted for 3,000 observations and replay | 64 rows, 4,096 exact tuples; 3,000 counted, overflow rejected |
| Unqualified cross-repository joins | Two equal local IDs collapsed to one key | 2 qualified keys, 0 collisions; ambiguous local diagnoses rejected |
| Diversity/independence conflation | 1 additional “independent” detector for two assets sharing an oracle | 2 distinct, 0 independent; shared dependency explicit |
| Confounded verification intervention | 5 simultaneous switches labeled an identity effect | 7 isolated contrasts, 2 factorials; both historical policies labeled bundled |
| Unresolved discrepancies | 3 on the published panels | 3 retained, no coefficients tuned |
| Duplicate economic charges | 0 repeated bases in ordinary shared case, but a missing marginal for a second incident on one defect | 0 duplicated or missing postings in the replay, restore and compaction matrix |
| Redundant operations | 2 exploratory publication loops; 30,000 verification samples for 600 repairs × 50 syncs | 1 publication pass; 600 samples |
| Native integration responsibilities | 5 co-located areas, 3,235 lines | Orchestration in 1,459 lines; state, incident attribution, verification and projections have separate owners (3,149 lines across all five) |

**Independent characterization and review.** The first wave reproduced
targetless disclosure, replay inflation, repository collision, incorrect
settlement scope and mislabeled interventions. Detector identity was useful
as a diversity measure, not a causal guarantee. The final scientific review
found implicit model-material changes, unfunded generation, inactive
interactions and treatment-dependent opening stock. The disclosure review
showed hidden valuations could move payback and displace visible work,
and unconfirmed signals could inherit unrelated labor. The persistence review
found opaque aliases, historical check replay, component overreach and lost
pending verification counts. Regression fixtures now exercise these boundaries
through the real adapters, including restore and paired NPC decisions.

An identity-only switch produced −4.125 escapes versus −13.5 for the controlled
bundle on eight held-out synthetic seeds. The historical −14.333 is not an
identity effect. Fixed inflow reverses the historical cash ROI direction;
holding creation and human inspection fixed exposes deterioration otherwise
partly offset by reallocation. These are model diagnostics, not external
validation, interchangeable seed panels or settlement of future liabilities.

### Matched workload measurements

Three sequential alternating pairs on the same host, Node 26.15.1, explicit
GC before each case. Cells are medians, **before → after**. Heap is the
change in `heapUsed` before the inspection loop, not peak or retained heap.
Bytes are UTF-8 JSON of the saved state or named observation. Read time is
the mean of five reconciliations or inspections per run (including creation
of the scientific projection, not serialization). The eight families above
were reconstructed using existing fixtures; these are not timings from an
identical unpublished #613 harness. Do not compare absolute times across tables.

| Workload | Runtime ms | Heap KiB | Snapshot bytes | Read ms | Detail retained after |
| --- | ---: | ---: | ---: | ---: | --- |
| Small delegated town, 1 day | 163.61 → 160.33 | 12,705 → 12,864 | 199,938 → 202,080 | .315 → .365 | 1 evidence / 5 checks |
| A–G reference arms, 8 weeks | 630.71 → 646.71 | 41,301 → 41,908 | 798,785 → 849,371 | 112.921 → 110.959 | 239 evidence |
| H manual, 4 days | 230.77 → 235.58 | 16,805 → 17,089 | 480,231 → 482,334 | .160 → .180 | 0 evidence / 12 checks |
| K1–K2 adapter, 4 days | 558.18 → 570.94 | 14,566 → 15,573 | 67,736 → 67,736 | 37.614 → 38.643 | Two observations |
| Density 35, 14 days | 839.38 → 880.88 | 29,017 → 32,698 | 1,290,711 → 1,320,648 | .303 → .664 | 26 evidence / 45 checks |
| 4 reviewers, density 20, 12 days | 1,299.85 → 1,294.58 | 25,633 → 30,107 | 1,561,818 → 1,601,932 | .275 → .694 | 34 evidence / 56 checks |
| Long review, 40 days | 1,600.36 → 1,555.99 | 22,067 → 25,381 | 1,519,121 → 1,544,438 | .263 → .421 | 18 evidence / 54 checks |
| Enterprise twin, 8 limit, 30 steps | 20.27 → 24.77 | 8,943 → 8,654 | 426 → 426 | 15.443 → 16.083 | Readout only |
| 3,000 observations, restore, late confirmation and replay | 45.94 → 40.27 | 8,836 → 13,379 | 33,051 → 364,656 | .160 → .266 | 64 evidence / 2,936 compact receipts |
| 2,600 hidden escapes, 8 repos, 10,000 report retries | 56.12 → 88.34 | 6,807 → 17,110 | 1,257,491 → 2,649,603 | 4.753 → 21.451 | 512 full / 2,088 compact |
| 180 failing checks, two concurrent investigators each | 17.01 → 20.66 | 10,253 → 11,286 | 570,641 → 636,916 | 3.122 → 3.298 | 96 checks / 360 investigations |
| 600 repairs, 50 verification passes | 20.77 → 16.97 | 21,512 → 19,487 | 113,798 → 113,914 | .342 → .346 | 512 attempts / 88 archived |

Native towns use `aiTrustTown` seed 223, demand for seven days then weekly;
K uses `developerTrial` with H manual and delegated inputs. A–G and `twinTrial`
use seed 7. Scientific reads cover all outstanding causes; the former escape
cap discarded 40 in this stress case. Keeping those causes and their
provenance increases memory and snapshot cost substantially. Exact archived
evidence metadata grew from 13,569 to 343,137 bytes; replay alone took
21.677 → 9.783 ms. Repeated symptom delivery took 3.739 → 12.536 ms for
10,000 calls with zero matches. This is bounded growth by **count**, not a
fixed byte budget or a guarantee of cheap full snapshots.

Qualified defect and settlement receipt lookups use maps/sets. Evidence
checks scan at most 64 rows plus an indexed receipt lookup; a check's reverse
index is built lazily in linear time. Incident delivery checks an ID set,
then at most 512 reports and 64 historical diagnoses for a retained report,
not all hidden defects. Scientific projection scales with population and
retained provenance; reconciliation traverses ledger time buckets and
bounded charge detail. Exact settlement IDs persist even when rows roll up.
Further snapshot and economic consolidation remain separate work.

Replication control: `npm run --silent perf -- --seed 42 --repos 10 --clients 2 --rounds 100`
on the same revisions, 20 replicas, 2,000 transactions, 10,000 simulated ms.
Median run-level round p50 was 13.245 [11.696–13.779] → 12.881
[11.847–13.572] ms; p95 was 24.457 [14.920–26.948] → 19.943
[16.584–24.212] ms. Ranges overlap. This uses seeded wander, not testing
playbooks; neither speedup nor a performance threshold follows.

## Phase 2D: cross-model convergence

Pre-extraction controls on `fb9dd9d`, seed 7, Node 26.15.1: the town
(`town.review`, one reviewer, eight small green pulls at 09:00, six hours)
gave **0** verdicts, 17,896 inspection seconds and 3,600 travel seconds.
The twin (`initial.reviewQueue: 8`, one reviewer, no campaigns) cleared
**6** in one day. The portfolio (`repo-assist`, `review: 8`) charged
**7** review hours and reported **11** pending after its first month.
These are **unmatched** controls: neither equal requests nor a common
clock nor even the same queue boundary. Subtracting those counts is not a
treatment effect. Preserve the original 12-scenario characterization above.

The [machine-readable matrix](modeling-convergence.json) identifies each
owner, conversion, model boundary and test. The [ODD and
reproduction procedure](empirical/cross-model-convergence.md) describe the
paired Study. The three outstanding 2C.10 discrepancies remain open. No
coefficient, legacy study default or historical outcome was changed.

### Measured consolidation scorecard

Eight synthetic seeds, 32 paired cells. Before: no common three-model
cohort or joint policy contrast in the 12 scenarios. After: 96 model
observations of 192 admitted revisions per resolution, matched exactly
on identity, quotes and qualified hours. For a numerical **before** use
the workload-only alignment (same batch, different resources and laws),
not subtraction of unmatched legacy counters. Spread is the mean across
seeds of the per-cell max minus min completed reviews.

| Arm | Before spread | Calendar | Qualified | Matched spread | Native completed | Twin completed | Portfolio completed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 3.250 | 3.500 | 3.500 | 1.875 | 2.000 | 3.875 | 3.875 |
| B | 7.250 | 7.625 | 5.625 | 1.875 | 2.000 | 3.875 | 3.875 |
| C | 2.375 | 2.750 | 2.750 | 0.250 | 3.750 | 4.000 | 4.000 |
| D | 6.250 | 7.000 | 7.000 | 3.375 | 4.000 | 7.375 | 7.375 |

The aggregate mechanisms agreed on every completion count. At high
admission, doubling qualified capacity produced **+2.0** native and
**+3.5** pooled completions (95% paired intervals [2, 2] and [3.125,
3.875]). Comparing intake directly with capacity (B−C), native favors
capacity (−1.75 [−2, −1.375]); aggregates are inconclusive (−0.125
[−0.375, 0]). No supported policy reversal; that does not
prove equivalence. In D, native peers spent 6.108 of 12 occupied hours
outside inspection, whereas the aggregates charged 11.750 hours directly
to service. Conditioning on native assignment order left D's spread
unchanged. The calendar × service-law spread interaction was −0.125 in D;
these are diagnostics, not attribution to a single cause.

In the **separate** native four-day comparison, B vs A raised submissions
10.375 → 16 and obligation enrollments 11.375 → 32, including pre-CI
work. Ready obligations rose 11 → 30.625. Mean author idle hours rose
7.830 → 110.499 while on-shift competing-assignment request-hours
rose 30.749 → 127.868. They are not interchangeable. Clean merges changed
by −0.875 [−2.75, 1.25] with two reviewers and +2.125 with four; the
interaction was +3.0 [1.875, 4.250]. Added residents can also invest in
automation: this is a staffing bundle, not a pure review effect. Only one
of eight seeds actually generated test candidates in the generation probes.
This does not establish an optimal
adoption rate, simultaneous individual availability, or an aggregate
quality prediction. The shorter inspection policy affects routing too.

### Phase 2D.1: what a reviewer-hour measures

On the original eight seeds, the fixed native hours partition as follows.
Preparation **includes** the parenthesized initial concentration time.
Scheduled = occupied + blocked + idle; all occupied hours here are reviews.

| Arm | Scheduled | Occupied | Travel | Preparation (focus) | Inspection | Blocked | Idle |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 6 | 6 | 2.991 | 0.085 (0.035) | 2.924 | 0 | 0 |
| B | 6 | 6 | 3.000 | 0.087 (0.037) | 2.913 | 0 | 0 |
| C | 12 | 10.101 | 4.000 | 0.116 (0.049) | 5.986 | 0.486 | 1.413 |
| D | 12 | 12 | 5.944 | 0.164 (0.064) | 5.892 | 0 | 0 |

Recovery, competing work, validation overhead, off-shift service, unexplained
time and inspection-clock disagreement were zero here, **not assumed zero**
in the adoption town. Rounded columns need not sum. D's unrounded gap is
5.944167 hours transit + 0.100000 setup + 0.064167 focus. Canceling transit
raises D completions from 4 to 6.375; remote also yields 6.375, explicit
15-minute coordination 6.000. Removing setup or focus alone gives 4.000.
Released minutes can fund partial jobs rather than verdicts. Do not sum
these separate effects or adopt the simulated transit charge as a real cost.

The native adoption bundle instead spends 41.752 → 50.280 reviewer-hours
on reviews at the same 64 scheduled. Preparation grows 14.418 → 29.235,
travel 6.923 → 14.231, recovery 0.372 → 0.171 and validation 1.385 → 3.286.
Inspection falls 18.654 → 3.357. Agent verification has shorter quotes;
returning to baseline effort changes dispatch, completions and quality too.
More discoveries (1 → 2.5) coexist with more latent escapes (0.5 → 2.375).
Neither indicates detector sensitivity without accounting for introduced
defects, exposure and censoring. The [service protocol](empirical/cross-model-convergence.md#phase-2d1-reviewer-service-protocol)
describes the evidence, controls, held-out design and unsupported endpoints.

### Phase 2D.1b: what a walk measures

In the [spatial audit](empirical/spatial-coupling.md), only scientific mode
can decouple board work from arrival. Gameplay retains physical travel.
Use explicit `remote` for a zero-transit digital reference, `coordination`
to test handoffs and `physical` or `hybrid` to require presence. The pooled
models have no counterpart to individual paths. In the [versioned paired
panel](empirical/cross-model-convergence.md#phase-2d1b-spatial-sensitivity),
changing only remote geography changed no measured scientific state. Under
an exploratory physical scale, dispersion reduced D verdicts by 2.25.
Removing movement did not establish a clean-merge advantage for bundled
adoption with two reviewers. This is sensitivity, not calibration.

### Phase 2D.2: what agent adoption changes

The [mechanism inventory](agent-adoption-mechanisms.json) traces **47 native
mechanisms** at `88248ebd`: 5 explicit controls, 31 implicit couplings,
8 shared rules and 3 measurement conventions. Count each `id` once, not
each call site, arm or event. An implicit coupling is a second assumption
selected by access, delegation, engine identity or assisted repair without
a separate choice. Conditional paths count even if a given town never
activates them. These are audit counts, not observed frequencies or a claim
that the new controls remove every coupling.

The same audit now includes a bounded `parameterEvidence` section for
**15 consequential inputs**: manual and delegated nominal work, delegation
speed, session limits, supervision capacity and stage times, perceived/quoted
verification minutes, producer quality, defect density, review work,
generic test-asset oracle quality and four adoption economic valuations.
Each entry links implementation owners and existing mechanism IDs and records
units, path-specific defaults, population, empirical source, plausible
range/prior, correlations, evidence strength, calibration, identifiability,
sensitivity and last applicable validation revision. The source snapshot is
`737c87b8fceff7a06971a7f6591c2ea3e89a6e76`; it does not replace the historical
47-mechanism audit or change any simulation default.

This is descriptive metadata in the existing audit, not a second registry
or input to fitting. Legal implementation bounds are **not plausible priors**;
`coupledTo` describes code dependencies, **not empirical correlations**.
No independently applicable empirical estimates, calibrated native-adoption
priors or validation revisions were identified for these entries. The
[recovered screen](empirical/adoption-qualification.md#morris-execution-is-not-exposure)
adds partial synthetic sensitivity for verification minutes only. The
other 14 individual sensitivities remain `unknown`.
Existing developer, supervision, review and testing evidence catalogs supply
context and directional motivation, not numerical estimates for these inputs.
Their population/estimand mismatches and source-verification gaps remain
explicit; this audit does not independently reverify their publications.
Aggregate escape counts cannot separately identify
trigger, observation and recognition probabilities; other identifiability
claims remain unknown. Source/default checks are not parameter validation.
Uncovered quality spread, trust/learning weights, defect exponents, testing
coefficients, repair assumptions, calendars and valuations remain gaps;
enterprise fits and fixed review replay do not fill them.

In historical Study H, access and interaction strategy change together.
The delegate binding adds priority, changes the sponsor's quote and permits
concurrent work. Engine authorship can change the review quorum, cross-team
briefing requirement, review budget, defect generation and attribution of
learning. The change-size rule is shared; local retries can still change
the input. Sponsor verification, an independent verdict and a verified
repair are three different events.

The [new protocol](empirical/agent-adoption-verification.md) uses the
shared native harness. `review-quotation.js` owns **five** effort rules
under **six** accepted names, up from two rules: `legacy` aliases
`verification`; `baseline`, `fixed`, `matched` and `risk-based` do not
branch on producer. Equal rules do not fix realized inspection, routing
or demand. The perceived verification price in delegation utility is a
separate input to that decision.

Keep reviewer assignments, repair eligibility, testing participation and
scheduled hours visible when comparing staffing. Matching issue intake,
base implementation work, initial defect draws or review work controls
different inputs. Endogenous intake admits additional opportunities after
submission; review-ready replay omits production entirely. Neither is a
replacement for the matched-issue adoption contrast.

### Phase 2E: economic and gameplay reconciliation

**One posting, multiple views.** Use `transaction` and `reconcileEconomics`
over one simulation. Source, category, simulation clock and time accompany a
stable tuple ID. Keep organization, repository, actor, automation, work,
attempt and incident links when the source observes them. An unpriced unit
is not a missing payment. Human hours, runner-hours, credits, tokens, reserved
capacity and estimated hours stay distinct. Cash expenditure, revenue, labor
value, other estimates, opportunity cost, avoided cost and counterfactual
benefit do not offset one another. Compare monetary totals by currency.

An ID can move from reserved to committed to settled or released; immediate
service can settle directly. Repeated delivery does not spend twice. Stage
timestamps must agree and follow lifecycle order even on out-of-order replay.
Unsettled quantities remain outstanding, not consumed. CAO verifies the
restored wallet and rejoins each grant to its Actions attempt and work
target; a cancellation before start releases it. Testing reuses its durable
entry IDs. A cutoff projection
of native intervals/payroll or fiscal periods is **not** an event stream:
use one cutoff, or difference successive totals. The reducer rejects mixed
cutoffs for a repository or center, and a native payroll balance mixed
with individual settlements. No universal append-only journal or execution
engine was introduced.

| Audited overlap | Resolution and boundary |
| --- | --- |
| Native payroll, portfolio service and fiscal costs | Native occupation comes from human intervals and pay from the board. Portfolio slots carry actual payroll; fiscal employment is paid by period, so hourly allocations are labor value only. Center commitments are independent of Workshop pay-as-served demand. |
| Actions, workflow, CAO, campaign and twin | Native runner seconds convert to hours; portfolio CI slots already represent hours. CAO decisions and wallet settlements share a dispatch ID. Campaign allocations price credits without reposting them. The twin reports sampled service, not the rounded admission quote as additional consumption. |
| Automation investment and return | Price paid implementation, supervision, verification, operation and maintenance once. Gross substituted hours less actual human hours gives released capacity; valued gross less cost gives net labor value. Divide by positive cost for ROI. Payback requires useful work and nonnegative net value. Open debt is not paid upkeep. No matched realized cash saving means `null`, not revenue. |
| Actions definitions, agentic workflows, Workshop and central assets | Project ID, owner, repository, revision, dependencies, obligations, debt and operational observations where known. Status is proposed, under-development, under-verification, shadow, canary, active, degraded, suspended, under-repair or retired. An older head can still serve during repair. Workflow authorization, fault and version gates still apply. |
| Native quality and reduced delivery | [Two profiles](empirical/going-viral.md) share defect identity, confirmation, repair and verification lineage. A production repair links to its incident. A red main branch, a failed deployment and an unavailable service are different observations. Reduced revisions retain conditional sampling, not native NPC or test-oracle simulation. |
| Gameplay Studies | Reuse Study definitions and arm selection, scenario grouping, statistics, workers, seed order, optimization and provenance. Game-specific policies, human trace validation, graders and gates stay explicit. Browser, CLI, MCP and Clover consume the same Workshop result. |

**Measured scorecard.** Base `ddfa77f` (#625) vs `22ae9ea` on Node 26.15.1.
Counts are for the named consumers, not estimates of all repository code.
“Not observable” means no corresponding common receipt or matched panel,
not a zero baseline.

| Measure | Before | After |
| --- | ---: | ---: |
| Independent Workshop accounting paths (simulation pricing plus game-side spend calculation) | 2 | 1 simulation projection |
| Service pricing sites (game close, campaign cost, central charge) | 3 | 1 shared formula |
| Net labor valuation sites (aggregate, asset, central total, team) | 4 | 1 shared formula, explicit loss/overhead |
| Duplicated central eligibility/execution readiness predicates | 2 | 1 |
| Generic Study arm selection blocks | 4 | 1 |
| Workshop receipt rows / unattributed / duplicate IDs | Not observable | 25,687 / 0 / 0 |
| Extra charges when each receipt is delivered twice | Not observable | 0 |
| Max absolute residual: human hours / runner-hours / credits | Not observable | 0 / 0 / 3.56e-15 or less |
| Max absolute residual: spending / sales (USD) | Not observable | 0 / 0 |
| Linked confirmed delivery findings | Not observable | 118 |
| Unexplained divergence / implementation defect | No economic panel | 0 / 0 of 176 comparisons |
| Production lines removed / added (`git diff --shortstat ddfa77f HEAD -- src public` at handoff) | — | 222 / 889 |

Removed the separate game settlement, campaign `costOf`, duplicate CAO
spending counter, wage inference from actor names, local grader arithmetic,
game-specific entry lookup and repeated selectors **inline**. No entire
module was superseded: each host still implements distinct behavior.

Three sequential processes per revision; median [min–max]. Native:
`npm run --silent perf -- --seed 42 --repos 10 --clients 2 --rounds 100`,
20 replicas, 10 warmups, 2,000 transactions over 10,000 simulated ms.
Reduced: warm `replayWorkshop` once per game at seed 7, then retain all
18 human no-intervention replays to week 16 (seeds 7, 19, 23, 31, 43, 53
in order, each Going Viral, From Zero, Automation Overload). Measure before
serializing reports and folding doubled transaction lists. Size is UTF-8
JSON bytes; fiscal example seed 7 at 32 slots, CAO uses the in-flight
restore fixture in `test/cao.test.mjs` after 10 runner seconds.

| Measure | Before | After |
| --- | ---: | ---: |
| Native round p50 ms | 10.255 [10.216–10.848] | 10.488 [10.326–10.932] |
| Native round p95 ms | 12.500 [12.216–13.588] | 14.966 [12.508–18.800] |
| Native wall ms | 1,044 [1,029–1,110] | 1,086 [1,048–1,193] |
| Native peak RSS KiB | 214,032 [207,800–214,488] | 211,216 [210,884–211,408] |
| Reduced wall ms | 1,640 [1,639–1,758] | 1,648 [1,640–2,284] |
| Reduced peak RSS KiB | 199,800 [199,260–200,536] | 200,992 [200,924–202,208] |
| Workshop reports, median / total bytes | 60,644 / 1,256,608 | 70,597.5 / 1,533,776 |
| Fiscal / Actions snapshot bytes | 75,168 / 2,916 | 76,681 / 2,916 |
| CAO summary / durable save bytes | 450 / unavailable | 783 / 1,537 |

The largest repeatable cost is retained report evidence (+22% total).
Median native p95 increased by 2.466 ms with substantial run-to-run
variation. Wall-time ranges overlap; these small local samples do not
establish a speedup or a performance guarantee.

**Replay controls.** Fresh matched runs against `ddfa77f` during Phase 2E
used `./repotown studies run ID --jobs 2`. The pre-merge comparison sorted
rows by arm and seed, including config, position and state, omitting only
`economics` and `fixed.models.native.accounting` from convergence evidence.
With #626 integrated, those additions run only on the v2 control; the
[archived v1 worker](empirical/cross-model-convergence.md#phase-2d1b-spatial-sensitivity)
reproduced all 32 baseline rows including the complete evidence strings.
All 13 definition hashes matched and **0 of 1,692** historical rows differed:

* v3 Going Viral (54), automation break-even (54), strategic diversity (96)
  and [established transfer](empirical/automation-gameplay.md#held-out-strategy-diversity)
  (48, eight Seasonal/Surge arms, 800 customers, seeds 2011, 2017, 2027,
  2029, 2039, 2053).
* v1 [cross-model convergence](empirical/cross-model-convergence.md#phase-2e-conditional-economic-service-replay)
  including reviewer decomposition (32), Enterprise Campaign Surge (1,024).
* Testing A–G (384): strategy, saturation, flakiness, independence,
  maturity and adaptive allocation v1; automation ROI v2.

These are revision comparisons, not original archive files. The published
break-even and seasonal means and pass counts were also checked. Surge
reproduced the reported 60/138 main effects and 29/345 interactions at
BH-FDR, 43 and 15 at Holm-FWER. Its maximum **arm mean** Little's Law
relative error was `1.07e-16` (maximum individual trial `3.26e-16`).

Separately, the original Going Viral catalogs ran and verified at their
pinned revisions: [v1](empirical/automation-gameplay.md#reproducing-589-before-calibration)
`14a029b` (42 trials, Manual 299.83 points) and
[v2](empirical/going-viral.md#archived-v2-matched-evidence) `a966f03`
(54 trials, Tests minus Manual +1.46 percentage points uptime and +0.0313
features/week). Do not pool them with the current v3 game.
The Study H worker matched both [Verification Paradox](empirical/verification-paradox.md)
bundles at the archived cutoffs and versions. The independent [offline CAO
export](empirical/actions.md) at `4a2f286e8fe306aa959054086a99cd3d52702c9a`
matched SHA-256 `d0dc79f4aab396f360d801358e1bce21745e0ca12c9e1a4929a4a521081c754b`.
No gameplay retuning, historical metric rewrite or behavioral correction.

### Phase 2F persistence audit (base `88248eb`, Phase 2E)

| Authority | Serialized boundary and dependencies | Gaps at the base revision |
| --- | --- | --- |
| `model.js`, `world.js`, browser `picker.js` | `toState`, lots, board or standalone workflow work, optional ecosystem. `mount.js` and `public/random-world.js` select restore options. | The picker timestamp is wall time. No accumulator, frame, queued notifications, script waits or NPC stream. Random towns forward only the board. |
| `scripts.js`, `townbyte/runtime.js`, `playbooks/cognition.js` | Generator locals and signals live in world runtime; TownByte links instructions in memory; triggers finish synchronously. Cognition owns pending inference, budgets and recent choices. | Positions alone cannot restore a generator; external inference and JS callbacks are not portable. |
| `playbooks/simulation.js`, `workflow.js`, `actions.js`, `action-runtime.js` | Board saves jobs, human assignments and routes, calendar seconds, supervision, sessions, review ledger, payroll, organization, quality and testing receipts. `work` includes identity serials, queued pushes, check evidence, factory runs, adoptions, wallet and Actions attempts (jobs, needs, remaining runner service). | No second reservation on resumption. Board time is not the frame clock. Output courier closures and externally supplied service functions are not state. |
| `production-host.js`, `production.js` | Standalone rollout/observation runtime can replay its command journal. City disables that journal. | Host restarts, losing fractional capacity, deployments and incident context. A worker message in flight is not an atomic cut. |
| `economic-accounting.js`, `economy.js`, `cao.js` | Phase 2E reconciles transaction IDs and stages; it is **not** a state store. CAO saves bank, cursor, reservation and attempt keys, rejoining the separately restored Actions runtime and validating actor, target, dispatch and balances. | Wallet totals alone cannot restore outstanding service. Preserve testing charge IDs and incident receipts even when compacting display history. |
| `portfolio.js`, `portfolio-town.js`, `automation-economics.js`, `gameplay.js` | Slot snapshot includes actions, native boards and community; Workshop replays ordered human inputs against the automation portfolio. Definitions own chapters and gates. | A report is not a save: missing private queues, lifecycle transitions, player draw position and open crisis. |
| `enterprise-twin.js`, `campaign-portfolio.js` | Hourly dispatch inside daily steps vs weekly cohorts inside monthly steps. Both use CAO but have different review queues, calendars and keyed draws. | `read` and `inspect` are projections, not continuation state; imported samplers may be functions. |
| `public/cracktro/sim.js`, `src/studies/store.mjs` | Bounded in-worker seek points include PRNG, inputs and model data. Durable runs atomically write SHA-256 checked completed trial records by index and fold in plan order. | Resume reruns interrupted trials; it does not deserialize a worker stack. Research, optimization and forecast caches memoize completed units, not towns. |
| `net/server.js` | Server owns normalized rows, lots, revisions, tombstones, per-client acknowledgment watermarks, bounded event ring and world. | Replica deltas cannot recover authority. New subscriptions require a fresh cut, not persisted connections. |

### Phase 2F continuation contract

`checkpoint.js` seals an independent JSON copy with schema 1, model/version,
configuration fingerprint, clock unit and position, command/observation
cursors, parent/intervention, random policy, migrations and a content ID.
Only the host composes domains. No shared mutable simulation object or
second scheduler. `openCheckpoint` checks the envelope and required domains;
domain constructors restore into a new host, never patch a running authority.
The 32-bit canonical fingerprint detects accidental changes, **not** forgery.
Treat files as private trusted state, never as authorization, public replica
frames or participant evidence. Reject missing/incompatible domains, model
versions, unknown migrations, divergent journals and nonportable values.
No migration exists in schema 1 (`migrations: []`). A future migration must
name its source version and preserve the old artifact, not infer missing draws.

| Host cut | How to continue | Ordering and ownership |
| --- | --- | --- |
| `world.checkpoint()` | `createWorld(null, game, { checkpoint, ...sameHostOptions })` | Between complete frames: dispatch the previous FIFO, run workflows then board and checks, resume scripts, move, advance frame/time, aggregate due slots, expire issues, advance production and ecosystem. Events emitted during dispatch wait for the next drain. Preserve accumulator, stopped attempts and original work timeline offset. The runner keeps local row ownership, workflow overrides and episode sampling position across repository refreshes. A greeting pauses a route without deleting it; map page size is not a simulation input. |
| Board, Actions, economy | Inside the world, not separate restore commands | Calendar seconds and fractional ticks, active human claims and routes, supervision, focus, payroll and review obligations rejoin the same repository identities. `work` owns runner jobs/needs, factory attempts, adoptions, wallet and serial. The host restores agent travel, private safe-output parcels, reserved lots, pending comment provenance and deadlines; delivery does not rerun or charge the factory. Retain ledger IDs, causal receipts and pending obligations even when display histories roll over. |
| Production and TownByte | Worker or synchronous production replays commands; `createMachine(source, revision, checkpoint)` | Apply commands at the saved quarter-hour in insertion order, with no publication of old charges, follow-ups or telemetry. Restore fractional credit and observer cursor. Wait for browser settlement; no mid-message cut. TownByte relinks source offsets and restores instruction budget, inputs and both buffers. Stateless triggers run to completion. |
| Detailed enterprise | `restorePortfolio(snapshot)` | The slot coordinator restores actions, community, pools, pending work and native town cuts with matching lease authority. No save inside a lease. One hour of native service is 25 frames; do not grant another lease on restore. Old board-only town entries are not full cuts. |
| Reduced enterprise | `restoreTwin(cut, { reviewers: 6 })` or `restoreCampaign(cut)` | Replay self-contained inputs privately, then verify the reconstructed cut. Twin: at most 366 daily boundaries, 24 hourly cycles/day, dated reviewer changes for future service only. Campaign: at most 12 monthly boundaries of four weeks each. No callback sampler or external receipts. |
| Workshop | `replayWorkshop({ checkpoint, week, branch })` | Replay through the saved week and verify before applying an optional decision. At most 52 weeks and 416 player decisions. Game owns objective/crisis rules; the automation engine alone reconstructs work, deployed/retired assets, failures and transactions. An absolute cutoff never rewinds a parent. |
| Multiplayer | `createServer(null, game, { checkpoint, ...sameHostOptions })` | Nested authoritative town plus row ordinals, revisions, lots, paused flag, bounded event ring, observation cursor and client watermarks including rejected requests. Resume on a fresh full subscription, not a saved socket, prediction, tombstone or credit window. Use the same client ID to retry a sequence. |
| Studies | Existing `resume`, `retry`, `verify` | Durable unit is a completed trial, not a worker stack. Recompute interrupted work from its assigned seed; fold SHA-256 checked records in plan order. Never rewrite archived inputs, measurement versions or fingerprints. |

**Randomness.** `town/1` pins the historical Mulberry32 state words for
NPCs (including script developers), economy, quality and Actions, plus
per-resident presentation streams where applicable. Board decisions use
`["playbooks",1,...key]`; developer exposure, defect introduction and
detection keep existing worker, workload, attempt, evidence and time addresses.
AI demand retains `ai-demand-v1`. Production reconstructs weather, failure,
recovery, responder and trace streams by ordered replay. Twin demand and
enterprise events use hour/repository/worker keys; campaign draws use
week/cohort keys. Workshop records the policy generator word and week cursors
for demand, customers, defects and crises. For keyed streams the position is
the next logical address, not a count of calls. Do not split historical shared
draws retroactively or advance behavior from diagnostics. `preserve` means
same keys match, not that a changed staffing policy sees the same queue.

**Limits.** No exact continuation of live GitHub/history, external inference
or assessment providers, callback-driven treatments, active card matches,
external shared ecosystems, portal transfers or transient players. Deterministic
board focus is not an external cognition session. City `/3` stores the cut;
`/2` is a restart import, not a migration. Defer transient autosaves. A worker
error cannot be certified as a successful cut. Keep the last 512 workflow
observations; retain the sequence cursor independently. Production rejects
saves beyond 65,536 commands instead of silently dropping a replay prefix.
Compact reduced models to inputs, decisions and evidence digest. There is
a 16 MiB UTF-8 limit per canonical envelope payload before its ID. Charge IDs,
client watermarks, repository size and pending work affect size. Do not
prune them as if they were UI history.

### Phase 2F matched scorecard

Linux, Node 26.15.1, Phase 2E `88248eb` vs `265e49d`. Counts are scoped
to the listed paths, not a count of all JSON writers. The
[continuation Study](empirical/deterministic-continuation.md) uses three
synthetic seeds, six arms and eight fixtures. A three-second budget paused
after 1/18 trials. Resuming with one worker and running fresh with two gave
identical ordered trial payloads. No statistical power claim.

| Metric | Phase 2E | Phase 2F |
| --- | --- | --- |
| Independent native cut assembly (picker, leased town) | 2 | 1 world coordinator |
| Duplicate native export lists outside the world (data + lots + board) | 2 | 0 |
| Unsupported exact paths among eight fixtures | 5 (town, server, machine, twin, campaign; interactive trace already replayable) | 0 at declared boundaries |
| Native frame after 95 + 145 ticks with save | 145, divergent | 240, matching uninterrupted |
| Exact cut/terminal mismatches | No panel | 0 / 375 comparisons, largest cut 232,840 bytes |
| Duplicate Workshop postings / human residual / observed pending-work differences | No panel | 0 / 0 seconds / 0 |
| Seed 7 AI Trust picker bytes / median restore | 134,944 / 5.46 ms (restart) | 138,411 / 10.52 ms |
| Seed 7 Workshop week 8 bytes / median restore | 95 / 22.08 ms (trace) | 523 / 26.31 ms |
| RPC wall ms, median (range) | 1,006 (984–1,040) | 985 (965–1,009) |
| RPC round p50 / p95 ms, median (range) | 9.946 (9.640–10.242) / 12.065 (11.715–12.383) | 9.596 (9.381–9.814) / 11.086 (11.026–12.249) |
| Peak RSS KiB, median (range) | 201,296 (200,984–205,160) | 206,416 (205,736–207,628) |

Use the Study town configuration and frame 95, or human Going Viral with
`notes:actions` at week 4 through week 8. Measure UTF-8 JSON and parse plus
construct (one warmup, eleven repetitions in one process per revision).
Native restore now copies and checks the full cut; reduced replay includes
evidence validation and grows with horizon. Uninterrupted native frame-240
observations and week-12 Workshop results matched the base ($18,225.75 cash).
For RPC, three sequential runs per revision of `npm run --silent perf --
--seed 42 --repos 10 --clients 2 --rounds 100`, 2,000 transactions each.
Same 4,300 upstream and 16,074 downstream median bytes/round. Round times
overlap, peak RSS rose about 2.5%; these whole-process data do not isolate
allocator effects or measure autosave frequency. No extrapolation to WAN,
arbitrary town sizes or different JS math implementations.

After including runner ownership and the episode cache, the same 18-trial
panel recorded a largest cut of 241,071 bytes, with all 375 comparisons
matching, no duplicate Workshop postings and zero measured labor residual.
The table retains the original revision's measurements.

### Tracked follow-up consolidation sequence

| Increment | Scope | Priority | Status |
| --- | --- | --- | --- |
| **2A** | Human resource accounting | P0 | Merged |
| **2B** | Resource claims and review lifecycle | P0 | Merged ([#606](https://github.com/githubnext/repotown/pull/606)) |
| **2C** | Defect identity and evidence | P0 | Merged ([#613](https://github.com/githubnext/repotown/pull/613)) |
| **2C.10** | Quality evidence hardening | P0 | Merged ([#619](https://github.com/githubnext/repotown/pull/619)) |
| **2D** | Enterprise twin, portfolio and native simulation convergence | P0 | Matched review service; upstream and quality transfer unresolved |
| **2D.1** | Reviewer occupation, inspection and verification | P0 | Attributed fixed replay; structural sensitivity only, no calibration |
| **2D.1b** | Work transitions and geography | P0 | Explicit native policy, paired sensitivity and legacy reproduction |
| **2D.2** | Agent adoption and verification | P0 | [Mechanism audit](agent-adoption-mechanisms.json) and separate workload, staffing and review controls |
| **2E** | Economic transactions, durable reservations and gameplay | P1 | Shared receipts and conditional service comparisons; no claim of forecast equivalence |
| **2F** | Deterministic continuation and snapshot consolidation | P1 | Implemented for the declared cuts above |
| **2G** | Scientific limitation propagation and model comparability | P1 | Planned |
| **2H** | Remaining duplicate implementation removal | P1 | Planned |
