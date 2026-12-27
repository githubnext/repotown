# Synthetic package networks

The [network module](../../src/engine/ecosystem/network.js) makes local,
serializable inputs for [The Fragile Ecosystem](fragile-ecosystem.md).
No registry, repository or player account is queried. A seed identifies
one network, **not** an independent observation per repository. Compare
policies on the same draws. These distributions are assumptions for
experiments, not fits to a real registry.

```js
import { generateEcosystem, importEcosystem, topologyMetrics } from "./src/engine/ecosystem/network.js";

const graph = generateEcosystem({
  size: 1000, seed: 7, topology: "modular", clusterSize: 25, rewire: .1,
  fidelity: { full: 2, reduced: 98 }, maintainerPool: 300,
  distributions: { degree: [1, 2, 2, 3], coverage: [.2, .8], capacity: 90, mode: "manual" },
});
const { repositories, packages } = importEcosystem(JSON.stringify(graph));
console.log(topologyMetrics(repositories, packages));
```

## Initialization

`generateEcosystem()` defaults to `size: 100`, uint32 `seed: 1`,
`topology: "preferential"`. Use 10–10,000 repositories for experiments;
1–9 also work for fixtures. Repository `org/repo-i` publishes `pkg-i`
at `1.0.0` with capability `api`. Each consumer requires `api` and has a
distinct declaration per target. Only runtime declarations propagate into
the initial release, as independent copies. Dense or all-runtime variants
can hit [resolution limits](ecosystem-resolution.md); check conflicts
before interpreting results. Graph generation never truncates the closure
to make a trial succeed.

`packagesPerRepo` defaults to one (polyrepo). Values up to 16, subject
to 30,000 total packages, add internal runtime packages in each monorepo.
The primary version includes these requirements, so a downstream install
can reach them transitively. Optional integer distributions `size`,
`contributors`, `releaseCadence` and `packageAge` accept 0–10⁹. Durations
are minutes. Age dates the initial primary version; size, contributors
and cadence describe scenario inputs, not automatic hiring or publication.

All arcs point from the consumer to its provider. Except for `cycle` and
`small-world`, generated targets have earlier indices, so there are no
cycles. `clusterSize` defaults to the ceiling of √size; `rewire` defaults
to 0.15. The first six generators draw distinct targets up to the requested
degree or available population. On a collision they retry uniformly, then
probe forward for a free slot; this is a bounded approximation to weighted
sampling without replacement.

| Topology | Rule |
| --- | --- |
| `preferential` | Each older node has one ticket plus one per direct consumer. |
| `random` | Uniform older target. |
| `modular` | Prefer earlier members of the same contiguous cluster; use the global older pool with probability `rewire`, on collision or at cluster start. |
| `small-world` | Successive forward neighbors on a ring; draw a random replacement with probability `rewire`. |
| `core-periphery` | Only the first `clusterSize` nodes supply dependencies. |
| `layered` | Only the immediately preceding block of `clusterSize` nodes supplies dependencies. |
| `star` | Every non-root depends on `pkg-0`. |
| `chain` | Each non-root depends on its predecessor. |
| `tree` | Binary tree, parent index ⌊(i−1)/2⌋. |
| `diamond` | Repeating groups of two consumers of one base, then a consumer of both; this becomes the next base. |
| `cycle` | One directed ring for sizes greater than one. |
| `isolated` | No edges. |

Each `distributions` entry is a constant or an empirical distribution:
draw uniformly with replacement from a nonempty array (up to 1,024
values; repeat values for extra weight). Separate seeded streams keep
policy changes from redrawing unrelated attributes. Defaults:

