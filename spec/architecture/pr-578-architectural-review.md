# RepoTown architecture review: PR #578

**Refactoring verdict: ready with the reviewed coordinator changes included.** CLI, MCP and
server-backed Clover now use one execution service and run store. The 26 migrated
entries no longer require a separate Experiments runner. The merge criterion
is behavioral compatibility across adapters, not scientific correctness
or completion of the enterprise simulation.

**RepoTown has a common study vocabulary, not a single enterprise simulation.**
Several models genuinely share scarce resources. The strongest example is campaign
allocation competing with independently verified security recovery. That does not
mean a campaign in a study can spend a live town's runners or repair a deployed
dependency in another model. Keeping independent scientific models is useful;
claiming their results compose without a shared state transition is not.

## Scope and method

For #578, ask **who owns each operation, what was deleted and what behavior
survived the move**. A new estimator, a better NPC model, reproduction on every
historical engine and end-to-end enterprise integration are not acceptance
criteria. The scientific and gameplay sections below describe downstream
limitations. A difference between clients matters here when an adapter changes
the same run's identity, accounting or reported result.

The review covers the repository architecture, not a line-by-line audit. I compared
the PR to merge base `9d94d82`, inspected static dependencies across tracked JS/MJS
in `src`, `scripts` and `public`, traced representative execution paths, and ran
bounded synthetic probes on Node 26.15.1. I checked the integration, CI, refactoring
and [C4](../architecture-c4.md) workstreams, then repeated the failure probes
at `f2e5f0a` and after `d93b497` and `c0b29e3` landed. Source lines and counts
refer to `c0b29e3` unless noted. I also checked the coordinator's follow-up
changes on top of `ad2c042`, using isolated temporary run directories. No live
GitHub mutations, real enterprise data, external
inference or full-scale stress runs were used.

The original 26/26 score was a discovery and smoke result. The revised
`scripts/eval-studies-refactor.mjs:265-289,362-384` adds real polarity and
cross-client checks, but `:468-488` still infers Clover behavior from strings.
Passing a completed-panel example does not test early stopping. Distinguish
**exists**, **runs**, **replays** and **supports a claim**.

### Refactoring scorecard

| Boundary | Evidence of consolidation | Remaining ownership |
|---|---|---|
| Catalog and migration | `test/legacy-migration.test.mjs:256-323` passed: retired generic worker, runner and generated input absent, all 69 entries resolve native workers, checked-in frozen fixtures preserve exact rows. | `src/studies/legacy-archive.mjs` handles v1 records. Loading all 64 is compatibility evidence, not 64 historical reruns. |
| Execution and persistence | CLI, MCP and HTTP reopen the same run; `src/server/studies-http.mjs:739-916` delegates lifecycle rather than launching a competing worker pool. `scripts/study.mjs:12-41` reuses the store's worker transport. | Keep the browser's offline store explicitly local. Consolidate remaining retry accounting in the store, not in individual clients. |
| Reporting | `public/study-metrics.js` owns shared polarity and bootstrap. The service can rebuild results from the same checkpoints across clients. | `src/server/studies-http.mjs:996-1025` still calls `service.compare` and separately computes a browser report. Returning one typed result to each formatter is the next deletion opportunity. |
| Advanced operations | `src/studies/advanced.mjs:117-150` isolates CLI output; unrelated process logs no longer contaminate results. | Extract callable operations from command handlers so the API does not need to parse its own CLI. Keep domain-specific planners. |

## Current architecture

```mermaid
flowchart TD
  CLI[repotown studies] --> API[Studies service]
  MCP[stdio MCP] --> API
  API --> Store[Run store and daemon]
  Store --> Runs[(.repotown/runs/id)]
  Store --> Node[Node trial worker]
  Store --> NDecision[Node reducer]
  API --> Archive[Historical JSON normalization]
  CLI --> Advanced[Advanced command adapters]
  API --> Advanced
  Advanced --> Research[Direct calls or child CLI and specialized checkpoints]
  Research --> Node
  Clover[Clover] --> HTTP[Loopback Studies backend]
  HTTP --> API
  HTTP --> BDecision[Card and browser decision logic]
  HTTP --> NDecision
  BDecision --> Metrics[Shared polarity and bootstrap]
  NDecision --> Metrics
  Clover --> Local[Browser-local Studies]
  Local --> BDecision
  Local --> Web[Web workers and local storage]
  Deck[Cracktro slides] --> Web
  Web --> Models[Catalog recipes and model modules]
  Node --> Models
  Models --> Town[Town / portfolio / ecosystem]
  Models --> Campaign[Ownership / campaigns / security]
  Models --> Governor[Governor / arms race]
  AW[NPC workflow] --> API
  AW --> V1[(Format v1 records)]
  Archive --> V1
```

