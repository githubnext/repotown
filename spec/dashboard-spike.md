# Dashboard analytics spike

Status: experimental and incomplete. Dashboard and metric contributions,
worker-backed snapshots, a dashboard overlay and Clover proposal validation
are implemented. A browser scenario exercises Clover proposal, player approval,
reload, invalid-definition recovery and repair. Historical sampling is not
deterministic under worker backpressure, and comparative performance
requirements have not yet been fully verified.

## Compatibility decision

The experimental [TownSignal schema](../src/engine/ui/dashboard.schema.json)
(`repotown.dev/v1alpha2`) borrows the flat `panels` array and SQL `targets`
from [Grafana Classic](https://grafana.com/docs/grafana/latest/visualizations/dashboards/build-dashboards/view-dashboard-json-model/#classic-model).
It is not a Grafana import or a connection to a Grafana server. RepoTown
uses the contribution ID as dashboard identity, stable string panel IDs
and array order for the dock. Omit `gridPos`, datasources, plugins and
Grafana macros. Each target's `rawSql` runs in the RepoTown worker, and
its `refId` identifies the query in results.

Use `stat`, `timeseries`, `line`, `logline`, `scatter`, `bar`, `histogram`,
`boxplot`, `activity` or `table`. Optional panel `options` support
`unit`, `decimals`, `valueField`, `timeField`, `xField`, `seriesField`, `xUnit`, histogram `bins`,
bar and box plot `meanInterval`, activity `bucket`, `rows`, `aggregate` and `tone`, and labeled table
`columns` where appropriate. A `variables` entry binds a
named SQL parameter with `{ "name": "state", "value": "open" }`; set
`constant: true` to prevent overrides. `range_start` and `range_end` are
reserved numeric parameters in simulation seconds. `duration` accepts
integer seconds, minutes, hours or days (such as `5m`, default `1h`),
interpreted against simulation time rather than wall time.

Every SELECT in a panel must return the configured fields: `value` for
stats, histograms and box plots, `time` and `value` for time series, `x` and `value`
for lines and scatter plots, `label` and `value` for bars (or their configured aliases), the
optional series field, and any explicitly listed table columns. A binding
error identifies the query and missing column before activation.

The [chart example](../public/examples/charts-dashboard.json) uses numeric
axes independent of simulation time. `logline` scales positive values in
base 10 without changing the readings. Bars use a shared zero baseline.
With `meanInterval`, bars group independent samples by label and show
the mean with 95% bootstrap whiskers on the same scale.
Each histogram target bins non-null samples over its own range. Box plots
use a common scale across targets and groups, with min/max whiskers and
optional bootstrap intervals for the mean. See the
[authoring guide](../skills/repotown/references/contributes.md#dashboards-and-metrics)
for defaults and boundary rules.

`activity` buckets rows by simulation time into a contribution graph. It
counts rows, sums or takes the maximum `value`, or adds counter increases
(`aggregate: "increase"`), and shades each cell by quartile of the busiest
cell.

`timeseries` optionally accepts RepoTown's `options.transform: "rate"`: the
worker divides each nonnegative counter increase by elapsed simulation
seconds. The first point, a missing value, a duplicate timestamp or a
decreasing counter produces a gap; no interpolation is performed. The
community example uses the change in the current merged-PR count as an
approximation of merge throughput, not an event-based merge counter.

SQL supports bounded non-aggregate arithmetic projections (`+`, `-`, `*`,
`/`) and `CASE WHEN ... THEN ... ELSE ... END`, for example
`SELECT CASE WHEN state = 'open' THEN health * 2 ELSE 0 END AS score FROM pulls`.
Computed projections require `AS`; their `ORDER BY` fields must be selected.
Null arithmetic produces null and division by zero is an error. Aggregate
arguments may themselves use arithmetic and `CASE`, for example
`SUM(CASE WHEN state = 'open' THEN health * 2 ELSE 0 END) AS score`.
Computed output projections cannot yet be combined with aggregate columns in
the same select.
Existing `WHERE`, aggregate and grouping restrictions still apply.

The schema and the worker's `validateDashboard` operation are experimental.
The validator requires 1–32 panels with unique IDs and 1–8 targets per
panel with unique `refId` values. A ref such as `A` can recur in another panel.

For example, this is a dashboard `view` in a `dashboards` contribution:

```json
{
  "apiVersion": "repotown.dev/v1alpha2",
  "title": "Community",
  "panels": [{
    "id": "open-pulls",
    "title": "Open pull requests",
    "type": "stat",
    "options": { "unit": "pulls", "decimals": 0 },
    "targets": [{
      "refId": "count",
      "rawSql": "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'"
    }]
  }]
}
```

## Worker and query experiment

The existing UI worker now accepts an internal `repotown.analytics/1`
protocol. It validates dashboards and compiles SQL using the existing query
module. A viewer-scoped runtime shares identical SQL queries, tracks their
table dependencies, compares bounded state patches in the worker and
invalidates cached results only when a dependency changes, and
returns snapshots at one explicit revision. The viewer sends coalesced world
state to the worker while analytics contributions are installed. Cached query results
are copied before returning them. Missing input tables are errors, not empty
tables. Worker teardown removes the viewer's runtime. Experimental dashboard
installation compiles every query before replacing an existing definition;
failed reloads retain the prior one. Dashboard snapshots and ordinary
subscriptions share that same query cache. Definition revisions are monotonic
within a worker runtime, including after removal and reinstallation. The
worker stages one extension replacement at a time. The registry rechecks
shared resources after validation and commits the staged plans only after
UI activation and any Clover save succeed. Discarding a staged replacement
leaves the prior definitions, context and observations intact. The minimap
and worker use the same city row projection, including attention rules,
busy status, feature-level health and debt/interest levels.
Dashboard discovery reports supported schema versions, visualization types
and each contribution's extension identifier. Metric discovery reports its
extension, numeric value type and aggregate column. Discovery and panel inspection return the stored definition, original SQL,
compiled GHQL and table dependencies. Inspection and snapshots refresh the
same simulation-time window before returning GHQL. Snapshots identify the simulation,
generation, state revision and simulation time; results include worker-derived
column types, units, missing/empty indicators, errors and evaluation freshness.
`simulationStateRevision` identifies the captured world frame and model
version; `revision` is the worker's strictly increasing transfer sequence and
may advance on repeated inspection of the same state.
The same snapshot includes worker-prepared panel data: formatted stat values,
labeled table cells, bar endpoints, histogram counts, box plot summaries and x-sorted points with a shared normalized
domain. A time-series panel clips points to its simulation-time range and
represents missing values as gaps. The overlay renders those datasets.
Line, log-line, scatter and time-series panels have a **View distribution**
disclosure for the plotted y samples, with raw readings for fixed XY plots.
Box plots and histograms have **View data** for summaries or bin counts.
Bars label each value directly. Mean bars with whiskers put sample counts
and interval limits under **View data**.
For raw time-series observations, add a `table` panel.
Dashboards open only as a compact, non-modal column docked beside the town,
below the HUD and above the minimap, legend or ticker, so the map stays
interactive; the header can expand it to full size. `dock` (`left` or `right`,
default right) picks the side. The title is a minimap-style disclosure toggle
that collapses the column to its title, and `dashboardCollapsed=1` keeps that
state in the URL. Each dashboard has a named toggle on its configured dock side;
the active toggle or Escape closes it. A stepped slider sets the time range
when a panel or SQL parameter uses simulation time.
Variable and time-range changes have a separate context revision and preserve
compatible values across definition reloads. A worker-side `observations` SQL
table exposes retained metric samples for time-window and `TIME_BUCKET`
queries; metric collectors cannot query observation history.
The existing read-only diagnostics expose these operations, including snapshots
of dashboards that are not open. Performance diagnostics report cumulative
query time, cache hits and misses, invalidations, retained sample capacity,
and the latest snapshot's row count, worker preparation time and in-worker
clone time. Clone time is not the browser's message serialization time.

An explicit `offset` on `dashboardSnapshot` requests a page of evaluated
query rows in declaration order rather than duplicate chart and table data.
The worker returns per-query totals, panel errors and a `nextOffset` (null at
the end). Pages are limited to 500 rows and 1 MiB of UTF-8 row JSON. Clover
uses these pages and checks the entire continuation against its 2 MiB HTTP
limit. Pages are live reads, not pinned snapshots; check simulation, generation,
state, context and definition revisions before combining results.

An explicitly registered scalar aggregate metric samples on supplied
simulation-state updates, including when there are no query subscribers.
Samples are taken at the first state at or after the next interval; missed
intervals are not interpolated. When at least one full interval is missed
between retained samples, a single null observation marks the gap at the
first missed time; its revision is null and its error identifies the missing
interval. Gap markers count toward the metric's retention capacity. A real
sample's `revision` is its per-metric observation number, not the transport
sequence. Inspection transfers never increment it. Reset or a changed
collector starts a fresh sequence.
A paused clock does not advance
sampling. Missing or invalid data is recorded as null with an error; an empty
numeric aggregate is null without an execution error. Reset clears state and
samples, increments a generation and preserves definitions. Compatible metric
re-registration retains samples; a changed query or sampling policy clears
them. The viewer detects backward-moving simulation time as a reset.

The state bridge coalesces updates while the worker is busy. Consequently
sampling can miss simulation states and depends on message scheduling,
particularly at accelerated speed or during manual time advances. Historical
results are therefore **not yet deterministic** across equivalent runs.
Diagnostic snapshot requests force a state transfer without collecting a
sample, but contention with normal transfers can still affect which states are
sampled. Do not rely on this prototype for replay-grade history until
sampling is tied to deterministic simulation steps.

The prototype bounds each viewer to 16 dashboards. Only the docked dashboard
runs its queries, so each dashboard may contain at most 32 queries; installed
dashboards do not share that budget. It also allows 32 other subscriptions, 16 metrics, 1,024
samples per metric, 256 samples per history request, 10,000 rows per table and
result, 50,000 cells and 64 series per presented panel, and one selected
aggregate per historical metric. A state patch is
limited to 500,000 JSON nodes, depth 12, 16,777,216 UTF-16 code units of text,
and 65,536 code units per string. SQL itself bounds
aggregate input at 10,000 matching rows and limits `LIKE` matching to one
million comparison steps per table filter or computed projection. Each viewer sends at most one
analytics request to the worker at a time and permits 64 ordinary outstanding
requests plus one reserved lifecycle slot for activation or disposal.
Cancellation removes requests that have not been sent; it stops
waiting for an in-flight request but cannot interrupt a synchronous query
already executing. These bounds do not yet constitute a complete CPU budget.

## Architectural findings and remaining decisions

* `RepoTown.view` normally creates a world on the UI thread; `spawn()` is an
  optional worker-hosted city server, not a universal simulation worker.
  The existing UI worker is therefore used for this isolated experiment.
* Analytics extensions have asynchronous activation (`handle.ready` and
  `handle.reload`); invalid definitions leave the previous definition active.
  Clover proposals are validated in a Node worker and still require player
  approval. Repository history and event logs remain separate from metric samples.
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

## Running-town exploratory benchmark

`node --test test/dashboard-town.bench.mjs` measures the example dashboard in
a 64-person synthetic town, the current model maximum. One headless Chrome run
on Linux using software WebGL produced these medians (eight measured
iterations after two warm-ups, milliseconds):

| Condition | Median |
| --- | ---: |
| No dashboard, 0.2 s simulation advance and one animation frame | 156.8 |
| Registered, closed, same advance | 144.1 |
| Open, same advance | 152.3 |
| Open, 5 s accelerated advance | 341.0 |
| Open, advance plus four concurrent diagnostic snapshots | 196.8 |
| Diagnostic snapshot retrieval | 3.1 |
| Dashboard reload | 9.4 |

Initial extension activation took 22.2 ms. The final snapshot serialized to
12,058 bytes, with nine retained observations for the open-PR metric and
cumulative worker cache statistics of 671 hits and 93 misses. These measurements include simulated
work, browser scheduling and software rendering where indicated; the apparent
variation between conditions is substantial. They do not
isolate worker CPU, message serialization, memory, or responsiveness and
cannot support a scaling or worker-selection decision. The accelerated run
also reflects the sampling limitation described above. Requested populations
above 64 remain unsupported by the simulation.

Further work must make historical sampling deterministic and independent of
inspection, expand accessibility coverage across themes, support the remaining
requested SQL expressions, and run the
requested comparative benchmarks. A synchronous query already executing in
the worker cannot yet be interrupted.