| Key | Draws, units or limits |
| --- | --- |
| `degree` | 1, 2, 2, 3; integers 0–32. Fixed structures ignore this draw. |
| `kind` | runtime, development, optional, build in proportions 3:1:1:2. |
| `range` | `^1.0.0`, `~1.0.0`, `1.0.0` in proportions 2:1:1. |
| `criticality`, `coverage` | Each draws .25, .5, .75, 1; fractions in [0, 1]. |
| `mode` | automated, manual, conservative, security, pinned. |
| `capacity` | 30, 60, 120, 240 maintenance minutes per day. |
| `schedule`, `cooldown`, `reviewMinutes`, `ciMinutes`, `deployMinutes`, `repairMinutes`, `budget`, `debt` | Optional integer minute inputs; absent by default. Minute inputs allow 0–10⁷. |
| `users` | 10, 50, 100, 1,000, 10,000; integers 0–10¹⁰. |
| `maintainers` | 1, 1, 2, 3; integers 0–32 capped by `maintainerPool` (default size). Draw a starting identity, then successive distinct identities on a shared ring. |

`fidelity` is a label (`full`, `reduced`, `aggregate`) for all nodes,
or counts by index: first `full` (default 10), then `reduced` (90),
then aggregate. Labels do not drop edges or change the draws. They are not
evidence that a reduced simulation reproduces a full one. Mount full sites
explicitly. Unmounted sites keep the same event semantics; `cohorts()`
summarizes distant sites by policy without creating people, runners or
renderers for each. It is an exact statistical projection, not an
approximation that removes the underlying locks.

## Snapshot import

`importEcosystem` accepts a local JSON string or parsed object containing
`repositories` and `packages` arrays. Supply **already pseudonymized**
names; the importer preserves valid identifiers and is not an anonymizer.
It creates fresh objects containing only the fields below. Unknown fields,
including URLs, scripts, workflow data and credentials, are discarded.
This is not a simulation save or a general manifest parser.

- A repository has a unique `name` (`owner/repo`), `dependencies`,
  `users`, `maintainers`, `fidelity` and `policy` (`mode`, `capacity`,
  `coverage`, optional minute inputs above). Missing values default to an
  empty list, zero users, full fidelity, manual mode, 60 minutes and .5 coverage.
- A package has a unique `name`, optional local publisher `repo`, and
  1–256 unique `versions`. Each has a semantic `version`, optional `at`
  (minutes relative to start, −10⁹ to 0), `capabilities`, `dependencies`,
  optional `channel` and boolean `withdrawn`. Omit `repo` for external packages.
- A declaration has package `name`, a validated `range`, optional `kind`
  (default runtime), `channel`, `requires` and `criticality`. Capabilities
  and requirements default to `["api"]`. Use explicit `[]` for none.
  Unknown package or publisher names are rejected; a well-formed but
  unsatisfied range is left for the resolver.
- Limits: 10,000 repositories, 30,000 packages, 128 declarations per list,
  64 identifiers per capability, requirement or maintainer list, one million
  combined declarations and releases. Keep identifier labels to 64 ASCII
  letters, digits, periods, underscores or hyphens, starting alphanumeric.

## Reading the measures

`topologyMetrics(repositories, packages)` describes **declarations**, not
the installed graph or causal impact. It counts `nodes` and distinct local
repository `edges`, collapsing repeated references and multiple packages
from one producer. `external` counts declarations without a local producer.
`inDegree` and `outDegree` are histograms (degree → repository count);
`maxInDegree`, `maxOutDegree`, `meanDegree` (edges/nodes) and
`topOnePercentShare` (share of incoming arcs at the top ⌈N/100⌉ providers)
describe concentration.

`stronglyConnectedComponents`, `largestComponent` (repository count),
`cyclicComponents` (including self-loops) and `depth` (longest path in
edges after collapsing strongly connected components) are exact. Iterative
traversal handles long chains. `clustering` averages local undirected
clustering, excluding self-loops and assigning zero to degree below two.
Orienting edges by degree counts triangles without enumerating hub pairs.

Only `meanReach` (other repositories reachable per source) and
`meanPathLength` (shortest directed distance among reachable ordered pairs)
are sampled: `pathSamples` = min(32, N), using the midpoint source of
each equal-width index stratum. Empty denominators yield zero. Ordering can
bias estimates; these are descriptive, not confidence bounds. Memory is
O(N + E); time is O(N log N + E√E + 32(N + E)), with no all-pairs matrix.

Run `node --test test/ecosystem-network.test.mjs` for matched draws,
snapshot filtering, small exact examples and 10,000-node stress cases.