Arrows are calls or data access, **not** proof of a shared clock. HTTP no longer
owns an independent trial pool or flat run store. It still chooses which reducer
supplies the headline. Preview, hosted play, rooms,
WebMCP town diagnostics and the stdio Studies MCP server are different authorities.

### State ownership and boundaries

| Owner and source | State, clock and shared dependencies | What does not follow |
|---|---|---|
| `src/engine/world.js:527-573`, `playbooks/simulation.js`, `playbooks/cognition-evidence.js:41-97` | Fixed ticks, repository state, NPC decisions, attention, economy, checks. Steps the optional portfolio at a frame ratio and advances the shared ecosystem to game minutes. Public and actor-specific evidence differ. | Equal actor names across unrelated worlds do not establish one calendar or knowledge store. |
| `src/engine/portfolio.js:237,445-553,706-769,1030-1115`, `portfolio-town.js:18-49`, `portfolio-actions.js:102-143`, `action-enterprise.js:268-331` (engine paths) | Slot scheduler, global actors, work queues, human availability, authorizations, operator and agent leases, CI pools, usage and billing. Town adapters gate delegation and merge. Snapshot/replay keeps unfinished work. | A slot, a runner second, a credit and human attention are not interchangeable. A local town runner is not automatically a campaign lease. |
| `src/engine/ecosystem/simulation.js:46-174,266-409`, `provenance.js:42-143` | Shared publication calendar, registry, locks, reports, PRs, deployed versions and event parents. Multiple repository boards can attach. | Installation, deployment, exposure, diagnosis and verified recovery are distinct events. |
| `src/engine/campaign-portfolio.js:28-43,234-240,330-383,418-484`, `campaign-allocation.js:27-108`, `security-campaigns.js:43-82,178-266` | Ownership host funds local/CAO campaigns, review, upkeep, agents, shared Actions pools, weekly envelopes and engineering work. Monthly observations; security has independent authorization, assessor, remediation and retest gates. Common-cause shocks depend on shared inputs. | The synthetic dependency workload and security conditions are not the live registry graph. A CAO proposal is not an applied fix. |
| `src/engine/automation-economics.js:45,90-164,303-322,395-422`, `ecosystem/security-governor.js:300-355`, `governance.js:24-72` | Automation uses a portfolio, immutable demand calendar, workflow lifecycle, recurring labor and debt. The daily governor drives an arms-race model via delayed observations and rights, not the campaign scheduler. | No demonstrated single balance sheet covering these two models plus the city. A shadow proposal has no execution authority. |
| `public/studies.js:17-54,228-335`, `public/cracktro/studies/study.js`, `src/studies/{definitions,planner,store,provenance}.mjs` | Templates, ordered arm/seed plans, worker positions, measurements, host budgets and checkpoints. One migrated worker step can mean a whole trial (`panel-trial.js:32-90`). | Step counts across models are not comparable enterprise time or actual CPU cost. A study run is not a continuation of the player's save. |
| `scripts/empirical/{twin-evidence,twin,predictive,pilot-forecast,inference}.mjs`, `public/research/campaign.js` | As-of receipts, snapshots, particles, forecast origins, validation splits and frozen acquisition batches. Separate evidence and compute budgets. | A reconstructed enterprise, synthetic benchmark and prospectively validated intervention are different evidence classes. |

### Cross-interface capability matrix

