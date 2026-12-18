# Typed playbook tiles

The editor is a syntax-directed projection of [version 1](playbooks.md#author-a-portable-playbook),
not a second execution language. Names below are JSON identifiers; `?` means
optional, `|` alternative, `*` repetition. A row carries the corresponding
`simulation.queries`, `simulation.metrics` or `simulation.rules` point.

```text
Book       ::= version:1 id:Name contributes:[Row{1..32}]
Row        ::= Name = Query | Name = Metric | Name = Rule
Entity     ::= Issue (issue) | PullRequest (pull) | TownHall (hall)
Query<T>   ::= (kind:T | from:Ref<Query<T>>) Filter<T>*
Filter<T>  ::= state:open | domain:Domain | priority:WorkPriority
             | minDebt:Minutes | minForecast:Minutes
Filter<PullRequest> also admits state:draft, checks:Check and
authorKind:(human | agent | unknown)
Metric<T>  ::= ratioOfCounts:[Ref<Query<T>>, Ref<Query<T>>]
Condition  ::= metric:Ref<Metric<T>> abovePercent:Percent
Action<T>  ::= id:Offer<T> targets:Ref<Query<T>> strategy:Strategy? reviewRoute:ReviewRoute? draft:Boolean? meeting:Meeting?
               policy:RepairPolicy? focus:[FocusDecision{0..12}]?
ReviewRoute ::= human | bot | mixed | none
RepairPolicy ::= adaptive | immediate | deferred | batched | senior | agent | rewrite
FocusDecision ::= when:FocusTest do:FocusAction
RepairConditions ::= { (Flag:Boolean | Bound:Integer)+ }
Meeting    ::= start:MinuteOfDay minutes:Duration mandatory:Boolean? sharingPercent:Percent?
Rule       ::= when:Condition? action:Action<T> priority:Priority
               cooldownMinutes:Duration model:Model? repair:RepairConditions? townbyte:Source?
Model      ::= version:1 preferenceOffset:Distribution<Priority>
               (startDelayHours | startDelayMinutes):Distribution<Delay>
               (workHours | workMinutes):Distribution<Work>
               outcome:Distribution<Outcome> iff investigating
Distribution<A> ::= [[A, Weight]{2..8}]
```

`Name` matches `^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$`. Use one namespace,
distinct row names, at least one rule and at most 32 KiB normalized UTF-8.
Objects are closed; a filter key can occur only once per query. Domains are
`ui api db ops ci test a11y release`, work priorities `security maintenance ux`,
checks `success failure running pending`. Outcomes are `investigated`,
`inconclusive`, `blocked` or `rerun`. All numbers are integers, ranges inclusive:

| Dimension | Range |
| --- | --- |
| Priority or preference offset | -100..100 |
| Percent | 0..100 |
| Weight | 1..100, sum exactly 100, distinct choice values |
| Debt principal or forecast interest in minutes | 1..1,000,000 |
| Duration (cooldown), delay in minutes | 0..10,080 |
| Work in minutes | 1..10,080 |
| Delay / work in hours | 0..168 / 1..168 |

## Judgments

Index all declarations before resolving any reference. In environment G,
`G |- @n : A` iff `G(n) : A` and following the edge does not re-enter an
active declaration. A completed node may be reused. Types are invariant:
unify `T` by equality, never by coercing an issue to a pull request.

* `kind:T : Query<T>`. If `q : Query<T>` and `f : Filter<T>`, then
  `f(q) : Query<T>`; filters intersect, including across `from` edges.
  **Author kind** matches a PR's engine (`agent`), human avatar or explicit
  human author ID (`human`), or missing identity (`unknown`). A sponsor
  does not turn an agent into a human author. To offer work only when more
  than half of open PRs are agent-authored, derive an `authorKind: "agent"`
  query from the open PR query and compare their count ratio above 50.
  Queries alone neither enroll nor merge pulls.
* `a,b : Query<T>` gives `ratio(a,b) : Metric<T>`. Neither subset nor
  nonempty denominator is a static requirement. `m : Metric<T>, p : Percent`
  gives `above(m,p) : Condition` (strict, not inclusive; zero denominator
  cannot fire). The predicate erases T: it can guard an offer of another
  dimension.
* `q : Query<PullRequest>` admits investigate, review, repair and `ready`.
  Only draft PRs can be marked ready. `q : Query<Issue>`
  admits code and delegate. Only the latter admit `Strategy` (`standard`,
  `rapid`, `refactor`) and **Review route**. Omission inherits policy.
  The winning code or delegation offer requests human review (`human`),
  an advisory comment (`bot`), both (`mixed`) or neither (`none`) on
  submission. Every repository-required approval still applies. A bot
  never approves a PR. Changing to an incompatible action removes the route.
  They also accept `draft`, repair `policy` and `focus`. Omitted strategy
  inherits the issue/town policy; omitted or false `draft` publishes an open
  PR.
  `Query<TownHall>` also admits `meeting` and `standup`, requiring a
  `meeting` schedule. Only these actions accept that field. Starts range
  from minute 540 through 1019; durations must end by minute 1020.
  Standup requires mandatory attendance and at least 30 minutes.
  Mandatory attendance defaults to true; omitted sharing inherits the town.
  Standup divides sharing by the reporter's full team size, rounding down.
* Only `repair` accepts `action.policy` (default `adaptive`). Both `repair`
  and `review` accept `rule.repair`, a nonempty conjunction of
  [flags and inclusive bounds](playbooks.md#schedule-repairs-and-re-review).
  For example, `minFindings: 2` counts known unresolved findings, not
  comments or latent defects. Bounds cannot be inverted. The board evaluates
  these conditions per resident and PR, not as filters on a shared query.
* `code`, `repair`, `review` and `delegate` accept ordered
  [focus decisions](playbooks.md#protect-developer-flow) on `action.focus`.
  Changing a repair to a review clears the policy but keeps compatible
  conditions and focus decisions. No tile can grant flow or mark work done.
* The tile compiler emits one-shot TownByte triggers for query filters,
  strict ratio tests, repair bounds and ordered focus decisions. The
  editable [offer trigger](playbooks.md#write-a-townbyte-trigger) receives
  the candidate and aggregate facts, never entity references. Its source
  is preserved across tile edits. Omission means `offer = 1` followed by
  `priority = event_priority`.
* A matching action, optional condition, priority, cooldown and compatible
  model form a `Rule`. An omitted model denotes the validator's default for
  that action. Distribution order matters: weights occupy consecutive ticket
  ranges. No sorting, unit conversion or resampling is implicit.
* Work rules **offer** work. Meeting rules reserve calendar attention for
  assigned attendees instead of ranking offers; optional meetings skip busy
  residents. Priority, cooldown and work distributions do not change a meeting.
  Eligibility, clocks, resources, arbitration, scoring,
  random draws and mutations belong exclusively to the existing simulation.

## Projection and preservation

Let `V` be the partial function `definePlaybook`, including default expansion,
and `P` be `projectPlaybook`. `P(m)` requires `V(m)` to succeed. It clones
the **source** rows in order, not `V(m)`'s expanded models, builds a name
index, and connects each `from`, ratio operand, target and optional metric
slot to its defining node. Identical operands count twice. Query nodes
carry their inferred entity; a metric carries the kind of its first operand;
a rule records its **target** kind, not its condition's. Read-only inlining
is a layout decision and never splices a declaration out of the graph.

The inverse `toManifest` emits version 1, the playbook ID and precisely the
ordered rows of the graph, with no indexes, inferred types or usage counts.
It runs `V` before returning a detached copy. In the editor the same
`declaration` can be serialized **before** validation to diagnose an incomplete
tile value. Only the validator's result goes to the board. No execution
primitive, assignment, or town state is encoded by a tile.

1. **Type preservation.** Induct on dependency depth, not display order.
   A root query gets its declared kind. A derived query inherits its source
   kind; each applicable filter preserves it. Both operands of a validated
   ratio agree, so the first determines its dimension. Conditions consume
   ratios of either dimension, while action targets must match the action.
   Rule parameters and distributions retain their exact validated fields.
   Consequently inferred kinds agree with `V` even for forward references.
2. **Round trip.** Indexing and decoration write only outside the cloned
   rows. Erasing decorations therefore yields `toManifest(P(m)) = m` as
   JSON data, including optional fields, IDs, array order and units.
   Whitespace and numeric spelling are not data. Applying deterministic
   `V` gives equal normalized declarations. For equal initial town, seed,
   bindings and input schedule, each simulation step consequently sees
   the same ordered declarations, random keys and ticket boundaries.
   Induction on steps gives the same decisions and resulting state.
3. **Edited programs.** Insertion excludes descendants as query sources.
   Retyping a query propagates through its descendants: checks, author kind, a fixed
   action target or a ratio with just one affected operand prevent the
   change. A labeled paired substitution can replace an unshared query
   and its single offer atomically. Rename substitutes every reference;
   removal requires zero uses and cannot remove the last rule. Reordering
   preserves names but may deliberately change order-sensitive behavior.
   The editor rebuilds the graph after structural changes. Local typing is
   necessary, not sufficient: global size, names, scalar refinements and
   distribution totals must still pass `V`. A successful translation is
   thus a valid manifest by construction; transient invalid text cannot
   become a runnable program. Undo and redo restore validated declarations,
   not a past state of the town.

## Reading review decisions

Preview shows rule IDs, matching targets and the residents' tentative
choices. A rule's own priority and pay determine how attractive an offer
is to each resident; they do not reserve a review. With the default
`game.simulation.reviewerPolicy: "board"`, residents choose in stable ID
order. `expert`, `load` and `balanced` compare residents proposing the
**same first-choice review**. Other seats still use ID order. A losing
resident can propose their next choice without spending coins or leaving
personal work.

Review claims report `arbitration`: expertise `E` averages skill with the
percentage of distinct target paths the resident reviewed in the preceding
seven days. Load `L` counts 10 points per completed verdict and 20 per
current job, capped at 100. Coverage `B` is the percentage of target paths
reviewed by exactly one other current resident and not by this candidate.
Paths include repository, domain and region. The three policies maximize
`E`, `-L`, or `2*E - 2*L + B`, respectively. A runner-up is shown when
there was competition. These numbers never affect defect detection.

## Using and checking the renderer

The built engine exposes native modules. With RepoTown's city styles loaded,
use a container inside `.ccity` for read-only documentation or diagnostics:

```js
import { elements } from "./engine/modules/dom.js";
import { renderPlaybook, renderTile } from "./engine/modules/playbooks/render.js";
import { STARTERS } from "./engine/modules/playbooks/manifest.js";

const h = elements(document);
container.append(renderTile(h, "issue"), renderPlaybook(h, STARTERS[0], true));
```

Omit the last argument for compact mode: single-use action targets are
inlined; shared queries and metric operands remain named. Expanded mode
shows every row and opens each model. The **+** table's gallery uses the
same renderer. The [annotated bibliography](playbook-research.md) separates
research and implementation precedents from RepoTown-specific choices.

After building, run `node --test test/playbooks.test.mjs test/playbooks.browser.test.mjs test/repair-policies.test.mjs`
with Chrome installed. The visual baseline is a single PNG contact sheet of
the catalog and all expanded programs. Inspect changes before using
`UPDATE_TILE_SNAPSHOTS=1` to regenerate it on Linux with DejaVu fonts.

**Bounded verification.** The generator enumerates the 24 ordered forests
of three query declarations (2 × 3 × 4 source choices), both declaration
directions and all nine query rewires per graph. It compares palette
admissibility to the actual validator and checks rename/inverse rename
with a repeated operand and two consumers. Browser traces exercise edits,
invalid intermediate weights, branching history and publication. This is
not an exhaustive proof for 32 nodes or arbitrary edit histories. An
additional bounded state machine would be useful if partial graphs or
concurrent edits were permitted (check dangling references and stale redo
after interleaved deletes). For the current single-writer snapshot editor,
enumerating against the actual validator avoids maintaining a second model
of its constraints. The simulation's arbitration specification is unchanged.
