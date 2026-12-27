# Inspect architecture in town

Open an existing issue or PR building and choose **Architecture**. The same
button appears above an issue's editing form. For read-only details, Alt-click
the building or press Alt+Enter on its entry in the building list (Option+Return
on Mac). **Close** or Escape returns to the work item without losing a draft.

This view is opt-in. For example, in a synthetic town with issue ID `feature`,
set `game.simulation.architecture` to:

```json
{
  "version": 1,
  "components": [
    { "id": "arrivals", "kind": "api", "domain": "api", "district": "Transit", "capabilities": ["times", "platforms"] },
    { "id": "mobile", "district": "Clients", "coverage": 0.7 }
  ],
  "structural": [{ "from": "mobile", "to": "arrivals", "kind": "interface" }],
  "changes": [{ "target": "feature", "operations": [{ "type": "interface", "component": "arrivals" }] }]
}
```

## Follow a change

1. Start with **Actual architecture**. A solid border marks intended work; a
   dashed border and brief pulse mark predicted impact. Reduced motion keeps
   the labels and borders without the pulse.
2. Compare **Known to …** for a resident. This is their projection, not the
   actual graph with a new highlight. Missing roads do not prove independence.
   **Refresh** reads a new snapshot. Inspecting never assigns work, runs tests,
   asks for review or changes what a resident knows.
3. Compare predictions with new dependencies, required adaptations, tests and
   reviewers. Before work lands, these are planning and review evidence, not a
   deployment result. A missed adaptation can escape at merge; **Missed after
   deployment** requires a recorded production finding.

## Read the map and matrix

Choose **Districts** to group components by subsystem. Activate a district
on the map or in its matrix row to zoom in. Choose **All buildings** to return.
Select a building or its row for capabilities (floors), ownership and routes,
including routes to components on other pages. A lightning bolt marks a shared
utility, a crane marks migration, and a crossed-out building is retired.
Double borders indicate busy intersections: three or more distinct visible
structural consumers.

The same numbers label both views. On **Structural dependencies**, read a
matrix cell as *row depends on column*. In the example, `mobile → arrivals`
is an interface bridge. **Impact paths** run the other way: changing `arrivals`
can force an adaptation in `mobile`. District cells aggregate routes; a
diagonal count is internal to that district.

- **Runtime interactions** shows directed, dashed routes. **Historical
  co-change** shows symmetric counts of shared changes, not calls.
- **Architectural boundaries** filters to bridges, private edges and
  cross-district roads. **Cyclic dependencies** shows roads within visible
  cycles.
- **Technical debt**, **Ownership and knowledge**, **Test coverage** and
  **Change hotspots** keep structural roads and change the building readings.
  Choose a resident to see their knowledge percentage alongside the owner.
  Debt is principal in minutes; change counts are touches, not defects.

Each page displays at most six sites in both views. Use **Previous** and
**Next** to page through the snapshot. **Partial view** means a simulation or
projection limit was reached, not that the final page contains the entire
repository. Changing layer, zoom or page does not rescan the model.

## Run a synthetic change

In a source checkout run this as an ES module from the repository root.
`RepoTown.createWorld(data, game)` takes `simulation` inside `game`.
Omit `architecture` or set it to `false` to keep the normal town. `true`
starts with an empty graph; it does not infer a real repository's internals.

```js
import RepoTown from "./src/engine/index.js";

const data = {
  name: "demo/codec", host: false,
  people: [{ id: "ada", avatar: "ducky" }, { id: "bea", avatar: "mona" }],
  issues: [{ id: "feature", title: "Read string IDs", work: { domain: "api", regions: ["codec"] } }],
  runs: [{ id: "ci", workflow: { on: ["pull_request"], jobs: ["build", "test"] } }],
  deployments: [{ id: "site" }]
};
const architecture = {
  version: 1,
  components: [
    { id: "codec", kind: "library", domain: "api", size: 120, capabilities: ["identity"],
      contract: { version: "1.0.0", output: "number" } },
    { id: "web", size: 80, owners: ["bea"] },
    { id: "roundtrip", kind: "test", coverage: .8 }
  ],
  structural: [
    { from: "web", to: "codec", kind: "interface", range: "^1.0.0", requires: ["identity"] },
    { from: "roundtrip", to: "web", kind: "test" }
  ],
  behavioral: [{ from: "web", to: "codec", kind: "request", probability: .8 }],
  routes: [{ cohort: "all", component: "web" }],
  rules: [{ id: "dag", kind: "cycles", mode: "required", workflow: "ci" }],
  changes: [{ target: "feature", activities: ["analysis"],
    operations: [{ component: "codec", type: "schema", output: "string", added: 8, removed: 4 }] }]
};
const game = { seed: 101, step: .25,
  production: { baseline: 0, traffic: 16, order: ["ada", "bea"] },
  simulation: { architecture, runnerSlots: 1, flakePercent: 0, conflictPercent: 0 } };
const world = RepoTown.createWorld(data, game);
const board = world.playbooks;
for (const [role, id] of [["code", "ada"], ["review", "bea"], ["repair", "ada"]]) {
  board.enable(RepoTown.playbooks.find(b => b.id === `town.${role}`), [id]);
}
console.log(board.architecture("feature", "ada").impact.predicted);
for (let i = 0; i < 800; i++) world.step();
console.log(world.errors, board.snapshot().error, board.architectureReport().history);
```

