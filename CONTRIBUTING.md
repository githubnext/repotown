# Contributing to RepoTown

Use Node.js 26.15.1+ and a current Chrome or Chromium for browser tests.
Run commands from the repository root. The core game and build use only browser
APIs and Node built-ins. npm dependencies support development checks, the
opt-in [Clover console](skills/repotown/references/city.md#clover-console),
the [Pages workshop](skills/repotown/references/city.md#pages-workshop)
and [Git snapshots](skills/repotown/references/city.md#git-snapshots).
Run `npm ci` before `npm run build` to include these tools or package a release.
The workshop and on-demand Git tools are bundled locally. Simulation steps
never load them. Edit `scripts/git.js`, `scripts/pages/` and `public/pages*.html`,
not generated `public/engine/pages/` files.

## Play GitHub

For a quick game, [play on GitHub Pages](https://githubnext.github.io/repotown/).
To play offline or use server features, choose one of these local setups.
The standalone source and release setups need neither `npm install` nor a
GitHub account to run the simulation.

- **Source checkout or release:** Clone the repository or download
  `repotown-source-<tag>.tar.gz` and `SHA256SUMS` from the
  [release](https://github.com/githubnext/repotown/releases/latest).
  For the archive, verify its checksum, extract it and enter `repotown-<tag>/`.
  Run `npm start` to build the engine and start the server.
  To build separately, run `npm run build` once and after each engine change,
  then `npm run serve`.
- **GitHub Copilot app:** The checkout is the `repotown` plugin
  ([`plugin.json`](plugin.json)). [`.github/copilot/settings.json`](.github/copilot/settings.json)
  enables it for sessions in a trusted checkout, loaded live from this directory
  with no `npm install`; edits apply after reloading extensions or in a new
  session. Elsewhere, [install the plugin](README.md#play-in-the-github-copilot-app).
  The canvas extension lives in [`com.github.copilot/extensions/repotown/`](com.github.copilot/extensions/repotown/)
  and uses only Node built-ins and the host SDK. In a checkout it builds
  the game on startup; the [packaged plugin](README.md#install-a-prebuilt-plugin)
  serves the prebuilt game without modifying its installation. Ask Copilot
  to open the **RepoTown** canvas. It starts its own loopback server and mounts
  the `repotown` MCP tools for the game in that canvas. The game fills the
  canvas; use the app's expand control for an app-wide view. A GitHub checkout
  opens in [live write mode](skills/repotown/references/city.md#for-real-mode)
  using the session's working directory, not the plugin's installation. A
  [first-open worker](skills/repotown/references/policy.md#first-open-in-the-copilot-canvas)
  fits NPCs locally and saves the results under `.repotown/playbooks/`.
  Clover answers questions about the town through the app's Copilot connection
  without starting another Copilot process or running GitHub commands itself.
  The canvas launches with query arguments and no fragment. It exchanges
  `canvas-launch` once on loopback for private keys, then tracks each view's
  launch in tab storage so reloads leave the URL Copilot is tracking unchanged.
  If the canvas goes blank after an extension reload, close its tab and reopen
  RepoTown. Copilot can use the `close_view` canvas action before reopening it.
  The RepoTown extension log records provider startup, canvas opens and closes,
  and timed browser milestones from HTML bootstrap through the first frame.
  History calls are numbered in invocation order and show whether they returned
  or threw, which known fragment fields remained, and whether the path or query
  changed. The trace omits URL values and history state. Look for `popstate`
  and `hashchange` for subsequent navigation events.
  If the host never requests the page, the trace stops at the URL handoff. If
  the browser mounts but goes offscreen, look for `hidden` after `first-frame`.
  Open with `{"diagnostics":false}` to disable request and browser logging for
  that view. To isolate host loading from game startup, open a fresh canvas
  with `{"testPage":true}`. It serves “Hello from RepoTown” without scripts,
  WebGL or a diagnostics connection. Open with `{"iframe":true}` to load the
  game inside that page after the outer document finishes loading.
- **[Runtime release](https://github.com/githubnext/repotown/releases/latest):**
  download `repotown-runtime-<tag>.tar.gz` and `SHA256SUMS`, not the source
  archive. Verify the checksum, extract into an empty directory, and run
  `npm run serve` there. For v0.0.1, use `node serve.mjs` instead.
  The [skill downloader](skills/repotown/SKILL.md#run-or-embed-the-latest-runtime)
  can download and verify the latest runtime for you.

Open the printed `preview:` URL (default **http://127.0.0.1:4329/**) in a
WebGL browser. Use `npm run serve -- --port 0` to pick an available port.

## Design a level with the RepoTown skill

In this checkout, use the [skill](skills/repotown/SKILL.md) directly.
In another project, follow the [installation instructions](README.md#build-your-own-level).
GitHub CLI copies the design handbook and runtime downloader into
`.agents/skills/repotown/` for Copilot, not the engine.

Pin `main` because GitHub CLI otherwise prefers a release tag that may
predate the skill. Use a commit SHA for a reproducible install, or
`gh skills install /path/to/repotown repotown --from-local` to test your
checkout. The downloader independently resolves the latest runtime release.

Use the [design guide](skills/repotown/references/design.md#design-a-scenario)
and [engine manual](skills/repotown/references/city.md) for maps, repository
data, and NPCs. For resident behavior, start with the
[playbook designer guide](skills/repotown/references/playbooks.md). Edit
shared rules on their tiles and personal assignments on the resident's
crafting table. Run
`node scripts/playbook-study.mjs` to compare incentives and constraints on
the same synthetic workloads, or `node scripts/tune-playbooks.mjs` to
[search review policies](skills/repotown/references/playbooks.md#search-review-policies)
and check finalists on new seeds. For new mechanics, rendering or scripts, follow the
[engine development workflow](skills/repotown/references/design.md#modify-the-engine).

## Build and test

```sh
npm ci
npm run lint
npm run typecheck
npm test
```

ESLint fails on warnings. TypeScript checks JavaScript and JSDoc, including
tests and tooling, without emitting code. Both checks run before a build:
tests use the source API types for the generated engine. `npm test` and `npm start`
build `public/engine/city.js` and `public/engine/modules/` first. Both are
ignored by Git; never commit them. Before
running Node directly, build with `node scripts/build.mjs` and repeat after
engine edits. `node scripts/build.mjs --check` checks the local output.

For a focused check use `node --test test/net.test.mjs`. Run the opt-in
1/8/32-repository replication benchmark with `node --test test/bench.mjs`.
For an accelerated random town with 10 repositories and two writing clients
per repository, run `npm run --silent perf`. For a month of autonomous NPC
work with one client, run `npm run --silent perf -- --repos 100 --playbooks mixed`.
See the [performance skill](.github/skills/perf/SKILL.md)
for workload controls and how to compare the JSON probes.

[City CI](.github/workflows/ci.yml) splits tests by file across shards
and runs the `ui` and `play` browser suites separately. Pull requests run an
essential set: four shards without the slow suites listed in `EXTENDED_TESTS`,
and the `ui` browser suite. Pushes to `main`, manual runs and release checks
also run those suites, the `play` browser suite and TLC, over eight shards.
The test reporter ([test/reporter.mjs](test/reporter.mjs)) labels each file's
results and lists files by duration; use it when deciding what PRs should run.
After `npm ci --ignore-scripts` and `npm run build`, reproduce a shard with
the workflow's **Run test shard** script, replacing the `--test-shard`
argument with e.g. `--test-shard=1/4`. `npm test` runs all tests.
Browser tests use the local Chrome DevTools pipe, skip if no browser is found
and accept `CHROME_PATH`. Keep real GitHub and billable operations mocked.

## Inspect a city

Append `?config=%7B%7D` to the local preview URL to load the station clock
scenario. Use **Capture City trace** before and after a player action.

To [inspect the open game](skills/repotown/references/city.md#debugging) in a
WebMCP browser, call `repotown_city_state` to list viewers, then
`repotown_city_query` with `{"what":"entities","kind":"pull"}`. Both tools
are read-only. In v0.0.1, add `?diagnose` to expose them.

If your build includes `src/runtime/diagnose.mjs`, leave the server running
and open a second terminal in the same directory. Substitute the printed
`preview:` URL if you chose a different port:

```sh
npm run diagnose -- http://127.0.0.1:4329/ city town state
```

Each invocation opens a **fresh** Chrome or Chromium session and prints
JSON. Set `CHROME_PATH` if the browser is not detected. The Chrome CLI
is not included in v0.0.1.

## Multiplayer and live repositories

`npm run serve -- --multiplayer` hosts one shared city without a room. Open the
printed `play:` URL yourself and send the `join:` link to other players on
your network. Everyone plays the same simulation as an equal player in a
desktop browser. See [Shared multiplayer](skills/repotown/references/city.md#shared-multiplayer).

`npm run serve -- --room` starts a separate phone listener. Open the **private**
presenter URL, click the joined count and share only the join QR or code.
Phones can join as `mona` or `ducky` without GitHub access.
See [Rooms](skills/repotown/references/room.md).

Live access is opt-in. `npm run serve -- --city-read --city-repo OWNER/REPO`
uses your signed-in GitHub CLI. **`--city-write` makes real changes** and
cannot be combined with rooms. The separate `--room --city-tasks` mode
allows the presenter to start billable cloud tasks. Keep token URLs private.

For a hosted simulation behind HTTPS, `--hosted --hosted-url https://town.example`
requires GitHub App OAuth and an explicit numeric user ID allowlist. Use
`--hosted-auth device` for device codes instead of the default web flow.
Optional OTLP/gRPC server health export is hosted-only. Local simulations
have a separate [opt-in OTLP/HTTP JSON forwarder](skills/repotown/references/runtime.md#forward-simulated-opentelemetry).
Neither sign-in flow exposes local live/room capabilities. See
[hosted setup](skills/repotown/references/city.md#hosted-github-app-sign-in)
and the [authentication specification](skills/repotown/references/hosted-auth-spec.md).

## Embed the game

Serve `public/` as the web root, including `engine/modules/` and `engine/assets/`.
Use a [module script](skills/repotown/references/city.md#loading) and a sized
container. If the host already has a room, pass it directly:

```js
import RepoTown from "./engine/city.js";

const game = RepoTown.mount(container, {
  data: RepoTown.emptyCity(),
  room: window.RepoTownRoom,
});
// When the host removes the game:
game.destroy(); // releases the game channel, not the room
```

## Share a patch or report a bug

Open a pull request from your branch or fork. Include the player task,
what changed, and how to verify it. For a bug or missing guidance, use the
[feedback guide](skills/repotown/references/reflection.md) to prepare a
minimal, anonymized repro for [RepoTown Issues](https://github.com/githubnext/repotown/issues).

## Source map

See the [C4 architecture specification](spec/architecture-c4.md) for system
context, container, component, code, and deployment diagrams across RepoTown's
simulation, game, and research laboratory surfaces.

- `repotown`, `src/cli/`, `src/studies/` and `src/mcp/`: portable CLI wrapper,
  declarative command registry, canonical Studies service (`.repotown/studies/`
  and `.repotown/runs/`), legacy v1 archive adapter, and zero-dependency stdio
  MCP server. Keep these modules free of top-level `public/engine/` imports so
  unbuilt checkouts run directly.
- `public/`: game shell, controls, assets and example
  scenarios. The server allowlist in `src/runtime/serve.mjs` also drives Pages
  and release packaging. HTML pages link to `favicon.svg`, the
  branch-street mark, using page-relative URLs so it works under the Pages
  project path. Keep the `favicon.ico` fallback and the
  deck copies, `cracktro/favicon.svg` and
  `cracktro/sticker.svg`, and the inline copies on the title screen
  (`index.html`) and hosted sign-in page (`src/server/hosted-login.html`) in sync with it. After changing the mark, run
  `node scripts/logo-3mf.mjs` to regenerate the 3D-printable `repotown-mark.3mf`
  and its `repotown-mark.json` preset for Printables.
- `src/engine/`: [game modules](skills/repotown/references/city.md#source-layout). Use native ESM with
  relative `.js` imports for Node, browsers and module workers. The runtime
  accepts only built-in games. The import map in `test/fixtures/diagnose.html`
  and the isolated Node loader in `test/engine.test.mjs` substitute
  `test/fixtures/game.js` for the game catalog in tests only.
- `src/runtime/`: the `serve.mjs` and `diagnose.mjs` commands and the
  Chrome helper. The runtime archive preserves these paths.
- `src/server/real.mjs`, `src/server/tasks.mjs` and `src/server/history.mjs`:
  optional GitHub operations and playlist miner.
- `src/server/clover.mjs` and `src/engine/clover.js`: loopback-only Copilot SDK
  assistant and in-game chat. Clover's built-in prompt text lives in
  `src/server/clover.contributes.json`: one `clover.identity` entry and
  ordered `clover.prompts` entries targeting `shared`, `canvas` or
  `standalone`. Standalone entries may use `when` (`authoring`, `!authoring`,
  `hasMcpSources`) and the variables `{{repo}}`, `{{uiTool}}`,
  `{{extensionTool}}` and `{{planTool}}`. Edit, review or ablate one rule per
  entry there; `src/server/clover-prompts.mjs` validates the file at import and
  owns composition, tools and the checkout guidance boundary.
  Test with loopback MCP and model fixtures, not a live account.
- `src/hosted.mjs`: optional GitHub App OAuth, admission policy and sessions.
  Keep hosted tests synthetic; see the [authentication specification](skills/repotown/references/hosted-auth-spec.md).
- `public/engine/room.js`, `src/room/` and `src/engine/net/`: host, phone page,
  relay, simulation authority and clients. The [room](skills/repotown/references/room.md) is optional.
- `src/server/multiplayer.mjs` and `src/engine/net/join.js`: shared multiplayer
  without a room (`--multiplayer`), with the simulation hosted in Node.
- `test/` holds tests and fixtures; `scripts/` holds the build and
  release-note tools. `skills/repotown/` ships the agent skill, runtime
  downloader, state machine checker and game manuals. Keep these files in
  the skill so the installer copies them.

## Small behavior specs

Use a [StateByte JSON machine](skills/repotown/references/statebyte.md) for a local
transition contract. `npm run statebyte` and the Node tests check `*.sb` and `*.sb.json`
under `spec/` and `src/engine/`, plus fenced `json statebyte` blocks under `spec/`.
Try the [review gate](spec/ReviewGate.sb.json) or the
[developer task machines](spec/CityCoding.md#executable-task-machines).
The latter also drive playbooks and are checked at build time. To see the
shortest traces for each check profile, run
`npm run --silent statebyte -- --json src/engine/playbooks/developer-coding.sb.json`.
Keep the [feature bibliography](skills/repotown/references/statebyte.md#feature-bibliography)
current when extending the notation. Use TLA+ for interleavings and fairness.
Run `lean spec/StateByte.lean` for the normalized step laws. To export a
single machine and run TLC, follow the [TLA+ recipe](skills/repotown/references/statebyte.md#tla-export-and-lean-semantics).

## City protocol models

Keep the [City server specification](skills/repotown/references/city-server-spec.md),
[wire schema](spec/city.proto), `test/net.test.mjs` and TLA+ models aligned.
[CityReplication](spec/CityReplication.tla) checks predicted writes and decisions,
[CityWatch](spec/CityWatch.tla) checks credit, ordered delivery, deletion,
reconnection and convergence, [CityRoom](spec/CityRoom.tla) checks
participant and transaction authority, and [CityClover](spec/CityClover.tla)
checks private GitHub and Copilot access, key rotation and anonymous phone
lookups. For local play, [CityPlaybooks](spec/CityPlaybooks.tla) checks
episode claims and developer ownership; [CityReview](spec/CityReview.tla)
checks review reservations, head changes and off-duty supervision.
[CityRepair](spec/CityRepair.md) checks flow-gated work, revisions, escaped
debt and conditional progress under fair scheduling.
[CityAdoption](spec/CityAdoption.tla) checks simulated safe-output accounting,
decision evidence and the PR merge gate across delivery and restore.
[CityAdvisory](spec/CityAdvisory.tla) checks the security advisory states, GitHub's
CVE review and publication, and that shared and live cities never change advisories.
The [developer task model](spec/CityCoding.md) specifies the task lifecycle
and branch semantics. [CityCoding](spec/CityCoding.tla) checks local build and test ordering,
bounded retries and concurrent merges. [CityCheckTime](spec/CityCheckTime.tla)
checks timing and CI debt accounting during concurrent changes. Run
`lean spec/CityCoding.lean` with Lean 4 to check the file-update laws,
build prerequisite and timing arithmetic.
Run `lean spec/TownByte.lean` to check the [TownByte](skills/repotown/references/townbyte-spec.md)
interpreter model, including short-circuit evaluation, input latching,
statement budgets and frame publication.
The [neural policy specification](spec/Policy.md) records the validation
requirements, planned governance phases and
[TLA+ and Lean checks](spec/Policy.md#formal-models).
The [production models](spec/Production.md) check on-call handoff, fatigue,
incident response, release freezes, deployment ordering and flight progress.
These are bounded models, not proof of the implementation. Reproduce
counterexamples in the Node tests.

City CI runs TLC on pushes to `main`, manual runs and release checks.
To reproduce locally, use Java 17+ and set `TLA_JAR` to the absolute path of
`tla2tools.jar` after verifying the [CI-pinned download and SHA-256](.github/workflows/ci.yml):

```sh
(
  set -e
  cd spec
  for model in CityReplication CityWatch CityRoom CityClover CityPlaybooks CityCoding CityCheckTime CityReview CityFlow CityRepair CityAdoption CityAdvisory Production ProductionStaff ProductionProjection; do
    java -Xmx2g -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup "$model"
  done
)
```

## Workflows and releases

**City CI** uses `gh skills install` to verify the complete skill is copied.
It installs from the pushed commit on `main` and from the checkout otherwise.

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.
On each push to `main`, **Game Pages** rebuilds the engine, uploads the
public game files and license as a Pages artifact, then deploys it to the
`github-pages` environment. To stage the same static site locally, run
`node scripts/build.mjs` followed by `node .github/scripts/pages.mjs _site`
with a new `_site` directory. Server modes still require `node src/runtime/serve.mjs`.

The repository's social preview is `screenshots/social-preview.html`: the
`?demo` town, blurred, behind Clover, the title and the motto. After editing
it, run `npm run social-preview` with Chrome and Mona Sans installed, then
upload `screenshots/social-preview.png` under **Settings → General → Social preview**.

### Paired agent playtests

Use the [agent-playtest skill](.github/skills/agent-playtest/SKILL.md) to
compare a keyboard user's experience with a read-only observer's replay
on the same synthetic town. [Daily Agent Playtest](.github/workflows/daily-agent-playtest.md)
is separate from the factory. It runs Pi daily on the default branch,
alternating the two roles in one Playwright session. It can propose one
verified navigation or diagnostics fix as a draft PR. While its previous PR
is open (including a draft), it skips activation. Merge or close that PR
to allow another run. A healthy path needs no PR.

[Daily Growing Town](.github/workflows/daily-growing-town.md) instead resumes
one synthetic random town every day. It files new work through the UI and
reloads the native save before replacing `town.json` on the `memory/growing-town`
repo-memory branch. A pending draft blocks another fix PR, not the next day's
play. Replays and patched builds do not advance the checkpoint. If the save
is invalid, exceeds 4 MiB or changes by more than the 1 MiB patch limit,
investigate the failed run rather than resetting it.

Daily Agent Playtest and the factory browser workflows use writable XDG
config and cache directories under `/tmp` so Chromium can initialize
Crashpad even when the runner home is read-only. They run
`node .github/scripts/playtest-server.mjs` after building. Run it as a
foreground command, without shell backgrounding or redirection. It prints
the loopback URL and PID after HTTP readiness. Stop only that PID with
`kill PID` when finished, including on failure.

### Game development factory

The four Daily City specialists and Factory Dreamer each run independently
every day. **RepoTown Factory Dispatcher** runs every two hours on the default
branch. It directly dispatches at most one approved issue and one review or
handoff for a ready, same-repository PR per run. No repository variable is required.

| Worker | Evidence and output |
| --- | --- |
| Daily City Playtest | SimCity/Minecraft-informed player journeys; one reproduced bug fixed in a draft PR with a regression test |
| Daily City Accessibility | Keyboard, focus, semantics, motion and non-color feedback; one specific accessibility fix in a draft PR |
| Daily City Performance | Three identical 1/8/32-repository benchmark runs; one measured improvement or opt-in attribution diagnostic in a draft PR |
| Daily City Backend | Existing synthetic multiplayer/room/hosted tests; one reproduced fix in a draft PR, private handoff for sensitive security findings, or `noop` if checks pass without reproduction |
| Factory Dreamer | Bounded anonymous public run outcomes; one reversible improvement experiment proposed as a draft PR under `spec/factory-experiments/`, no self-modification |
| Factory Coding Worker | One maintainer-approved issue; focused, verified draft PR |
| Factory Design and Test Review | One advisory comment combining proposed ADR, test-quality and pinned Matt Pocock skills |
| Factory PR Sous Chef | One bounded repair handoff on an opted-in stalled PR; no branch pushes, agent mentions or merging |

This is a public, dependency-free native-ESM/WebGL game with Node development
tools, deterministic simulation and optional authoritative multiplayer.
Research uses the default branch and synthetic loopback fixtures, never live
GitHub operations or deployed services. Reviewers read PR diffs as data; they
never check out or execute PR-head code. An explicit integrity denial becomes
"manual review needed", not a clean bill of health. Proposed ADRs are generated
in the review comment for an author to commit under `docs/adr/`; they are not
accepted decisions or an enforced merge gate.

All roles use Pi with GitHub Copilot inference and routing (`router`, or
`router/economy` for dispatch). The organization must separately enable
Actions-token inference and billing for `copilot-requests: write`.
No assignment PAT, Squad installation, external provider or cloud deployment
is assumed. Matt Pocock skills are declarative, immutable-SHA dependencies,
installed by GH-AW before review, never downloaded by the agent.

**Before merging:** review the generated locks, create repository labels
`factory:approved`, `factory:help` and `factory:pause`, and verify inference
and Actions PR-creation settings.
A writer must apply `factory:approved` to authorize an open issue; trusted
jobs verify the latest approval-label event and that actor's current write,
maintain or admin permission. Research findings never approve themselves.
Apply `factory:help` to request a Sous Chef handoff. `factory:pause` excludes
an issue or PR. Drafts and forks are excluded from review/handoff.

Coding, research, reviews and handoffs run seven days a week. Coding runs
serialize through `repotown-coding` workflow concurrency; at most
one open factory coding PR is allowed. Mark the draft ready manually after
checking it. PRs made with `GITHUB_TOKEN` may leave approval-required Actions
runs: select **Approve workflows to run** when required, and verify CI on
the final head, including after draft-to-ready changes. Missing CI is unknown.

Each worker is capped at 10,000 AI credits/run and /day; dispatcher
at 2,000/run and 10,000/day. These are per-workflow limits, not a shared
organization spending cap. The dispatcher skips issue numbers and PR heads
in each worker's last 100 default-branch dispatches, including failures.
Inspect failed runs before retrying manually. Workers also check for prior
outputs because run history is bounded.
The Sous Chef waits for ten minutes of inactivity and allows one handoff per
head, two heads per PR before human escalation. Cooldown is checked before
inference and again after agent/detection completion; it never sleeps to wait.
It intentionally advises rather than applies repairs because this deployment
does not provide an atomic head-conditional branch writer and isolated
PR-code execution environment.

For manual dispatch on the default branch, supply `issue` for coding or
`pr` and the exact `head` SHA for review and handoff. The workflow determines
the task kind. Trusted steps validate the target before inference and recheck
authorization, capacity, PR head and requested effects before publication.
These checks narrow races but cannot make publication atomic with later edits.

To pause coding and review, disable the dispatcher in GitHub Actions. Pause
each daily workflow separately. Cancel active runs separately if needed.

Edit workflow Markdown/shared imports, then run `npm run workflows:compile`
with `gh aw` v1.4.8 (`gh extension install github/gh-aw --pin v1.4.8`).
Include generated locks, maintenance and action-pin updates. Keep the compiler
and runtime on the same release. To compile an individual workflow instead,
run `gh aw compile --no-check-update factory-dispatcher`.

Validate deterministic gates with `node --test .github/scripts/factory.test.mjs`.
`report-failure-as-issue` and `report-failed-jobs` are explicitly false:
failures remain visible in Actions rather than opening failure
issues. Detection enforcement stays enabled with its separate default
`report-as-issue: true`, so detection may still create a tracking issue.

Compilation is not an end-to-end live test. Before merging, verify engine
release-age/cooldown metadata if compilation could not resolve it. In the
first scheduled runs of the reviewed default-branch revision, check inference,
MCP integrity policy, dispatch inputs and safe-output receipts for each role.
Authorize any additional smoke runs separately. Include duplicate, missing
tool, stale-head, weekend and clean/noop scenarios; do not lower integrity
to make a blocked public PR diff readable.

### Releases

The manual **Release** action on `main` runs CI, increments the highest stable
version tag (patch, minor or major), files [release notes](release-notes.md)
and builds the engine before publishing attested runtime, Copilot plugin
and source archives with a shared `SHA256SUMS`. The source archive contains
the tracked files from the tagged commit. The runtime archive contains the page, engine,
examples, Node server and Chrome diagnostics. Extract it into an empty folder
and run `npm run serve`. The packaged `RepoTown.release` identifies
the release; source builds return `null`. The Copilot plugin archive adds
the canvas, its icon, and the plugin and local marketplace manifests. Both
manifests use the release version without changing the checkout.

To preview packaging without creating a tag or publishing, run
`npm run package -- v0.0.1 dist`. Extract `dist/repotown-copilot-plugin-v0.0.1.tar.gz`
into an empty directory and run `copilot --plugin-dir /absolute/path/to/that/directory`
from outside the checkout to try it without installing it. The
[RepoTown skill](skills/repotown/SKILL.md) resolves the latest release at
download time and verifies the runtime archive against that release's `SHA256SUMS`.