| Surface | Discover / author | Execute / control | Inspect / reproduce | Boundary |
|---|---|---|---|---|
| `src/studies/api.mjs` | Catalog, schema, create, validate, register, plan | Foreground, daemon, cancel, resume, retry | Events, logs, artifacts, compare, replay, verify, export | Canonical Node run directory; advanced calls differ |
| `src/cli/studies-cli.mjs` | Help, capabilities, JSON, plans and estimates | Service plus watch, background, advanced subcommands | JSON/JSONL, share, open, export | Authenticated preview serves rows; portable designs have narrower limits than host plans |
| `src/mcp/server.mjs:209-434,652-801` | 20 tools, templates, validate, plan; no dedicated create/register | Auto-background above eight trials unless overridden; cancel/resume, no retry tool | Status/events/results, resources, diagnose, compare, replay, verify; bounded payloads | Same service for ordinary runs; advanced subset, not CLI parity |
| `src/server/studies-http.mjs:441-485,739-916,996-1080` | Local catalog, custom specs, plan | Canonical service, in-flight abort handles, resume | Rediscovered run directories, rows, cards and explanations | Loopback authorization; no independent run store, but separate card decisions |
| Clover (`src/engine/clover-studies.js:10-32,727-913`, `src/server/clover.mjs:474-477`) | Slash commands, context, server tools in permitted modes | Browser or HTTP jobs, watch, cancel, resume, session budget | Compare/explain, links to replay and dashboards | Replay link is not manifest verification. Advanced shortcuts open labs. Restricted chat removes server tools. |
| Browser Studies / Cracktro | Catalog, portable designs, local registration / authored slide | Local Web Workers; lab-specific policy controls | Saved rows, attempts, dashboards, terminal snapshots or rerun | Local storage is not the host store. Same recipe does not imply same reducer or resumable run. |
| Automated workflows | Workflow-specific inputs, not dynamic service discovery | `npc-experiment.yml:32-41` runs delegation via standard workers with inline policies and seeds; C4 maintenance reviews documentation | Replayable local run, workflow summary and v1 artifact | Workflow output publishes archive ID rather than host run ID |

## Behavioral evidence

Run `npm run build` then `node --test test/architecture-review-578.test.mjs`.
The [isolated tests](../../test/architecture-review-578.test.mjs) cover the first
and fourth scenarios, selective missingness, campaign guardrails and the recovery handoff. Failure probes below
used fresh temporary workspaces. They are reproduction instructions, not
assertions that a defect should remain. Selected existing tests are named so
they can be rerun with `node --test --test-name-pattern` against the indicated
files. The contrasts illustrate mechanisms, **not** statistical estimates.

| Scenario | Observed result and limits |
|---|---|
| Campaign expansion | Seed 7, four months, ten repositories, one hosted runner, 180 weekly credits, equal allocation. Add repo-assist, Dependabot and optimization to assessment/assurance/remediation. Peak runner queue 16 → 23, cumulative wait 470.67 → 2,290.67 hours; first `enterprise/r6` remediation week 3 → 7, verified recovery 7 → 14. Arrivals 16 in both, spending 571 → 1,503 of 3,060. Total verified **8 → 9**: not a universal slowdown. Four hosted runners reduced expanded wait to 493.42; allocation and other queues also changed, so do not attribute all delay to runners. |
| Dependency incident | `test/ecosystem.test.mjs:268-294,349-372` passed. Shipyard release fails downstream CI, triggers upstream feedback, lands a repaired lock before deployment, then reaches a depth-two consumer. Delayed advisory exposure goes 0 → 2 → 1; manual deployment clears the remaining live alert. **Unsupported:** routing that same alert into the campaign model's security ledger. |
| Automation tax | `automationEconomics(7,{policy})`, one `advance()` per week. Weeks 4/26/52: manual maintenance 0/0/0 hours, local 0/175/405, agentic 0/368/766. Week 52 net hours +69 local, −762 agentic. `test/automation-economics.test.mjs:26,76` checks reviewed installation and costs of unsuccessful attempts. Not a measured enterprise ROI. |
| Delayed evidence | Seed 7, 56 days, full coverage/sampling, zero uncertainty, shadow only. Latency 1 → 5 days changed the allowed proposal sequence and total decision records 44 → 46. Excluding observation, estimate and estimated exhaustion, **every daily output matched**, including final debt 61. Enforced actions may legitimately diverge. |
| CLI → MCP → Clover | `./repotown studies run dummy --seeds 7,19 --jobs 2 --json`; same cwd, pass its ID to MCP `study_status` and `executeStudyTool` for `study_status`/`study_results`. All **4/4**, cards insufficient, visible before direct lookup. `service.open` served four authenticated rows (formerly 404). Clover starts with three and six seeds survived backend recreation, returned 6 and 12 rows and verified. This probes the tool boundary, not an LLM conversation or browser pixels. |
| Strict budget, pause, resume | `service.run("dummy",{seeds,jobs:2,budget})`, panels `[7]` and `[7,19,41]`, separately `{maxTrials:1}`, `{maxIterations:10}`, `{researchBudget:1}`. All six paused after **one** start and ten steps, not two. Reset only consumed trials/steps to zero after checkpoint; unchanged-budget resume restored 1/10 without advancing. Raising limits finished and verified 2/2 or 6/6. Two simultaneous same-process resumes gave one completion and one conflict. The MCP → CLI test preserves order and four starts. Failed attempts differ below. |
| Selection vs validation | `test/optimization.test.mjs:31-43` and `test/forecast.test.mjs:213` passed. Same frozen proposal and positive held-out score lower bound; adverse held-out resource cost changes review-only to rejected. Independent synthetic panel, not an empirical deployment test. |
| Migrated history | All 64 v1 records passed **format** verification, with 15,132 rows and 605 reference assignments matching unpacked totals and the original reference maps. All abstain from fresh inference. `replay(id,{trialIndex:0})` reported drift for `2026-12-14-{flow,aging,waypoint-placement}` and `2026-12-16-flow-policies`, unavailable for `2026-12-29-security-campaigns`. Direct `developer-flow` index 0 (`flow-panel-01`): protected/quiet merges 13/12 vs archived 14/16. `waypoint-placement` index 0, `waypointPreplaced` (`review-0`) 14 vs 26. Both current runs verified. **Original reproduction not demonstrated**: no pinned old engines ran. This is not evidence of migration-induced drift; see [migration notes](../empirical/older-experiments.md). |

