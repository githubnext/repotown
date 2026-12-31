# RepoTown release notes

## Recording a breaking change

Add changes to the engine API, CLI, wire protocol or save format under
**Unreleased**. Include the affected behavior and instructions for upgrading.
The Release workflow files these entries under the new version.

## Unreleased

## v0.6.1

**Human accounting, resource claims and review lifecycle consolidation.**
Playbook snapshots and saves now include `humanAccounting` (partitioning
scheduled engineering capacity into `occupied`, `blocked`, and `idle` across
14 primary activities with fractional production allocation and zero residual)
and an extended `reviewLedger` with $O(1)$ indexing, bounded archival
compaction, 13 explicit lifecycle timestamps, 14-category blocker residence
durations, per-seat approval obligations, and $Q_{\text{end}} = Q_{\text{start}} + A - C - W - S$
reconciliation. Historical `#604` review ledgers load without inferring
unobserved timestamps. `verification-k1` and `verification-k2` advance to
`measurementVersion: 3` with reconciled human and review-obligation metrics;
archived `measurementVersion: 2` Study H bundles remain unchanged.

**Testing ledger restore and review readiness.** Testing ledger snapshots now
include charged entry IDs, preventing those entries from being charged again
after restore. Older snapshots still load, but cannot identify charges made
before the snapshot; do not replay those charges. Re-review readiness now
uses the configured human review goal, which can change playbook choices when
that goal differs from the repository minimum. Keep earlier study results
associated with their original revision.

**Going Viral game and measurement v3.** Compare 1, 2 or 4 developers on
matched, variable feature demand at week 16 and week 52. A failed integration
test on `main` pauses the team's product work until a new repair PR passes.
Branch delays are separate from production outages. Custom `campaign.games`
contributions use `automation-economics@2` and require `scenario.developers`,
`scenario.features` and `scenario.quality` including `mainDetection`.
Enable `prTests` to offer automated PR testing. Start new `gameVersion: 3`
attempts; do not pool earlier traces or measurements with the annual model.
See the [protocol and paired evidence](spec/empirical/going-viral.md).

**Unified RepoTown CLI, canonical Studies API, MCP server and Clover Studies.**
Use `./repotown` (or `repotown` when linked via `package.json` `bin`) instead
of standalone script entry points. `scripts/experiments.mjs`,
`public/cracktro/studies/experiment.js` and `public/engine/experiment-inputs.json`
have been retired; all 26 former `archive` catalog selections now run as
first-class studies (`<id>.js` and `<id>.json`), while historical Format v1
records under `spec/experiments/*.json` remain readable and reproducible via
`./repotown studies results <id>` and `./repotown studies verify <id>`
(`src/studies/legacy-archive.mjs`). Existing `npm run study` invocations remain
available as compatibility aliases. Persistent runs, checkpoints, structured
JSONL events and provenance manifests are stored in `.repotown/runs/` and
shared across `./repotown studies`, `./repotown mcp`, and server-backed Clover
(`/studies` and natural-language study tools). Completed runs report both
execution status and a separate scientific outcome decision (`supported`,
`rejected`, `inconclusive`, `insufficient-evidence`, `abstain`).

## v0.6.0

**SOC 2 evidence.** Re-export original inputs with
`npm run --silent soc2 -- --export trace.json` for `repotown.soc2/v2`.
The [checker](spec/Soc2.md)
now reports capture coverage and supports optional named Actions checks,
expected changes and dated GitHub Enterprise Cloud report reviews. Provider
reviews are separate from evidence of the town's own controls.

**Shared Actions execution.** Runner slots now admit individual jobs, not
whole suites. Independent jobs, dispatches, scheduled work, agent factories,
Pages and speculative builds can delay one another. Use `needs` for serial
work, not job order. New pull heads wait for their own checks; the building
shows only the latest attempt. Use `world.actions.inspect()` to see them all.
Existing `runnerSlots` scenarios still load. Old board saves resume occupied
slots for their remaining time; old portfolios replay their command journals.
For comparable studies, rerun both arms and record the
[runtime profile and fidelity](spec/empirical/actions.md).

