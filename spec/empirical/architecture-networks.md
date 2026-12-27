# Synthetic software architectures and structural exposure

Use the [generator](../../src/engine/software/generate.js) to hold a set of
feature requests fixed while changing who supplies a dependency or how it
crosses a boundary. The [metrics](../../src/engine/software/metrics.js)
measure the resulting structure, **not** the effort to change it. No repository,
registry or model service is queried. The distributions below are experimental
inputs, not empirical fits or recommendations.

```js
import { generateArchitecture } from "./src/engine/software/generate.js";
import { architectureMetrics } from "./src/engine/software/metrics.js";

const matched = { seed: 7, count: 1000, distributions: { coverage: [.4, .8], debt: [0, 0, 30] } };
for (const archetype of ["modular", "layered", "microservices"]) {
  const graph = generateArchitecture({ ...matched, archetype });
  const { depth, propagationCost, diagnostics } = architectureMetrics(graph);
  console.log({ archetype, depth, propagationCost, diagnostics });
}
```

## Matched inputs

`generateArchitecture()` returns a version-1 JSON snapshot suitable for
`game.simulation.architecture`. Defaults are `seed: 1` (uint32), `count: 100`
(1–100,000), `archetype: "modular"` and `distributions: {}`. Component `c-i`
offers `feature-i` with the same request, response and behavior contract at
`1.0.0` in every archetype. Dependencies require the provider's feature and
`^1.0.0`. A component can delegate or duplicate an implementation responsibility
without changing this public feature inventory.

For a controlled comparison, match count, seed, request sequence, actor
profiles and all non-treatment inputs. Each trait has its own random stream:
changing coverage, for example, does not redraw sizes, owners or edges.
Compare by seed, not by treating adjacent components as independent trials.
Equivalence here means **the same advertised features and contracts**, not
identical runtime interactions or equivalence of executable programs. Changing
count changes the feature inventory. No archetype is assigned a quality,
productivity or maintenance multiplier.

Put components in rows of width `floor(sqrt(count))`. Each column is a
logical region with a team and domain; each row is a layer. Ordinary
dependencies select distinct earlier components, so only the optional
reciprocal links introduce cycles. Local calls use `flow`, remote calls
`request`, each with behavioral probability .5. A behavioral link is not
an extra structural dependency.

| Archetype | Construction |
| --- | --- |
| `modular` | Single repository and deployment; modules favor their own region. |
| `layered` | Providers come only from the immediately preceding row. |
| `legacy` | More outgoing slots, cross-region choices and reciprocal dependencies. |
| `core-periphery` | Only the first row of APIs supplies dependencies, including earlier APIs in the core. |
| `plugin` | Packages depend on host extension interface `c-0`. The host invokes the plugins, reversing the structural arrows. |
| `microservices` | Each component is a service with a distinct repository and deployment. Service contracts are linked by `call`. |
| `event-driven` | First-row schemas are structural providers. The first user of each schema in descending index order publishes events to its other users, not to the schema. |
| `shared-library` | Libraries occupy the first row and re-export earlier libraries. Packages first seek a library, then may also import other packages. |
| `generated` | A region can expose a shared interface in its first row. Generated clients prefer this facade and re-expose its contract, or inline work instead. |
| `mixed` | A module can move into its own service. Service/module boundaries use `interface`. Raise `migration` with the same seed to keep all earlier moves and migrate more components. |

### Distributions

A value is a number or a nonempty array of up to 1,024 numbers. Draws are
uniform with replacement; repeat a value to increase its weight. Fractions
are in [0, 1]. Each row is sampled per component unless noted.

| `distributions` key | Default and meaning |
| --- | --- |
| `count` | Overrides the top-level count; draw once per graph. |
| `size` | 80, 200, 500, 1,200 LOC; integers 0–10⁹. Complexity proxy is size divided by 50, rounded up. |
| `fanIn`, `fanOut` | Incoming capacity 100,000 (integer 0–100,000); outgoing slots 1, 2, 2, 3 (legacy: 4, 6, 8; integer 0–32). |
| `coupling` | Chance to seek another region for a slot: .1 modular/generated, .85 legacy, .5 otherwise. |
| `cycles` | Chance to add a reciprocal edge if both budgets allow it: .3 legacy, 0 otherwise. These edges can cross layers. |
| `cohesion`, `stability` | Declared cohesion .5, .75, 1 and interface stability .5, .75, .95. |
| `coverage`, `documentation` | Test coverage .25, .5, .75, 1; documentation .25, .5, .75. |
| `concentration` | 0. Probability to assign implementation to the first component of a 16-row block in the same column. |
| `debt` | 0. Deferred principal, integer 0–10,080 minutes. Zero creates no liability. |
| `frequency` | 1, 1, 2, 5. Relative change-frequency input, 0–10⁹; not an automatically scheduled edit. |
| `overlap` | .25. Chance to share the next component's owner on a ring, in addition to one's own. |
| `duplication` | .5 generated, 0 otherwise. Chance to take on a copy of the first proposed provider's work instead of that dependency. |
| `abstraction` | .5. Chance that a generated region has a shared interface. |
| `migration` | .5. Fractional threshold for converting a component to a service in `mixed`. |

Degree draws are budgets, not guaranteed degree sequences. Providers may
run out of capacity, be ineligible or already have been chosen. Each choice
probes up to 64 candidates from a seeded starting point. If a pool is
exhausted, an interior coupling probability permits the other pool; 0 and 1
forbid cross-region and same-region links respectively. Both directions of
a reciprocal dependency consume slots and incoming capacity. More than one
million structural edges is an error, not a silently truncated snapshot.