## Scientific integrity (downstream assessment, not a refactor gate)

The ODD guidance in `spec/empirical/studies.md:135-181` requires a model,
schedule, measurement and interpretation. A recipe plus an ODD link is not a
machine-checkable estimand. In particular, index 0 in two historic panels need
not mean the same town. Pair on workload, population, exogenous stream, actual
seed mapping, horizon and measurement version. Preserve censored tails, units,
manipulation checks and missing denominators. An arm mean is not a pooled rate.

| Evidence stage | Credible mechanism found | Interpretation boundary |
|---|---|---|
| Population and calibration | Organization/time holdouts (`test/empirical-enterprise-capacity.test.mjs:44`); `scripts/empirical/inference.mjs:205-290` partitions proposals, bounds ABC-SMC attempts, tracks particles/checkpoints. `predictive-fit.mjs:64-84` fits supported targets. | Unsupported stock is not zero (`test/empirical-adequacy.test.mjs:131`). Fit, posterior concentration or simulated recovery do not establish external validity. |
| Monte Carlo and forecasting | `public/forecast/engine.js:83-121` plans blocks, shards, resume and bounded looks. `test/forecast.test.mjs:130,178,213` exercises sampling unit, jobs, resume and independent rejection. `scripts/empirical/predictive.mjs:47-58` protects holdouts. | Correlated scenarios do not create extra replications. Insist on proper scores, calibration, temporal and enterprise transfer; forecasting does not authorize intervention (`test/empirical-predictive.test.mjs:90`). |
| Intervention and optimization | Prefix-only pilot fitting and coverage checks (`scripts/empirical/pilot-forecast.mjs:42-55,243-262`), weak-uptake guard (`test/empirical-pilot.test.mjs:50`), separate development/validation/held-out gates (`public/optimization.js:8,211-224`). | Randomization unit, interference, compliance and observation completeness matter. Do not substitute selected-effect bootstrap intervals for independent confirmation. |
| Active learning | `public/research/campaign.js:46-89`, `scripts/empirical/research.mjs:22-62` protect outcomes, reserve confirmation cohorts before sampling, require distinct seeds and retain negative results. Interrupted frozen-batch and simultaneous-bound tests passed (`test/empirical-research.test.mjs:103,154`). | Confirmation explicitly says synthetic only; deployment abstains. `scripts/empirical/twin.mjs:249-259,340-355` also separates scenario, predictive and intervention support. Generic Studies decisions must not upgrade these gates. |

### Observability, authority and gameplay

Simulator truth belongs to the model. `src/engine/provenance.js:80-124,222-231`
projects audience, latency, retention and grants; `playbooks/cognition-evidence.js:80-97`
selects public vs actor evidence. A player can follow an episode, but a parent
link is not proof that the actor saw it. `test/provenance.test.mjs:14,32,116`
exercises revocation, private recipients and one real scaled-clock bridge.
`test/observability.test.mjs:226,285` checks city OTLP joins and that uncollected
faults stay out of public projections.