The merged change adapts `web` and identifies `roundtrip` as a relevant
test. Try `approach:"encapsulate"` on the change in a **fresh** town.
Compare the new public contract, required work and review bill. Adding
`private:true` to the first edge lets `web` bypass that protection.
For a two-year replay with a CLI and more consumers, run
`node scripts/study.mjs run cost-of-change` after `npm run build`.

## Describe a repository

- A component `id` is stable, including after retirement. `kind` can be
  `module`, `package`, `service`, `library`, `api`, `interface`, `schema`,
  `config`, `build`, `test` or `documentation`. `repo`, `unit` (deployment)
  and `district` are independent. `domain`, `region` (default `id`) and
  `paths` map existing work; the repository/domain/region key reuses
  [retained expertise and memory](playbooks.md). `team`, `owners` and
  `reviewers` are different relationships, not GitHub access grants.
- Set `size` in lines, `complexity`, `responsibilities`, `capabilities`,
  `generated`, `layer` and `critical` as appropriate. `cohesion`, `stability`,
  `coverage` and `documentation` are fractions. Use `contract` for
  `version`, `input`, `output`, `behavior`, `deprecated` capabilities,
  `encapsulated` and a private `representation`. The three schema/behavior
  labels are compared for equality, not parsed as executable code.
- Structural `kind`: `import`, `call`, `interface`, `data`, `schema`,
  `inherit`, `compose`, `build`, `config`, `deploy`, `test`, `documentation`.
  Add `range`, `requires`, `input`, `output` or `behavior` to pin an
  assumption. Reusing another capability on an existing interface extends
  its requirements without dropping earlier pins or re-exports.
  Removing a capability can break a version pin even for a
  client that only uses a surviving capability. Only `propagate:true`
  re-exports a consequential interface change. `private` or `shared` can
  make even an internal edit consequential.
  `implicit` uses a seeded `uncertainty` draw (default .25) when a contract
  cannot decide the edit. `confidence` informs a forecast, not ground truth.
- Behavioral edges run caller to callee: `request`, `flow`, `state`,
  `event`, `failure`, `performance`. Set `probability` for conditional
  propagation (default 0, except 1 for `failure`). Route `standard`,
  `batch` or `all` traffic to entry components; `share` defaults to 1
  and totals cannot exceed 1 per cohort. A build holds its own risk map.
  The strongest reachable path wins at a join. No runtime path is inferred
  from imports or changes. A released fault may never activate.