**Ecosystem security decisions.** [The Trusted Maintainer](spec/empirical/trusted-maintainer.md)
activates `policy.securityReview` and `policy.attest`. Replace `attested`
booleans with an `attestation` containing `valid`, `subject` (`name@version`),
`repository` and `issuer` (`release workflow`), or `null` for an explicitly
unattested publication. Rebuild study checkpoints: repair, republish and
fork no longer copy old evidence. A mandatory check still needs capacity.

**Simulated OpenTelemetry.** Build the Observability Center at a production
airport or set `game.production.observability` to `true` or a policy object.
Open Observability to investigate retained signals, configure costs and
practice seven on-call shifts. `world.production` now reports observations,
not population truth. Handle `unknown` health and null readings; move
privileged research counters to `world.productionTruth().metrics`. Use
`world.observe(command)` for collection and investigation requests. Local
OTLP downloads contain only simulated data.

**Portfolio governance.** Actors marked `kind: "agent"` can still use
repository grants, but no longer manage organizations or count toward
required reviews. Assign a human owner and independent reviewers. In the
[enterprise simulation](spec/empirical/enterprise.md), the resident who
sponsors a delegated change cannot approve it either.

**Deliberation.** Local synthetic boards can opt into
[`game.simulation.deliberation`](skills/repotown/references/deliberation.md).
Use `world.playbooks.discussion(actorId)` for a participant's view and
`discuss` for editor actions. Enabled boards save a private discussion
alongside their playbook state. Existing scenarios need no changes. A
collective decision does not approve or merge a pull request.

## v0.5.0