Host run events (`src/studies/events.mjs:77-90`, `otel.mjs:46-82`) carry
run, trial, correlation and sequence; they are deliberately **not** city OTEL.
GH-AW UAS/CAO attempt evidence (`scripts/empirical/twin-evidence.mjs:36,164-174,217-233`)
distinguishes occurrence from availability and request usage from applied work.
Session end is not workflow success. Episodes group simulation events; study
artifacts are researcher measurements. No universal causal join or shared
authorization follows from similar timestamps or IDs.

Players can change campaign admission, inspect shared failures, follow recovery,
compare automation upkeep and experiment in the Research Laboratory
(`public/study-catalog.js:108-111,132-145`; `public/cracktro/studies/security-operations.js:67-98`).
These are meaningful controls, but not a way to freeze an empirical cohort or
apply an optimizer winner to the live city. Keep those boundaries. “Reveal”
is a teaching device, not an access-control boundary.

## What the integration fixed

These **earlier findings are closed** for the cases exercised. The residual
failures below are narrower; they do not justify restoring obsolete paths.

| Retest | Direct evidence at `f2e5f0a` (line references in this table only) |
|---|---|
| Eligibility and direction | `src/studies/semantics.mjs:550-576` now gates each contrast. With ten `reviewed=1` controls and candidate `reviewed=10` available on only 2 or 4 seeds, the candidate no longer wins alone or alongside a complete tie. Six observed also fails differential missingness; ten wins. Default three-seed `dummy` is insufficient on both reducers. All 1,151 catalog entries agree with `public/study-metrics.js`, including lower-is-better `security-economy.retained` and `invisible-enterprise.logScore`. Agreement is not independent validation of every metric. |
| Comparison identity | `src/studies/api.mjs:1292-1345,1377-1416`: comparing `dummy` steps 1 vs 10 on 7,19,42,101,53,63 now abstains despite a descriptive +13.833. Holding both control capacities at 1 vs normal 1/2 at ten steps selects the correct **second** baseline (+5.5). `2026-12-26-rollout-policy` now compares rush-narrow to rush-immediate (value −12.15625) in results and compare. See `:303-474,1524-1692,1795-1839` for v1 normalization, replay and format verification. |
| Result integrity | `api.mjs:1037-1053,1886-1919`: a one-seed control verified. Changing only the stored decision to supported still produced insufficient evidence from checkpoints and **failed** verification. Removing a checkpoint also failed. Worker fingerprints (`src/studies/provenance.mjs:119-151`) do not by themselves identify the entire imported engine and reducer. |
| Lifecycle and admission | `src/server/studies-http.mjs:722-900`, `api.mjs:2084-2116`, `src/studies/store.mjs:505-518,684-739,796-814` account for the cross-client, preview, parallel admission and stale-counter results above. Reusing an idempotency key with a different seed panel returned `ERR_CONFLICT`. This is not evidence of a host-wide lease. |
| Packaging and isolation | Copied only `scripts/runtime-files.mjs:12-39` entries to a new directory. All ten advanced modules and 64 archives present. Capabilities, research example, pilot catalog, twin demo, historical results and a persisted one-seed `dummy` run/verify succeeded. A microtask logging alongside `invokeAdvancedCli("research",["example"])` stayed outside its single JSON line. No process-wide console capture reproduced. |

### Post-polish retest at `c0b29e3`

