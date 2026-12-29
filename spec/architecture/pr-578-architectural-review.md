# RepoTown architecture review: PR #578

**Decision at `2823432`: do not merge yet.** A finished run can be described as
both supported and underpowered, an incorrect cached decision can pass verification,
and two workers can complete twice the permitted work. These are not objections to
the size of the change. They affect what a player or agent can safely conclude or do.

**RepoTown has a common study vocabulary, not a single enterprise simulation.**
Several models genuinely share scarce resources. The strongest example is campaign
allocation competing with independently verified security recovery. That does not
mean a campaign in a study can spend a live town's runners or repair a deployed
dependency in another model. Keeping independent scientific models is useful;
claiming their results compose without a shared state transition is not.

## Scope and method

The review covers the repository architecture, not a line-by-line audit. I compared
the PR to merge base `9d94d82`, inspected static dependencies across tracked JS/MJS
in `src`, `scripts` and `public`, traced representative execution paths, and ran
bounded synthetic probes on Node 26.15.1. Implementation probes started at `f19b0ab`;
`2823432` adds the [C4 specification](../architecture-c4.md), maintenance workflow,
documentation and tests, not runtime changes. The CI and refactoring spot-check
workstreams reported no additional changed files at inspection. Findings below
are about the integrated implementation, not proposed fixes. Source line numbers
refer to this snapshot. No live GitHub mutations, real enterprise data, external
inference or full-scale stress runs were used.

The 26/26 score is a discovery and smoke result. For example,
`scripts/eval-studies-refactor.mjs:376-399` checks file presence, substrings and
regular expressions for Clover; `:352-361` discovers MCP tools. Neither checks that
the same persisted run is visible through both. The actual slash-command and grader
tests in `test/clover-studies.test.mjs:410,915` passed. The interoperation probe below
still failed. Distinguish **exists**, **runs**, **replays** and **supports a claim**.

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
  Advanced --> Research[Specialized planners and checkpoints]
  Research --> Node
  Clover[Clover] --> HTTP[Loopback Studies backend]
  HTTP -. status fallback .-> API
  HTTP --> Pool[Separate server worker pool]
  HTTP --> Flat[(Memory or flat run files)]
  HTTP --> BDecision[Browser decision logic]
  Clover --> Local[Browser-local Studies]
  Local --> BDecision
  Local --> Web[Web workers and local storage]
  Deck[Cracktro slides] --> Web
  Web --> Models[Catalog recipes and model modules]
  Node --> Models
  Pool --> Models
  Models --> Town[Town / portfolio / ecosystem]
  Models --> Campaign[Ownership / campaigns / security]
  Models --> Governor[Governor / arms race]
  AW[NPC workflow] --> Legacy[Legacy measurement and writer]
  Legacy --> V1[(Format v1 records)]
  Archive --> V1
