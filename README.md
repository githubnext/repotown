# RepoTown

Play a GitHub repository as a full-screen WebGL city. Issues become lots,
pull requests become buildings, and workflows move work through factories.
The starting town is a simulation. You can build, file issues and merge pull
requests without touching GitHub.

![A RepoTown city simulation](screenshots/repotown.png)

## Play

Use Node.js 24+ and a WebGL browser. Local play needs no npm install,
account or network connection.

**From a [runtime release](https://github.com/githubnext/repotown/releases/latest)**,
download `repotown-runtime-<tag>.tar.gz` and `SHA256SUMS`, not the generated
source archive. Verify the checksum and extract into an empty directory.
The game is already built. For v0.0.1, run `node serve.mjs` from the
extracted directory. For the newer layout, use the command below.

**From a source checkout**, run `npm run build` once and again after engine
changes. Alternatively, `npm run start` builds and starts the server in one step.

In a built checkout or a runtime with `package.json`, start the server from the root:

```sh
npm run serve
```

Open the printed `preview:` URL (default **http://127.0.0.1:4329/**).
Use `npm run serve -- --port 0` to pick an available port.

Drag to pan, scroll to zoom, and select a building or an empty lot. Press
**B** to build, **I** to file an issue, **P** to pause, **M** for sound,
**0** to fit the map and **F** for browser full screen. Open **RepoTown**
to change themes or start another scenario:

| URL suffix | Game |
| --- | --- |
| `?picker` | Start empty, reopen a browser save or view a public repository read-only |
| `?build` | Build feature towers one pull request at a time |
| `?story` / `?review` | Step through an issue or a code review |
| `?history` | Replay the included historical snapshot |
| `?demo` | Watch a simulated workday |
| `?config=%7B%7D` | Play the station clock scenario and capture a diagnostic trace |

## Inspect a city

If your runtime includes `src/runtime/diagnose.mjs`, leave the server
running and open a second terminal in the same directory. Substitute the
printed `preview:` URL if you chose a different port:

```sh
npm run diagnose -- http://127.0.0.1:4329/ city town state
```

Each invocation opens a **fresh** Chrome or Chromium session and prints
JSON. Set `CHROME_PATH` if the browser is not detected.

To [inspect the game already open](skills/repotown/references/city.md#debugging) in a WebMCP browser,
call `repotown_city_state` to list viewers, then `repotown_city_query` with
`{"what":"entities","kind":"pull"}`. Both tools are read-only. In v0.0.1,
add `?diagnose` to expose them; that release does not include the Chrome CLI.

## Multiplayer and live repositories

`npm run serve -- --multiplayer` hosts one shared city without a room. Open the
printed `play:` URL yourself and send the `join:` link to other players on
your network. Everyone plays the same simulation as an equal player in a
desktop browser. See [Shared multiplayer](skills/repotown/references/city.md#shared-multiplayer).

`npm run serve -- --room` starts a separate phone listener. Open the **private**
presenter URL, click the joined count and share only the join QR or code.
Phones can join as `mona` or `ducky` without GitHub access.
See [Rooms](skills/repotown/references/room.md).

To embed the game, serve `public/` as the web root, including `engine/modules/`
and `engine/assets/`. Use a [module script](skills/repotown/references/city.md#loading)
and a sized container.
If the host already has a room, pass it directly:

```js
import RepoTown from "./engine/city.js";

const game = RepoTown.mount(container, {
  data: RepoTown.emptyCity(),
  room: window.RepoTownRoom,
});
// When the host removes the game:
game.destroy(); // releases the game channel, not the room
```

Live access is opt-in. `npm run serve -- --city-read --city-repo OWNER/REPO`
uses your signed-in GitHub CLI. **`--city-write` makes real changes** and
cannot be combined with rooms. The separate `--room --city-tasks` mode
allows the presenter to start billable cloud tasks. Keep token URLs private.

For a hosted simulation behind HTTPS, `--hosted --hosted-url https://town.example`
requires GitHub App OAuth and an explicit numeric user ID allowlist. It never
exposes local live/room capabilities. See
[hosted setup](skills/repotown/references/city.md#hosted-github-app-sign-in)
and the [authentication specification](skills/repotown/references/hosted-auth-spec.md).

## Design, modify, and give feedback

Install the RepoTown agent skill from the project where you want to use it:

```sh
gh skills install githubnext/repotown repotown --pin main
```

GitHub CLI installs it under `.agents/skills/repotown/` for Copilot. The entire design
handbook and runtime downloader are copied there, so you can use the
instructions without a RepoTown checkout. Ask your agent to use the installed
skill, or follow the guides directly:

| Goal | Start here |
| --- | --- |
| Run or embed a released game | [Download and verify the runtime](skills/repotown/SKILL.md#run-or-embed-the-latest-runtime) |
| Design a scenario, map, or NPC cast | [Design a scenario](skills/repotown/references/design.md#design-a-scenario) and the [engine manual](skills/repotown/references/city.md) |
| Change mechanics, rendering, or NPC behavior | [Clone, modify, and playtest the engine](skills/repotown/references/design.md#modify-the-engine). Submit a PR from your branch or fork to share a patch. |
| Report a bug or missing guidance | [Reflect and prepare feedback](skills/repotown/references/reflection.md), then share a minimal, anonymized repro on [RepoTown Issues](https://github.com/githubnext/repotown/issues). |

Pin `main` because GitHub CLI otherwise prefers a release tag that may
predate the skill. Use a commit SHA for a reproducible install, or
`gh skills install /path/to/repotown repotown --from-local` to test your
checkout. The downloader independently resolves the latest runtime release.

## Credits

RepoTown started from the MIT-licensed City engine in
[githubnext/cracktro](https://github.com/githubnext/cracktro/tree/96048f87f2f3be1d0ea5dd39d6ae5b8c26d4cdcb/skills/cracktro).
It does not load the presentation runtime. See [LICENSE](LICENSE).
