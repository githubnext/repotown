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

For offline historical research, open `studies.html#calibration-reconstruction`.
Run `node scripts/study.mjs reconstruct synthetic --out frozen.json`, then
`node scripts/study.mjs reconstruct synthetic --score frozen.json --aggregate --out results.json`
in the runtime root. Import only `results.json` in the dashboard. Keep
receipts, worker files and freezes private. See `spec/empirical/reconstructed-enterprise.md`
in the runtime for the import schema and evidence limits.

For the v0.0.1 layout, which has `serve.mjs` at the archive root, run
`node serve.mjs --port 0` instead. Open the printed `preview:` loopback URL
in a WebGL browser. For local `gh aw` model discovery, use the private
`models:` link when available. Never share links containing local keys.

To discover [NPC playbooks](playbooks.md#author-a-portable-playbook), launch
the server **from the project checkout** instead, using the absolute path to
the runtime's `src/runtime/serve.mjs`. It reads `.repotown/playbooks/*.json`
from that Git root at startup. Open the private `models:` or `clover:` link
and choose **Creative**. Each playbook has a tile in town. Click the empty
**+** table to design a new one or select a resident to assign work.
No Copilot SDK is needed. The plain preview also supports manual **Import**.

The default game needs no npm install. If `--help` lists `--copilot-sdk`,
follow the [Clover console setup](city.md#clover-console) to add the optional
local GitHub assistant. Open the private `clover:` link rather than the
plain preview URL and do not share it. The archive does not bundle the
Copilot SDK.

## Forward simulated OpenTelemetry

Simulation data stays local by default. To try a dedicated OTLP/HTTP JSON
receiver on loopback, set an endpoint **and** pass `--forward-otel`:

```sh
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 \
  node src/runtime/serve.mjs --port 0 --forward-otel
```

Open the private `otel:` link, not `preview:`. It starts the synthetic demo
with the Observability Center enabled. For another synthetic scenario,
change the query before the `#` and keep the fragment private. The page
removes the key on load and does not save it. Reload to stop forwarding;
reopen the private link to start again. Only use synthetic data you intend
to send: repository, workflow, component and model names can appear in
attributes. This mode is for local single-player simulations, not hosted
sessions, real repositories, rooms, multiplayer or Copilot canvas.

The server appends `/v1/traces`, `/v1/metrics` and `/v1/logs` to the base
endpoint. `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT`, `_METRICS_ENDPOINT` and
`_LOGS_ENDPOINT` (same prefix) override it with complete URLs. Without a
base URL, only signals with explicit endpoints are sent. Use HTTPS outside
loopback; URL credentials and redirects are not supported. Collector URLs
and headers stay on the server.

- `OTEL_EXPORTER_OTLP_PROTOCOL` must be `http/json` if set.
- `OTEL_EXPORTER_OTLP_HEADERS` accepts comma-separated `name=value`
  pairs with percent-encoded values. `OTEL_EXPORTER_OTLP_TIMEOUT` is in
  milliseconds (1–60000, default 10000). Signal-specific settings such as
  `OTEL_EXPORTER_OTLP_LOGS_HEADERS` take precedence.
- `OTEL_TRACES_EXPORTER=none` (likewise metrics or logs) excludes that
  signal. `OTEL_SDK_DISABLED=true` disables forwarding entirely.

The page checks once a second for new retained signals, including simulated
collector health. Batches are best effort, without retries or backfill of
expired records. As in the local downloads, resources carry
`repotown.simulated=true`, service names identify simulated services, and
timestamps use the simulated epoch, **not** wall time. Use a receiver that
accepts historical data. This is separate from hosted OTLP/gRPC server
health and authentication telemetry.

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
