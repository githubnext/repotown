# Contributing to RepoTown

Use Node.js 22.12+ and a current Chrome or Chromium for browser tests.
There is no package manager setup. Run commands from the repository root.

## Build and test

```sh
node city/build.mjs
node city/build.mjs --check
node --test ./*.test.mjs city/*.test.mjs room/*.test.mjs .github/scripts/*.test.mjs
node --test city/bench.mjs
```

The last command is the opt-in 1/8/32-repository replication benchmark.
For a focused check use, for example, `node --test city/net.test.mjs`.
Browser tests use the local Chrome DevTools pipe, skip if no browser is found
and accept `CHROME_PATH`. Run `node serve.mjs --port 0` for manual play.
Use `?config=%7B%7D` to compare traces before and after a player action.
Keep real GitHub and billable operations mocked.

## Source map

- `index.html`, `play.js` and `city/examples/`: game shell, controls and
  scenarios. The server allowlist in `serve.mjs` also drives release packaging.
- `engine/city/`: [game modules](city.md#source-layout). The generated
  `engine/city.js` runs as a classic script, CommonJS module and named worker.
  Keep its imports relative. Use `city/examples/game.js` as a game template.
- `serve.mjs`, `city/real.mjs`, `city/tasks.mjs` and `city/history.mjs`:
  local server, optional GitHub operations and playlist miner.
- `hosted.mjs`: optional GitHub App OAuth, admission policy and sessions.
  Keep hosted tests synthetic; see the [authentication specification](hosted-auth-spec.md).
- `engine/room.js`, `room/` and `engine/city/net/`: host, phone page,
  relay, simulation authority and clients. The [room](room.md) is optional.
- `city/multiplayer.mjs` and `engine/city/net/join.js`: shared multiplayer
  without a room (`--multiplayer`), with the simulation hosted in Node.

## City protocol models

Keep `engine/city.proto`, `city/net.test.mjs` and `city/spec/` aligned.
`CityReplication` checks predicted writes, revisions, ordered deltas and
convergence. `CityRoom` checks participant identity, sequence numbers and
transaction authority over one connection. These are bounded models, not
proof of the implementation. Reproduce counterexamples in the Node tests.
CI runs both on main. To run them locally with Java 17+ and `TLA_JAR` set
to the absolute path of the TLC jar pinned in CI:

```sh
(
  set -e
  cd city/spec
  for model in CityReplication CityRoom; do
    java -Xmx2g -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup "$model"
  done
)
```

## Workflows and releases

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.
On each push to `main`, **Game Pages** rebuilds the engine, uploads the
public game files and license as a Pages artifact, then deploys it to the
`github-pages` environment. To stage the same static site locally, run
`node city/build.mjs` followed by `node .github/scripts/pages.mjs _site`
with a new `_site` directory. Server modes still require `node serve.mjs`.

Daily City Playtest and Daily City Performance can propose draft PRs. Edit
their Markdown, then run `gh aw compile --no-check-update` and include the
generated lock files. Install the optional tool with `gh extension install
github/gh-aw` if needed. The repository is already initialized.

The manual **Release** action on `main` runs CI, increments the highest stable
version tag (patch, minor or major), files [release notes](release-notes.md)
and publishes an attested runtime archive and `SHA256SUMS`. The archive
contains the page, engine, examples and Node server. Extract it into an empty
folder and run `node serve.mjs`. The packaged `RepoTown.release` identifies
the release; source builds return `null`. To preview packaging without
creating a tag or publishing, run
`node .github/scripts/runtime-bundle.mjs v0.0.1 dist`.