| Earlier failure | Independent result |
|---|---|
| Incomplete cards | Paused `dummy` at 10/12 with `seeds:[7,19,42,101,53,63],jobs:2,budget:{maxTrials:10}`. Status, compare and explain **cards** and their comparison decisions all abstain, as do results. Raising the limit to 12 via HTTP completed, supported and verified the same run. `src/server/studies-http.mjs:241-268` gates structured output. Prose differs below. |
| Run IDs and renamed specs | Five `dummy` runs with `steps:1,jobs:2,seeds:[1,2,3,7,8,9,12,14]`: results and compare supported +0.375 with identical intervals [0.125, 0.75]. Resolving the same rows as `probe-0` and `probe-3` now agrees. `public/study-metrics.js:233-248`, `src/engine/study-semantics.js:303`, `src/studies/semantics.mjs:779`, `api.mjs:1239-1253,1391` share the algorithm and avoid random run IDs. |
| Missing guardrails | Constructed ten `campaign-portfolio` pairs with all metrics 1 except candidate value 10 and candidate alerts unavailable on 10/10 or 9/10. Both full reducers abstained; all ten alerts at 10 gave inconclusive and all at 1 supported. `src/studies/semantics.mjs:527-554,636-672`, `src/engine/study-semantics.js:350-418`. This tests inference, not simulator outcomes. |
| Failed dispatch and schema | A zero-capacity worker with a one-trial cap now starts once, charges once and fails (`src/studies/store.mjs:903-908`). Ordinary resume without a raise blocks. Host schema and planner now agree on the larger ceilings (`definitions.mjs:15-18,663-675,1067-1076,1134-1140`): 128 seeds/256 trials and 512/1,024 planned with explicit budgets; 513 seeds and `maxTrials:4097` rejected. Default limits remain 64/128. |
| Custom arm fidelity | `dummy` with seed 7 and capacity 3 preserved 3/3 through `getRawRun` → `resolveStudy` (13/13 reviewed). Renamed slow/fast arms preserved 1/4. `service.share` rejected both with `ERR_VALIDATION` instead of silently reverting overrides (`api.mjs:185-225,2016-2029`, `public/studies.js:46-64`). |
| Delegation and history | `measureDelegation` with the first seed of `recipe("2026-12-29","arch578","standard",12)` now runs via serializable `inlineSeeds` and `inlinePolicy` (`scripts/explore-delegation.mjs:96-140`, `public/cracktro/studies/panel-trial.js:86-110`). Developers/mixed merges 12/15 matched v1 export and a fresh service verified both rows. This was not the full 128-pair workflow. All 64 historical checks and the four drift/one unavailable probes above still gave the same results. |

## Adapter equivalence and follow-up priorities

Each item gives the source and reproduction, consequence, confidence, correction
and regression gate. Priorities describe impact in the affected system, not a
requirement to complete every item in #578. P0 means fundamental inconsistency;
P1 divergent execution or broken composition; P2 integration or maintenance;
P3 cleanup. Enterprise-only gaps are not new PR regressions.

### Former P0 — inconsistent projections, resolved in the coordinator snapshot

1. **Card projection changed the report (high).** Persist a bounded
   fixture through the service's `trialRunner`: `campaign-portfolio`, Human vs
   Repo Assist, seeds 1–6, every metric 1 except candidate value and alerts 10.
   At `c0b29e3` the six-metric card dropped alerts, the seventh metric
   (`src/server/studies-http.mjs:115,138-142,266-279,1064-1070,1496-1512`).
   The follow-up preserves required metrics before projection. Full and filtered
   comparisons, status, `study_explain` card and `summaryForLlm.decision` now
   agree in all three fixtures: adverse alerts, unavailable alerts and clean
   control. Keep this equivalence test regardless of the model's decision policy.
2. **Incomplete explanations contradicted status (high).** On the 10/12 panel
   above, `study_explain` prefixed an unchanged partial report with abstention
   (`src/server/studies-http.mjs:1072-1075,1507-1511`). The follow-up passes
   incomplete status into the formatter. The tool returned the same abstention
   as the card and no support claim in the body. Test the whole response rather
   than just the prefix.

### P1 — execution and composition

1. **Retry accounting (high, resolved in the coordinator snapshot).** Run `dummy` with
   `seeds:[7,19],jobs:1,parameters:{capacity:0},budget:{maxTrials:1}`. After
   `ERR_TRIAL_FAILED`, `retry(runId,{failedOnly:true,jobs:2})` used to reset
   consumption to checkpoint count (`src/studies/store.mjs:518-531,1639-1671`).
   On the follow-up both `maxTrials:1` and `researchBudget:1` produced
   `ERR_BUDGET` with one start and one charge. Regress both limits,
   raised vs unchanged, foreground vs daemon. Simulated credits (`:726-732,876-888`)
   remain post-trial thresholds. Prove cross-process ownership separately:
   `:1222` locks submission, while `:1563-1605` checks state and PID on resume.
2. **Host and browser limits (high, resolved in the coordinator snapshot).** At `c0b29e3`,
   a one-arm `dummy` plan with seeds 0–64, `maxTrials:129` and `researchBudget:1`
   ran and paused after one, but its link exceeded browser limits. The follow-up
   rejects oversized links in `public/studies.js:101-111` and makes URL metadata
   optional in `src/studies/definitions.mjs:958-971`. Tested five host plans
   with explicit `maxTrials:256` and a one-trial research budget. All ran and
   paused. At 64 seeds, 64 and 128 trials were shareable; 65 seeds, 128 seeds,
   and 43 seeds × 3 arms were viewable as host plans but refused portable
   sharing. Keep these boundaries independent of host admission policy.
