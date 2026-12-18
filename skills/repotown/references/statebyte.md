# StateByte: check a small state machine

Use a finite state machine for one [transition contract](playbooks.md#formalize-a-change):
which events can happen, what they change and what must never happen.
The [checker](../scripts/statebyte.mjs) explores the **model**, not the engine.
It needs Node.js 26.15.1+, no installation, game server or network.

## Authoring checklist

1. Return **one raw JSON object** for a `.sb` or `.sb.json` file. No
   comments, fences, trailing commas or duplicate keys. Use `.sb.json`
   for engine modules. List the forbidden outcomes and required examples
   before writing rows. Do not add a separate `states` or `events` list.
2. Declare every control state in `from` or `end`. Use `from`/`to` for
   control, `when`/`set` for stored facts, and `range` for incoming integers.
   `when` and `set` are maps, **not** expressions. Tests within a pattern
   are AND. Each `never` entry forbids a separate case; each `reach` entry
   needs its own witness. Split alternatives into separate patterns.
3. For each source and reachable combination of stored values, group
   enabled rows by event. For an integer event offered there, sort ranges
   by `min`: each next `min` must equal the previous `max` **plus one**.
   Don't use an unguarded row as an `else`. A plain event may match only once.
4. Run `node skills/repotown/scripts/statebyte.mjs --json model.sb` in a
   checkout. Read `pointer`, `error`, `trace` and `example` on failure;
   correct the model, not the requirement. On success inspect the events
   and final values in **every** witness. Test both sides of each cutoff,
   both valid orders of independent gates, and histories after a reset.
   One shortest witness does not establish any of those alternatives.

Shape notation below uses `?` for optional fields, `[T]` for a JSON array
and `{K: T}` for a map. `id` includes string literals; `int` is a safe
integer. The schema checks shape; the CLI also checks references and behavior.

```text
machine  = {name: id, start: id, transitions: [row], end?: [id],
            vars?: {id: domain}, inputs?: {id: bounds},
            never?: [pattern], reach?: [pattern], $schema?: string}
row      = {from: id, on: id, to: id, range?: bounds,
            when?: {var: test}, set?: {var: literal | "$input"}}
domain   = [literal, ...] | {initial: int, min?: int, max?: int}
literal  = id | boolean | int
bounds   = {min?: int, max?: int}
test     = literal | nonempty bounds
pattern  = nonempty map of state: id and/or var: test
var      = declared variable name other than "state"
```

## Write a spec

Start with a bad outcome and a path that should still work. Save the JSON
below as `gate.sb.json`, or put it in a top-level Markdown code fence with
the info string `json statebyte` as in this guide. One machine per block.

```json statebyte
{
  "name": "Gate",
  "start": "open",
  "end": ["merged"],
  "vars": { "approved": [false, true] },
  "transitions": [
    { "from": "open", "on": "approve", "to": "open", "set": { "approved": true } },
    { "from": "open", "on": "merge", "to": "merged", "when": { "approved": true } }
  ],
  "never": [{ "state": "merged", "approved": false }],
  "reach": [{ "state": "merged" }]
}
```

The shortest merge is `approve`, then `merge`. Remove the `when` guard
from a copy: `merge` alone now violates `/never/0`. The checker returns
the path and a nonzero exit status. Restore the guard, not a weaker goal.

With an installed skill, set `skill_dir` to the directory containing
`SKILL.md`. Check this guide or your own file:

```sh
node "$skill_dir/scripts/statebyte.mjs" "$skill_dir/references/statebyte.md"
node "$skill_dir/scripts/statebyte.mjs" --json gate.sb.json
```

In a source checkout:

```sh
npm run statebyte
npm run statebyte -- src/engine/playbooks/developer-coding.sb.json
npm run --silent statebyte -- --json spec/ReviewGate.sb.json
npm run --silent statebyte -- --mermaid src/engine/playbooks/agent-session.sb.json
npm run --silent statebyte -- --json - < spec/ReviewGate.sb.json
```

Without paths, check `*.sb` and `*.sb.json` under `spec/` and `src/engine/`, plus
marked blocks in `spec/**/*.md`.
Explicit paths can be mixed; `-` reads one JSON object from standard input.
An explicitly named Markdown file must contain a model. Use matching
backtick or tilde fences, not a nested list or quote. Plain `json` examples
are ignored. Use the [Draft-07 schema](../scripts/statebyte.schema.json) for editor
feedback: in a file directly under `spec/`, add
`"$schema": "../skills/repotown/scripts/statebyte.schema.json"`. The checker
never fetches `$schema`. It checks references and behavior as well as shape.

## How a step works

Only `name`, `start` and `transitions` are required. Use unique JSON keys.
Names, event labels, states and string values start with an ASCII letter,
then contain letters, digits, `.`, `_` or `-` (64 characters total at most).

| Field | Meaning |
| --- | --- |
| `start`, `end` | Start in one state. Declare each state as a transition source or in the optional `end` array. Terminals cannot have outgoing rules. List a terminal in `reach` if it must be possible to get there. |
| `vars` | Use a nonempty array of distinct names, booleans or safe integers (**first value initial**), or an integer register with `initial`. A configuration is the control `state` (reserved) plus all variable values. |
| `transitions` | Each row needs `from`, `on` and `to`. An event is possible only at its source with its guard satisfied. There are no automatic steps, timers or probabilities. |
| `when` | All tests must match **before** the step. Use exact values, or inclusive ranges for registers. Omit to ignore stored values. |
| `inputs`, `range` | Optionally declare that an event carries one integer. `range` tests that **incoming value**; `when` still tests stored values. |
| `set` | Write the listed values and `to` together. Assign a literal or store `"$input"` in a register. Other variables keep their values. |
| `never` | Reject any reachable configuration matching any of these nonempty patterns, including at the start. Omitted fields are unconstrained. |
| `reach` | Require a shortest example for **each** nonempty pattern. A pattern can specify `state`, variables or both. Different goals can use different paths. |

The checker tries every enabled event. Two enabled rows for the **same
event and input** in one reachable configuration are an error, not a priority list.
Disjoint `when` guards can share an event. A reachable nonterminal with no
enabled event is a deadlock. A row never enabled anywhere is an error.

Breadth-first search visits each distinct configuration once, grouping
indistinguishable register values as described below. A self-loop counts
as an enabled event. The example can repeat `approve` forever: `reach`
means **can**, not **will**. The checker fails as incomplete if it would
visit more than 10,000 configurations. Reduce the model rather than treating
a partial search as success. Use TLA+ for interference, fairness or eventual
progress and Lean for general arithmetic laws.

## Symbolic inputs

Use `range` for a number you only need **now**. For example, classify the
eligible approval count supplied by a caller under a two-approval policy:

```json statebyte
{
  "name": "ReviewCount",
  "start": "checking",
  "end": ["wait", "enough"],
  "inputs": { "approvals": { "min": 0 } },
  "transitions": [
    { "from": "checking", "on": "approvals", "range": { "max": 1 }, "to": "wait" },
    { "from": "checking", "on": "approvals", "range": { "min": 2 }, "to": "enough" }
  ],
  "reach": [{ "state": "enough" }]
}
```

`approvals(2)` is a shortest witness. The model does not count reviewers.
Each name in `inputs` must occur in `on`. Other events carry no value.
Both `min` and `max` are inclusive. An omitted domain bound defaults to
the corresponding safe-integer limit. An omitted row bound inherits the
domain bound. Omit `range` to match the entire domain. Bounds must be
safe integers and each interval must be nonempty and inside the domain.

In each reachable configuration, first select the rows whose `from` and
`when` match. If none offer an event, it is unavailable there. If any
offer an integer event, they must cover its whole domain exactly once.
To model an observable refusal, give that range an explicit transition.
Without an explicit capture, the input disappears after the step. Each
value in the interval gives the same successor, so the checker can use
the lowest value as a witness. The runtime tests the actual value, e.g.
`model.step(job, "approvals", { input: 3 })`.

## Symbolic integer registers

Use a register when a **later event** needs a number. For a fixed PR head,
record the eligible approval count, then test it on a separate merge event:

```json statebyte
{
  "name": "ReviewSnapshot",
  "start": "open",
  "end": ["merged"],
  "vars": { "count": { "min": 0, "initial": 0 } },
  "inputs": { "record": { "min": 0 } },
  "transitions": [
    { "from": "open", "on": "record", "to": "open", "set": { "count": "$input" } },
    { "from": "open", "on": "merge", "to": "merged", "when": { "count": { "min": 2 } } }
  ],
  "never": [{ "state": "merged", "count": { "max": 1 } }],
  "reach": [{ "state": "merged", "count": 5 }]
}
```

The shortest witness is `record(5), merge`. Only the goal mentions 5.
Checking just 0 and 2 would incorrectly report that goal as unreachable.

- `initial` is required. Optional `min` and `max` default to the safe-integer
  limits, -9007199254740991 and 9007199254740991. The initial value,
  literals and test ranges must fit the declared domain.
- In `when`, `never` and `reach`, use an integer for equality or an object
  with `min`, `max` or both. Omitted bounds inherit the register's limits.
  An array like `[0, 1, 2]` is still an enumeration: use equality only.
- `"$input"` is a write, not a variable or expression. The event must be
  declared in `inputs` and the **whole row range** must fit each receiving
  register. Use a literal such as `"set": { "count": 0 }` to reset it.

The checker splits each register's domain wherever a test can change truth:
at its lower bound and just after its upper bound, if still in the domain.
Within each resulting interval (a *cell*), every guard and property agrees.
A capture splits the row at the combined boundaries of **all** receiving
registers and tries one concrete input per piece. Two registers capturing
the same input never get independent choices. Only the visited key uses
cell numbers. Traces and runtime guards see concrete values. No arithmetic,
comparisons between registers or comparisons of an input to a stored value.
See `spec/BuildBand.sb.json` for a complete two-step classification. Try
299 and 300, then 899 and 900. Shifting both sides of a partition together
can preserve coverage but implement the wrong policy.

## Read a result

Default output counts configurations and enabled edges, including one edge
per capture piece, not JSON rows or individual integers.
`--mermaid` produces fenced control-state diagrams with guards and writes;
it does not expand variable combinations. `--json` instead emits an array:

- `file` and `line` locate the input or the first line of a block's JSON.
  `ok: true` includes `name`, `configurations`, `transitions` and `witnesses`.
  Each witness has `pointer`, `goal` and `trace`.
- `ok: false` includes `error`, a `pointer` within the input object (empty
  for the root) and a `trace` when there is a path to the problem. An
  unreachable goal has no path. For duplicate keys and rounded fractions,
  `errorLine` locates the token while `line` still locates the model.
  A gap or overlap reports the adjacent bounds and an `example` with
  `event` and `input` to try **after** the trace. Check both rows: the
  pointer alone cannot tell which bound the policy intended. Any failure
  makes the command exit nonzero.
- A trace starts with `event: null`, `pointer: "/start"` and the initial
  `config`. Later steps name the event, its `input` if any, the zero-based rule pointer and
  show the resulting configuration. Shortest means fewest events, not time.

In `spec/ReviewGate.sb.json`, submission branches on `open` or `draft`.
Checks may pass or fail on a draft, but only `ready_for_review` admits it
to the ordinary review path, preserving the check result. The example has
no extra workflow on readiness. `push` means a new diff under a policy that
dismisses stale approvals. This is a configured scenario, not a GitHub
default. Remove the approval reset at `/transitions/4/set` from a copy:
`open`, `pass`, `approve`, `push` reaches `pending` with `approved: true`, violating
`/never/0`. Turn that history into an independent engine test: replace the
approved head, let its checks pass, and confirm a fresh vote is still needed.

Read successful witnesses too. Changing the **source** of `approve` to `red`
can satisfy the prohibitions but reach merge via `open`, `fail`, `approve`, `merge`.
The endpoint alone does not tell you how it was reached. Keep enough state
to express the requirement and compare the trace with a real scenario.

## TLA+ export and Lean semantics

From a checkout, run the behavioral checker first. Export **one** model,
using `--silent` with npm to keep its banner out of the module:

```sh
node skills/repotown/scripts/statebyte.mjs --json spec/BuildBand.sb.json
out=$(mktemp -d)
node skills/repotown/scripts/statebyte.mjs --tla spec/BuildBand.sb.json > "$out/StateByte.tla"
cp spec/StateByte.cfg "$out/"
(cd "$out" && java -cp "$TLA_JAR" tlc2.TLC -workers 1 StateByte)
lean spec/StateByte.lean
```

Set `TLA_JAR` to the absolute path of the verified TLC jar (see
`CONTRIBUTING.md`). The config is `INIT Init`, `NEXT Next`, `INVARIANT Safe`
on separate lines. `--tla` checks structure and references, **not** behavior:
it can export a failing safety property for independent diagnosis.
Each `StepN` translates row N, not a precomputed search graph. The comments
map generated identifiers back to names. Values are tagged strings to avoid
TLC integer limits and mixed-type comparisons. Registers use cells; one
choice updates all captures together. Terminal states stutter so other
deadlocks remain visible. `Safe` excludes all `never` patterns.

`reach` is existential, **not** an eventuality on every path. To find a
witness for `/reach/0`, add `INVARIANT AvoidGoal0` to the config: a TLC
counterexample to that invariant reaches the goal. Test other goals one at
a time. Use the checker for concrete inputs, partition errors, ambiguous
events and unused rows. The export shares the checker's cell construction.

`spec/StateByte.lean` defines steps, reachability, safety and goals for
validated, normalized rows. It proves frame and shared-capture laws,
determinism given unique enabled rows, interval cut agreement and a
simulation step when a representative preserves all receiving tests.
It also proves that checking `never` on a set containing the start and
closed under successors up to test agreement implies safety.
It does not verify the JSON parser, JavaScript implementation or exporter.

## Playbook machines

In a checkout or a runtime containing this checker, run `npm run statebyte` to
inspect the built-in tables under `src/engine/playbooks/`. The build and
release checks explore the same JSON the engine imports. The installed
skill alone contains the checker, not the game.

| File | Inputs and boundary |
| --- | --- |
| `developer-task.sb.json` | Preparation and travel lead to local coding, ordinary work and validation, or `answering` a delegated agent. Coding can finish with `draft`; a separate validated task can finish with `ready`. A conflict can send a repair or review back to work. |
| `developer-coding.sb.json` | `select` takes `use`, `both` or `test` once. This makes every profile checkable without allowing a developer to change preference on retry. Keep the domain order stable: it indexes seeded preferences. |
| `agent-session.sb.json` | An interactive session can enter `ask` once and waits for `answered` from the supervisor's task. Local completion selects `runCI` or `skipCI` according to configured workflows. Verification ends the session with `done` or `draft`, not approval. |
| `agent-coding.sb.json` | Every edit requires writing tests. Both coding loops allow one debug cycle; the next failure returns the still-broken files. |

The [playbook scheduler](playbooks.md#developer-coding-loop) supplies one
event at a time. The runtime requires exactly one enabled row for that
event. It saves the concrete phase and guard inputs (`localChecks`, `retry`,
`clarify`), not observations used only in properties, such as `built`.
The outer `coding` state stands for the current local phase. This is a
handoff in the engine, **not** nested-state syntax: the checker explores
each machine separately, without clocks, file effects or other jobs.

Change the table, not a second transition list. For example, redirect
the agent's `edit` straight to `build` in a copy. The checker reports
`/never/0` because `written` is false. For integration, use independent
expectations too: `test/statebyte.test.mjs` checks the retry witness against
two broken files, and `test/playbooks.test.mjs` exercises the actual clock,
interruptions, supervision and save boundaries.

## Feature bibliography

Keep this list with the checker. When adding a feature, record its source
and what differs here. The field names, first-value initialization, restricted
identifiers, `json statebyte` marker, report shape and 10,000-configuration cap
are local conventions, not standards.

### States, guards and updates

- **F1.** Michael Foster, Achim D. Brucker, Ramsay G. Taylor and John Derrick (2020).
  [A Formal Model of Extended Finite State Machines](https://isa-afp.org/entries/Extended_Finite_State_Machines.html).
  *Archive of Formal Proofs*, 7 September. Control state plus registers;
  here updates are literals or captures of the current input.
- **F2.** Edsger W. Dijkstra (1975).
  [Guarded commands, nondeterminacy and formal derivation of programs](https://doi.org/10.1145/360933.360975).
  *Communications of the ACM* 18(8), 453-457. Choice among enabled alternatives.
- **F3.** Constance L. Heitmeyer, Ralph D. Jeffords and Bruce G. Labaw (1996).
  [Automated consistency checking of requirements specifications](https://doi.org/10.1145/234426.234431).
  *ACM Transactions on Software Engineering and Methodology* 5(3), 231-261.
  Disjointness and coverage; here require complete coverage only for
  integer events offered in each reachable configuration.
- **F4.** Leslie Lamport (1994).
  [The Temporal Logic of Actions](https://doi.org/10.1145/177492.177726).
  *ACM Transactions on Programming Languages and Systems* 16(3), 872-923.
  Old and new states; here omitted assignments explicitly preserve values.

### Properties and exploration

- **F5.** Edmund M. Clarke, E. Allen Emerson and A. Prasad Sistla (1986).
  [Automatic Verification of Finite-State Concurrent Systems Using Temporal Logic Specifications](https://doi.org/10.1145/5397.5399).
  *ACM Transactions on Programming Languages and Systems* 8(2), 244-263.
  `reach P` corresponds to `EF P`, `never P` to `AG !P`, not full CTL.
- **F6.** Matthew B. Dwyer, George S. Avrunin and James C. Corbett (1999).
  [Patterns in Property Specifications for Finite-State Verification](https://doi.org/10.1145/302405.302672).
  *ICSE*, 411-420. A small property vocabulary; `reach` is not their
  scoped temporal existence pattern.
- **F7.** Yuan Yu, Panagiotis Manolios and Leslie Lamport (1999).
  [Model Checking TLA+ Specifications](https://doi.org/10.1007/3-540-48153-2_6).
  *CHARME*, LNCS 1703, 54-66. FIFO exploration, visited states, predecessors,
  invariant checks, deadlocks and shortest traces. Here keys store control
  state, enumerated values and register cell IDs.
- **F8.** Orna Kupferman and Moshe Y. Vardi (2003).
  [Vacuity detection in temporal model checking](https://doi.org/10.1007/s100090100062).
  *International Journal on Software Tools for Technology Transfer* 4(2),
  224-233. Positive witnesses help expose vacuous passes, not all vacuity.
- **F9.** W. M. P. van der Aalst, K. M. van Hee, A. H. M. ter Hofstede,
  N. Sidorova, H. M. W. Verbeek, M. Voorhoeve and M. T. Wynn (2011).
  [Soundness of workflow nets: classification, decidability, and analysis](https://doi.org/10.1007/s00165-010-0161-4).
  *Formal Aspects of Computing* 23(3), 333-363. No dead transitions;
  we do not check the option to complete from every reachable state.

### Authoring and output

- **F10.** Tim Bray, ed. (2017).
  [The JavaScript Object Notation (JSON) Data Interchange Format](https://www.rfc-editor.org/rfc/rfc8259.html).
  IETF STD 90, RFC 8259, sections 4-6. Ordered arrays, interoperable
  integers and unique member names (required here, recommended there).
- **F11.** Austin Wright and Henry Andrews, eds. (2018).
  [JSON Schema Draft-07, Core](https://json-schema.org/draft-07);
  with Geraint Luff, [JSON Schema Validation: A Vocabulary for Structural Validation of JSON](https://json-schema.org/draft-07/json-schema-validation),
  section 6. Internet-Drafts, 19 March. Editor constraints, not reachability.
- **F12.** Paul C. Bryan, Kris Zyp and Mark Nottingham (2013).
  [JavaScript Object Notation (JSON) Pointer](https://www.rfc-editor.org/rfc/rfc6901.html).
  IETF RFC 6901, sections 3-4. Escaped field names and zero-based indices.
- **F13.** GitHub (2019). [GitHub Flavored Markdown Spec](https://github.github.com/gfm/#fenced-code-blocks),
  version 0.29-gfm, section 4.5. Only top-level fences here; unclosed
  machine blocks are errors.
- **F14.** Mermaid contributors. [State diagrams](https://mermaid.js.org/syntax/stateDiagram.html).
  Mermaid documentation, `stateDiagram-v2`, aliases, arrows and `[*]` markers.
- **F15.** Carlos E. Budde, Christian Dehnert, Ernst Moritz Hahn, Arnd Hartmanns,
  Sebastian Junges and Andrea Turrini (2017).
  [JANI: Quantitative Model and Tool Interaction](https://doi.org/10.1007/978-3-662-54580-5_9).
  *TACAS*, Part II, LNCS 10206, 151-168. JSON automata precedent, not
  a compatible format or a probabilistic interpretation.
- **F16.** Marjan Mernik, Jan Heering and Anthony M. Sloane (2005).
  [When and how to develop domain-specific languages](https://doi.org/10.1145/1118890.1118892).
  *ACM Computing Surveys* 37(4), 316-344. Reuse an existing syntax and
  restrict the language to one job.

### Examples and independent evidence

- **F17.** Hana Chockler, Orna Kupferman, Robert P. Kurshan and Moshe Y. Vardi (2001).
  [A Practical Approach to Coverage in Model Checking](https://doi.org/10.1007/3-540-44585-4_7).
  *CAV*, LNCS 2102, 66-78. Change a model to probe property coverage;
  our examples use hand-picked edits, not an automated coverage metric.
- **F18.** Horatiu Cirstea, Markus A. Kuppe, Benjamin Loillier and Stephan Merz (2024).
  [Validating Traces of Distributed Programs Against TLA+ Specifications](https://arxiv.org/abs/2404.16075).
  arXiv:2404.16075. Compare observations at the same step boundary;
  the local test compares a single witness, not arbitrary logs.
- **F19.** GitHub. [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).
  *GitHub Docs*, required reviews, dismissal of stale approvals and
  required status checks. See also the [local review contract](playbooks.md#formalize-a-change).

### Execution in playbooks

- **F20.** Leslie Lamport and Stephan Merz (2017).
  [Auxiliary Variables in TLA+](https://arxiv.org/abs/1703.05121v2).
  arXiv:1703.05121v2, 29 May. History observations for checking a behavior
  without changing it. Here a field never read by a guard cannot affect the
  next row; this is not a general refinement proof.
- **F21.** David Harel (1987).
  [Statecharts: A visual formalism for complex systems](https://www.sciencedirect.com/science/article/pii/0167642387900359).
  *Science of Computer Programming* 8(3), 231-274. The outer task abstracts
  a local activity. The scheduler connects flat machines explicitly; there
  are no concurrent regions, implicit event propagation or statechart interpreter.

### Symbolic values

- **F22.** Margus Veanes (2013). [Applications of Symbolic Finite Automata](https://www.microsoft.com/en-us/research/publication/applications-of-symbolic-finite-automata/).
  Here predicates are closed integer intervals, not arbitrary formulas.
- **F23.** Susanne Graf and Hassen Saidi (1997).
  [Construction of abstract state graphs with PVS](https://doi.org/10.1007/3-540-63166-6_10).
  Here the restricted tests and writes allow exact finite classes with
  concrete witnesses, not a general abstraction procedure.

### Formal semantics and export

- **F24.** Leslie Lamport (2002). [Specifying Systems](https://lamport.azurewebsites.net/tla/book.html).
  Here export guarded actions and state invariants, not fairness assumptions.
- **F25.** [Theorem Proving in Lean 4](https://lean-lang.org/theorem_proving_in_lean4/).
  Inductive definitions and proofs over normalized models, not extracted code.
