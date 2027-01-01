# One study, two worker hosts

For system context, container, component, code, and deployment diagrams connecting
Studies, `./repotown`, `repotown mcp`, Clover, the WebGL engine, and the runtime
server, see the [RepoTown C4 architecture](../architecture-c4.md).
For model ownership, execution-path approximations and the consolidation
sequence, see the [modeling inventory](../modeling-inventory.md).

[Deterministic continuation](deterministic-continuation.md) compares complete
cuts against uninterrupted execution and pairs interventions at a common
Workshop checkpoint. `studies resume` recovers a persisted run, not a
player decision; use `studies workshop` to branch a saved game.

For probabilistic paths, paired sensitivities and held-out intervention
tests, see the [forecast contract, examples and ODD](forecast/README.md).
`./repotown studies forecast review` uses the same Review Gates worker.
For event logs, history matching, ABC-SMC populations and independent
validation, see [The Calibrated Enterprise](calibrated-enterprise.md).
For evidence-driven selection, bounded campaigns and independent synthetic
replication, see [The Research Laboratory](sequential-research.md).

For full examples with the RepoTown engine, see [The Price of Success](price-of-success.md)
on [software adoption and demand](adoption.md),
[observability](observability.md) on the difference between detecting an incident and responding to it,
[shared Actions runners](actions.md) on queueing, capacity and infrastructure cost,
[The Cost of Automation](cost-of-automation.md) on central versus local Repo Assist,
[The Campaign Portfolio](campaign-portfolio.md) on allocating shared capacity across campaigns,
[The Enterprise Digital Twin](enterprise-digital-twin.md) on reconstructing and forecasting offline CAO deployments,
[Continuous Agentic Security Campaigns](security-campaigns.md) on exposure and verified recovery,
[The Centralization Dividend](centralization-dividend.md) on who pays for upgrades, migrations and failures,
[The Learning Dividend](learning-dividend.md) on when sharing maintenance knowledge pays for itself,
[The Fragile Ecosystem](fragile-ecosystem.md) on [versioned dependencies](ecosystem.md),
[The Trusted Maintainer](trusted-maintainer.md) on interpersonal trust, release evidence and clean control costs,
[The Phishing Epidemic](phishing-epidemic.md) on shared reporting, evidence and responder capacity,
[The Blind Investigator](blind-investigator.md) on reconstructing incidents from incomplete telemetry,
[The Shared Build](shared-build.md) on shared execution and independently verified recovery,
[The Security Marketplace](security-marketplace.md) on private reports, repair capacity and shared funding,
[The Agent Arms Race](agent-arms-race.md) on automation, shared verification and accumulating security work,
[The Security Governor](security-governor.md) on delayed feedback, sustainable delivery and risk budgets,
[The Digital Immune System](digital-immune-system.md) on recurrence, learning and control maintenance over two years,
[The Monoculture](monoculture.md) on shared technology, verification independence and correlated losses,
[The Automation Tax](automation-economics.md) on local ownership, maintenance and lifetime savings,
[Going Viral](going-viral.md) on gameplay, automation decisions and human playtest evidence,
[Composable NPC skills](npc-skills.md) on offline learning and transfer to The Friday Release,
[After the cutoff](friday-followup.md) on matched calendar, cohort and sustained response experiments,
[The Cost of Change](cost-of-change.md) on [software architecture](architecture-networks.md)
and [matched policy comparisons](cost-analysis.md),
[The Endless Pull Request](endless-pull-request.md) on deliberation and governance,
the [community resilience study](community-resilience.md),
the [PR approval study](review-gates.md),
[the Study H verification-paradox forensic baseline](verification-paradox.md),
[agent adoption with independently controlled verification and staffing](agent-adoption-verification.md),
[AI trust and delegation study](ai-trust-odd.md),
[software testing effectiveness and automation economics](testing-effectiveness.md),
[player mastery study](player-mastery-study.md) and
[gameplay balance study](gameplay-balance.md). For adaptive gameplay see
[the director specification](gameplay-director.md) and
[The Growing Organization experiment](adaptive-director.md). For crossed
player and environment samples see [adaptive players](adaptive-players.md).
To tune policies with the same workers, see the [optimization API, matched
benchmarks and ODD](optimization.md). The [dashboard](https://githubnext.github.io/repotown/studies.html#optimize)
and [adaptive players slide](https://githubnext.github.io/repotown/cracktro/#com-adaptive-players)
run the same search locally.
For stratified scenario distributions, observable policy rules and
out-of-cohort evaluation see the [robust optimization ODD and archive](robust-optimization.md).

## Register, run and share

For earlier playbook, repair, production and incident experiments, see
[catalog coverage, seed mapping and historical replay](older-experiments.md).

Choose a built-in or locally saved study under **Studies** on the landing page,
[browse the catalog](https://githubnext.github.io/repotown/studies.html)
or use [Clover chat](../../skills/repotown/references/chat-command.md#studies).
Select **Run study** to start isolated workers and compare terminal means
on the study page. Filter **Attempts** by arm or seed, then choose **Explore**
to replay that combination in a separate RepoTown tab paused at the cutoff.
The review-capacity toy queue has no simulated town, so its snapshot uses
open issues for waiting items and closed issues for reviewed items.
In Clover, `run` opens the TownSignal dashboard directly in the current town.
Bars on the study page compare magnitudes within each metric, not a performance target.
These descriptive summaries are not confidence intervals.
The last complete run stays in this browser. **Copy study link** targets
GitHub Pages, not localhost. Opening a link neither saves nor runs the study.

**Download entry** exports a portable JSON selection, for example:

```json
{"id":"short-review","template":"review-gates","seeds":[7,19],"steps":2}
```

From a built checkout or unpacked runtime, use the unified `repotown` CLI:

```sh
./repotown studies list
./repotown studies search maintenance
./repotown studies list --details --fields id,definition --json
./repotown studies describe campaign-portfolio
./repotown studies schema campaign-portfolio
./repotown studies create my-study --from campaign-portfolio --seeds 7,19
./repotown studies validate my-study.json
./repotown studies register my-study.json
./repotown studies plan my-study
./repotown studies estimate my-study
./repotown studies run my-study --jobs 4 --budget-seconds 300 --background
./repotown studies status RUN_ID
./repotown studies events RUN_ID --jsonl
./repotown studies results RUN_ID
./repotown studies compare RUN_A RUN_B
./repotown studies explain RUN_ID
./repotown studies verify RUN_ID
./repotown studies export RUN_ID --sanitized --out bundle.json
./repotown studies open campaign-portfolio
./repotown mcp
```

Registration creates `.repotown/studies/<id>.json` in the working project
without overwriting another entry. Persistent runs, checkpoints, cursor-based
observability events (`events.jsonl`), and versioned provenance manifests live
under `.repotown/runs/<runId>/` so CLI commands, `repotown mcp` sessions, and
server-backed Clover conversations inspect, cancel, resume, retry, and verify
the same authoritative run IDs.

Before running a large sweep, use `plan` and `estimate` to inspect arm counts,
parameter combinations, seeds, simulation horizon, cached measurements,
external inference requirements (`false` for ordinary statistical studies),
and computational budgets (`--budget-seconds`, `--max-trials`, `--jobs`) as
distinct from simulated enterprise credits. Unknown estimates are reported
explicitly.

For an opt-in fidelity-aware assessment, pass `--fidelity-selection` JSON to
`studies plan` or `studies estimate`, or `fidelitySelection` to MCP
`study_plan` or `study_estimate`. For example:

```sh
./repotown studies plan testing-strategy-comparison --max-trials 64 --json \
  --fidelity-selection '{"question":"How does testing affect defects?","requiredOutcomes":["defects"],"population":"synthetic repositories","intervention":"testing strategy","observationHorizon":"16 weeks","resolution":"recommended","accuracy":"within 5 defects","candidates":["testing-automation-roi"]}'
```

The target and optional candidate study IDs are assessed separately. The
request is recorded as supplied; its horizon and intervention do not alter
the plan or its parameters. Existing plan overrides and computational budget
flags still apply to the target only. Estimates and budget checks describe that
target, not a selection or a guarantee of affordability; an uncalibrated
duration is unknown. Candidate IDs must resolve; invalid requests fail rather
than falling back. This path does not run or substitute a model.

The present catalog profiles do not encode validated applicability, parameter
and horizon ranges, resolution recommendations, or empirical accuracy for
arbitrary questions. Consequently the result is `abstain`, with a null
selection and explicit unknown-evidence reasons for each candidate; no cost
ranking is performed. A finer resolution or a descriptive profile does not
establish greater accuracy. Existing plans, estimates, and historical protocols
are unchanged when the option is absent.

The evidence reviewed for selection does not justify a positive case:
[testing scenario checks](testing-study-propagation.md#what-the-authoritative-sources-establish)
are not matched independent observations; the
[predictive confirmation](predictive-calibration.md#independent-confirmation-abstain)
failed its criteria without scoring a real enterprise; and the
[policy audit](prospective-interventions.md#trace--readiness-and-confirmation)
reports zero supported cells. The first public benchmark's fitted ranges are
search results, not validated operating ranges, and its held-out results do not
establish predictive or causal validity ([benchmark](README.md)).
These findings do not establish that every model is invalid; they do not
establish a selection meeting a specified accuracy requirement either.

For cross-study inspection, `studies list --details` adds a `definition` object
to each existing catalog row; `study_list` accepts the same `details: true`
option. Catalog rows support top-level projection of `id`, `template`, `title`,
`question`, `odd`, `oddPath`, `historicalDoc`, `exploreMode`, `metrics`,
`measurementVersion`, and `source`; `definition` is available only with
details. Local rows resolve their exact catalog file and return a definition
with `source: "local"`; describing a file path directly reports
`source: "file"`. An invalid local definition, including a built-in ID collision,
fails the detailed query rather than substituting a built-in. A projection
excluding `definition` does not resolve or validate definitions.
The object uses the canonical definition resolver, including `model`,
`parameters`, and optional `fidelityProfile` and `limitations` when the study
explicitly declares them.
The model fields are `workerPath`, `service`, `executionModel`, `dt`,
`fidelity`, `deterministic`, and `historicalDoc`. Parameter metadata comes
from the worker's existing configuration introspection; the definition also
reports `parameters.overrides` and `parameters.constraints`.
Use `--fields id,definition` (or MCP `fields: ["id", "definition"]`) to keep
the response focused. Without `--details`, list rows keep their existing shape.
Keyword search continues to match catalog summary fields, not the added
definition metadata. Resolve only the page requested; use small pages for MCP
responses, which can be truncated to fit its payload limit.

For literal parameter discovery, use `./repotown studies search review --parameters --json`
or MCP `study_list` with `parameterQuery: "review"`. This opt-in filter resolves
canonical definitions and matches a case-insensitive substring in each top-level
worker parameter's name, label or description (including declared template values).
Each row adds `parameterMatches: { model, items }`, copied from that definition;
`--details` still adds the full definition. Projection supports `parameterMatches`.
Filtering precedes pagination. MCP may combine `query` (summary filter) with
`parameterQuery`; use a narrow summary filter to avoid inspecting every definition.
Parameter search must inspect all summary-filtered definitions to establish matches,
even with a small page or a projection excluding metadata. Invalid definitions fail
the query instead of silently disappearing. Ordinary summary search is unchanged.

**“Which model determines review duration?” remains a mechanism-ownership
discovery blocker.** There is no machine-readable authoritative mapping from that
question to an engine mechanism, worker, formula or configuration path. The
parameter search above is an inspection aid, not a natural-language answer:
`review` can find reviewer counts or policy values, and an unmatched
`review duration` does not mean that no review-duration model exists.
Worker Config metadata does not enumerate every nested town setting or identify
the code consuming it. Follow the returned worker and its ODD to inspect the
specific execution path; do not treat these matches as ownership or equivalence
claims. This increment deliberately adds no second mechanism/model registry,
synonym table, or inferred causal mapping.

`definition.model` describes the study worker and its execution metadata; it
does not map that study to domain mechanisms or claim a validated fidelity
level. Missing `limitations` means not declared, not “no limitations,” and
absent or `null` metadata is not proof of absence. Some non-null metadata is
synthesized: missing worker `service`, execution model, `dt`, and deterministic
capability fall back respectively to `repotown.study.v1.<template>`,
`fixed-step`, `1`, and `true`. Fidelity is a worker-path label selected from
whether the catalog declares a historical document, not a measured fidelity
level. Parameter types may be inferred from recipe values, units from names,
and defaults from the reference arm or a type fallback. Numeric minimum and
maximum may be scalar-type bounds; `observedMin` and `observedMax` describe
recipe arm values, not validated intervention limits. Some studies add
study-specific parameter metadata. These fallbacks are not evidence of
empirical validity or complete domain constraints.
There is no authoritative cross-study mechanism/model registry; do not infer
mechanism coverage from worker names, fidelity labels, or similar parameters.
Every current catalog Study has a question-specific `fidelityProfile` with
explicit execution path, granularity, time, workload, resources, interventions,
limitations and evidence basis. Profiles cover current, historical and
test/example entries; this is descriptive catalog coverage, not evidence of
empirical accuracy, applicability or validated operating ranges. A profile
describes the template, not external validity or a guarantee that a variant
uses the registered horizon. Missing applicability, accuracy, cost or
validated-range evidence remains unknown rather than inferred from resolution
or synthetic replay. Profiles are current discovery metadata, not part of
persisted run manifests or definition fingerprints; historical runs retain
their original metadata and must not be interpreted as having recorded the
current profile.
The catalog's demand-source limitation now labels the scenario as a seven-day
synthetic surge rather than a weekday surge. This correction changes new
definition fingerprints; stored runs retain their recorded limitation text.

`schema` also exposes the existing model fidelity, interpretation and any
declared limitations and fidelity profile in `x-repotown-study.scientificContext`. Missing
limitations are not evidence that a model has none. The same schema is
available through `study_schema` on MCP. Study comparisons also include
the recorded limitation inventory by run ID when available. This inventory
includes scoped entries; it does not imply that each entry affects every
measurement. A limitation may
include `measurements`, an explicit list of metric IDs supported by that
study's evidence; only those metric definitions and their comparisons carry
the scoped limitation. Unscoped limitations remain study-level, and missing
or empty metric annotations do not mean a measurement has no limitations.
These associations are declared beside the limitation in the authoritative
study definition, not inferred from worker names or a parallel mechanism
registry. Plans and estimates carry declared study-level limitations when
present, as do declared fidelity profiles, including through their CLI JSON and
MCP responses.

Browser-local runs snapshot their measurement declarations; Clover and the
Study page use those snapshots for limitation reporting rather than silently
substituting current catalog declarations. Snapshots are editable browser
storage, not authenticated provenance. Missing snapshots leave the recorded
limitations unknown. With scoped limitations and an incomplete or unknown
dependency graph, browser comparisons abstain. Server comparisons also reject
known incompatible graph edges and disclose missing recorded declarations.
New manifests and snapshots record whether the catalog declared a limitations
list; an undeclared list leaves new conclusions unqualified. Older writers
normalized undeclared lists to empty arrays, so an unmarked empty historical
list cannot establish whether the catalog declared it.
The testing-model evidence-to-Study propagation boundary and prerequisites
for any future mechanism-scoped caveat are documented in
[the testing-study propagation contract](testing-study-propagation.md).

Completed runs separate **execution outcome** (`completed`, `cancelled`,
`interrupted`, `failed`) from **scientific decision** (`supported`, `rejected`,
`inconclusive`, `insufficient-evidence`, `abstain`). Declarative metric
definitions record `unit`, `population`, `aggregation`, `direction`,
`denominator`, `censoring`, `missingness`, and `observed` vs `latent` status.
Keep private enterprise inputs outside the repository checkout (`0600`
permissions) and export only `--sanitized` reproduction bundles for sharing.

To publish a new template, add its unique ID, title, question, ODD filename,
numeric terminal metrics and supporting asset filenames to the
[registry](../../public/studies.json). The recipe and worker must be named
`<id>.json` and `<id>.js`, and interactive replay slides `com-<id>` (or set
`"historicalDoc"` and `"exploreMode": "snapshot"` for non-slide studies). The
runtime packages the registered files. Check `list`, `describe`, `schema`, a
run, `verify`, and its dashboard.

## Required outputs for a new study

1. **ODD (Overview, Design concepts, Details).** Write a study-specific
   Markdown document under `spec/empirical/` using the
   [seven elements below](#write-the-odd-before-running-the-study).
   Include the CLI command, link the script, recipe and slide, and record
   the checks and limitations. See the [empirical ODD](odd.md) and the
   [small example below](#dummy-odd-review-capacity).
2. **Executable study.** Put the JavaScript simulation script and JSON
   recipe together in `public/cracktro/studies/`. Run the recipe with
   the CLI and retain a reproducible arm, seed and observation step for
   the illustration.
3. **Interactive Cracktro slide.** Run `cracktro-setup` and follow the
   [study slide recipe](../../skills/repotown/references/cracktro.md#host-a-study).
   Register `public/cracktro/deck/<id>.js` in the deck and slide list per
   [the deck instructions](../../.github/cracktro.md). Host a live synthetic
   RepoTown instance alongside the same worker script used by the CLI.
   Let the reader step and reset the trial. Verify that the displayed
   observations match the CLI at the same arm, seed and step.

## Write the ODD before running the study

| Section | Element | What to record |
| --- | --- | --- |
| Overview | Purpose and patterns | What question does the model answer? What observation would count against the hypothesis? |
| Overview | Entities, state and scales | Who acts, what changes, units of work and time, and where the system ends. |
| Overview | Processes and scheduling | Event order, who acts first, and when observations are taken. Does closing a window stop new claims or interrupt work in progress? |
| Design concepts | Decisions and emergence | What each actor knows and chooses, how actors interact, what is random, and which outcomes emerge rather than being imposed. |
| Details | Initialization | Starting queues, work already in progress, assignments, clock, warm-up and seed policy. |
| Details | Inputs | Source, population, period and units. Mark values as measured, inferred, assumed or pedagogical. |
| Details | Submodels | Link each mechanism to its implementation and describe omissions that limit interpretation. |

### Design, demonstrate, then measure

1. **Design.** Trace one successful case and one stalled case through the
   model. Check the event order against the ODD. Before collecting results,
   fix the comparison, matched workloads and seeds, horizon, caps, treatment
   of unfinished work, guardrails, uncertainty method and stopping rule.
2. **Demonstrate.** Pick a small, replayable example. Ask readers to predict
   what changes when they adjust one input. A demo is not the study sample.
   If its settings differ from the measured comparison, show both explicitly.
3. **Measure.** Run the full recipe. Match rows by scenario, seed and arm;
   reject duplicate or missing observations before summarizing. Keep paired
   workloads identical even when policies consume different random draws:
   generate demand independently of decisions. Restore recipe order before
   reduction. For a paired bootstrap, resample whole matched units together
   and record the analysis seed and draw count separately from model seeds.

Report the contrast with uncertainty, unfinished work and resource costs.
For example, more merges by Tuesday do not establish faster releases,
especially if one policy used more reviewer hours. Separate simulated
results from claims about actual repositories. Check that changing `--jobs`
does not change the ordered records, estimates or intervals.

## Run the standalone dummy example

The dummy page demonstrates worker parity without the deck. It does not
replace the RepoTown slide required for a new study.

From a source checkout with Node.js 26.15.1+, run the
[dummy recipe](../../public/cracktro/studies/dummy.json) offline:

```sh
./repotown studies run public/cracktro/studies/dummy.json --jobs 2
./repotown studies open dummy
```

Open the printed loopback URL and select **Original interactive example**.
Choose seed 7, advance a day, then finish.
At day 10 both arms saw 13 requests. One review per day left 5 waiting;
two left none. Reset replays the same seed. Stop the preview with Ctrl+C.
The [page](../../public/cracktro/studies/dummy.html) also works on Pages
under `cracktro/studies/dummy.html`; use HTTP, not `file:`.

## Study contract

- Write a trusted classic `.js` worker that calls `CracktroSim.simulator`
  once. Declare the service, typed config and public state, then implement
  `init`, `step` and `publicState`. Keep model logic out of the page and CLI.
  Use `ctx.random()` rather than wall time or `Math.random()` for paired
  experiments. See the [model](../../public/cracktro/studies/dummy.js) and
  [simulator types](../../public/cracktro/runtime.d.ts).
- In JSON, set `model` relative to the recipe, `steps` to a positive uint32
  horizon, `seeds` to a nonempty list of uint32 seeds and `arms` to a map
  from labels to config objects. Record the question, scheduling, assumptions
  and evidence alongside the recipe. Use JavaScript for analysis, not Python.
- The [CLI](../../repotown) (`./repotown studies`) gives each arm/seed pair a fresh Node
  worker thread. `--jobs` limits parallel trials (default: available CPU
  parallelism). Threads isolate model state, **not permissions**. Only run
  trusted local scripts. Output is JSON Lines in arm then seed order, with
  `arm`, `seed`, `config`, `position` (step and logical time) and terminal
  `state`. A failed run or short horizon fails the batch without partial rows.
  Retain the recipe and source revision with the output.
- In a browser, load `sim.js`, import [the shared helpers](../../public/cracktro/studies/study.js)
  and use `trials(recipe, recipeURL)`. Pass each selected `{ model, seed, config }`
  to `CracktroSim.create`, await `ready`, then `advance(sim, count)` for the
  exact snapshot (zero reads the current frame). Render `state`, not a second
  calculation. Close handles on exit. In a slide, pass those same options to
  `CracktroSim.attach` for slide-managed lifetime. Models must be same-origin.
  Both hosts use the unmodified `engine/sim.js` from githubnext/cracktro
  (MIT); refresh [the copy](../../public/cracktro/sim.js) with the
  version pinned in [the deck configuration](../../.github/cracktro.md).

## Dummy ODD: review capacity

**Overview.** Can a fixed daily review budget clear variable demand? The
entities are interchangeable requests in one queue. Each step is a day.
Start empty, add the day's arrivals, then review up to the arm's capacity.
Carry waiting work forward, but not unused capacity. Observe cumulative
arrivals, reviews and outstanding requests after service.

**Design concepts.** Backlog emerges from the order of daily batches. Both
arms consume one seeded draw per day, regardless of capacity. Compare arms
at the same step and seed, not by worker completion order.

**Details and evidence.** Each day independently brings 0, 1, 2 or 3 requests
with equal probability. Capacities of 1 and 2, the ten-day horizon and all
inputs are pedagogical. No GitHub observations, approvals, merges or staffing
predictions are implied. This does not replace the [empirical ODD](odd.md).

**TRACE checks.** After `npm run build`, run
`node --test test/study.test.mjs test/study.browser.test.mjs` with Chrome.
Check conservation (arrived = reviewed + waiting), matched arrivals,
serial/parallel agreement and browser replay against the CLI. Agreement
verifies implementation, not the assumptions.

## Testing effectiveness and automation economics (Studies A–G)

See the [testing effectiveness ODD](testing-effectiveness.md) and
[structured empirical calibration catalog](testing-evidence.json) for the
full nine-source literature synthesis, the 10-category `DefectDiscoverability`
taxonomy, the `TestAsset` cohort lifecycle, detection decomposition
$P(D) = P(T) \cdot P(O \mid T) \cdot P(R \mid O, T)$, manual and automated
cost ledgers ($C_M$, $C_A$), Marginal Discovery Value ($MDV$), the seven
Pattern-Oriented Modeling (POM) reference patterns, and the four-tier
epistemic separation between empirical findings, scenario calibration targets,
assumed behavioral mechanisms, and unvalidated research hypotheses.

`./repotown studies describe testing-agent-independence --fields treatmentAudit --json`
and MCP `study_describe` compare normalized settings, workload changes and
implicit legacy changes to model materials. `equivalent-settings` means no
setting changed, not proof of equal outcomes. `single-setting` is not a
guarantee of exposure. `total-policy-only` arms cannot isolate a mechanism.
Use the [paired validation diagnostics](testing-effectiveness.md#135-paired-reassessment-trace-v2)
for the latter question. These diagnostics do not relabel saved measurements,
override Study decisions or imply external validation.

| Study | ID | Research focus and primary contrast |
|---|---|---|
| **A** | `testing-strategy-comparison` | Compares the 8 composable testing strategies under equal budgets across logic-heavy, UI/workflow-heavy, and specification-ambiguous defect mixes on unique confirmed defects, escaped severity, and $MDV$. |
| **B** | `testing-automation-roi` | Evaluates cumulative manual ($C_M$) versus automated ($C_A$) cost and break-even horizon $T^*$ across regression execution cadence, interface volatility, and selector/contract coupling. |
| **C** | `testing-automation-saturation` | Measures $MDV$ decay and escaped-defect plateaus under structural branch-coverage expansion versus marginal reallocation to specification assertions or exploratory seeding. |
| **D** | `testing-flakiness-trust` | Quantifies how non-deterministic pass-to-fail rates, automatic retry rules, and quarantine policies affect triage cost, CI queue latency, NPC `signalTrust`, and escaped concurrency/regression defects. |
| **E** | `testing-agent-independence` | Sweeps multi-stage LLM candidate filtering and shared implementation–oracle assumption correlation ($\theta_{\text{shared}}$) across same-agent, clean-context, cross-family, and human-specified verification (explicitly marked as a hypothesis-generating sensitivity analysis). |
| **F** | `testing-organizational-maturity` | Crosses GitHub Actions runner capacity, required review gates, specification discipline, and protected maintenance share to test when unserviced drift triggers `maintenance-starvation-decay`. |
| **G** | `testing-adaptive-allocation` | Benchmarks an observable-symptom testing controller (using rerun pass flips, broken-selector rates, and reported escapes without privileged ground truth) against static budgets across repository regime shifts. |

## The Augmented Developer

The [Augmented Developer ODD+D](augmented-developer.md) and
[developer behavior evidence catalog](developer-behavior-evidence.json) define
the initial activity and longitudinal capability extension. Canonical NPC job
completion records activity composition and human cognitive participation;
that effort is partitioned from existing productive time. Verification
capability affects only human recognition in the existing conditional defect
detection model. The activity and learning parameters are assumed and
uncalibrated.

[H](augmented-developer.md#study-h-assistance-productivity) compares access
with manual work. [I](augmented-developer.md#study-i-skill-formation-and-unassisted-performance)
isolates unassisted performance in clean assessment towns with neutral-learning
controls. [J](augmented-developer.md#study-j-supervision-saturation) crosses
capacity and tooling. Keep all four J cells per seed and inspect the
exposure diagnostic before interpreting paired `factorialEffects`. All three
use the canonical AI Trust town with explicit CI and exploratory review.

For example, `./repotown studies run developer-skill-formation --param horizonDays=84`
extends training, not the duration of the held-out tasks. Use `studies results
RUN_ID --json` for comparisons and `study_results` with `includeTrials: true`
for individual observations in the trial state's `metrics` JSON. The same IDs
work with `study_describe`, `study_run` and Clover `/studies run`. See the
[v2 measurements and historical corrections](augmented-developer.md#matched-design-and-observation)
before comparing archived results. K–N are not registered.