3. **“Advanced” is not a uniform run lifecycle (high).**
   `src/studies/advanced.mjs:117-150,159-215` isolates a child process but
   buffers and parses CLI text for forecast, optimize, calibrate and research.
   Other APIs call libraries directly or return examples: predictive
   returned a ready protocol, not a fitted model. `src/mcp/server.mjs:800-801`
   does not forward the request signal there. A core run cancellation or budget
   cannot be assumed to cover these jobs. Return structured domain results;
   inject output, cancellation and checkpoint callbacks. Keep specialized
   statistical planners, expose which operations are examples vs resumable jobs.
   Test concurrent unrelated logging, cancellation, interrupted estimation and
   CLI/API equivalence without capturing stdout.
4. **Enterprise composition is partial (high for reviewed paths; existing scope).**
   `world.js:547-561`, `campaign-portfolio.js:39-43` and
   `ecosystem/security-governor.js:300-326` instantiate different hosts. The
   successful local contrasts above do not demonstrate a common enterprise.
   Do not sum their resource envelopes or feed evaluator debt to an autonomous
   actor. Expose explicit hosts for one opt-in scenario. Test a dependency alert
   competing with maintenance and security for the **same** actor and runner;
   checkpoint mid-queue, revoke authority, replay and reconcile outstanding work.

### P2 and P3 — integration, performance and deletion

| Priority / confidence | Evidence and impact | Remediation and regression |
|---|---|---|
| P2 high | `public/cracktro/studies/campaign-lab.js:66,92-99` parses evidence including hidden tasks and debt and offers a download before evaluator reveal. A presentation gate cannot support a blind agent assessment. This is not evidence of private production data disclosure. | Deliver only a scoped observation to the decision-maker; reveal a separate evaluator artifact after commitment. Change hidden truth with observations fixed and compare player/agent payloads and choices. |
| P2 high | `scripts/eval-studies-refactor.mjs:468-488` can pass on inert text. The partial-panel counterexample bypassed the completed-panel check. | Replace presence checks with the existing Clover harness and assert the actual tool, status, decision and dashboard payload on pause and restart. |
| P2 medium | `src/studies/events.mjs:85-90,178-210` scans prior JSONL records for sequence recovery and each cursor page. `store.mjs:648-664,773,846` repeatedly serializes growing state. No throughput regression estimate from these probes. | Benchmark bytes, cursor latency and cancellation at fixed trial counts before indexing or batching. Check monotone sequences across restart. |
| P2 high for static edges | TypeScript AST walk of 927 tracked `.js`/`.mjs` files in `src`, `public`, `scripts`, resolving relative static imports/re-exports, found six multi-module strongly connected components (10, 9, 3, 3, 2, 2). Examples: `world → portfolio → portfolio-town → world`, model/workflow/layout, view/trace-view. No static Studies cycle found; dynamic imports excluded. | Prefer injected town construction and leaf data/contract modules when touching these boundaries. Check strongly connected components against baseline and cold import from an unbuilt checkout. |
| P3 high | `scripts/study.mjs:12-41` now shares `executeTrialInWorker` with the store but schedules its own batch. `scripts/explore-delegation.mjs:139-151` still writes v1; `scripts/explore-behaviors.mjs:4`, `scripts/fragile-ecosystem.mjs:6` and `scripts/endless-pull-request.mjs:8` still import legacy writers. More than one artifact lifecycle remains. | Keep a portable worker contract and a read-only archive adapter. Migrate live writers to explicit exports linking run ID, policy and seed provenance. Require ordered row and export parity before deletion. |

**Complexity verdict.** Relative to the merge base at `c0b29e3`: 146 files,
+34,717/−1,380 lines. Public JSON contributes +10,607; the generated C4 workflow
lock +2,547; `src` alone +15,016/−54. The API (2,191 lines), store (1,807),
HTTP backend (1,639), Clover router (1,475) and definitions (1,282) now sit beside
large pre-existing engine modules. The change **reduces duplication in core
execution**, but does not demonstrate lower total implementation complexity.
`src/studies` adds 8,131 lines while the two retired entry points remove 461.
That includes new capabilities, not just moved code. Measure the next refactor
by the number of independent writers, reducers and schedulers removed.

## Proposed architecture and dependency order

