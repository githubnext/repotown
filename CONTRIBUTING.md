# Contributing to RepoTown

Use Node.js 24+ and a current Chrome or Chromium for browser tests.
Run commands from the repository root. The game and build use only browser
APIs and Node built-ins. npm dependencies are for development checks only.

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
and accept `CHROME_PATH`. After building, run `npm run serve -- --port 0` for manual play.
Use `?config=%7B%7D` to compare traces before and after a player action.
Keep real GitHub and billable operations mocked.

## Source map

- `public/`: game shell, controls, assets and example
  scenarios. The server allowlist in `src/runtime/serve.mjs` also drives release packaging.
- `src/engine/`: [game modules](skills/repotown/references/city.md#source-layout). Use native ESM with
  relative `.js` imports for Node, browsers and module workers. The runtime
  accepts only built-in games. The import map in `test/fixtures/diagnose.html`
  and the isolated Node loader in `test/engine.test.mjs` substitute
  `test/fixtures/game.js` for the game catalog in tests only.
- `src/runtime/`: the `serve.mjs` and `diagnose.mjs` commands and the
  Chrome helper. The runtime archive preserves these paths.
- `src/server/real.mjs`, `src/server/tasks.mjs` and `src/server/history.mjs`:
  optional GitHub operations and playlist miner.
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
reconnection and convergence, and [CityRoom](spec/CityRoom.tla) checks
participant and transaction authority. These are bounded models, not proof
of the implementation. Reproduce counterexamples in the Node tests.

City CI runs TLC on pull requests, pushes to `main` and release checks.
To reproduce locally, use Java 17+ and set `TLA_JAR` to the absolute path of
`tla2tools.jar` after verifying the [CI-pinned download and SHA-256](.github/workflows/ci.yml):

```sh
(
  set -e
  cd spec
  for model in CityReplication CityWatch CityRoom; do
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

Daily City Playtest and Daily City Performance can propose draft PRs. Edit
their Markdown, then run `gh aw compile --no-check-update` and include the
generated lock files. Install the optional tool with `gh extension install
github/gh-aw` if needed. The repository is already initialized.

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
