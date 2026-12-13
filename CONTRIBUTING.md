# Contributing to RepoTown

Use Node.js 24+ and a current Chrome or Chromium for browser tests.
Run commands from the repository root. The game and build use only browser
APIs and Node built-ins. npm dependencies support development checks and
the opt-in [Clover console](skills/repotown/references/city.md#clover-console).

## Play GitHub

For a quick game, [play on GitHub Pages](https://githubnext.github.io/repotown/).
To play offline or use server features, choose one of these local setups.
Neither needs `npm install` or a GitHub account to run the simulation.

- **Source checkout:** `npm start` builds the engine and starts the server.
  To build separately, run `npm run build` once and after each engine change,
  then `npm run serve`.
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
data, and NPCs. For new mechanics, rendering, or NPC behavior, follow the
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
City CI runs lint and type checking alongside four test shards. Reproduce
one shard with `NODE_OPTIONS=--test-shard=1/4 npm test` (replace `1` with
the shard number). Node splits by file; `npm test` alone runs all tests.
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
requires GitHub App OAuth and an explicit numeric user ID allowlist. It never
exposes local live/room capabilities. See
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

- `public/`: game shell, controls, assets and example
  scenarios. The server allowlist in `src/runtime/serve.mjs` also drives Pages
  and release packaging. Both HTML pages link to the Clover avatar using
  page-relative URLs so the favicon works under the Pages project path.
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
  assistant and in-game chat. Test with loopback MCP and model fixtures, not a live account.
- `src/hosted.mjs`: optional GitHub App OAuth, admission policy and sessions.
  Keep hosted tests synthetic; see the [authentication specification](skills/repotown/references/hosted-auth-spec.md).
- `public/engine/room.js`, `src/room/` and `src/engine/net/`: host, phone page,
  relay, simulation authority and clients. The [room](skills/repotown/references/room.md) is optional.
- `src/server/multiplayer.mjs` and `src/engine/net/join.js`: shared multiplayer
  without a room (`--multiplayer`), with the simulation hosted in Node.
- `test/` holds tests and fixtures; `scripts/` holds the build and
  release-note tools. `skills/repotown/` ships the agent skill, runtime
  downloader, and the full game design and engine documentation. Keep these
  files in the skill so the installer copies them.

## City protocol models

Keep the [City server specification](skills/repotown/references/city-server-spec.md),
[wire schema](spec/city.proto), `test/net.test.mjs` and TLA+ models aligned.
[CityReplication](spec/CityReplication.tla) checks predicted writes and decisions,
[CityWatch](spec/CityWatch.tla) checks credit, ordered delivery, deletion,
reconnection and convergence, [CityRoom](spec/CityRoom.tla) checks
participant and transaction authority, and [CityClover](spec/CityClover.tla)
checks private GitHub and Copilot access, key rotation and anonymous phone
lookups. These are bounded models, not proof
of the implementation. Reproduce counterexamples in the Node tests.

City CI runs TLC on pull requests, pushes to `main` and release checks.
To reproduce locally, use Java 17+ and set `TLA_JAR` to the absolute path of
`tla2tools.jar` after verifying the [CI-pinned download and SHA-256](.github/workflows/ci.yml):

```sh
(
  set -e
  cd spec
  for model in CityReplication CityWatch CityRoom CityClover; do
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

### Game development factory

The existing **Daily City Playtest** and **Daily City Performance** workflows
are now assignment-only workers, not independent daily PR generators.
**RepoTown Factory Dispatcher** runs every two hours on the default branch.
It admits one daily research task per specialist, approved issue work and
reviews of ready, same-repository PR heads into the native Git-backed work
queue. No repository variable is required.

| Worker | Evidence and output |
| --- | --- |
| Daily City Playtest | SimCity/Minecraft-informed player journeys; one reproduced bug or evidence-backed missing-feature issue |
| Daily City Accessibility | Keyboard, focus, semantics, motion and non-color feedback; one specific accessibility issue |
| Daily City Performance | Three identical 1/8/32-repository benchmark runs; one attributable bottleneck or measurement-gap issue |
| Daily City Backend | Synthetic multiplayer/room/hosted tests; one reliability or scalability issue, private handoff for sensitive security findings |
| Factory Dreamer | Bounded anonymous public run outcomes; one reversible improvement experiment, no self-modification |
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

New coding starts and publishes only on UTC weekdays. The coding pool has
one Claim at a time and shares `repotown-coding` workflow concurrency; at most
one open factory coding PR is allowed. Mark the draft ready manually after
checking it. PRs made with `GITHUB_TOKEN` may leave approval-required Actions
runs: select **Approve workflows to run** when required, and verify CI on
the final head, including after draft-to-ready changes. Missing CI is unknown.
Reviews/handoffs continue on weekends.

The research pool permits two Claims, review one, with 32 pending items per
pool and two attempts per Work. The dispatcher launches at most four workers
per tick. Each worker is capped at 10,000 AI credits/run and /day; dispatcher
at 2,000/run and 10,000/day. These are per-workflow limits, not a shared
organization spending cap. Daily research identities and PR-head identities
deduplicate tasks; no new research for a profile with unfinished Work.
The Sous Chef waits for ten minutes of inactivity and allows one handoff per
head, two heads per PR before human escalation. Cooldown is checked before
inference and again after agent/detection completion; it never sleeps to wait.
It intentionally advises rather than applies repairs because this deployment
does not provide an atomic head-conditional branch writer and isolated
PR-code execution environment.

`work-queue.jsonl` on branch `work-queue` is authoritative, using GH-AW
v1.4.4's protocol v4. Issues are findings, not queue storage; automatic task
Issue projection is disabled. Workers require the compiler-provided Claim,
scope effects to it and finish it explicitly. Trusted controls own all writes.
Publication gates check the requested effect and exact comment target against
the trusted Claim, then re-read authorization, capacity and PR head after
agent/detection completion. The queue retains retry receipts, but
checkpointing eventually prunes terminal identities: source-resource markers and duplicate
searches remain necessary. Gate checks narrow races but do not make comment
publication transactional with later PR edits.

To pause new work, disable the dispatcher in GitHub Actions. Cancel any
active dispatcher or worker runs separately if their work must stop.
Do not delete the queue branch to pause: that loses history/deduplication.
Inspection is read-only:

```sh
gh aw work-queue --repo githubnext/repotown state
gh aw work-queue --repo githubnext/repotown stats --json
gh aw work-queue --repo githubnext/repotown inspect --work-id WORK_ID
```

An operator can deliberately release an exact Dispatch or cancel available
Work with `gh aw work-queue release --dispatch-id DISPATCH_ID` or
`cancel-work --work-id WORK_ID`. Release/cancellation do not stop the running
Actions process. Maintenance recovers terminal/missing runs. Do not raise
attempt limits to hide repeated failures. A terminal coding task is not
automatically replaced: investigate, then submit a deliberately revised
task with a new identity using the operator CLI only with authorization.

Edit workflow Markdown/shared imports, then run
`gh aw compile --no-check-update` and include generated locks, maintenance and
action-pin updates. Recompile **all** factory workflows after `aw.json`
changes. Install `github/gh-aw` as a `gh` extension if needed.

To recompile all agentic workflows against the current `github/gh-aw` main
HEAD, run `npm run workflows:compile`. It uses `--gh-aw-ref main` to resolve
the branch to an immutable commit SHA and pin generated action references.
This uses the installed compiler; it does not upgrade the extension.
Passing `.github/workflows` as a positional directory leaves the generated
maintenance workflow on its release pins: gh-aw v1.4.4 otherwise points its
`github/gh-aw-actions/setup-cli` action at a commit from the wrong repository.
Pass compile options after `--`. To compile an individual workflow instead,
run `gh aw compile --no-check-update --gh-aw-ref main factory-dispatcher`.

Validate deterministic gates with `node --test .github/scripts/factory.test.mjs`.
`report-failure-as-issue` and `report-failed-jobs` are explicitly false:
failures remain visible in Actions/queue attempts rather than opening failure
issues. Detection enforcement stays enabled with its separate default
`report-as-issue: true`, so detection may still create a tracking issue.

Compilation is not an end-to-end live test. Before merging, verify engine
release-age/cooldown metadata if compilation could not resolve it. In the
first scheduled runs of the reviewed default-branch revision, check inference,
MCP integrity policy, Claim settlement and safe-output receipts for each role.
Authorize any additional smoke runs separately. Include duplicate, missing
tool, stale-head, weekend and clean/noop scenarios; do not lower integrity
to make a blocked public PR diff readable.

### Releases

The manual **Release** action on `main` runs CI, increments the highest stable
version tag (patch, minor or major), files [release notes](release-notes.md)
and builds the engine in the release job before publishing an attested
runtime archive and `SHA256SUMS`. The archive contains the page, engine,
examples, Node server and Chrome diagnostics. Extract it into an empty folder
and run `npm run serve`. The packaged `RepoTown.release` identifies
the release; source builds return `null`. To preview packaging without
creating a tag or publishing, run `npm run build` followed by
`node .github/scripts/runtime-bundle.mjs v0.0.1 dist`. The
[RepoTown skill](skills/repotown/SKILL.md) resolves the latest release at
download time and verifies the runtime archive against that release's `SHA256SUMS`.