**Git history.** `world.gitRepository()` and the asynchronous `gitLog`
query expose [Git snapshots](skills/repotown/references/city.md#git-snapshots)
of published simulation changes and TownByte revisions. Active playbook
saves require version 8. Start a new simulation for older active boards.
Unassigned playbooks and TownByte saves are unchanged.

**Gameplay measurement v2.** Rerun gameplay balance, organizational
leverage and player mastery studies before comparing results. Unversioned
rows use the old rules. The leverage grader now reports mean failed PRs
in `failures` and seed lists in `failureSeeds`. Join agentic workflow
events by `runId`; queued jobs retain the workflow they were triggered
with. Manually dispatched outputs can complete intake but never prove
autonomy. Campaign progress and mastery profiles need no conversion.

**Player mastery.** Campaign attempts now contribute to a browser-local
mastery profile, separate from level completion. Open **Player mastery** in
the campaign menu to inspect, export, import or reset. Version 1 profile
imports migrate `frame` to `tick`; old attempt-only estimates were not saved.
Attempt evidence uses `activity`, `target` and `tick` instead of `id`,
`issue`/`pull` and `frame`. Read `estimates[skill].dimensions` for personal
capabilities and `.system` for team or workflow outcomes.

## v0.4.0

**Spec-driven development and Git publication.** Synthetic towns can opt
into independently versioned specs, assertions and code with
`game.simulation.specifications`. New playbook actions, development-order
and repair-artifact controls, inspector evidence and `specifications`/`git`
diagnostics support explicit clarification, exploration and artifact repair.
Human/agent coding and repair now include one **Commit & push** phase;
local artifact edits do not publish themselves. Branch `push`, PR
`opened`/`synchronize`, draft `ready_for_review`, merge-group and post-merge
test evidence keep their own run and head provenance.

Unfiltered Actions `push`/`pull_request` triggers now match all branches.
Use `workflow.branches` to retain a main-only subscription. Opening and
readiness runs share capacity but run independently, including when a
previous check failed; passing readiness does not erase that failure.
Separate push and PR runs consume separate time. See
[repository checks and spec-driven scenarios](skills/repotown/references/playbooks.md#repository-checks-and-merge-rules).

**Test stability and behavior coverage.** Modeled assertions accept
`stability: 0..100` (seeded initial default: 95–100%). Seeded random failures are recorded as
flakes, not product defects or valid test-first red evidence. Test suites
report their intrinsic stability and the percentage of distinct product
behaviors they exercise; stable mock-only assertions can remain green at
zero coverage. The inspector exposes both metrics and flaky results.
Test instability is also exposed as `stabilityDebt`, a percentage risk rather
than invented remediation minutes. An assigned NPC can `stabilizeTests` on a
PR: attempts cost work, capability controls success, and successful gains are
random and bounded at 100%. Changes remain local until commit & push; they
never fix product defects or inflate behavior coverage.
Per-assertion stability replaces the coarse run-level `flakePercent` for
modeled tests. Restart older spec-driven simulation saves, whose assertions
and evidence do not yet include stability and flake fields.

## v0.2.0

**Simulating GitHub work.** Active playbook saves now use **version 7**.
Start a fresh simulation for older active boards; unassigned designs are
unchanged. [Runner limits, required merge queues and review policy](skills/repotown/references/playbooks.md#runner-capacity-and-merge-queues)
are scenario settings. In queue towns, request entry with the current head
instead of calling `merge`, and configure checks on `merge_group`.
Watch clients can read the optional `pipeline` replacement (Delta field 21)
when `game.simulation.explain` enables [Delivery](skills/repotown/references/contributes.md#dashboards-and-metrics).

**Town recipes.** Regenerate scanned recipes with `npm run scan` for
[version 2](skills/repotown/references/city.md#scan-a-town-recipe). Scans now
separate human and automated activity and include aggregate size and timing
distributions. Recipes without `scan` still work. Imports are limited to 32 KiB.

**Developer flow.** Human coding, repair and substantive review now require
task-specific concentration. Replace `focusPercent`, `flowPercent` and
`recoveryMinutes` with the [new focus settings and policies](skills/repotown/references/playbooks.md#protect-developer-flow).

**Hosted OpenTelemetry.** Update alerts for interrupted requests to use
`error.type=connection_aborted` instead of the synthetic HTTP status `499`.
The server now reports a status only if it sent response headers.

**PromptByte numbers.** TownByte games and triggers now use JavaScript
double-precision numbers instead of signed 32-bit integers. Use decimals,
exponents, `/` and `%` in expressions. Arithmetic no longer raises `OVERFLOW`;
guard divisions by zero if a result must be finite. Drawing truncates pixel
coordinates and sizes toward zero, not the variables that hold them.

**TownByte playbooks.** Playbook decisions now run as one-shot TownByte
triggers. Edit the `townbyte` source under **Rules > TownByte trigger**.
Existing tiles compile directly; omitted source offers matching targets at
the configured priority. Triggers finish at EOF and reject `flip()` and
other console operations. Arcade games still use `flip()` to publish frames.

## v0.1.1

**PR rework.** Managed PRs now use seeded, size- and quality-dependent
findings and productive repair minutes. Review and repair require focus.
Playbook saves upgrade from versions 4 and 5 to 6 on load. Existing findings keep
their IDs and detection state; in-flight repairs of those findings acquire
the new workload because the old clock did not track per-finding progress.
Historical effort is not inferred. Re-run studies before comparing policies
with the new model; keep old observations as historical baselines.

**Developer flow.** Version 5 added persisted cognition. Version 4 loads with
claims and remaining effort intact, starting without acquired context; old
random bonus counters reset. Previous study results remain evidence for their
recorded revisions only.

**NPC claim broadcasts.** Residents announce issue and PR claims in
speech bubbles without filling Clover's chat log. Nearby residents can
miss or forget a claim. Generated towns have local Clover chat on each island.
Running playbook saves retain deliveries and expiry times. See
[local claim broadcasts](skills/repotown/references/playbooks.md#local-claim-broadcasts)
for range, communication and memory settings.

## v0.1.0

**Clover authoring.** Clover now injects schema-derived skills for every UI
contribution point and explains its MCP-confined chat sandbox. The source
checkout's `npm run eval:clover --` command adds binary trajectory evals,
predefined and agent-generated scenarios, and resumable evolutionary prompt
search with a frozen holdout. See the [eval guide](skills/repotown/references/contributes.md#evaluate-and-evolve-clovers-system-prompt).
Built-in `extension-` skill names are reserved; project declarations cannot
replace them. Prompt finalists remain review artifacts, not automatic updates.

**Clover search.** Removed free-form `/clover` search and its on-device
model. Type part of a saved search and select a suggestion, or choose **+**
to browse all searches. Copilot chat and optional dictation cleanup are
unchanged.

## v0.0.4

**Simulation creation limit.** The 200-item limit on simulation-created
issues, pull requests and queued work now counts only items that are still
open or queued, so long-running towns keep working after 200 merges. Saved
playbook work replaces `work.created` with `work.active`. Older saves with
`work.created` no longer load; start a new save.

**StateByte.** Rename `*.fsm.json` models to `*.sb.json`, change marked
Markdown fences from `json fsm` to `json statebyte` and run `npm run statebyte`.
Update schema links to `skills/repotown/scripts/statebyte.schema.json`.
See the [language guide](skills/repotown/references/statebyte.md) for integer
events and registers. Existing finite domains retain their meaning.

**Dashboard contributions.** Replace `repotown.dev/v1alpha1` views with
[TownSignal](skills/repotown/references/contributes.md#dashboards-and-metrics)
(`repotown.dev/v1alpha2`). Keep the contribution ID. Move display names to
`title`, put `duration`, `dock` and unwrapped `variables` on the view, and
list panels in display order instead of using grids and references. Use the
old panel key as `id`, `stat`, `timeseries` or `table` as `type`, plugin
settings as `options`, and `{ "refId": "A", "rawSql": "..." }` targets in
place of nested queries. Discovery and snapshot `kind` values use the new
lowercase types. Metric definitions and simulation-time SQL are unchanged.

**Neural policy CLI.** Generate a fresh `experiment template PREFIX` and use
a new `--registry DIR`. Designs now reserve `seeds.challenge`, budget
`simulation.challengeRounds` and register `simulation.auditEvery`. The
registry records resolved policy contributions, schema identity and a
shared activation history. Keep older studies with their original runner;
do not reuse exposed seeds. See the [policy guide](skills/repotown/references/policy.md)
for validation-only mining selection, explicit replacement and rollback.

**PR checks and change bursts.** Active playbook saves now use version 4 to
preserve recent merges, each pull's history at opening, timed test outcomes
and rerun state. Start a fresh simulation for older active boards. Unassigned
playbooks are unchanged. Flaky PR checks stay red by default. To request a
rerun, assign an `investigate` rule with a `rerun` outcome. Behavioral
test findings require a `pull_request` workflow with a test step. Set
`game.simulation.burstStrengthPercent` to `0` for the previous fault odds.

**TownByte Simulator.** In simulated towns, `main.tb` in branch or PR files
now opens a playable preview. Keep `branch.townbyte` in saves to preserve
fork bases and source history. Use one `main.tb` per snapshot, at most
4,000 UTF-16 code units after newline normalization; oversized programs
are rejected instead of truncated. For shared play, host the room with
`RepoTown.spawn()` so participants use the same worker.

**Game pace.** Local and shared towns now run at half speed. For manual
playback, use `advanceTime(id, { game: n })` or `--game n` to advance
`n` simulation seconds. `{ wall: n }` and `--wall n` now advance half
that many simulation seconds. Direct world steps and `advance(dt)` still
use game time. Scripted NPCs now walk at 80% of courier speed on an
equivalent route. Set `game.speed` to `0.8` for the previous fixed
walking rate in cells per game second.

**NPC meeting playbooks.** Meeting and Standup starters schedule assigned
residents' attention. Mandatory meetings interrupt work even at 0% knowledge
sharing; optional meetings skip busy residents. Standup's sharing chance
decreases with the reporting resident's team size. Enable a starter or add
a `meeting` or `standup` action with a `meeting` schedule to a hall rule.
Enabled schedules cannot overlap town-wide meetings or each other.

**Developer coding loop.** `code` and `repair` now report `edit`, `build`,
`test`, `debug` and `use` phases instead of `working` and `validating`.
Active playbook saves use version 2 to retain branch files and retries.
Start a new simulation and reassign exported playbooks instead of loading
an older active board. Playbook definitions are unchanged.

**Repository checks.** Simulated submissions no longer get implicit CI.
Add a `pull_request` Actions workflow with a `build` step to detect broken
builds. Set `branch.requireCI` or a PR's `work.requireCI` to `true` to
require success or `false` for advisory checks. By default, missing checks
are allowed and reported checks must pass.

**Server playbooks and performance probes.** Synthetic servers can opt in
with `createServer(data, game, { playbooks: true })` and explicitly assign
playbooks on `server.world.playbooks`. Existing servers need no changes.
Saved boards now track `stats.travelSeconds` (zero on older saves).
Run `npm run --silent perf -- --repos 100 --playbooks mixed` to measure a
month of NPC work with one client.

**Extension colors and map data.** Give logo foreground/background pairs
at least 3:1 contrast, and replace blank chart, progress, icon or legend
labels with meaningful text. The built-in Health map uses one of the 32
layer slots. Existing status queries still work. See
[accessible contribution examples](skills/repotown/references/contributes.md#accessible-colors-and-data).

**Synthetic towns now track technical debt in remediation minutes.** Choose
rapid delivery or refactoring on Code and Delegate playbooks. A shortcut
can ship sooner; later work in the same region costs time and factory AI
Credits. Inspect a PR's signed change or follow balances and interest on
the HUD and Map. Live GitHub repositories receive no estimates.
Existing `/2` saves load without migration. The optional `data.debt` journal
preserves merge order, quotes and settings. Set `game.debt: false` to opt out.
See [technical debt strategies](skills/repotown/references/playbooks.md#manage-technical-debt).

**Saved towns now require `repotown-city-save/2`.** Start fresh in the repo
picker. Earlier town state and lot positions are not loaded or migrated.
Synthetic saves now retain [NPC playbooks](skills/repotown/references/playbooks.md),
developer assignments and work in progress. Each playbook has a tile in
town. Click the empty **+** crafting table to start from scratch or a
template. Creating a playbook does not assign work. Select a book to edit
its rules in the shared workflow crafting table, or a resident to edit
their personal crafting grid.

**Level designers can lock NPC behavior** with `game.features.npcEditor: false`.
Existing assignments keep running and players can still inspect progress.
Catalog lessons are locked unless `npcEditor` is in their `features` list.
In Creative, use **Settings > Work > Edit NPC behavior**.

Item clicks now centre the view before opening an editor or details. Click an
already centred item to open it. Playbook tiles and editable residents open
their crafting tables on the first click. Ctrl-click (⌘-click on macOS) opens the item
link in a new tab; use Alt-click for the previous direct inspector shortcut.
Hosts can override these gestures with the `interactions` contribution.

`picker.views` now rejects impossible filters instead of silently matching
nothing. Use a `state` valid for the selected `kind` and specify `review`
and `checks` only for `pull`. Remove contradictory PR terms such as
`"ready": true` with `"blocked": true`. See `viewer.ui.diagnostics` for the offending
field and allowed values.

The built-in HUD now uses 22 of the 38 `picker.views` slots, leaving 16
for extensions. If your town exceeds that limit, reuse built-in picker ids
for equivalent searches or remove unused views. Existing `pick.*` commands
and `viewer.pickVital()` keys are unchanged.

`minimap.layers` contributions can now use `picker` instead of `query` to
highlight a built-in or same-manifest search. For these layers,
`viewer.minimapLayers()` returns `picker` instead of `query` and `ghql`.
Existing SQL layers need no changes.

`viewer.ui.points` now lists supported contribution points only. Use
`points.includes("picker.views")` to detect saved searches. Reserved names
`entity.decorations` and `panels` are no longer listed; neither accepted
contributions previously.

Clover's console now appears in every town with the `clover` feature, without
`--copilot-sdk`. **T** and **/** open it. Its on-device `/clover` skill searches
the town with a local model after you confirm the download. It only finds
things: requests to merge, close, rerun or otherwise change GitHub get a
no-match reply without running the model. Copilot chat still
requires `--copilot-sdk` and the private `clover:` link. Set
`game.features.clover` to `false` to remove Clover and free those keys.

Clover no longer enables the Copilot SDK's built-in `/research` command by
default. Add `--copilot-sdk-research` alongside `--copilot-sdk` to opt in.
The bundled local `/research` skill still works without the new flag.

## v0.0.3

Active towns now run continuously, including with reduced motion and while
menus are open. Remove calls to `viewer.pause()` and `viewer.isPaused()`,
the `paused` and `onPause` options, and reads of `paused` in diagnostics.
Use `?cityTime` for deterministic local debugging and `town.player` to
control history playback independently. Reduced motion no longer skips
agent work in levels or stops simulation ticks when advancing `wall` time.

World options now accept `game.features`, a map of boolean switches, all
enabled by default. Creative exposes these in Settings; levels keep their
predefined feature sets. Disabling dependencies and releases removes the
waterfront, so `layout.river` can now be `null`; check it before reading river
coordinates. Towns now have at least a 3 by 3 block footprint, even with
`map.ring: 0`. Full City snapshots include immutable `features` switches;
clients connecting to older servers default to all features enabled.

Dependencies now have derived river berths (`slot: -1`) instead of land lots.
Existing `d` tiles and dependency zone settings still load, but pins and saved
land lots no longer place dependencies. Use `viewer.locate(id)` for the
boat's current screen position or `layout.lots.get(id)` for its berth.
Set `upstream` (`owner/name`) or `upstreamOwnerId` (numeric GitHub owner
ID) to display the dependency owner's avatar. Keep `repo` for the repository
where Dependabot reported the alert.

`--copilot-sdk` enables the optional [Clover console](skills/repotown/references/city.md#clover-console)
on the local preview. Press **T** for chat or **/** for skills. Existing
starts without the flag need no new dependencies or account.

## v0.0.2

### Native JavaScript modules and built-in games

Replace classic script tags with `<script type="module" src="start.js"></script>`.
In `start.js`, use `import RepoTown from "./engine/city.js"` instead of a
global. In Node, replace `require` with `import RepoTown from "./public/engine/city.js"`.
Serve the entire `engine/` directory over HTTP or HTTPS, including `modules/`
and `assets/`. `spawn()` now starts a module worker.

`RepoTown.registerGame`, custom game files and custom systems have been
removed. Choose `town`, `stroll`, `greet` or `build` and use `cast` or
`defaultScript` to assign [built-in NPC scripts](skills/repotown/references/city.md#games-and-npc-scripts).
Fixture games load only in the test suite.

### Runtime commands

Upgrade to Node.js 24 or newer. In both built source checkouts and unpacked
releases, use `npm run serve` and `npm run diagnose`, passing arguments
after `--`. For direct Node commands, replace `node serve.mjs` with
`node src/runtime/serve.mjs` and `node scripts/diagnose.mjs` with
`node src/runtime/diagnose.mjs`. CLI arguments and `npm start` are unchanged.

### Agent diagnostics

Mounted viewers now expose the read-only `repotown_city_state` and
`repotown_city_query` tools by default in WebMCP browsers. Hosts can pass
`webMcp: false` to `mount` or `view` to keep a viewer out of tool results.
`?cityTime` alone now freezes eligible local games for manual stepping;
remove it for normal playback. Existing diagnostic URLs still work.
Runtime archives now include the Chrome diagnostics CLI.

### Building from source

Git checkouts and source archives no longer include `engine/city.js`.
Use `npm start` or run `node scripts/build.mjs` before `node src/runtime/serve.mjs`
or direct tests. Engine modules moved to `src/engine/`, tests to `test/`,
and the history CLI to `src/server/history.mjs`. Serve `public/` as the web root, including
`public/engine/` and `public/examples/`. Runtime release archives
include the built modules and need no install or build.

### Design and engine documentation

The engine and room manuals are now under `skills/repotown/references/`
in both the checkout and runtime archive. Install the RepoTown skill to
get these manuals alongside the engine editing and feedback guides.

### Hosted authentication

Add opt-in `--hosted --hosted-url https://town.example` for a simulation
protected by GitHub App OAuth, numeric user ID authorization, expiring
server-side sessions, PKCE, throttling, browser security headers and audit
events. Configure `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and
`REPOTOWN_ALLOWED_USER_IDS`; deploy one process behind an HTTPS proxy.
Hosted mode deliberately rejects shared multiplayer, room and live city modes.
See the [setup guide](skills/repotown/references/city.md#hosted-github-app-sign-in) and
[project specification](skills/repotown/references/hosted-auth-spec.md). Existing local commands need
no migration. Restart after changing secrets or the allowlist to invalidate
sessions; distributed revocation and SSO/MFA assurance are not provided.

### Shared multiplayer without a room

`node src/runtime/serve.mjs --multiplayer` hosts one simulation in Node and prints a join
link. Every desktop browser that opens it plays the same city as an equal
client replica. No room, presenter or phone page is involved. Custom pages
join with `RepoTown.joinCity({ token, url })`. This change is additive and
needs no migration.

## v0.0.1

### Standalone City

Load `engine/city.js` and call `RepoTown.mount(container, options)` instead of
registering a presentation slide. Pass the existing room as `options.room` to
reuse its connection. Existing City playlists and RPC service names still work.