```

Arrows are calls or data access, **not** proof of a shared clock. The C4
container-level HTTP-to-core relationship needs the qualification shown here:
direct worker execution is real, not just transport. Preview, hosted play, rooms,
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
| `src/cli/studies-cli.mjs` | Help, capabilities, JSON, plans and estimates | Service plus watch, background, advanced subcommands | JSON/JSONL, share, open, export | `open` generates a URL but fails run hydration below |
| `src/mcp/server.mjs:209-434,652-801` | 20 tools, templates, validate, plan; no dedicated create/register | Auto-background above eight trials unless overridden; cancel/resume, no retry tool | Status/events/results, resources, diagnose, compare, replay, verify; bounded payloads | Same service for ordinary runs; advanced subset, not CLI parity |
| `src/server/studies-http.mjs:206-284,480-648,795-815,1223-1323` | Local catalog, custom specs, plan | Other worker pool, max-trial preflight, abort/resume | Compact cards and run rows, not the canonical event/artifact lifecycle | Loopback access check; memory or flat JSON, partial canonical read |
| Clover (`src/engine/clover-studies.js:10-32,727-913`, `src/server/clover.mjs:474-477`) | Slash commands, context, server tools in permitted modes | Browser or HTTP jobs, watch, cancel, resume, session budget | Compare/explain, links to replay and dashboards | Replay link is not manifest verification. Advanced shortcuts open labs. Restricted chat removes server tools. |
| Browser Studies / Cracktro | Catalog, portable designs, local registration / authored slide | Local Web Workers; lab-specific policy controls | Saved rows, attempts, dashboards, terminal snapshots or rerun | Local storage is not the host store. Same recipe does not imply same reducer or resumable run. |
| Automated workflows | Workflow-specific inputs, not dynamic service discovery | `npc-experiment.yml:32-41` runs delegation script; C4 maintenance reviews documentation | Workflow summary and v1 artifact | No demonstrated host run handle for that workflow |

## Behavioral evidence

Run `npm run build` then `node --test test/architecture-review-578.test.mjs`.
The [isolated tests](../../test/architecture-review-578.test.mjs) cover the first
and fourth scenarios and a working handoff in the sixth. Failure probes below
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
| CLI → MCP → Clover | `./repotown studies run dummy --seeds 7,19 --jobs 2 --json`; same cwd, pass its ID to MCP `study_status` and server `executeStudyTool` for `study_status`/`study_results`. CLI and MCP completed 4/4; Clover list initially empty, direct lookup completed **0/0**, card “Planned design”. A successful Clover run disappeared after recreating the default backend. |
| Strict budget, pause, resume | `createStudiesService({cwd}).run("dummy",{seeds:[7],jobs:2,budget})` separately with `{maxTrials:1}`, `{maxIterations:10}`, `{researchBudget:1}`: all completed **two** ten-step trials. With seeds `[7,19,41]`, trial cap 1 paused at 2/6; raising to 6 finished and verified. Other caps started two, saved one and took about 60 s to pause in this run. A serial one-trial pause followed by MCP two-worker resume to four and fresh CLI inspection **does** preserve order and exactly four starts. |
| Selection vs validation | `test/optimization.test.mjs:31-43` and `test/forecast.test.mjs:213` passed. Same frozen proposal and positive held-out score lower bound; adverse held-out resource cost changes review-only to rejected. Independent synthetic panel, not an empirical deployment test. |
| Migrated history | All 64 v1 records unpacked and were readable by ID. Current `developer-flow` index 0 maps to `flow-panel-01`: protected/quiet merges 13/12 vs archived 14/16. `waypoint-placement` index 0, `waypointPreplaced` (`review-0`) 14 vs 26. Current-run `verify` succeeded for both. Legacy `replayArchiveRecord` diverged on first reference seed for `2026-12-14-flow` and `2026-12-14-aging`. The recorded engines were not run. Historical ID `verify`/`replay` returned unknown run. This is **not** evidence of migration-induced drift; [the migration notes](../empirical/older-experiments.md) explicitly distinguish engine revisions. |

## Scientific integrity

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

## Prioritized findings

Each item gives the source and reproduction, consequence, confidence, correction
and regression gate. P0 means invalid evidence or fundamental inconsistency;
P1 a broken composition or divergent execution; P2 an integration or maintenance
weakness; P3 cleanup. Enterprise-only gaps are not new PR regressions.

### P0 — scientific validity and verification

1. **A weak candidate borrows another arm's sample size (high).**
   `src/studies/semantics.mjs:613-678` checks only the reference missingness and
   the maximum number of pairs across candidates. Feed `reduceStudyResults` ten
   seeds with `reviewed=1` on reference and a complete tie arm; the third arm has
   `reviewed=10` on seeds 1 and 2 and missing values otherwise. Result: **supported
   +9, n=2, minimum=4**. Even 4/10 alone won despite 60% unavailable. Gate each
   comparison before ranking, including differential missingness, guardrail support
   and preregistered multiplicity. Test missing and censored candidates with and
   without the unrelated tie arm; adding it must not promote a claim.
2. **Clients can reverse the scientific conclusion (high).**
   Default `dummy` (7,19,42) produced Clover **supported** vs Node
   **insufficient-evidence**. `src/engine/study-semantics.js:142-194,341-372`
   uses three seeds and the first comparison; `src/studies/semantics.mjs:567-581,664-672`
   uses four and selects a winner. `buildMetricsMetadata` (`:221-245`) vs
   `metricDirection` (`public/study-metrics.js:180-192`) disagreed on 177 of
   1,151 catalog metric entries after normalizing direction names. Two were
   opposite: `security-economy.retained` is loss less transfers and
   `invisible-enterprise.logScore` is negative log probability
   (`src/engine/ecosystem/security-economy.js:396`, `invisible-enterprise.js:363`);
   both should be minimized. Use one portable versioned metric and decision
   implementation, including bootstrap seeds. Test identical rows on all surfaces,
   especially three pairs, multiple arms, negative sentinels and both losses.
3. **Non-equivalent contrasts acquire a winning label (high).**
   `src/studies/api.mjs:845-900` matches by metric name, then uses the first
   pair's reference for every contrast. Compare `dummy` at 1 vs 10 steps, seeds
   7,19,42,101,53,63: **supported +13.833**, naming One as baseline for the
   Two-vs-Two contrast. `:90-165` also probes loader names not exported by
   `legacy-archive.mjs:314-325` and collapses historical `references`.
   `results("2026-12-26-rollout-policy")` supports rush-narrow +133.438 vs
   checkout-immediate; the record specifies **rush-immediate**. Validate design,
   horizon, metric version, unit and actual pair identity, not just shared names.
   Use the validated v1 reader and preserve original findings; default to
   descriptive output/abstention for unsupported designs. Regress both examples,
   a compatible same-design control and an unknown archive version.
4. **Verification does not verify the returned result (high).**
   With an isolated one-seed `dummy` run, changing only `results.json`'s
   `scientificOutcome.decision` to supported made `results()` serve it while
   `verify().verified` stayed true. `src/studies/store.mjs:1616-1645` trusts the
   cache; `api.mjs:1046-1096` checks trials and selected fingerprints, not the
   reduction. `provenance.mjs:119-151` fingerprints worker, recipe and simulator,
   not the entire imported engine or reducer. Rebuild the result from validated
   checkpoints and pinned semantics; distinguish row replay, summary consistency
   and implementation identity. Test altered decision, stale metadata, absent
   checkpoint and unchanged control.

### P1 — execution and composition

1. **Budget limits are not reservations (high).** See strict-cap probe above.
   `src/studies/store.mjs:655-699,713-772,875` checks consumed work before dispatch
   but charges after checkpoint. Simulating interruption between checkpoint and
   state writes by restoring the prior zero trial/step counters after one saved
   trial gave two completed, one charged on serial resume with cap one.
   `:488-509,631-642` reconciles simulated credits, not those counters.
   `:820-829` only reacts to credit overshoot if trials remain. Distinguish hard
   reservations from post-trial credit thresholds. Serialize run ownership, reserve
   known costs before launch, drain admitted work and reconcile a durable ledger.
   Test two-worker final wave, pause/resume without a raise, raised budget,
   overlapping resume, failed attempts and checkpoint-before-state recovery.
2. **Clover and HTTP own another executor and store (high).** See 0/0 and restart
   probes. `src/server/studies-http.mjs:206-284,450-524,552-620` uses maps and
   optional flat files; first successful canonical status is cached without rows
   or nested progress. Its cancellation can change the local view rather than
   the actual owner. `src/studies/store.mjs:1053-1057` stores directories.
   Separately `api.mjs:212-244,1219-1248` starts a static preview: `open(runId)`
   gave HTML 200, run endpoint 404; `public/studies.js:146-160,205-225` expects
   authenticated preview or local rows. Delegate lifecycle and hydration to one
   service. Test both start directions, rediscovery after restart, status freshness,
   cancel/resume, card decision and real dashboard load, not just URL formatting.
3. **“Advanced” is not a uniform run lifecycle (high).**
   `src/studies/advanced.mjs:90-108,122-162,184-229` serializes process-wide
   console replacement and parses CLI text for forecast, optimize, calibrate and
   research. Calling `invokeAdvancedCli("research", ["example"])` and immediately
   logging an unrelated marker from `queueMicrotask` captured **both** the marker
   and the JSON in the operation's `lines`. The lock does not isolate other
   callers. Other APIs call libraries directly or return examples: predictive
   returned a ready protocol, not a fitted model. `src/mcp/server.mjs:800-801`
   does not forward the request signal there. A core run cancellation or budget
   cannot be assumed to cover these jobs. Return structured domain results;
   inject output, cancellation and checkpoint callbacks. Keep specialized
   statistical planners, expose which operations are examples vs resumable jobs.
   Test concurrent unrelated logging, cancellation, interrupted estimation and
   CLI/API equivalence without capturing stdout.
4. **Discovery exceeds packaged capabilities (high).** Copying exactly
   `scripts/runtime-files.mjs:12-39` into a temporary directory advertised ten
   advanced operations, yet `./repotown studies research example` exited 1
   (missing module). Pilot, research and twin CLI modules and all v1 records
   were absent; historical results exited 4. Ship complete dependencies or mark
   checkout-only features explicitly. Exercise every advertised lightweight entry
   point and one persisted run from the unpacked distribution in CI.
5. **Legacy measurement remains writable (high).** The retired runner,
   catalog flags and generic worker are gone. But `.github/workflows/npc-experiment.yml:32-41`
   calls `scripts/explore-delegation.mjs:78-80`, which measures and saves via
   `src/studies/legacy-archive.mjs:259-337`. Other family scripts import the
   writer. This bypasses canonical budgets and event history. Move live callers
   to registered plans and a deliberate export operation before deleting writers;
   preserve read-only v1 records. Test the workflow command on a bounded fixture
   and require a run ID, ordered rows and provenance for the uploaded artifact.
6. **Enterprise composition is partial (high for reviewed paths; existing scope).**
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
| P2 high | `scripts/eval-studies-refactor.mjs:376-399` can pass on inert text. `test/legacy-migration.test.mjs:20,302-323` has three in-tree frozen families and optional coverage from a session-specific absolute path. Archive decoding is not replay. | Replace presence checks with existing behavioral test calls and portable representative fixtures. Remove the private path; check current-worker parity separately from pinned historical reproduction and explicit unavailable status. |
| P2 medium | `src/studies/events.mjs:85-90,178-210` scans prior JSONL records for sequence recovery and each cursor page. `store.mjs:607-620,720,789` repeatedly serializes growing state. Even a tiny parallel abort approached the worker's 60 s timeout (`:215-250`). No throughput regression estimate from these probes. | Settle outstanding requests on abort, index/tail events, benchmark bytes and cancellation latency at fixed trial counts. Verify monotone sequence numbers across restart before optimizing. |
| P2 high for static edges | TypeScript AST walk of 927 tracked `.js`/`.mjs` files in `src`, `public`, `scripts`, resolving relative static imports/re-exports, found six multi-module strongly connected components (10, 9, 3, 3, 2, 2). Examples: `world → portfolio → portfolio-town → world`, model/workflow/layout, view/trace-view. No static Studies cycle found; dynamic imports excluded. | Prefer injected town construction and leaf data/contract modules when touching these boundaries. Check strongly connected components against baseline and cold import from an unbuilt checkout. |
| P3 high | `scripts/study.mjs:12-52`, `src/studies/store.mjs:186-251` and `src/server/studies-http.mjs:23-70` adapt the same worker differently. `api.mjs:90-109` retains speculative loader aliases. Multiple wrappers amplify fixes. | After lifecycle convergence, retain one Node adapter and a portable trial contract; delete speculative loader probes, duplicate card reducers and fallback stores. Test identical ordered rows, error and cancellation behavior. |

**Complexity verdict.** Relative to the merge base at the reviewed head: 140 files,
+31,837/−1,335 lines. Public JSON contributes +10,607; the generated C4 workflow
lock +2,547; `src` alone +13,613/−54. The store (1,717 lines), Clover router
(1,470), HTTP backend (1,323), API (1,301) and definitions (1,246) now sit beside
large pre-existing engine modules. A common catalog and CLI simplify discovery;
net implementation complexity has **not** fallen. Count independent writers,
reducers and schedulers, not only deleted filenames or added lines.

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

1. **Fix evidence first:** one metric contract, contrast eligibility, explicit
   historical comparability and summary verification. Block unsupported claims
   immediately; no UI rewrites required.
2. **Establish durable run ownership:** reservations, accounting on recovery,
   single-writer resume/retry, prompt cancellation and ordered events. This can
   proceed alongside step 1; both precede step 3.
3. **Converge adapters:** HTTP/Clover and real previews use the service; advertise
   only installed capabilities. Exercise cross-client lifecycle, offline separation
   and unpacked runtime. Replace source-string checks with these cases.
4. **Remove second paths:** extract structured advanced operations, move remaining
   workflow writers, retire duplicate stores/adapters. Require frozen holdouts,
   cohort reservations and negative outcomes to survive restart.
5. **Prove one integrated stress scenario:** shared clock, actors, queues,
   evidence projections and causal receipts. Then permit shadow-only CISO
   decisions; require prospective, independently evaluated gates before allowing
   autonomous action. Treat scale and transfer as separate validation projects.

**Is #578 ready to merge? No.** Resolve the scientific and run-lifecycle blockers
or narrow the exposed claims and capabilities before merge. The enterprise
composition work is a subsequent milestone, not a prerequisite for a bounded CLI.

**Ready for Enterprise Stress Test, Autonomous CISO and autonomous research? No.**
Individual synthetic stress exercises and shadow policies are useful today.
The combined stress test lacks a demonstrated shared resource and evidence path;
the CISO lacks an end-to-end observable, authorized recovery loop across those
models; autonomous research lacks uniform budgets, validated result identity and
portable control of advanced jobs. None of the synthetic results establishes
empirical intervention validity.