## Reading the measures

`architectureMetrics(graph, { maxVisits: 1_000_000 })` uses active
components and **structural** arcs only. It ignores retired endpoints,
behavioral events, co-change evidence, and measured work. Multiple dependency
kinds between the same ordered pair count once. A self-loop counts as one
arc, one incoming link and one outgoing link.

- `components` and `edges` count vertices and distinct directed arcs. `size`,
  `fanIn` (consumers per provider) and `fanOut` (providers per consumer)
  report `min`, `max`, `mean` and a value-to-count `histogram`, including
  isolates. Missing size defaults to zero.
- `coupling` is the fraction of arcs crossing logical regions. `cohesion`
  averages the component scores (default 1); this is an input proxy, not a
  method-level cohesion analysis. `interfaceSurface` counts advertised
  capabilities across active components.
- `modularity` uses the given regions, not a fitted partition. With `E` arcs,
  subtract `sum(inRegion * outRegion) / E²` from the within-region fraction.
  The sum uses total incoming and outgoing degree per region. A missing
  region defaults to the component ID. Empty denominators give zero.
- `stronglyConnectedComponents` counts all SCCs. `cycles` lists the IDs in
  each cyclic SCC (including singleton self-loops), **not** all simple cycles.
  `cyclicCore` is the largest cyclic SCC's component count, or zero. `depth`
  is the longest path in edges after collapsing SCCs.

Each visibility matrix **row** is a consumer `from`, each **column** a
provider `to`. A cell is marked for direct or transitive reachability,
including every diagonal cell. `propagationCost = reachablePairs / N²`,
where `N` is the active component count. A chain A → B → C marks six
of nine cells; multiple paths to C do not add cells. An empty graph returns
zero. To look for consumers potentially affected by changing C, read C's
**column**, not its row. Potential exposure neither requires an edit nor
predicts its cost. Compare actual adaptation, review and repair minutes
separately; see the [evidence review](architecture-literature.md).

## Work bounds and verification

No matrix is allocated. Iterative Kosaraju traversal builds a sparse SCC
graph in topological order. Each SCC has one visibility count weighted by
its membership. A single successor needs just one addition; branching
rows use a marked traversal so converging paths count once. Space is
`O(N + E)` and time is `O(N + E + maxVisits)` per analysis. The budget
counts logical SCC edge examinations for visibility only, even for reused
rows. On exhaustion `reachablePairs` and `propagationCost` are `null`,
`diagnostics.truncated` is true, and `diagnostics.visits` reports the cap.
Other metrics remain exact. Raise the nonnegative integer `maxVisits`
explicitly to retry; a missing result is not a zero or an estimate.

The last result is cached by graph identity, revision and budget, outside
serialized state. Treat unversioned inputs as immutable. Increment `revision`
on in-place edits, or supply a new graph. With unchanged active IDs and
order, revisions compare outgoing neighborhoods. Identical topology reuses
the SCC analysis. After an edge edit, only changed consumers and their
reverse-reachable ancestors need new visibility rows. Changing the active
population rebuilds the index. Ordinary simulation ticks need no closure.

```sh
node --test test/architecture-graphs.test.mjs
node test/architecture.bench.mjs
```

The [tests](../../test/architecture-graphs.test.mjs) check a dense oracle
against incremental revisions, matched workloads, empirical draws, contract
impact and long chains. The [benchmark](../../test/architecture.bench.mjs)
runs each size and topology in a fresh process with seed 7. It times
generation, analysis, 1,000 cache hits and removal of one dependency,
and prints peak process memory in KiB. The plugin star has an independent
exact check: reachable pairs equal nodes plus arcs. A smoke run produced
these reproducible structural results; timings depend on the host.

| Components | Modular edges | Modular visits | Modular PC | Plugin PC |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 199 | 1,465 | .097 | .0199 |
| 1,000 | 1,978 | 32,221 | .021258 | .001999 |
| 10,000 | 19,980 | 940,610 | .00588401 | .00019999 |
| 100,000 | 200,168 | 1,000,000 | capped | .0000199999 |

One run of the benchmark above on shared Linux x64, Node v26.13.1,
gave the following **modular / plugin** pairs. Times are wall milliseconds;
peak RSS is for the whole process, not the graph alone. The cache column
is the total for 1,000 reads with identity assertions. The edit removes
the first edge, increments the revision and remeasures. These are single
observations, not latency limits or a comparison of implementations.

| Components | Generate | Analyze | 1,000 cached | Edit | Peak KiB |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 2.66 / 2.29 | 2.64 / 3.40 | 5.74 / 0.38 | 0.48 / 0.37 | 61,920 / 55,372 |
| 1,000 | 18.45 / 24.52 | 17.72 / 3.92 | 2.02 / 0.37 | 8.56 / 15.32 | 72,532 / 68,868 |
| 10,000 | 104.98 / 110.07 | 71.06 / 43.34 | 0.44 / 0.34 | 53.34 / 40.42 | 120,708 / 116,760 |
| 100,000 | 806.36 / 553.74 | 516.41 / 219.51 | 0.32 / 1.53 | 406.65 / 222.34 | 418,136 / 377,160 |

At 100,000 components, 516.41 ms measures the **bounded** modular
analysis, not a completed transitive closure. The plugin result is
exact with 99,999 visits. Neither benchmark advances a whole town.