```mermaid
flowchart TD
  Clients[CLI / MCP / HTTP / server Clover / workflows] --> Service[Study service and capability registry]
  Service --> Coordinator[Run owner: admission, lease, cancellation]
  Coordinator --> Ledger[(Manifest, reservations, checkpoints, events)]
  Coordinator --> Planner[Fixed panel or specialized statistical planner]
  Planner --> Contract[Portable trial contract]
  Browser[Offline browser / Cracktro] --> Contract
  Browser --> Local[(Explicit local-only run)]
  Contract --> Host[Selected model host: clock, identities, resource ledger]
  Offline[Optional synthetic gh-cao workload] --> Actions[Existing Actions runtime]
  Actions --> Host
  Host --> Evidence[Audience and as-of projection]
  Evidence --> Actors[Players / NPCs / delegated agents]
  Actors --> Gates[Authority and action gates]
  Gates --> Host
  Host --> Measurements[Versioned researcher measurements]
  Measurements --> Reduce[Shared estimands, uncertainty and abstention]
  Archive[Read-only historical adapter] --> Reduce
  Reduce --> Ledger
  Reduce --> Local
  Ledger --> Views[Scoped cards, dashboard, export and verify]
```

The host is per trial, not a global singleton. Offline clients can share pure
contracts without pretending to share disk. Specialized estimators retain their
own stopping rules; the coordinator accounts for every admitted unit of work.

1. **One report contract.** Render cards and text from the service result rather
   than repeating comparisons. Replace string checks with adapter-equivalence
   tests. No change to the decision policy is required.
2. **Durable accounting.** In parallel with 1, persist attempt reservations,
   settle partial work and prove single-writer recovery across processes.
   Distinguish hard limits, observational thresholds and estimated cost.
3. **Lossless plans and honest capabilities.** After 1–2, distinguish host-only
   plans from offline designs and test generated URLs at the actual limits.
   Preserve delegation run identity in exports and pin implementation versions.
4. **Structured advanced operations and archive retirement.** Build on 3 to
   expose supported cancellation, budgets and typed results without parsing CLI
   output. Preserve frozen cohorts, holdouts, negative results and checkpoints.
   Delete remaining writer paths after export parity.
5. **One shared stress scenario.** After 3, connect a real modeled dependency
   incident, upkeep, CAO and independent recovery to one clock, actor, runner and
   spend ledger. Prove queue conservation and audience-specific receipts before
   adding external synthetic demand. This need not wait for advanced CLI cleanup.
6. **Autonomy gates.** After 4–5, test shadow CISO and research decisions against
   delayed evidence, authority revocation and independent outcomes. Require
   prospective validation before permitting consequential interventions.

### Optional workload source for step 5

The merged [githubnext/gh-cao#23035](https://github.com/githubnext/gh-cao/pull/23035)
and [githubnext/gh-cao#23037](https://github.com/githubnext/gh-cao/pull/23037)
describe an **offline synthetic** input, not observed enterprise traffic or a
current RepoTown integration. Import `gh-cao-offline-workload` JSONL schema v1
only by opt-in; pin generator version separately (version `"2"` for the corrected
eval join), seed, scenario, as-of and artifact fingerprint. Preserve unknown
usage as unknown. Reject unsupported schemas.

Feed released attempts to `src/engine/action-runtime.js:67,217,286-324,340-373`,
not a second scheduler. Preserve repository, run, attempt, job dependencies and
release order. Test that `conclusion` waits for both `safe_outputs` and
`push_evals_state` with evals enabled, and that retries, setup failures and
cancellations reconcile attempt usage once. Replay against contested capacity;
do not feed future completions to actors or force recorded timings when testing
counterfactual runner pools. No such import was exercised in this review.

**Is #578 ready to merge as a refactor? Yes, with the reviewed coordinator
changes included.** The migration and shared execution path meet their goal.
The follow-up on `ad2c042` passed the adapter, retry and host/link checks
above; this verdict includes those workspace changes, not just `c0b29e3`.
Estimator changes, historical engine parity and enterprise simulation fidelity
are separate questions.

**Separately, ready for Enterprise Stress Test, Autonomous CISO and autonomous research? No.**
Individual synthetic stress exercises and shadow policies are useful today.
The combined stress test lacks a demonstrated shared resource and evidence path;
the CISO lacks an end-to-end observable, authorized recovery loop across those
models; autonomous research lacks uniform budgets, validated result identity and
portable control of advanced jobs. None of the synthetic results establishes
empirical intervention validity.
