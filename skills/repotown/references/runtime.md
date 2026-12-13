# Working with a verified RepoTown runtime

Run server and diagnostics commands from the extracted runtime root (or
the built checkout when developing RepoTown itself). This skill includes the
[engine manual](city.md) and [room manual](room.md). To match an older release,
use its own copies. Current archives keep them in
`skills/repotown/references/`; v0.0.1 has them at the archive root.

## Start a local game

If the runtime contains `src/runtime/serve.mjs`, run:

```sh
node src/runtime/serve.mjs --port 0
```

For the v0.0.1 layout, which has `serve.mjs` at the archive root, run
`node serve.mjs --port 0` instead. Open the printed `preview:` loopback URL
in a WebGL browser. For local `gh aw` model discovery, use the private
`models:` link when available. Never share links containing local keys.

The default game needs no npm install. If `--help` lists `--copilot-sdk`,
follow the [Clover console setup](city.md#clover-console) to add the optional
local GitHub assistant. Open the private `clover:` link rather than the
plain preview URL and do not share it. The archive does not bundle the
Copilot SDK.

## Run the loopback server in AWF

From a trusted checkout or unpacked runtime, review `.repotown/awf.json` and run:

```sh
node src/runtime/serve.mjs --awf --port 0
```

**Desktop only.** AWF does not work inside a microVM. Use a Linux desktop
with local Docker/runc, Compose v2, a system installation of Node.js
24+, and [Agentic Workflow Firewall](https://github.com/github/gh-aw-firewall)
(`awf` on `PATH`). AWF must support `--config`, `--home`, `filesystem.allowWrite`
and [private host directories](https://github.com/github/gh-aw-firewall/blob/main/docs/mount-policy.md#trusted-host-socket-directories).
The last check requires host root privileges and a supported filesystem.
Do not run unreviewed code or policies with those privileges. An unsupported
setup stops the launch; RepoTown never retries outside AWF.

RepoTown passes the current directory's `.repotown/awf.json` directly to
`awf --config`. AWF alone parses and validates the file. In the shipped
example, `apiProxy.targets.copilot.host` selects the Copilot gateway
upstream, `network.allowDomains` controls direct egress, and
`filesystem.allowWrite` narrows writable mounts (none by default). Use
AWF's `container.mounts` for additional trusted inputs. Keep credentials out
of the file. RepoTown marks the host `.repotown` directory private so AWF
rejects overlapping mounts, even read-only ones.

The guest has a fresh home, a disposable copy of the runtime and,
with `--copilot-sdk`, installed dependencies and copies of skill declarations.
It does not get the checkout or host `gh` login. Checkout-based workflow edits
and Planetarium persistence are unavailable. For live city access set `GH_TOKEN`
with the permissions needed for the chosen mode. For Clover set
`COPILOT_GITHUB_TOKEN` for AWF's API proxy and a separate read-only `GH_TOKEN`
for GitHub tools. Unlike the Copilot credential, `GH_TOKEN` is guest-visible.

Open the printed loopback link as usual. A private Unix socket relays browser
traffic without opening a host network route for the guest. `--room`,
`--multiplayer` and `--hosted` need other listeners and cannot use `--awf`.

## Embed in another project

For releases with `public/`, use that directory as the web root.
Keep `engine/city.js` with its adjacent `modules/` and `assets/` directories.
In a browser module, `import RepoTown from "./engine/city.js"` and call
`RepoTown.mount(container, { data: RepoTown.emptyCity() })` in a sized container.

To [extend the HUD and minimap](design.md#design-a-hud-extension), serve the
bundled JSON files as `application/json` and allow same-origin module workers.
Check the release's `engine/modules/ui/hud.json` for examples supported by
that build. Pass your own manifests in `extensions`; do not edit the bundle.

For v0.0.1, use the `engine/` directory from the archive root. Load
`engine/city.js` as a classic script and use the global `RepoTown`. Serve
only the game files you embed, not the extracted server code.

## Inspect the city

In the open page, `RepoTown.diagnostics()` lists mounted cities and
`RepoTown.query("town", { what: "state" })` inspects the city with ID `town`.
For native module embeds, use the same `RepoTown` import as the game.

Releases containing `src/runtime/diagnose.mjs` can also inspect a fresh
Chrome session. Leave the server running and substitute its `preview:` URL:

```sh
node src/runtime/diagnose.mjs http://127.0.0.1:4329/ city town state
```

Set `CHROME_PATH` if Chrome or Chromium is not detected. The Chrome CLI is
not included in v0.0.1; use the in-page tools. See **Debugging** in the
[engine manual](city.md#debugging) for deterministic stepping and PNG captures.
