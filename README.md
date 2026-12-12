# RepoTown

Play a GitHub repository as a full-screen WebGL city. Issues become lots,
pull requests become buildings, and workflows move work through factories.
The starting town is a simulation. You can build, file issues and merge pull
requests without touching GitHub.

![A RepoTown city simulation](screenshots/repotown.png)

## Play

Use Node.js 22.12+. From a **source checkout**, `npm start` builds the
browser bundle and starts the server. No `npm install` is needed.

From an **unpacked [runtime release](https://github.com/githubnext/repotown/releases)**,
run `node serve.mjs`. Download `repotown-runtime-<tag>.tar.gz`, not the
automatically generated source archive.

Open **http://127.0.0.1:4329/** in a WebGL browser. No package installation,
account or network connection is required for local play. Use `--port 0`
to pick an available port. For the direct `node serve.mjs` commands below,
run `npm run build` first if working from source.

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

Agents can [inspect the running game](city.md#debugging) without a URL flag.
In a WebMCP browser, call `repotown_city_state` to list viewers, then
`repotown_city_query` with `{"what":"entities","kind":"pull"}`. Both tools
are read-only. The runtime also includes a Chrome diagnostics CLI.

## Multiplayer and live repositories

`node serve.mjs --multiplayer` hosts one shared city without a room. Open the
printed `play:` URL yourself and send the `join:` link to other players on
your network. Everyone plays the same simulation as an equal player in a
desktop browser. See [Shared multiplayer](city.md#shared-multiplayer).

`node serve.mjs --room` starts a separate phone listener. Open the **private**
presenter URL, click the joined count and share only the join QR or code.
Phones can join as `mona` or `ducky` without GitHub access. See [Rooms](room.md).

To embed the game, serve `public/` as the web root and load `engine/city.js`
in a page with a sized container.
If the host already has a room, pass it directly:

```js
const game = RepoTown.mount(container, {
  data: RepoTown.emptyCity(),
  room: window.RepoTownRoom,
});
// When the host removes the game:
game.destroy(); // releases the game channel, not the room
```

Live access is opt-in. `node serve.mjs --city-read --city-repo OWNER/REPO`
uses your signed-in GitHub CLI. **`--city-write` makes real changes** and
cannot be combined with rooms. The separate `--room --city-tasks` mode
allows the presenter to start billable cloud tasks. Keep token URLs private.

For a hosted simulation behind HTTPS, `--hosted --hosted-url https://town.example`
requires GitHub App OAuth and an explicit numeric user ID allowlist. It never
exposes local live/room capabilities. See [hosted setup](city.md#hosted-github-app-sign-in)
and the [authentication specification](hosted-auth-spec.md).

See the [engine manual](city.md) for game authoring, history and live modes,
and [contributing](CONTRIBUTING.md) for source builds, tests and releases.

## Agent skill

The [RepoTown skill](skills/repotown/SKILL.md) gives coding agents instructions
for using the game. In this repository, read it before making changes and use
the source checkout. In another project, install the skill there and follow its
instructions to download and verify the latest runtime before running or
embedding RepoTown; the skill itself contains no game code:

```sh
gh skills install githubnext/repotown repotown
```

GitHub CLI prefers the latest release. If that release predates the skill, use
`--pin <commit-sha>` with a commit containing the skill. While developing the
skill, install it from a local checkout with
`gh skills install /path/to/repotown repotown --from-local`.

## Credits

RepoTown started from the MIT-licensed City engine in
[githubnext/cracktro](https://github.com/githubnext/cracktro/tree/96048f87f2f3be1d0ea5dd39d6ae5b8c26d4cdcb/skills/cracktro).
It does not load the presentation runtime. See [LICENSE](LICENSE).
