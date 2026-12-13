# Dashboard analytics spike: current foundation

Status: incomplete. This records the implemented foundation, not a dashboard
feature. Dashboard contributions, overlay rendering, Clover authoring,
diagnostic endpoints and live simulation integration are not implemented.

## Compatibility decision

The experimental `repotown.dev/v1alpha1` JSON schema retains Perses'
`kind: Dashboard`, `metadata.name`, `spec.display`, `spec.panels`,
`kind: Panel`, `spec.plugin`, `spec.queries`, and `kind: Grid` layout with
panel `$ref`s. See the [Perses Dashboard API](https://github.com/perses/perses/blob/main/docs/api/dashboard.md).
RepoTown adds `apiVersion`, `TableQuery` and `RepoTownSQLQuery` with an SQL
string and a query id. Plugin configuration supports `unit`, `decimals`,
`valueField`, `timeField`, `seriesField`, and labeled table `columns` where
appropriate. It recognizes `Stat`, `TimeSeriesChart` and `Table` names; this
does not imply that any visualization has been implemented. Dashboard project,
datasources, links, list variables, refresh interval, timezone and other
Perses plugins are not supported by this schema. `TextVariable` declarations
bind named SQL parameters; `range_start` and `range_end` are reserved numeric
parameters in simulation seconds. `spec.duration` accepts integer seconds,
minutes, hours or days (such as `5m`), interpreted against simulation time
rather than wall time. The schema version is independent of Perses. YAML and
arbitrary plugin execution are not supported.

The schema and the worker's `validateDashboard` operation are experimental:
they are not yet a `contributes` point or a public authoring interface.
The validator additionally requires unique query ids within each panel, valid
and unique panel references, one layout item per panel, non-overlapping items
and a 12-column grid.

For example, the worker can validate this definition:

```json
{
  "apiVersion": "repotown.dev/v1alpha1",
  "kind": "Dashboard",
  "metadata": { "name": "community" },
  "spec": {
    "display": { "name": "Community" },
    "panels": {
      "open-pulls": {
        "kind": "Panel",
        "spec": {
          "display": { "name": "Open pull requests" },
          "plugin": { "kind": "Stat", "spec": { "unit": "pulls", "decimals": 0 } },
          "queries": [{
            "kind": "TableQuery",
            "spec": { "plugin": {
              "kind": "RepoTownSQLQuery",
              "spec": { "id": "count", "query": "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'" }
            } }
          }]
        }
      }
    },
    "layouts": [{
      "kind": "Grid",
      "spec": { "items": [{
        "x": 0, "y": 0, "width": 4, "height": 2,
        "content": { "$ref": "#/spec/panels/open-pulls" }
      }] }
    }]
  }
}
```

## Worker and query experiment

The existing UI worker now accepts an internal `repotown.analytics/1`
protocol. It validates dashboards and compiles SQL using the existing query
module. A viewer-scoped runtime shares identical SQL queries, tracks their
table dependencies, invalidates cached results when those tables change, and
returns snapshots at one explicit revision. A caller must supply table patches;
the protocol is not connected to the simulation or UI. Cached query results
are copied before returning them. Missing input tables are errors, not empty
tables. Worker teardown removes the viewer's runtime. Experimental dashboard
installation compiles every query before replacing an existing definition;
failed reloads retain the prior one. Dashboard snapshots and ordinary
subscriptions share that same query cache. Definition revisions are monotonic
within a worker runtime, including after removal and reinstallation. The
worker can also validate and replace an extension's entire dashboard set
atomically, but extension installation does not yet invoke that operation.
Discovery and panel inspection return the stored definition, original SQL,
compiled GHQL and table dependencies. Snapshots identify the simulation,
generation, state revision and simulation time; results include worker-derived
column types, units, missing/empty indicators, errors and evaluation freshness.
The same snapshot includes worker-prepared panel data: formatted stat values,
labeled table cells, and time-sorted chart points with a shared normalized
domain. A time-series panel clips points to its simulation-time range and
represents missing values as gaps. These data structures have not yet been
connected to renderers.
Variable and time-range changes have a separate context revision and preserve
compatible values across definition reloads. A worker-side `observations` SQL
table exposes retained metric samples for time-window and `TIME_BUCKET`
queries; metric collectors cannot query observation history.
These operations are not yet reachable from the existing diagnostic endpoints.

An explicitly registered scalar aggregate metric samples on supplied
simulation-state updates, including when there are no query subscribers.
Samples are taken at the first state at or after the next interval; missed
intervals are not filled or interpolated. A paused clock does not advance
sampling. Missing or invalid data is recorded as null with an error; an empty
numeric aggregate is null without an execution error. Reset clears state and
samples, increments a generation and preserves definitions. Compatible metric
re-registration retains samples; a changed query or sampling policy clears
them. This is not yet attached to the world's clock or reset lifecycle.

The prototype bounds each viewer to 16 dashboards with at most 32 dashboard
queries in total, 32 other subscriptions, 16 metrics, 1,024
samples per metric, 256 samples per history request, 10,000 rows per table and
result, 50,000 cells and 64 series per presented panel, and one selected
aggregate per historical metric. A state patch is
limited to 500,000 JSON nodes, depth 12, 16,777,216 UTF-16 code units of text,
and 65,536 code units per string. SQL itself bounds
aggregate input at 10,000 matching rows. These bounds do not yet constitute a
complete CPU budget or cancellation mechanism: a running synchronous query
cannot be interrupted.

## Architectural findings and remaining decisions

* `RepoTown.view` normally creates a world on the UI thread; `spawn()` is an
  optional worker-hosted city server, not a universal simulation worker.
  The existing UI worker is therefore used for this isolated experiment.
* Extension installation and reload, Planetarium persistence and Clover's
  proposal validation currently use synchronous manifest validation. Atomic
  worker-validated dashboard activation needs an explicit asynchronous
  lifecycle spanning those interfaces; simply adding a schema point would
  falsely report invalid reloads as installed.
* `world.time` and `world.frame` exist, but the prototype is not subscribed to
  world changes. Repository history and event logs are separate from the
  experimental metric sampler.
* The simulation currently caps normalized people at 64 and entities at 2,000
  (`src/engine/catalog.js`). The requested 100/1,000/5,000-NPC town benchmarks
  cannot be run against that model without separately changing its limits.
* No end-to-end scalability or worker-selection conclusions can be drawn yet.
  Benchmark real simulation throughput, state transfer, rendering, reloads and
  concurrent diagnostics before choosing a separate worker or incremental
  evaluation. The present dependency-aware cache is only a starting point.

## Synthetic worker microbenchmark

One exploratory run on headless Chromium 159, Linux, reporting two logical
CPUs, used 100, 1,000 and 5,000 synthetic `people` rows. The opt-in
`node --test test/analytics.bench.mjs` measures the same worker protocol.
These are **not simulated NPC populations** and do not measure town
throughput, UI responsiveness, rendering, worker memory, CPU utilization or
concurrent diagnostics. The table shows medians of 12 measured samples after
three warm-ups; all values are milliseconds and include worker messaging.
The active and shared columns each include a state patch and a snapshot.

| Rows | State only | Registered, closed | Active snapshot | Four shared subscribers | Definition reload |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 0.2 | 0.1 | 0.4 | 0.2 | 0.2 |
| 1,000 | 1.0 | 1.1 | 1.8 | 1.7 | 0.2 |
| 5,000 | 5.4 | 7.5 | 7.0 | 8.9 | 0.2 |

This short run is noisy and does not establish a performance threshold or justify an
architecture decision. During each four-subscriber snapshot, the first query
evaluation is shared by the remaining three. More representative benchmarks
must exercise the actual simulation and all requested conditions.

Further work must implement the contribution and approval lifecycle, worker
state transport with backpressure, variable/time-range semantics, consistent
dashboard snapshots and diagnostics, three accessible renderers, URL state,
Clover integration, browser tests and the requested comparative benchmarks.