- `evolution` rows use `from`, `to`, `count` and optional `repairs` and
  `migrations`. Edges can record `source` and `confidence`. Merges update
  directed co-edit counts in both directions. `communication` lists pairs
  of teams in contact; observed collaboration also counts. Use
  [contact gaps](playbooks.md#plan-for-downstream-changes) to let a
  playbook choose between team-local and shared code. Neither shared
  ownership nor historical proximity requires a downstream edit.

Use `RepoTown.generateArchitecture({seed:7, count:1000, archetype:"layered"})`
for synthetic input, or `node scripts/architecture-import.mjs /local/repo`
from a source checkout to print a version-1 snapshot from Git objects.
Treat inferred edges as hypotheses; the importer observes no runtime paths.

## Choose work and pay for it

`changes` matches a target issue or PR ID. Without a declared change the
board uses `work.operations` on the PR or closing issue, then existing
regions and paths. An unrepresented region can become a proposed component.
At most 64 typed operations describe one request. A push records the
attempted writes; **only a merge** settles the graph. An external head is
already authored and receives no free downstream edits. A checked consumer
that relied on a changed input needs a paid revision, fresh tests and review.

An agentic workflow that targets an issue with `create-pull-request` also
prices its plan when the factory starts. A 60-minute implementation is the
reference run. The agent profile, discovery and adaptations scale duration
and AI Credits; regional debt adds its own minutes once. A capped run
delivers no patch. Successful delivery creates a PR, not a merge. Configured
tests can catch misses even without a review playbook. If more than one
approval is required, assign distinct reviewers; one manual approval
cannot meet that requirement. The public parcel does not contain the
factory's private impact analysis.

| Intent | Operations and arguments in addition to `component` |
| --- | --- |
| Edit code or its contract | `implementation`, `configuration`, `interface`, `schema`, `behavior`; optional `added`, `removed`, `version`, `compatible`, `input`, `output`, `behavior`, or `assertion` (a specification behavior ID) |
| Change a capability | `addCapability`, `deprecate`, `removeCapability` with `capability`; `adapter` preserves an old contract, `stabilize` or `encapsulate` hides subsequent schema changes |
| Change a connection | `dependency`, `removeDependency`, `invert`, `breakCycle` with `edge` starting at `component`; optional `graph:"behavioral"` |
| Change the component set | `add` with same-ID `node`; `split`, `extract`, `replace` with new `node`; optional `capability` to extract. `merge` into `other`; `retire` old code |
| Manage the transition | `migrate` consumer to successor `other`; `adapt` an outstanding consumer (optional provider `other`); `duplicate` or `deduplicate` relative to `other` |
| Maintain and reorganize | `simplify`, `tests`, `document`, `repay` (optional `debt` kind); `relocate` with `repo` and optional `unit`, `transfer` with `team` or `owners` |

For `code` and `delegate`, set `rule.action.architecture` to override the
request's `approach`, `activities`, `adapt` or `horizon`. Strategies are
`direct`, `local`, `reuse`, `adapter`, `encapsulate`, `shortcut`, `repay`,
`migrate`, `extract`, `consolidate`, `delete`, `abstract`, `analyze` and
`expert`. Supply a relevant operation, e.g. an `addCapability` with `other`
for reuse versus duplication. `horizon` weights the repayment bid; the
developer's risk aversion discounts broad forecasts. `adapt:"known"` pays
for forecast obligations and discoveries; `"predicted"` can also do
unnecessary co-change work; `"none"` leaves implicit edits out. Subsequent
review or CI findings still need a repair action.

Activities consume minutes: `dependencies` 4, `usages` 7, `contracts` 5,
`documentation` 4, `history` 6, `expert` 12, `tests` 10, `analysis` 15,
`review` 18. Buying evidence does not guarantee a complete forecast.
`profiles.human` and `profiles.agent` have equal defaults. Experiment
with `speed`, `maintenance`, `verification` (multipliers .05–20),
`reviewers` (0–64), and the fractions `awareness`, `context`, `reuse`,
`consistency`, `dependencies`, `testGeneration`, `refactoring`, `discovery`.
Code remains after cheap generation. Even a failed refactor can cost time.
`add` and `replace` count the new `node.size` as introduced lines, in
addition to explicit edits on `component`. Splitting, extracting and merging
move existing lines and their generated provenance without adding them again.
Retiring an implementation counts its remaining code as removed.

Seed a liability with `debt:[{kind:"mixed",components:["codec"],principal:60}]`.
An edit can incur `bypass`, `duplicate`, `cycle`, `shared`, `unstable`,
`mixed`, `deferred`, `dependency`, `obsolete` or `dead` debt. Affected
work pays interest once per liability, separately from regional debt.
Repayments record outstanding obligations; `investments` counts savings
only on later contact with retired liabilities. This avoided-interest
proxy can stay below the cost indefinitely.

## Check a boundary

Use `mode:"advisory"` or `"required"`. A named `workflow` must actually
execute a test step. Inspect `board.inspect(pr).architectureChecks`.
`directions` allows only `to` from `from`; `forbid` rejects that pair
(component or district). `layers` rejects calls to a higher layer;
`owners`, `public`, `depth` (with `max`), `cycles`, `compatible` and
`isolate` check authors, private/shared access, paths, compatibility and
critical boundaries. Checks include consumer links created by paid
extraction, replacement and debt repayment. `compatible` also checks
paid adaptations that re-export a breaking change, not merely predicted
ones. Depth and scoped cycle checks follow unchanged callers of edited
links without claiming an edit on those callers. An incomplete walk
reports `truncated`; a component waiver cannot certify unexamined paths.
Required rules are checked again against a changed base. `except` lists
permanent component exceptions.
A temporary `waivers` entry such as
`{rule:"dag",component:"web",until:172800,reason:"move in two PRs"}`
expires at an absolute playbook second. A policy cannot manufacture a
passing run, waive a different component or erase a red check.

## Read the results

- `board.architecture(target, actor)` is a detached resident view; omit
  `actor` for the actual graph. The projection is limited to 64 components,
  32 capabilities each, 256 edges per graph and 256 causes. The impact
  walk defaults to `limit:512` examined edges and `depth:32`. Check
  `truncated` and diagnostics before interpreting absent paths.
- `board.snapshot().architecture` gives totals. For observer analysis,
  `board.architectureReport()` adds structural metrics, precision/recall,
  costs, ownership, investments, recent history and fault attribution.
  `board.architectureTelemetry()` supplies [dashboard rows](contributes.md).
  Don't feed observer truth or `board.save()` to a decision policy.
- `RepoTown.architectureMetrics(graph)` counts reachable ordered pairs,
  including self, divided by the square of the active component count.
  Change `revision` after editing an input graph to invalidate its cache.
  Unfinished visibility traversals return null, not a partial ratio.
  Observed amplification is instead extra merged effort divided by
  intended implementation effort. Neither measure is a quality score.
