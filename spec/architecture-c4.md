# RepoTown C4 Architecture

RepoTown unifies **three missions** inside one deterministic, zero-runtime-dependency codebase:

1. **Faithful Simulation of GitHub:** Issues claim lots, pull requests rise into buildings, GitHub Actions runs in factories, cargo boats carry dependencies and releases, and airports serve deployments and on-call incidents. Outcomes emerge from repository rules, player choices, assigned NPC playbooks, and configured workflows—never scripted shortcuts.
2. **Educational Game & Copilot App Canvas:** Players learn software delivery through guided stories, tutorials, TownByte and PromptByte mini-games, RuleByte card games, the Pages workshop, multi-repository islands, shared multiplayer, presenter rooms, in-game Clover chat, and the live/synthetic GitHub Copilot App canvas plugin.
3. **Predictive Scientific Laboratory:** **RepoTown Studies** serves as the single research abstraction across the browser (`studies.html` and Cracktro slides), Clover chat (`/studies` and natural-language tools), the unified `./repotown` CLI (`repotown studies ...`), and the stdio Model Context Protocol server (`./repotown mcp`), backed by ODD protocols, paired bootstrap inference, persistent checkpointed runs, empirical calibration, and formal specifications.

This document models RepoTown across all four levels of the [C4 model](https://c4model.com/) (**Context**, **Container**, **Component**, and **Code/Dynamic/Deployment**) and is kept synchronized with the codebase by [`.github/workflows/c4-architecture.md`](../.github/workflows/c4-architecture.md).

---

## Level 1 — System Context

At the system context level, RepoTown serves four distinct actor groups across browser, terminal, IDE canvas, and CI environments while treating external GitHub, Copilot, and telemetry integrations as explicit, opt-in capabilities.

```mermaid
C4Context
  title Level 1 - RepoTown System Context

  Person(player, "Player & Learner", "Explores simulated towns, tutorials, TownByte, Pages workshop, card games, and portfolio challenges.")
  Person(maintainer, "Maintainer & Presenter", "Inspects or drives live repositories, hosts LAN/tunnel rooms, or collaborates in shared multiplayer.")
  Person(researcher, "Empirical Researcher", "Designs ODD studies, compares matched arms, calibrates against repository cohorts, and exports sanitized bundles.")
  Person(agent, "Autonomous Agent", "Operates RepoTown via repotown CLI, repotown mcp, WebMCP diagnostics, or gh-aw workflows.")

  System(repotown, "RepoTown", "Isometric WebGL GitHub simulator, educational delivery game, Copilot canvas plugin, and unified simulation studies laboratory.")

  System_Ext(github, "GitHub Platform", "Issues, Pull Requests, Actions, Releases, Dependabot, Pages, OAuth, and gh CLI.")
  System_Ext(copilot, "GitHub Copilot App & SDK", "Desktop host for the RepoTown canvas plugin and loopback Copilot Fusion inference for Clover and policy fitting.")
  System_Ext(otel, "OpenTelemetry Collector", "Optional OTLP/HTTP JSON or OTLP/gRPC receiver for simulated town traces, study spans, and hosted health metrics.")

  Rel(player, repotown, "Plays towns, tutorials, workshops, and Clover chat", "HTTPS / Loopback Browser")
  Rel(maintainer, repotown, "Syncs live repos, hosts rooms, and reviews PRs in town", "Loopback HTTP / WebSocket")
  Rel(researcher, repotown, "Registers, runs, compares, calibrates, and verifies studies", "Browser / repotown CLI")
  Rel(agent, repotown, "Invokes study_* MCP tools, CLI commands, and WebMCP queries", "stdio JSON-RPC / CLI / HTTP")

  Rel(repotown, github, "Polls/writes live repo state via gh, mines replay history, authenticates hosted OAuth, deploys Pages", "HTTPS / gh CLI")
  Rel(repotown, copilot, "Mounts the Copilot App canvas and HTTP MCP bridge", "Extension SDK / Loopback")
  Rel(repotown, copilot, "Runs loopback Clover chat and opt-in cognition", "Copilot SDK")
  Rel(repotown, otel, "Exports opt-in town spans, study run telemetry, and hosted server metrics", "OTLP HTTP/gRPC")

  UpdateLayoutConfig($c4ShapeInRow="4", $c4BoundaryInRow="1")
```

### Mission-to-Capability Mapping

| Mission | Primary Actors | Entry Surfaces | Core Guarantees |
| --- | --- | --- | --- |
| **1. Simulation of GitHub** | Players, Maintainers, Agents | `public/index.html`, `?demo`, `?history`, `--city-read`, `--city-write` | Enforces real GitHub branch, review, check, merge-queue, advisory, and deployment rules; verified by TLA+ and Lean 4 models in `spec/`. |
| **2. Educational Game & Copilot Canvas** | Learners, Presenters, Copilot App Users | Tutorials, `pages.html`, `portfolio.html`, `--room`, `--multiplayer`, `plugin.json` | Progressive mastery ("yesterday's gameplay becomes tomorrow's automation"), safe local sandboxes, and explicit confirmation before live writes. |
| **3. Predictive Scientific Laboratory** | Researchers, Study Operators, MCP Agents | `public/studies.html`, Cracktro `com-*` slides, Clover `/studies`, `./repotown studies`, `./repotown mcp` | Single study contract in browser and Node workers, paired seeds, bootstrap CIs, persistent `.repotown/runs/` provenance, and strict separation of execution status from scientific decisions. |

---

## Level 2 — Container Architecture

RepoTown ships as native ES modules (`type: "module"`) requiring Node.js `>=26.15.1` on the host and zero runtime npm dependencies for the core simulation, CLI, and MCP server. Build-time bundling (`scripts/build.mjs` via `esbuild`) produces browser-ready engine bundles under `public/engine/` while keeping `src/cli/`, `src/studies/`, and `src/mcp/` runnable directly in unbuilt checkouts.

```mermaid
C4Container
  title Level 2 - RepoTown Container Architecture

  Person(user, "Player, Researcher, or Maintainer", "Uses browser apps, Clover chat, Copilot canvas, or terminal CLI.")
  Person(mcp_client, "AI Agent / MCP Host", "Connects over stdio MCP, CLI, or WebMCP.")

  System_Boundary(rt, "RepoTown") {
    Container(web_shell, "Public Web Shell & Apps", "HTML / CSS / Native ESM (public/)", "Landing tour, main game shell, studies.html catalog/runner, portfolio.html map, pages.html workshop, and standalone scenario pages.")
    Container(city_engine, "City Simulation & WebGL Engine", "JavaScript ESM (src/engine/ -> public/engine/)", "Isometric WebGL renderer, GitHub domain rules, NPC playbooks, TownByte, CardGames, replication client/server, and browser Clover UI.")
    Container(cracktro_host, "Shared Study Trial Host", "Web Workers & worker_threads (public/cracktro/, scripts/study-worker.mjs)", "Shared CracktroSim runtime executing the same deterministic .js models and .json recipes in browser fallbacks, slides, CLI runs, and server-backed Clover.")
    Container(studies_core, "Canonical Studies Service", "Node.js ESM (src/studies/, public/study-metrics.js)", "Unified createStudiesService API, ODD & JSON Schema definitions, paired bootstrap & 5-way decision semantics, planner, and v1 archive reader.")
    ContainerDb(repotown_store, "Workspace Registry & Run Store", "Filesystem JSON / JSONL (.repotown/)", "Local study specs (.repotown/studies/), checkpointed run state, locks, events.jsonl, provenance (.repotown/runs/), and fitted playbooks.")
    Container(cli_mcp, "Unified repotown CLI & MCP Server", "Bash + Node.js ESM (repotown, src/cli/, src/mcp/)", "Portable Node-locator wrapper, declarative CLI (doctor, studies, mcp), and zero-dependency stdio MCP 2025-06-18 server.")
    Container(runtime_server, "Runtime Preview, Room & Clover Server", "Node.js HTTP / WS (src/runtime/, src/server/, src/room/, src/hosted.mjs)", "Loopback preview, /.repotown/studies bridge, Copilot SDK Clover backend, live gh sync, replay server, shared multiplayer, LAN room, and hosted OAuth.")
    Container(canvas_ext, "Copilot App Canvas Extension", "Copilot Extension SDK (com.github.copilot/extensions/repotown/)", "Side-panel RepoTown canvas, authenticated loopback HTTP MCP diagnostics bridge, app-backed Clover, and first-open NPC fitting.")
    Container(empirical_suite, "Empirical & Formal Verification Suite", "Node.js ESM + TLA+ / Lean 4 / StateByte / F* (scripts/empirical/, scripts/policy/, spec/)", "Cohort calibration, ABC-SMC history matching, forecast, policy optimization, sequential lab, digital twin, and formal proofs.")
    Container(gh_aw_factory, "Autonomous Factory & Maintainers", "GitHub Agentic Workflows (.github/workflows/*.md)", "Sandboxed read-only research, gated coding/review/handoff workers, Clover authoring lab, feature grower, and C4 architecture maintainer.")
  }

  System_Ext(github_api, "GitHub & gh CLI", "Live repositories, Actions, Pages, OAuth, and historical activity.")
  System_Ext(copilot_sdk, "GitHub Copilot SDK", "Loopback LLM sessions and extension host RPC.")

  Rel(user, web_shell, "Opens Pages or loopback apps", "HTTPS / HTTP")
  Rel(user, cli_mcp, "Runs ./repotown studies and doctor", "Terminal CLI")
  Rel(user, canvas_ext, "Opens RepoTown canvas in Copilot app", "Desktop UI")
  Rel(mcp_client, cli_mcp, "Calls study_* tools & reads resources", "stdio JSON-RPC")
  Rel(mcp_client, canvas_ext, "Inspects live town state", "Loopback HTTP MCP")

  Rel(web_shell, city_engine, "Mounts interactive worlds, dashboards, and Clover chat", "ESM import")
  Rel(web_shell, cracktro_host, "Runs isolated browser study trials and slide demos", "Web Worker")
  Rel(web_shell, runtime_server, "Calls /.repotown/studies, /.repotown/clover, and City RPC when served locally", "Loopback HTTP / WS")
  Rel(cracktro_host, city_engine, "Simulates synthetic towns and multi-repo portfolios inside workers", "ESM import")

  Rel(cli_mcp, studies_core, "Executes shared discovery, planning, run, compare, and verify operations", "In-process API")
  Rel(runtime_server, studies_core, "Serves persisted runs and Clover study_* tools via /.repotown/studies", "ESM / Worker")
  Rel(studies_core, cracktro_host, "Spawns isolated deterministic trials per arm and seed", "node:worker_threads")
  Rel(studies_core, repotown_store, "Persists atomic run manifests, trial checkpoints, and events.jsonl", "File I/O + Lock")
  Rel(studies_core, empirical_suite, "Lazy-loads forecast, optimize, calibrate, reconstruct, pilot, research, and twin", "Dynamic import")

  Rel(canvas_ext, runtime_server, "Starts loopback preview/live server and proxies Clover & diagnostics", "In-process / HTTP")
  Rel(runtime_server, github_api, "Polls/mutates via gh CLI, serves SQLite history replays, or validates OAuth", "gh / HTTPS")
  Rel(runtime_server, copilot_sdk, "Streams Clover responses and opt-in NPC cognition", "Loopback SDK")
  Rel(gh_aw_factory, cli_mcp, "Validates repository contracts, tests, and architecture drift", "GitHub Actions")

  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

---

## Level 3 — Component Views

### 3.1 Unified Studies, CLI, MCP & Empirical Laboratory

All research entry points converge on `src/studies/` and `public/studies.json`. A strict **unbuilt-checkout invariant** ensures `repotown`, `src/cli/*`, `src/mcp/server.mjs`, `src/studies/*`, and `public/study-metrics.js` never import generated `public/engine/*` bundles at module load time, so discovery, schema inspection, planning, historical archive queries, and toy-model runs succeed immediately in fresh checkouts.

```mermaid
C4Component
  title Level 3.1 - Unified Studies, CLI, MCP & Empirical Components

  Container_Boundary(entrypoints, "CLI, MCP & Browser Entry Surfaces") {
    Component(bash_wrapper, "repotown Wrapper", "Bash (./repotown)", "Resolves symlinks, locates a Node >=26.15.1 runtime across PATH/nvm/fnm/volta, sets REPOTOWN_ROOT, and execs repotown.mjs.")
    Component(cli_registry, "CLI Registry & Router", "Node ESM (src/cli/repotown.mjs, registry.mjs, studies-cli.mjs, mcp-cli.mjs)", "Declarative CommandSpec hierarchy, --help --json schema introspection, structured CliError exit codes, and output formatting.")
    Component(mcp_server, "Studies MCP Server", "Node ESM (src/mcp/server.mjs)", "Zero-dependency stdio MCP 2025-06-18 server exposing 18+ study_* tools and resources with path sanitization and 200 KB payload bounds.")
    Component(clover_client, "Clover Studies Router", "Browser/Isomorphic ESM (src/engine/clover-studies.js, study-semantics.js)", "Slash-command combobox (/studies), session context, dual browser-worker / loopback-HTTP client, and Primer Study Card UI.")
    Component(studies_http, "Loopback Studies HTTP", "Node ESM (src/server/studies-http.mjs)", "Serves /.repotown/studies endpoints and compact LLM-safe Study Card payloads to local browsers and server Clover.")
  }

  Container_Boundary(studies_pkg, "Canonical Studies Core (src/studies/)") {
    Component(studies_api, "Studies Service Facade", "src/studies/api.mjs", "Canonical createStudiesService exposing list, describe, schema, validate, plan, estimate, run, status, events, cancel, resume, results, compare, verify, export.")
    Component(definitions, "Definitions & Schema", "src/studies/definitions.mjs, public/studies.json", "Catalog loader, ODD protocol extractor, CracktroSim worker Config introspection, and Draft 2020-12 JSON Schema builder.")
    Component(semantics, "Statistical & Decision Semantics", "src/studies/semantics.mjs, public/study-metrics.js", "Declarative metric units/directions/censoring, paired seed-block bootstrap CIs, 5-way scientific decisions, and explanations.")
    Component(planner, "Execution Planner", "src/studies/planner.mjs", "Pre-execution trial matrix, wall-clock & worker estimation, external inference flags, and sequential campaign hints.")
    Component(runs_store, "Persistent Run Store & Daemon", "src/studies/store.mjs, daemon.mjs", "Atomic .repotown/runs/<runId>/ locking, idempotency keys, per-trial checkpointing, stale-PID recovery, cancel/resume/retry, and detached background execution.")
    Component(obs_prov, "Events, OTel & Provenance", "src/studies/events.mjs, otel.mjs, provenance.mjs", "Cursor-paginated events.jsonl stream, optional OTLP span export, SHA-256 provenance manifests, and 0600 / --sanitized bundle rules.")
    Component(legacy_arch, "Legacy Archive Adapter", "src/studies/legacy-archive.mjs", "Unpacks, normalizes, and replays Format v1 historical records in spec/experiments/*.json as first-class study results.")
    Component(advanced_ops, "Advanced Research Bridge", "src/studies/advanced.mjs", "Lazy-loaded programmatic and CLI bridge to forecast, optimize, calibrate, reconstruct, predictive, adequacy, intervene, pilot, research, and twin.")
  }

  Container_Boundary(exec_substrates, "Simulation & Empirical Substrates") {
    Component(sim_workers, "CracktroSim Trial Executor", "public/cracktro/sim.js, public/cracktro/studies/*.{js,json}, scripts/study-worker.mjs", "Canonical deterministic seeded trial contract using ctx.random(); browser Web Workers and Node worker_threads provide host-specific adapters.")
    Component(empirical_mods, "Empirical & Policy Engines", "scripts/empirical/*.mjs, scripts/forecast.mjs, scripts/optimize.mjs, public/forecast/, public/research/", "Wasserstein/ABC-SMC calibration, prefix continuation, prospective rollouts, cluster/switchback pilots, VoI research lab, and Enterprise Digital Twin.")
  }

  Rel(bash_wrapper, cli_registry, "Executes with validated Node binary")
  Rel(cli_registry, studies_api, "Invokes canonical methods")
  Rel(cli_registry, mcp_server, "Starts via repotown mcp")
  Rel(mcp_server, studies_api, "Delegates sanitized tool & resource calls")
  Rel(clover_client, studies_http, "Uses loopback persistence when served locally", "HTTP JSON")
  Rel(clover_client, sim_workers, "Falls back to in-browser Web Workers on static Pages", "Web Worker")
  Rel(studies_http, sim_workers, "Executes server-backed Clover trials", "worker_threads")

  Rel(studies_api, definitions, "Resolves specs & JSON Schemas")
  Rel(studies_api, planner, "Computes trial plans & budget estimates")
  Rel(studies_api, runs_store, "Manages foreground/background run lifecycle")
  Rel(studies_api, semantics, "Reduces trials, CIs & scientific decisions")
  Rel(studies_api, obs_prov, "Reads events & builds sanitized bundles")
  Rel(studies_api, legacy_arch, "Loads spec/experiments/*.json records")
  Rel(studies_api, advanced_ops, "Dispatches advanced empirical workflows")

  Rel(runs_store, sim_workers, "Runs isolated arm/seed pairs", "worker_threads")
  Rel(runs_store, obs_prov, "Appends lifecycle events, spans & provenance")
  Rel(advanced_ops, empirical_mods, "Lazy-imports on demand")

  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

The [modeling inventory](modeling-inventory.md) owns question-specific
fidelity and credibility descriptions; catalog profiles are discovery
metadata, not independently validated operating ranges. The shared metric
resolver supplies declared semantics and propagates recorded dependency
limitations. The planner can abstain when applicability or accuracy is
unestablished, while the Studies service rejects incompatible declared
comparison contracts. The [adoption cohort](../src/studies/adoption-cohort.mjs)
aggregates the fixed, audited seed blocks through the existing CLI and MCP
surfaces. It does not turn synthetic replication into workplace validation.
Server-backed Clover uses recorded run metadata; browser-local historical
provenance and undeclared dependencies have separate limitations. See the
[Studies protocol](empirical/studies.md) for the current boundaries.

### 3.2 City Simulation Engine & In-Game Clover (`src/engine/`)

`src/engine/` is pure, dependency-free browser/Node/worker ES module code. `scripts/build.mjs` bundles `src/engine/index.js` into `public/engine/city.js` and `public/engine/modules/*` for static hosting while tests and Node tools can also import source modules directly.

The engine separates four overlapping notions that must not collapse into one
"model": repository state models GitHub entities and projections; the world
orchestrator schedules and snapshots all systems; independent domain models
own opt-in learning, testing, production, community or enterprise state; and
the software architecture model owns component graphs and merge-time change
analysis. Observers may read projections, but domain-model decisions belong to
their explicit adapters and never bypass the world or GitHub event rules.
The [modeling inventory](modeling-inventory.md) records current mechanism
owners, known overlaps and the incremental consolidation sequence.

**Continuation (2F).** `checkpoint.js` provides a versioned JSON envelope,
not a state store. The simulation host closes a boundary after a complete
step. The picker, leased portfolio towns and `net/server.js` consume that
same world cut. The server adds authoritative row and command watermarks;
replicas receive projections only. Workshop, twin and campaign adapters
replay bounded inputs through their existing engines and verify the cut
before accepting an intervention. The Studies service retains its separate
durability unit (one verified trial), not a copy of a live enterprise.
See the [cut matrix](modeling-inventory.md#phase-2f-continuation-contract)
and [transport and branching ODD](empirical/deterministic-continuation.md).

**Quality evidence (2C.10).** `playbooks/testing.js` remains the native
entry point and orders PR synchronization, checks, investigation work and NPC
decisions. The same `ctx.testing` is indexed, compacted and restored by
`testing-state.js`; `testing-verification.js` consumes actual repair attempts
and exercised components, and `testing-incidents.js` records symptoms and
evidence-backed associations. None owns a second labor or money ledger.
`testing-observations.js` builds the operational projection used by Clover,
City CLI/WebMCP and town Studies. Only explicit scientific reads select truth.

The native and weekly adapters share `defect-identity.js`, `testing-evidence.js`
(observation receipts), `testing-provenance.js` (source comparisons) and
`testing-model.js` (detection, beliefs and settlement). The validation suite
uses `testing-contrasts.js` to pair existing `testing-study.js` tracks. Study
description audits read effective settings, not simulated observations. These
dependencies point from adapters to pure modules; the kernels neither call
the town orchestrator nor require Node or a diagnostic simulation.

**Resolution comparisons (2D).** The `cross-model-convergence` worker
passes one immutable review cohort to `convergence-review.js`. It uses the
town clock and ledger, the twin's fluid service and the campaign review pool
on the ownership host. `enterprise-measurement.js` reconstructs observable
intervals. A separate `convergence-verification.js` arm runs Study H; neither
panel supplies outcomes to the other. `src/studies/convergence-report.mjs`
audits worker evidence before paired reduction in `convergence.mjs`; no new
run store or scheduler. See the [mechanism matrix](modeling-convergence.json).

**Work transitions (2D.1b).** `world.js` admits transition treatments and
reviewer controls only with an explicit `scientific: true` creation option
on a local synthetic board, including on restore. Gameplay owns its physical
travel and arrival rules. `playbooks/work-transition.js` owns identity,
route requirements, forecasts and named coordination charges. The board
selects eligible work; `attention.js` applies the decision on existing
calendar and resource boundaries. `simulation.js` saves remaining counters,
previous work and detours. `world.js` owns routes, seats and animation;
only a required trip returns a scientific duration or failure. No view
callback controls a task. `human-accounting.js` records allocations, not
quotes; reviewer occupation and request waiting are projections, not
additional charges. The same convergence worker emits versioned native
receipts for `spatial.mjs` and `spatial-adoption.mjs`. The [boundary
audit](empirical/spatial-coupling.md) distinguishes board work from gameplay
scripts, production, workflows and aggregate queues.

```mermaid
C4Component
  title Level 3.2 - City Simulation Engine & In-Game Clover (src/engine/)

  Container_Boundary(engine_boundary, "City Engine (src/engine/)") {
    Component(mount_api, "Engine Facade & Lifecycle", "index.js, mount.js, world.js, catalog.js, loader.js", "RepoTown.mount, createWorld, emptyCity, deterministic tick loop, save/restore, and scenario/level mounting.")
    Component(world_sim, "World & Simulation Orchestrator", "world.js, playbooks/simulation.js, ecosystem/simulation.js", "Owns fixed-timestep ordering, deterministic event scheduling, save/restore snapshots, subsystem lifecycle, and cross-system observations.")
    Component(cut_contract, "Continuation contract", "checkpoint.js", "Portable domain cuts, configuration identity, corruption checks, journal replay verification and branch lineage.")
    Component(gh_domain, "Repository State & GitHub Model", "model.js, github.js, issues.js, checks.js, workflow.js, deployments.js, advisories.js, quality.js, debt.js, defect-identity.js", "Owns repository entities, canonical software defect identities, and GitHub-faithful PR stacks, check/merge state, Actions, releases, advisories, technical debt, and deployments.")
    Component(domain_models, "Long-Running Domain Models", "developer-model.js, testing-model.js, testing-validation.js, production.js, enterprise*.js, software/*, spec/community-model.md", "Contains independent learning, testing/evidence/economic ledger, validation-discrepancy, production, enterprise, portfolio, community, and software-architecture kernels with explicit adapters into world state.")
    Component(architecture_model, "Software Architecture Model", "playbooks/architecture.js, software/graph.js, software/impact.js, software/metrics.js", "Owns software components, structural/behavioral graphs, impact forecasts, debt, change operations and merge-time architecture checks.")
    Component(playbooks_npc, "NPC Playbooks, StateByte & Cognition", "playbooks/*, playbooks/*.sb.json, cao.js, director.js", "Declarative NPC rules, executable StateByte machines, canonical human-interval accounting, resource-claim invariants, revision/obligation review ledger, defect/investigation/repair lifecycle conservation, bounded cognition budgets, adaptive campaign director, and CAO allocation.")
    Component(developer_model, "Longitudinal Developer Model", "developer-model.js, playbooks/organization.js, supervision.js, attention.js, human-accounting.js, study-observations.js, ai-trust.js, testing.js", "Opt-in role-attributed learning, confidence, observable-only belief updating and per-owner supervision. Steering competes for the conserved human clock; Studies H–J and K1–K2 observe reconciled town outcomes and score separate assessment replicas.")
    Component(scale_models, "Islands, Portfolio & Enterprise Models", "islands.js, portfolio*.js, ecosystem/*, enterprise*.js, software/*", "Multi-repository cargo islands, shared staffing/runner coordinators, supply-chain security incidents, functional enterprises, and software dependency graphs.")
    Component(accounting, "Economic and asset observations", "economic-accounting.js, automation-lifecycle.js", "Projects domain receipts, resolves outstanding claims, values service and describes deployed revisions. No scheduler or second wallet.")
    Component(workshop, "Automation Workshop", "gameplay-definition.js, gameplay.js, automation-economics.js, gameplay-delivery.js", "Game policy selects objectives and interventions. Portfolio execution supplies service, reduced quality evidence and market outcomes.")
    Component(webgl_render, "Isometric WebGL Renderer & Shaders", "render/*, cinematography.js, mosaic.js, weather.js, sound.js", "Procedural isometric meshes, Primer-aligned palettes, X-ray factory shaders, episode road overlays, split-screen camera mosaics, and WebAudio.")
    Component(ui_contribs, "Primer UI, Dashboards & Contributes", "ui/*, levels.contributes.json, mastery.contributes.json, editor.js", "Accessible dialogs, TownSignal dashboards, Planetarium extension validator, tutorial/campaign levels, and keyboard/gamepad navigation.")
    Component(sub_engines, "TownByte, CardGames & SOC 2", "townbyte/*, cards/*, soc2.js, otel*.js", "Playable PR mini-game VM & PromptByte table, RuleByte turn-based card games, local SOC 2 control checker, and simulated OTel collector.")
    Component(net_sync, "City Replication & WebMCP Diagnostics", "net/*, debug.js, trace.js, query.js", "Predicted-write client, authoritative City & CardGames RPC (spec/city.proto), room participant client, and read-only WebMCP repotown_city_* tools.")
    Component(clover_ui, "In-Game Clover & Study Cards", "clover.js, clover-studies.js, study-semantics.js, copilot-canvas.js", "In-town assistant console, local slash commands (/studies, /testing, /soc2, /director), Primer Study Cards, and Copilot canvas handshake.")
  }

  Rel(mount_api, gh_domain, "Advances repository simulation state")
  Rel(mount_api, world_sim, "Creates and steps the fixed-timestep simulation")
  Rel(world_sim, cut_contract, "Seals or validates a private frame boundary")
  Rel(domain_models, cut_contract, "Verifies bounded replay and branch provenance")
  Rel(world_sim, gh_domain, "Updates repository projections and consumes GitHub domain state")
  Rel(world_sim, domain_models, "Initializes and snapshots independent domain-model state")
  Rel(domain_models, architecture_model, "Shares software facts with architecture forecasting where an extension opt-in enables it")
  Rel(world_sim, architecture_model, "Pays merge-time adaptations and records architecture evidence")
  Rel(playbooks_npc, gh_domain, "Observes queues and submits developer/agent actions")
  Rel(playbooks_npc, developer_model, "Integrates live session demand, completed activity and observable feedback")
  Rel(developer_model, gh_domain, "Changes effort and reliance without reading latent check causes")
  Rel(scale_models, gh_domain, "Coordinates cross-repo dependencies, runners, and incidents")
  Rel(gh_domain, accounting, "Identifies Actions service and wallet charges by attempt")
  Rel(playbooks_npc, accounting, "Projects occupied intervals, payroll and CAO grants")
  Rel(domain_models, accounting, "Attributes testing estimates without billing labor twice")
  Rel(scale_models, accounting, "Projects paid service, commitments, allocations and observed asset state")
  Rel(workshop, scale_models, "Submits work and consumes scheduled outcomes")
  Rel(workshop, accounting, "Values paid slots and reports noncash return separately")
  Rel(clover_ui, workshop, "Reads the same replay as browser, CLI and MCP")
  Rel(mount_api, webgl_render, "Projects world state into 60fps WebGL frames")
  Rel(mount_api, ui_contribs, "Binds HUD, dialogs, layers, and declarative extensions")
  Rel(ui_contribs, sub_engines, "Hosts TownByte PR previews, Planetarium card tables, and SOC 2 panels")
  Rel(clover_ui, ui_contribs, "Opens TownSignal study dashboards, plans, and extension drafts")
  Rel(clover_ui, mount_api, "Queries read-only town state and dispatches player-approved commands")
  Rel(net_sync, mount_api, "Reconciles predicted transactions with authoritative snapshots and deltas")

  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

### 3.3 Runtime Server, Clover SDK, Multiplayer, Room & Copilot Canvas

`src/runtime/serve.mjs` enforces an explicit static file allowlist (`src/engine-files.mjs`, shared with GitHub Pages and release archives) and mounts capability-scoped subsystems depending on CLI flags or Copilot Canvas activation.

```mermaid
C4Component
  title Level 3.3 - Runtime Server, Clover SDK, Room & Copilot Canvas

  Container_Boundary(canvas_pkg, "GitHub Copilot App Plugin (com.github.copilot/extensions/repotown/)") {
    Component(ext_entry, "Canvas Lifecycle & Session", "extension.mjs, extension.json", "Registers RepoTown side-panel canvas and authenticated HTTP MCP server with the Copilot desktop session.")
    Component(canvas_bridge, "Loopback Launch & WebMCP Bridge", "bridge.mjs, clover.mjs, fit.mjs", "Exchanges one-time canvas-launch keys, bridges repotown_* MCP diagnostics to active views, routes Clover to host session, and runs background 14-day playbook fitting.")
  }

  Container_Boundary(server_pkg, "Node Runtime & Server Modules (src/runtime/, src/server/, src/room/, src/hosted.mjs)") {
    Component(serve_http, "Preview & Static Allowlist Server", "src/runtime/serve.mjs, src/engine-files.mjs, src/server/local-access.mjs", "Serves PUBLIC_FILES with strict CSP, loopback origin checks, and capability-gated /.repotown/* endpoints.")
    Component(diag_cli, "Headless Chrome Diagnostics & Recorder", "src/runtime/diagnose.mjs, browser.mjs, record.mjs", "Drives isolated Chrome DevTools sessions to query city state, capture framed screenshots, and record captioned WebM movies.")
    Component(clover_srv, "Server Clover & Prompt Composer", "src/server/clover.mjs, clover-prompts.mjs, clover-plan.mjs, clover-proposal.mjs, clover.contributes.json", "Composes mode-aware system prompts and binds read-only town, extension, and study_* tools to loopback @github/copilot-sdk sessions.")
    Component(studies_srv, "Studies HTTP Endpoint", "src/server/studies-http.mjs", "Exposes /.repotown/studies catalog, trial runner, cancellation/resume, and compact Study Card builders on loopback.")
    Component(live_gh, "Live GitHub Sync, Tasks & Replay", "src/server/real.mjs, tasks.mjs, history.mjs, import-work.mjs, copilot-decisions.mjs", "Polls/writes live repos via gh (--city-read/--city-write), starts presenter cloud tasks (--city-tasks), and serves SQLite historical replays.")
    Component(mp_room, "Shared Multiplayer & Room Relay", "src/server/multiplayer.mjs, src/room/server.mjs, socket.mjs, qr.mjs, phone/page.mjs", "Hosts authoritative Node cities (--multiplayer) or presenter-gated LAN/tunnel phone rooms (--room) without exposing GitHub credentials.")
    Component(hosted_otel, "Hosted OAuth & OTLP Exporters", "src/hosted.mjs, src/server/hosted-otel.mjs, forward-otel.mjs, otlp.mjs", "GitHub App web/device OAuth with explicit user-ID allowlist (--hosted) plus hosted OTLP/gRPC metrics and local OTLP/HTTP span forwarding.")
  }

  Rel(ext_entry, serve_http, "Starts loopback preview or live-write checkout server")
  Rel(ext_entry, canvas_bridge, "Delegates launch URLs, HTTP MCP tools, Clover, and NPC fit")
  Rel(serve_http, clover_srv, "Routes /.repotown/clover on loopback")
  Rel(serve_http, studies_srv, "Routes /.repotown/studies on loopback")
  Rel(diag_cli, serve_http, "Queries and drives an isolated loopback preview session")
  Rel(clover_srv, studies_srv, "Executes study_* tools and attaches studyCard UI payloads")
  Rel(serve_http, live_gh, "Mounts /.repotown/city and /.repotown/replay when enabled")
  Rel(serve_http, mp_room, "Starts separate multiplayer (4331) or room (4330) listeners")
  Rel(serve_http, hosted_otel, "Enforces hosted sessions and exports OTLP telemetry")
  Rel(diag_cli, serve_http, "Inspects synthetic loopback pages in headless Chrome")

  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

---

## Level 4 — Code Contracts, Dynamic Flows & Deployment

### 4.1 Code-Level Domain Contracts & State Invariants

At the code level, RepoTown enforces explicit structural contracts across its simulation workers, canonical Studies service, declarative CLI/MCP layers, and replication protocol. Notably, `RunRecord.status` (**execution lifecycle**) and `ScientificOutcome.decision` (**statistical inference**) are modeled as orthogonal types so a clean 2-seed smoke run completes with `status: "completed"` and `decision: "insufficient-evidence"`, never masquerading as a confirmed empirical finding.

The playbook review-requirement helper resolves the current human quorum and
reviewer exclusions; the board still enforces the remaining offer blockers,
while `src/engine/playbooks/resource-claims.js` shares pure human availability
predicates and seat-keyed payroll reservation invariants across execution and
inspection. `src/engine/playbooks/human-accounting.js`
partitions scheduled human intervals into `occupied`, `blocked`, and `idle`
without mutating scheduler decisions, and `src/engine/playbooks/review-ledger.js`
reconciles revision and approval-seat obligations ($Q_{\text{end}} = Q_{\text{start}} + A - C - W - S$)
with bounded retention. Actions provisioning and execution share service-model
precedence, not their sampling policy. Study comparisons expose persisted
study-level limitations without asserting that they apply to every measurement.

```mermaid
classDiagram
  class CommandSpec {
    +string name
    +string summary
    +string category
    +PositionalSpec[] positionals
    +Record~string,OptionSpec~ options
    +CommandSpec[] subcommands
    +run(ctx) Promise~unknown~
  }

  class StudiesService {
    +list(opts) Promise~StudyListPage~
    +describe(id) Promise~StudyDefinition~
    +schema(id) Promise~JsonSchema2020~
    +validate(spec) Promise~ValidationResult~
    +plan(spec, opts) Promise~StudyExecutionPlan~
    +estimate(spec, opts) Promise~BudgetEstimate~
    +run(spec, opts) Promise~RunRecord~
    +runs(opts) Promise~RunListPage~
    +status(runId) Promise~RunStatus~
    +events(runId, opts) Promise~EventPage~
    +cancel(runId) Promise~RunStatus~
    +resume(runId, opts) Promise~RunRecord~
    +results(runId, opts) Promise~StudyResults~
    +compare(runA, runB, opts) Promise~ComparisonReport~
    +verify(runId) Promise~VerificationReceipt~
    +exportBundle(runId, opts) Promise~SanitizedBundle~
  }

  class StudyDefinition {
    +string id
    +string title
    +string question
    +string odd
    +string[] metrics
    +Record~string,ArmConfig~ arms
    +number[] seeds
    +number steps
    +MetricSemantics[] metricDefinitions
  }

  class MetricSemantics {
    +string id
    +string unit
    +string population
    +string observationInterval
    +string aggregation
    +string direction
    +string censoring
    +string missingness
    +number version
    +string sourceMechanism
    +boolean latent
  }

  class RunRecord {
    +string runId
    +string studyId
    +RunLifecycleState status
    +number completedTrials
    +number totalTrials
    +ProvenanceManifest provenance
  }

  class ScientificOutcome {
    +ScientificDecision decision
    +string referenceArm
    +number confidenceLevel
    +PairedContrast[] contrasts
    +string[] caveats
  }

  class CracktroSimWorker {
    <<interface>>
    +init(config, ctx) State
    +step(state, ctx) State
    +publicState(state) Record~string,number~
  }

  class CityRpcService {
    <<spec/city.proto>>
    +Watch(WatchRequest) stream~CityFrame~
    +Transact(CityCommand) Receipt
    +CardGames.Start(StartReq) CardAccess
    +CardGames.Watch(WatchReq) stream~CardFrame~
    +CardGames.Command(MoveReq) CardReceipt
  }

  CommandSpec --> StudiesService : dispatches CLI & MCP
  StudiesService --> StudyDefinition : resolves & validates
  StudyDefinition *-- MetricSemantics : declares per metric
  StudiesService --> RunRecord : checkpoints in .repotown/runs/
  StudiesService --> ScientificOutcome : evaluates separately from status
  StudiesService --> CracktroSimWorker : executes per (arm, seed)
```

- **`RunLifecycleState` (`src/studies/store.mjs`):** `"planned" | "queued" | "running" | "checkpointed" | "paused" | "completed" | "cancelled" | "interrupted" | "failed"`
- **`ScientificDecision` (`src/studies/semantics.mjs`, `src/engine/study-semantics.js`):** `"supported" | "rejected" | "inconclusive" | "insufficient-evidence" | "abstain"`

An economic transaction belongs to one simulation. Reservation, commitment
and one terminal outcome (settlement or release) share its ID. The owner
persists the claim, not the reporting surface. For example, restore Actions
first, then reconnect CAO by run, dispatch, campaign and repository. Never
add a cumulative cutoff to the event stream it summarizes. See the
[ownership and measurement boundaries](modeling-inventory.md#phase-2e-economic-and-gameplay-reconciliation).

### 4.2 Dynamic View — Cross-Surface Study Execution & Verification

Whether initiated from `./repotown studies run`, `./repotown mcp` (`study_run`), or server-backed Clover (`/studies run`), trials execute deterministically in isolated workers and persist to `.repotown/runs/<runId>/` so any surface can inspect, resume, compare, or verify the run. Static Pages and offline browser study surfaces use the same `CracktroSim` trial contract and Web Workers, but keep browser-local state as a limited fallback rather than a second persistent run format.

```mermaid
C4Dynamic
  title Level 4.2 - Unified Study Execution, Checkpointing & Verification

  Person(operator, "Researcher or Agent", "Invokes CLI, MCP tool, or Clover /studies.")
  Component(surface, "Entry Surface", "studies-cli.mjs / mcp/server.mjs / clover-studies.js", "Parses flags, MCP JSON-RPC arguments, or chat command.")
  Component(api, "Studies Service", "src/studies/api.mjs", "Coordinates validation, planning, execution, and reduction.")
  Component(store, "Persistent Run Store", "src/studies/store.mjs", "Locks .repotown/runs/<runId>/, writes checkpoints, events.jsonl, and provenance.")
  Component(worker, "CracktroSim Worker", "scripts/study-worker.mjs + public/cracktro/studies/<id>.js", "Steps isolated seeded simulation in node:worker_threads.")
  Component(sem, "Scientific Semantics", "src/studies/semantics.mjs", "Computes paired bootstrap CIs and 5-way scientific decision.")

  Rel(operator, surface, "Requests study run with seeds, jobs, and budget")
  Rel(surface, api, "Calls studies.run(spec, options)")
  Rel(api, store, "Acquires lock, emits study.planned & study.started")
  Rel(store, worker, "Spawns isolated worker per (arm, seed) trial")
  Rel(worker, store, "Returns deterministic terminal state; checkpoints trial.completed")
  Rel(api, sem, "Reduces matched seed blocks into CIs & ScientificOutcome")
  Rel(sem, store, "Persists summary.json & SHA-256 provenance manifest")
  Rel(surface, operator, "Returns bounded summary, runId, caveats, and replay/verify handles")

  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
```

### 4.3 Deployment & Execution Topologies

RepoTown supports five deployment topologies from the same source tree without external databases or cloud lock-in:

```mermaid
C4Deployment
  title Level 4.3 - RepoTown Deployment & Execution Topologies

  Deployment_Node(pages_cdn, "1. GitHub Pages Static Site", "HTTPS CDN (githubnext.github.io/repotown)") {
    Container(pages_app, "Static Game, Workshop & Studies", "public/* + public/engine/* + public/cracktro/*", "Runs 100% client-side in WebGL2 + Web Workers + localStorage; zero backend required.")
  }

  Deployment_Node(dev_host, "2. Local Workstation / Codespace", "Node.js >=26.15.1 + Optional gh CLI") {
    Container(local_cli, "repotown CLI & stdio MCP", "./repotown, src/cli/, src/mcp/, src/studies/", "Runs offline studies, background daemons, empirical benchmarks, and agent MCP sessions against .repotown/.")
    Container(local_srv, "Loopback Preview & Live Server", "src/runtime/serve.mjs (127.0.0.1:4329)", "Serves local builds, /.repotown/studies, Copilot SDK Clover, SQLite replays, and opt-in --city-read/--city-write.")
  }

  Deployment_Node(copilot_app, "3. GitHub Copilot Desktop App", "Trusted Checkout or Packaged Plugin") {
    Container(copilot_ext, "RepoTown Canvas Extension", "plugin.json + com.github.copilot/extensions/repotown/", "Launches side-panel town view, mounts Bearer-authenticated HTTP MCP tools, and fits .repotown/playbooks/ on first open.")
  }

  Deployment_Node(shared_net, "4. Room, Multiplayer & Hosted Server", "LAN / TLS Tunnel / Public HTTPS") {
    Container(room_mp, "Multiplayer (4331), Room (4330) & Hosted OAuth", "src/server/multiplayer.mjs, src/room/, src/hosted.mjs", "Isolates anonymous phone participants or allowlisted GitHub OAuth users from host credentials; optional OTLP export.")
  }

  Deployment_Node(gha_runners, "5. GitHub Actions & Agentic Workflows", "ubuntu-latest + AWF Containers") {
    Container(ci_verify, "City CI, Pages, Release & TLC", ".github/workflows/ci.yml, pages.yml, release.yml", "Runs lint, typecheck, sharded Node/Chrome suites, skill-install check, StateByte/TLC formal verification, and attested releases.")
    Container(awf_agents, "gh-aw Factory & Maintainers", ".github/workflows/*.lock.yml", "Runs read-only sandboxed Copilot/Pi agents with safe-outputs PR/issue gates, including c4-architecture drift maintenance.")
  }

  Rel(copilot_ext, local_srv, "Starts per-session loopback preview/live instance", "127.0.0.1 HTTP")
  Rel(ci_verify, pages_cdn, "Publishes verified static artifact on main push", "actions/deploy-pages")
  Rel(awf_agents, ci_verify, "Proposes scoped draft PRs validated by City CI", "safe-outputs")

  UpdateLayoutConfig($c4ShapeInRow="2", $c4BoundaryInRow="1")
```

---

## Architectural Invariants & Ownership Boundaries

Every structural change—and every automated update to this C4 specification—must preserve these repository invariants:

| Boundary | Invariant | Authoritative Paths |
| --- | --- | --- |
| **Zero-Dependency Core** | `src/engine/`, `src/cli/`, `src/studies/`, and `src/mcp/` use only browser APIs and Node.js `>=26.15.1` built-ins. npm `devDependencies` (`esbuild`, `eslint`, `typescript`, `@github/copilot-sdk`, `isomorphic-git`) remain opt-in or build-only. | `package.json`, `src/engine/`, `src/cli/`, `src/studies/`, `src/mcp/` |
| **Unbuilt-Checkout Startup** | `repotown`, `src/cli/*`, `src/mcp/server.mjs`, `src/studies/*`, and `public/study-metrics.js` must **never** statically import generated `public/engine/*` files at module load time; engine-backed workers load lazily at trial execution. | `repotown`, `src/cli/`, `src/mcp/server.mjs`, `src/studies/`, `public/study-metrics.js` |
| **Single Research Abstraction** | All simulation experiments, historical v1 archive replays (`spec/experiments/*.json`), CLI sweeps, MCP tools, and Clover `/studies` cards flow through RepoTown Studies (`public/studies.json` + `src/studies/`). Do not reintroduce standalone experiment runners. | `public/studies.json`, `public/studies.js`, `src/studies/`, `src/engine/clover-studies.js` |
| **Execution vs. Scientific Decision** | Run lifecycle state (`completed`, `cancelled`, `failed`, …) is strictly distinct from scientific inference (`supported`, `rejected`, `inconclusive`, `insufficient-evidence`, `abstain`). Underpowered or overlapping runs never claim empirical support. | `src/studies/store.mjs`, `src/studies/semantics.mjs`, `src/engine/study-semantics.js` |
| **GitHub-Faithful Emergence** | Simulation mechanics enforce authentic GitHub repository rules without silently fixing red checks, bypassing required reviews, or hardcoding outcomes. | `src/engine/github.js`, `src/engine/checks.js`, `src/engine/playbooks/`, `spec/*.tla`, `spec/*.lean` |
| **Loopback & Capability Isolation** | Live GitHub writes (`--city-write`), Copilot SDK Clover (`/.repotown/clover`), Studies HTTP (`/.repotown/studies`), and presenter room controls stay bound to authenticated loopback capabilities; phone rooms and hosted OAuth never inherit host `gh` tokens. | `src/runtime/serve.mjs`, `src/server/local-access.mjs`, `src/room/`, `src/hosted.mjs`, `spec/CityRoom.tla`, `spec/CityClover.tla` |
| **Model & Simulation Boundaries** | Repository entities, fixed-timestep world orchestration, independent domain models, and software architecture graphs remain separate ownerships. Browser/local state may mirror run presentation, but only `src/studies/` owns persistent study lifecycle and provenance. | `src/engine/model.js`, `src/engine/world.js`, `src/engine/playbooks/simulation.js`, `src/engine/playbooks/architecture.js`, `src/studies/` |
| **Data & Bundle Hygiene** | Generated `public/engine/city.js` and `public/engine/modules/` stay untracked; private enterprise inputs stay outside the checkout with `0600` permissions; shared study exports use `--sanitized`. | `.gitignore`, `src/studies/provenance.mjs`, `src/engine-files.mjs` |
| **Safe Agentic Maintenance** | `.github/workflows/*.md` run read-only in AWF sandboxes with `strict: true`, minimal `network.allowed`, and tightly scoped `safe-outputs` (`allowed-files`), compiled to `.lock.yml` via `gh aw compile --no-check-update`. | `.github/workflows/*.md`, `.github/workflows/*.lock.yml` |
