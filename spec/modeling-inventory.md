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
| Defects, tests, evidence and repair | `src/engine/testing-model.js`, `playbooks/testing.js`, `quality.js`; `spec/repair-research.md` | Testing owns latent defect records and conditional detection for its model. Quality and testing share discovery-ledger updates while retaining their separate evidence transitions. Repair and security models have distinct records and assumptions; a universal defect identity and evidence mapping remain future work. Do not expose latent causes to operational actors. |
| Software architecture impact | `src/engine/playbooks/architecture.js`, `src/engine/software/`; `spec/empirical/architecture-networks.md` | Architecture owns component graphs and change impact, not repository entities or general defect truth. |
| Actions and imported workloads | `src/engine/workflow.js`, `src/engine/action-resources.js`, `src/studies/workload.mjs`; `spec/empirical/actions.md` | Actions execution and provisioning share service-model precedence; provisioning uses a mean while execution may sample. Imported fixed service times and endogenous agent work are different interventions; source provenance and exclusions must remain explicit. |
| Agent sessions and inference | Playbook session and supervision state; Actions and portfolio models | Separate human steering, agent execution, runner service, inference and calendar time. Their present accounting is distributed; common transaction identity is not yet established. |
| Economic transactions | Testing ledger, portfolio and enterprise accounting; `spec/empirical/testing-effectiveness.md`, `campaign-portfolio.md`, `enterprise.md` | Keep physical quantities, game units, valuations and counterfactual avoided costs distinct. Portfolio credit/runner valuation is not interchangeable with enterprise payroll or testing engineering estimates. No cross-ledger sum is justified without a reconciliation contract. Testing break-even v1 checks charge ticks only; v2 also detects crossings between charges. Both distribute the final avoided benefit retrospectively across the horizon, not as observed savings; the Study protocol preserves the version for replay. |
| Enterprise allocation | `src/engine/enterprise.js`, `enterprise-management.js`, `campaign-portfolio.js`, `enterprise-twin.js` | The organization model and digital twin are different models. Campaign portfolio and twin use the CAO coordinator; the twin uses reconstructed state and sampled outcomes, not full individual town execution. |
| Trial execution and observation | `public/cracktro/sim.js`, `src/studies/`, `src/engine/playbooks/study-observations.js`, `src/engine/enterprise-measurement.js`, `public/study-metrics.js` | CracktroSim executes trials; Studies owns persistent lifecycle and provenance. `study-observations.js` centralizes town study projections, unit conversions, cognitive participation and operator diagnostics; `public/study-metrics.js` and `src/studies/semantics.mjs` attach stable metric IDs, units, populations, intervals, missing-data rules, versions, source mechanisms and scoped limitations. |
| Gameplay and presentation | `src/engine/gameplay.js`, `src/engine/clover-studies.js`; `spec/empirical/going-viral.md` | Going Viral composes the Automation Tax model; its native quality and production boards do not run inside that portfolio. A live slide town and a study worker are separate even when seeded alike. |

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
profiles now describe Campaign Surge, Actions Capacity, AI Trust and developer
Studies H–J, and Testing Studies A–G. These profiles are current discovery
metadata, not historical run provenance. General mechanism-level propagation,
complete per-measurement coverage and complete per-study fidelity profiles
remain open. Existing protocols remain authoritative. Where a protocol lacks a
unit, clock, random-stream owner, observation cutoff, resource constraint or
validation scope, report it as unknown rather than infer equivalence. A failed
mechanism validation should eventually qualify only conclusions depending on
that mechanism, not unrelated accounting observations.
`./repotown studies search review --parameters` and MCP `study_list` with
`parameterQuery` expose matching existing Study parameter metadata; they do
not establish mechanism ownership.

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
| Testing costs and avoided incidents | Manual and automated lifecycle cost ledger and modeled counterfactual incident value | Avoided incident value is not expenditure. Engineering charges retain valued amounts and charge IDs, not labor quantities or scheduler transaction identities; explicit reconciliation is required before combining them with observed developer hours. |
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

With AI trust enabled, `verificationMinutes` sets the default work budget for
an agent-authored pull in productive minutes per size unit. The offer estimate
and assigned review both use it; architecture effort is added separately.
This is not elapsed service time. See the [parameter assumptions](empirical/ai-trust-parameters.md).
The `reviewEffort: "baseline"` intervention restores the playbook work
distribution without changing perceived delegation cost. AI Trust and
developer Studies H–J share the first eleven worker fields. Only H–J expose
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

Town work snapshots retain the economy, quality and Actions stream states, but
not the NPC script stream. NPC scripts and their coroutines restart on restore,
and their draws resume from the initial seed rather than the pre-save stream
position. Persisting the stream alone does not preserve a continuous
trajectory: restarted scripts consume different numbers of draws. Full
script-state and stream restoration needs a separately characterized change.
Production also restarts on restore, including its fractional script-capacity
credit. Portal availability queries no longer consume that credit; a resident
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

### Persistence and observational purity (`test/persistence-observational-purity.test.mjs`)

Checkpoint save/restore mid-execution preserves `humanAccounting`,
`reviewLedger` (including obligations, blocker durations and reconciliation),
`payroll` reservations, `organization` developer profiles, supervision
intervals, and `testing` charged entry IDs identically to continuous execution.
Historical `#604` review-ledger snapshots and v1 testing ledgers without charge
IDs load without fabricating unobserved timestamps or IDs. Two documented
restart boundaries remain intentional: NPC script coroutines/RNG restart on
city restore (`world.js`), and the city `productionHost` restarts at `0` while
standalone `production.save()`/`restoreProduction()` replays exact command
journals. Repeated calls to `inspect`, `reviewEligibility`, `status`, `flow`,
`snapshot`, `measureReviewQueue`, `observeScheduledHumanWork`,
`observeHumanWorkIntervals`, and `explainTownResourceState` are verified to
produce zero state mutations, zero resource charges, and zero RNG draws.

### Tracked follow-up consolidation sequence

| Increment | Scope | Priority | Status |
| --- | --- | --- | --- |
| **2A–2B** | Human accounting, resource claims and review lifecycle | P0 | **Completed in current increment** |
| **2C** | Defect identity, findings, investigation and developer evidence | P0 | Planned |
| **2D** | Enterprise twin, portfolio and native simulation convergence | P0 | Planned |
| **2E** | Economic transaction reconciliation and durable reservations | P1 | Planned |
| **2F** | Deterministic continuation and snapshot consolidation | P1 | Planned |
| **2G** | Scientific limitation propagation and model comparability | P1 | Planned |
| **2H** | Remaining duplicate implementation removal | P1 | Planned |
