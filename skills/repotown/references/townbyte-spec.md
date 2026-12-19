# TownByte: play a pull request

In a simulated TownByte repository, click a PR to play its head.
Click Town Hall to play the default branch
(called `main` here). If a change breaks the game, the Simulator shows the
error in that revision. Fix it with another change.

For a simulated GitHub Pages Action, dispatch a successful deployment first.
Open the Pages airport, or follow the Actions factory's deployment link, to play the published snapshot.
Later changes to main do not change the site until another deployment succeeds.

TownByte has two hosts. The arcade runs the game **inside** the repository.
[NPC playbook triggers](playbooks.md#write-a-townbyte-trigger) run once per
event without a console. A repository's `main.tb` never controls the town.
A player should be able to read every line.
A deterministic NPC should be able to change one line without guessing what
the others mean.

```text
x = 76
speed = 1  # pixels per frame
while 1:
    if held(LEFT) and x >= speed:
        x = x - speed
    if held(RIGHT) and x + speed <= 152:
        x = x + speed
    clear(15)
    rect(x, 108, 8, 4, 7)
    flip()
```

Hold right for two frames. The paddle appears at x = 77, then 78. Replace
just the `1` in `speed = 1` with `2` and restart. Now it appears at 78,
then 80. That's a whole change a player can review.

To try it, use the listing above as `source` in a simulated town:

```js
const game = content => [{ path: "main.tb", content }];
const viewer = RepoTown.view(container, {
  name: "sample/paddle",
  branch: { files: game(source) },
  pulls: [{ id: "faster", title: "Speed up", branch: "speed",
    files: game(source.replace("speed = 1", "speed = 2")) }],
});
viewer.inspect("faster"); // Use "branch" for Town Hall.
```

`branch.files` supplies main and `pulls[].files` supplies each PR's head.
Edit a snapshot with `viewer.update(data)` or preview a [structural
edit](#applying-a-rule) in a worker. A [merge](#merging-text) updates main,
not the other PRs. An unrelated PR can omit `files`; an explicit `files: []`
means a head without `main.tb`, including a proposed deletion.

- [Language](#language) and [console](#console)
- [Two complete games](#two-complete-games) and [Ducky's six issues](#six-issues-for-ducky)
- [Deterministic edits](#deterministic-edits) and [merging text](#merging-text)
- [PromptByte crafting table](#promptbyte-crafting-table), [Simulator](#simulator), [worker execution](#worker-execution) and [WebGL presentation](#webgl-presentation)

### Experimental RuleByte primitive

The source checkout includes a scalar rule compiler for card-game engine work
at `src/engine/cards/rulebyte.js`. `compileRule(source, inputs, output)` checks
read-only `event_` inputs as `number`, `boolean` or `string`, and `result` as
`number` or `boolean`, then executes
the rule using the bounded TownByte trigger runtime. Numbers must be finite,
including intermediate results. Boolean inputs are JavaScript booleans;
comparisons and logical operators produce boolean results. Strings support
equality with other string inputs, not literals or ordering.

Card games map selected card properties, resources and authorized town inputs
to these scalar bindings. See the [card-game guide](card-games.md) for the
contribution format, effects, worker hosting and current limitations.

## Language

One plain-text file, `main.tb`. Start at the top. Assignments create or
replace variables in **one scope**, including inside a loop. The only value
type is a **JavaScript Number** (IEEE 754 double precision). There are no strings, booleans,
user-defined functions, lists, indexing, objects, imports or hidden callbacks.
The few built-ins below are the entire interface to the machine. The loop
borrows from Pygame; TownByte does not run Python or load Pygame.

### Reading a file

Normalize CRLF and CR to LF on entry. Keep everything else, including blank
lines, comments and the presence or absence of a final newline. Use one
statement or block header per line. Each block adds exactly four spaces.
Tabs are errors. Ignore blank and comment-only lines for indentation.
`#` starts a comment through the end of the line.
A block needs at least one statement. An empty file simply finishes.

Names are case-sensitive ASCII letters or `_`, then letters, digits or `_`.
Reserve keywords, built-in names and button constants. Reject `True`,
`False`, `def` and `return` rather than treating them as variable names.
Decimal literals can include a point and an exponent: `0`, `.5`, `2.`,
`1.25`, `1e-4`, `2E+3`. The integer part cannot have unnecessary leading
zeros. No quotes outside comments, line continuations or semicolons.

In this grammar, quoted words are literal, `[]` means optional and `{}` means
repeat. `NL` ends a logical line (including the last one at EOF); `IN` and
`OUT` mark changes of indentation, with open blocks closed at EOF.

```ebnf
program    = { statement }
statement  = name "=" expr NL
           | command "(" [ args ] ")" NL
           | "if" expr ":" block [ "else" ":" block ]
           | "while" expr ":" block
block      = NL IN statement { statement } OUT
command    = "clear" | "rect" | "number" | "flip"
args       = expr { "," expr }
expr       = conjunction { "or" conjunction }
conjunction = comparison { "and" comparison }
comparison = sum [ ("==" | "!=" | "<" | "<=" | ">" | ">=") sum ]
sum        = product { ("+" | "-") product }
product    = atom { ("*" | "/" | "%") atom }
atom       = decimal | button | name | "(" expr ")"
           | "-" atom | ("held" | "pressed") "(" expr ")"
button     = "LEFT" | "RIGHT" | "UP" | "DOWN" | "A" | "B"
```

- Evaluate operands and arguments left to right. Repeated binary operators
  at one precedence associate left. Comparisons do not chain. `=` assigns;
  `==` compares. Assignment evaluates its right side before writing.
- Minus is a separate unary operator. Arithmetic and comparisons use
  JavaScript number semantics. `1 / 2` yields `0.5`, `-5.5 % 2` yields
  `-1.5`, and `0.1 + 0.2` yields `0.30000000000000004`. Large integers
  can lose precision. Overflow produces signed infinity, not a fault.
  `1 / -0` yields `-Infinity`; `0 / 0` yields `NaN`, which is unequal to itself.
- Both signs of zero and `NaN` are false. All other numbers are true.
  Comparisons, `and`, `or` and input queries always return `0` or `1`.
  `and` skips its right side when the left is false; `or` skips it when
  the left is true. For example, `2 and 3` yields `1`.
- `if` runs the chosen block once. `while` tests before each iteration.
  Continue after the block when false. End of file finishes without an
  implicit `flip()`. An unassigned read, even of a name assigned only in
  a skipped block, is a runtime error.
- Check the whole syntax, names of built-ins and argument counts before
  starting. Check variable reads and computed ranges only when executed.
  `def`, `return` and bracket syntax are unsupported, not extension points.

### Parsing source

In a source checkout, import `parseTownByte(source, revision = null)` from
`src/engine/townbyte/parser.js`. It returns a `program` with normalized
`source`, a `body` array of [statements](#match-structure-edit-text) and
ordered `tokens`. Each token has `kind`, `text`, `start` and `end`; joining
the text, including spaces, comments and newlines, reproduces `source`.
Every node has half-open `start` and `end` offsets. Grouping parentheses
are included in the grouped expression's span, not separate nodes.

The parser throws a `SyntaxError` on the first [diagnostic](#diagnostics)
with `revision`, `file`, `phase`, `code`, `line`, `column`, `start`, `end`
and `message`. Missing tokens at line end have an empty span. Parsing
never runs the program.

### Trigger mode

`compileTrigger(source, inputs, outputs, revision)` in
`src/engine/townbyte/runtime.js` parses and links a trigger once. Call the
result with a snapshot of the named `event_` numbers. It returns the
requested output values in order at EOF and keeps no state between events.
Reads must be defined on every incoming path, and each output must be
assigned on every path. The body of a `while` may execute zero times.

Event variables are read-only. Button names, `held`, `pressed` and all
console commands, **including `flip()`**, are syntax errors even in skipped
branches. A trigger has a total budget of 2,048 statements including loop
tests, not a per-frame budget. Arithmetic and source limits are unchanged.

## Console

The [Arcade screen size](https://arcade.makecode.com/hardware/adding) is
**160 × 120**. The [default Arcade palette](https://arcade.makecode.com/developer/images)
has 16 entries, not 256. This is a retro 8-bit style machine with **4 bits
per pixel**, not an 8-bit limit on coordinates or arithmetic.

| Index | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| RGB | transparent | `ffffff` | `ff2121` | `ff93c4` | `ff8135` | `fff609` | `249ca3` | `78dc52` |
| **Index** | **8** | **9** | **10** | **11** | **12** | **13** | **14** | **15** |
| RGB | `003fad` | `87f2ff` | `8e2ec4` | `a4839f` | `5c406c` | `e5cdc4` | `91463d` | `000000` |

The top left is (0, 0). Right increases x; down increases y. The last pixel
is (159, 119). Clip drawing to the screen before iterating pixels. Later
opaque pixels replace earlier ones. Start with a black screen and drawing
buffer. Index 0 in a shape or glyph leaves the destination intact; clearing
to 0 replaces the buffer with transparency, displayed over a black matte.

| Built-in | Effect |
| --- | --- |
| `clear(color)` | Fill the drawing buffer with one palette index. |
| `rect(x, y, w, h, color)` | Fill `w` columns and `h` rows starting at `(x, y)`. Zero size draws nothing. Negative size is an error. A 1 × 1 rectangle draws a pixel. |
| `number(value, x, y, color)` | Draw JavaScript's `String(value)`, including fractions, exponents, `Infinity` and `NaN`, in fixed 5 × 7 glyphs with a 6-pixel advance. |
| `held(button)` | `1` if down at the input sample, otherwise `0`. |
| `pressed(button)` | `1` for a new press since the previous sample, even if released before sampling; otherwise `0`. Reading does not consume it. |
| `flip()` | Publish the completed picture, keep its pixels for further drawing and yield until the next world tick. |

Coordinates and sizes must be finite. Truncate each toward zero only when
drawing, after checking for negative sizes. For example, adding `0.5` to
`x` each frame moves a rectangle one pixel every two frames.

Colors must be integers 0–15. Buttons are read-only names for integers:
`LEFT = 0`, `RIGHT = 1`, `UP = 2`, `DOWN = 3`, `A = 4`, `B = 5`.
Input queries accept any expression yielding an integer 0–5; other values are runtime
errors. Directions are independent; code decides
what to do if opposites are held. No clock, random input, files, network,
audio or external assets. The same source and sampled inputs give the same
game. The console palette does not recolor the surrounding RepoTown UI.

## Two complete games

Each listing replaces the whole file. Count frames from the first `flip()`.

### Three in a Row

Move the paddle with left and right. Catch three consecutive drops. A miss
clears the streak. Press A to start over, including after a win.

```text
x = 76
dx = 78
y = 0
streak = 0
while 1:
    if pressed(A):
        x = 76
        dx = 78
        y = 0
        streak = 0
    else:
        if streak < 3:
            if held(LEFT) and x >= 2:
                x = x - 2
            if held(RIGHT) and x <= 150:
                x = x + 2
            y = y + 1
            if y == 105:
                if dx < x + 8 and dx + 4 > x:
                    streak = streak + 1
                else:
                    streak = 0
                y = 0
                dx = dx + 52
                if dx > 130:
                    dx = 26
    clear(15)
    rect(x, 108, 8, 4, 7)
    rect(dx, y, 4, 4, 3)
    if streak > 0:
        rect(2, 2, streak * 12, 3, 5)
    if streak == 3:
        rect(72, 50, 16, 16, 5)
        number(streak, 78, 54, 15)
    flip()
```

With no input, frames 1 and 2 show the drop at y = 1 and 2. Frame 104
ends just above the paddle. At 105 the drop would cover row 108; score
before resetting it. The bar is 12 pixels wide and the new drop is at
(130, 0). Staying still misses on frame 210. A paddle ending immediately
before the drop (x = 122, dx = 130) also misses.

To win, stay still through 105, hold right for frames 106–131, then release.
The paddle at x = 128 catches on 210. Hold left for 211–262 and release.
At x = 24 it catches on 315. A gold square shows 3 and frames keep
flipping. A on 316 shows the starting positions with no bar.

### Beacon Chase

Use the D-pad to reach the small square. Hold B for a faster stride.
The beacon moves to the opposite corner after each catch. A resets the round.

```text
x = 8
y = 8
tx = 20
ty = 8
score = 0
while 1:
    if pressed(A):
        x = 8
        y = 8
        tx = 20
        ty = 8
        score = 0
    else:
        step = 2
        if held(B):
            step = 4
        if held(LEFT) and x >= step:
            x = x - step
        if held(RIGHT) and x + step <= 154:
            x = x + step
        if held(UP) and y >= step:
            y = y - step
        if held(DOWN) and y + step <= 114:
            y = y + step
        if x < tx + 4 and x + 6 > tx:
            if y < ty + 4 and y + 6 > ty:
                score = score + 1
                tx = 156 - tx
                ty = 116 - ty
    clear(15)
    number(score, 2, 110, 1)
    rect(tx, ty, 4, 4, 5)
    rect(x, y, 6, 6, 9)
    flip()
```

Hold right and B. Frame 1: x = 12, score 0. Frame 2: x = 16,
score 1, beacon at (136, 108). Press A on frame 3: x = 8, score 0.
Holding A into frame 4 is not another press.

## Merging text

A simulated repository owns immutable source revisions. Each
records an ID, parent revision(s) and exact normalized `main.tb` text or
absence. Main and PR heads point to revisions. A PR retains its fork base.
Unrelated city updates do not change source IDs. Branch edits create new
heads; never reconstruct source from a running game's variables.

Use `branch.files` for the current main **view**, not as history. Unlike
ordinary files, `main.tb` is rejected if duplicated or over 4,000 UTF-16
code units after newline normalization. Apply that same limit to merged
output without changing either ref on failure. The [playbook coding model](playbooks.md#developer-coding-loop)
stores check flags per region, not source text.

`RepoTown.toState(world.model)` saves `branch.townbyte` alongside the files.
It holds `main` (a repository-local ID such as `tb000001`), `pulls`
(`{id, base, head}`) and `revisions` (`{id, parents, source}`, with `null`
for absence). Keep this history intact when saving and restoring a town.
The normalized branch and source PRs expose `sourceRevision`. A new PR
forks from current main; an unchanged fork shares main's revision.

1. Diff the common base separately against current main and the PR head.
   Compare exact lines including indentation, comments and terminators.
   Use a consistent shortest edit script, preferring deletion on ties.
2. Apply disjoint base-line edits in order. Take identical edits once.
   Different replacements of overlapping lines, delete versus edit, or
   different insertions at the same gap conflict. Insertions strictly
   inside a replaced span conflict; ones at its boundaries stay outside.
   Treat simultaneous differing file creations as a conflict.
3. Show both alternatives and the base for each conflict. Keep conflict
   state outside the runnable file. A resolution creates a new head based
   on the reviewed main, retaining the prior head as a parent. Recheck both
   ref IDs before publishing a resolution or merge. Recompute if either moved.
4. A clean merge advances main to a new revision with both parents. Only
   unresolved **text conflicts** add a TownByte merge block. Syntax and
   runtime failures are visible, not vetoes. Existing unrelated review,
   dependency and [stack rules](city.md#features-and-floors) still apply.

For example, changing `speed = 1` to `2` on main and `3` on a PR conflicts.
The PR still plays at speed 3. Choosing `3` resolves that hunk. Two changes
to `2` agree; changing the paddle color instead is independent.

In the host town, expand **Resolve conflicts in main.tb** and choose
**Keep main** or **Keep PR** for every hunk. Or read the open PR's
`review = world.resolve(id).sourceMerge`. It contains the three ref IDs,
ordered `parts`, `conflicts` and a blocking `problem` if any. Call
`world.resolveTownByte(id, review, choices)` with one `"main"` or `"head"`
per conflict in order. Resolution preserves independent edits and returns
the PR to pending review. After approval, pass a fresh review to
`world.merge(id, by, review)`. Both operations return `false` for stale
refs. Review again rather than replaying old choices.

**A clean merge can break the game.** Start with this loop:

```text
while 1:
    if held(A):
        x = 76
        # Update the paddle
        y = 108
    flip()
```

Main removes `x = 76`. The PR independently removes `y = 108`. Each
version parses. The edits are separated by a comment, so both deletions
merge. Now `if` has only a comment: Town Hall shows **Broken** at the
first missing body statement (line 4, `flip()`). Restore an indented
assignment in a follow-up PR. Separately, a PR that simply removes the
colon from `while 1:` is already broken in its own Simulator. Merging
that PR without a text conflict makes main show the same error until fixed.

## Deterministic edits

Give Ducky a rule, not a prompt. The same rule and source revision must
produce the same proposed patch or diagnostic, with or without a running
Simulator. Neither the NPC nor the rule needs to execute the game. This
is a **language contract**, not a new field accepted by
[`definePlaybook`](playbooks.md#author-a-portable-playbook).

### Match structure, edit text

Parse once into a syntax tree with half-open source spans (zero-based UTF-16
offsets in the normalized file). Keep raw tokens and trivia for printing.
Match code, not comments that look like code. Use the same spans
for diagnostic locations and stepping. No special comments or node IDs.

| Node | Named parts |
| --- | --- |
| `assign` | `name`, `value` |
| `if` | `test`, `body`, optional `else` block |
| `while` | `test`, `body` |
| `call` | built-in `name`, ordered `args` |
| `binary`, `unary` | `op` and `left`/`right` or `operand` |
| `read`, `literal` | variable `name` or unsigned numeric `value`; button constants are literals with their original spelling preserved in the source |

The root and each block are ordered sequences of statements. Grouping
parentheses affect tree shape but do not require a matcher for parentheses.
Use finite JSON numbers for literal patterns (negative numbers include
the unary minus), `{"kind":"read","name":"x"}` for a
variable and `{"capture":"n"}` for an expression to reuse. Omitted fields
are unconstrained. Match argument sequences at exact length and in order.
Each capture binds once per edit. JSON arrays describe syntax, not values a
TownByte program can store.

For the opening paddle example, this rule makes one change:

```json
{
  "version": 1,
  "id": "paddle.faster",
  "edits": [
    {
      "match": {"kind":"assign", "name":"speed", "value":1},
      "replace": {"value":2}
    }
  ]
}
```

```diff
-speed = 1  # pixels per frame
+speed = 2  # pixels per frame
```

Only the digit changes. To change movement **only when moving right**,
start at the same original revision and match the addition inside the loop:

```json
{
  "version": 1,
  "id": "paddle.right-slow",
  "edits": [
    {
      "within": {"kind":"while", "test":1},
      "match": {
        "kind":"assign", "name":"x",
        "value":{"kind":"binary", "op":"+",
                 "left":{"capture":"position"}, "right":{"kind":"read", "name":"speed"}}
      },
      "replace": {
        "value":{"kind":"binary", "op":"+","left":{"use":"position"}, "right":1}
      }
    }
  ]
}
```

```diff
-        x = x + speed
+        x = x + 1
```

This locks the right stride to one pixel even if `speed` later changes.
The subtraction and boundary check are untouched. Matching just `x` inside
the loop would select both assignments and must fail as ambiguous.

### Applying a rule

In the browser, use the immutable revision and a distinct preview ID:

```js
const { main, revisions } = viewer.world.model.branch.townbyte;
const revision = revisions.find(row => row.id === main);
const { patch, status, revision: preview } =
  await RepoTown.editTownByte(revision, main, rule, "preview-1");
```

This runs in a separate worker, without starting a game or publishing
`preview.source`. For scenarios and tests, `src/engine/townbyte/rules.js`
exports the two pure operations `proposePatch(revision, expectedId, rule)`
and `applyPatch(revision, patch, resultId)`. The latter returns
`{status, revision}`. Keep the returned revision, including any replay or
repair receipt, when chaining operations.

1. Take an immutable source revision, expected revision ID and a versioned
   rule with a stable ID. Accept 1–16 edits, at most 16 KiB of JSON and 32
   levels of nesting. Reject unknown versions, fields, malformed nodes,
   unbound captures and invalid child types. No callbacks or host expressions.
2. Require the expected revision. For a normal rule, require valid syntax.
   Visit nodes in source order, parent before children. Optional `within`
   restricts matches to descendants of one matching block owner. Each
   selector must match exactly once. Return `NO_MATCH` or `AMBIGUOUS` with
   candidate locations instead of picking a nearby statement.
3. Each edit has one operation. `replace` supplies new values for named
   fields of the matched node. `before` or `after` inserts a nonempty sequence
   of complete statement nodes beside a matched statement. `wrap` puts a
   matched contiguous statement range inside an `if` with a supplied test;
   the optional `through` selector picks the inclusive end in the same block.
   With no end, wrap just the match. By default the range becomes the
   `if` body; providing a `then` sequence puts that sequence in the body
   and the range in `else`. These operations suffice to add state,
   update a condition, draw another object or guard an existing update.
4. Resolve all selectors against the **original** tree, then apply the
   patch atomically. Reject overlapping replacements and competing inserts
   at the same gap. A boundary insertion is outside a wrapped range. Use
   original text for captures, adding parentheses when precedence requires.
   Print new nodes with four-space blocks and spaces around binary operators.
   Preserve comments, indentation of untouched lines and unrelated text.
   Reject a replacement that would discard a comment. Reparse and check the
   intended tree and size before returning anything writable.
5. Return `{revision, ruleId, edits}` in source order. Each text edit has
   `{start, end, expected, replacement}`. Check revision and expected slices
   before applying right to left. A stale check returns `STALE`, not a
   partial result. Identical output is `UNCHANGED`. Retrying a patch
   against its recorded result returns `UNCHANGED` before the stale check;
   identify that result by the original revision, rule and exact patch,
   not by guessing from similar code. Never apply an insertion twice.
   No operation here saves, commits or merges.

**Faults are explicit.** An edit such as
`{match: {kind: "while", test: 1}, fault: "drop-colon"}` marks the patch
with `fault: "drop-colon"` and can drop the colon
token of one uniquely matched `if` or `while`. It must produce the expected
missing-colon diagnostic. Record the resulting revision, exact inverse edit
and surrounding line. For `while 1:` the fault yields `while 1` and
`Expected ':'` at column 8. A `{repair: true}` edit checks that broken
revision, line and diagnostic, reinserts the colon and reparses. It does
not need a valid tree to locate the missing token. If someone changed the
line in the meantime, return `STALE`. Do not guess a repair. Normal rules
never bypass syntax checks; they can still introduce gameplay bugs.

### Browser-local edit suggestions (experiment only)

In a small Chrome WebGPU trial using Clover's worker, we supplied the
target lines for 12 edits to short TownByte programs. The host kept the
indentation, comments and surrounding code. Qwen2.5-Coder-1.5B Instruct
(`q4f16`) produced 11 patches that parsed and 10 that matched the intended
edit exactly, compared with one exact edit from Clover's current 0.5B
model. On the nine tasks tried both ways, the 1.5B model made eight exact
edits with the lines selected and five when rewriting the whole file.
The trial did **not** test whether the model could find the right lines.

On an Apple M5 Pro, the 1.5B model used about 1.35 GB of browser storage.
It loaded in 17–23 seconds cold or 1.4 seconds cached. A targeted edit
took 0.83 seconds at the median.

**Keep suggestions separate from deterministic rules.** One patch parsed
but used `pressed(B)` instead of `held(B)`, so holding B scored only once.
The trial checked behavior against the expected input and drawing traces,
not a running Simulator. A future editor could show a diff for the player
to review after checking the revision, edit scope, syntax and behavior.
Never apply a model reply automatically.

## Six issues for Ducky

Can a deterministic NPC build [Three in a Row](#three-in-a-row)? **Yes,
given authored edits and a known starting point.** Free-text issue titles
alone are insufficient. Start with a valid game that draws a blank frame:

```text
while 1:
    clear(15)
    flip()
```

Each issue below requires the previous result, starting with that file.
Associate the issue ID with a versioned rule, expected predecessor and
input/frame check outside the prose. Insert initializers before the loop,
updates before `clear` and drawing before `flip`. Use the final listing
above for the exact statements. Each intermediate game still flips.

For example, the entire first issue is two insertions. It targets the loop
and `flip()` by structure, so adding a comment above either does not change
the match:

```json
{
  "version": 1,
  "id": "G1",
  "edits": [
    {
      "match": {"kind":"while", "test":1},
      "before": [{"kind":"assign", "name":"x", "value":76}]
    },
    {
      "within": {"kind":"while", "test":1},
      "match": {"kind":"call", "name":"flip", "args":[]},
      "before": [{"kind":"call", "name":"rect",
                  "args":[{"kind":"read", "name":"x"}, 108, 8, 4, 7]}]
    }
  ]
}
```

| Issue | Structural change | What the player can check |
| --- | --- | --- |
| G1 · Show a paddle | Insert `x = 76` and the paddle `rect`. | Frame 1 has an 8-pixel paddle centered at row 108. |
| G2 · Move it | Insert the two guarded left/right updates. | Hold right 40 frames: x stops at 152. |
| G3 · Add a drop | Insert `dx = 78`, `y = 0` and the drop `rect`. | A stationary 4 × 4 square is above the paddle. |
| G4 · Make it fall | Add the y increment and arrival block with reset, lane advance and wrap. | Frame 105 starts the next drop at (130, 0). |
| G5 · Count catches | Initialize `streak`; insert the overlap test before the arrival's `y = 0` and draw the bar. Cap increments at three with a nested `if streak < 3:`. | Idle: one segment at 105, none at 210. |
| G6 · Win and replay | Wrap movement through arrival in `if streak < 3:`. In a second rewrite, wrap that guard in the `else` of the A-reset test. Add the gold square and winning score. | Follow the winning trace, then press A to reset. |

For G6 the inner cap from G5 is redundant. Remove it by replacing the
hit branch's `body` with the single increment before wrapping. Use a
sequence of checked rewrites for nested changes, each using the previous
result as its input. No free-form text generation is needed.

`src/engine/townbyte/catch.js` exports `catchStarter` and `catchIssues`.
Each issue has an `id`, `predecessor` and ordered `rules`. The scenario in
`test/townbyte-source.test.mjs` applies them to merged source, runs the
intermediate games with sampled inputs and merges six PRs. Its final
`main.tb` matches the listing above exactly.

**Scheduling is separate.** The [board](playbooks.md#communication-and-overlapping-prs)
ranks eligible offers, not a dependency queue. In a synthetic trial with
seed `catch`, Ducky took G4 first, then G5 before G4 merged despite
`blockedBy` links. Keeping G2–G6 `work.unplaced: true` and releasing only
the next issue externally after each merge yielded G1 through G6 in order
with Mona reviewing. That trial exercised scheduling and simulated file
checks, **not** TownByte source edits. The authored rules do not change playbook
activation, scheduling, issue schemas or PR automation.

## Worker execution

Use one authoritative **Web Worker** for the town's Simulator service.
In a worker-hosted town, run it beside the world on the server side of
the [server/client boundary](city.md#server-and-clients). A local town
with an in-page world must delegate to a worker, forwarding fixed world
steps and confirmed source revisions. The page never parses, interprets,
steps or rasterizes game code. Clients of `RepoTown.spawn().connect()`
share the city worker. Room viewers connected through `RepoTown.hostRoom`
subscribe to that same worker. A host without a worker service reports
**Unavailable** rather than running an interpreter on the viewer's page.

Load only the bundled interpreter. Treat source and rules as data:
no JavaScript evaluation, user-selected modules, string timers or access
to the host, repository operations or other simulations.

### One tick, many statements, at most one picture

1. At start, parse the pinned source into statements with source spans
   and explicit control-flow successors. Start at statement one, with no
   variables, all buttons up and both buffers black.
2. At the start of a game frame, latch the controller's down bits and
   accumulated press edges in received order. Repeated down events do not
   generate new edges. Clear pending edges after latching. Keep this sample
   through every statement until `flip()`, even across world ticks.
3. Each actual world step grants each running session up to **128 statement
   steps**. An assignment, command, `if` test or `while` test is one step.
   A jump, indentation or `else` costs no separate step. Every loop back
   edge returns to its charged test. Do not bank unused steps.
4. `flip()` publishes an immutable completed frame, increments its number,
   resets the no-flip counter and suspends execution just after the call.
   The next tick starts a new sample. If the slice ends first, keep the
   program position, variables, sample and unfinished drawing private.
   Resume next tick without presenting a partial picture.
5. After **2,048 consecutive non-presenting steps** with more work pending,
   stop that session at the last executed statement with `NO_FLIP`.
   The counter spans tick boundaries and manual steps. `while 1:`
   with only `x = 1` in its body faults on line 2 after 16 full ticks;
   other sessions and NPCs continue.

Bound the cost of a single step too: at most 16 nested blocks, 32 expression
levels, 64 expression nodes per statement and 128 distinct variable names.
Reject larger programs with a located limit error.
One drawing command visits at most the clipped screen or 25 glyphs, never
an unbounded off-screen rectangle.

Count [simulation steps](city.md#engine), not display refreshes or broadcasts.
The default step is 1/30 of a simulation second at 0.5 simulation seconds
per real second: **at most 15 game frames per real second** at that pace.
Changing the snapshot rate or using reduced motion does not change the game.
Pausing the world suspends automatic progress. Do not create a catch-up timer.

### Pause, Step and Restart

Pause stops only this revision's run. Step while paused executes one
statement on the worker, using the same limits and frame sample, and
reports the next line and current scalar values. A manual `flip()` presents
once and leaves the run paused. Resume continues at that next statement.
Restart clears program state, held input, counters, diagnostics and pixels,
then starts the selected revision from the top. It does not change source.

For the opening paddle example, sample right before starting. The successive
lines are 1, 2, 3, 4, 6, 7, 8, 9, 10. After step six, x is 77 but the
display is still black. Step nine publishes the paddle at 77 and the next
line is 3. One automatic tick with the same input gives the same frame.

### Check the execution model

From a source checkout, run `lean spec/TownByte.lean` with Lean 4 and
`node --test test/townbyte-runtime.test.mjs` for the JavaScript cases.
The [Lean model](https://github.com/githubnext/repotown/blob/main/spec/TownByte.lean)
starts at the parsed statements. It represents the program counter as the
statements still to execute and a screen as a function from in-bounds
coordinates to palette indices.

`splitBudget` proves that dividing a slice with the same input sample gives
the same result when execution stops at the first flip or fault.
`pendingWork` proves that a resumable slice with work still pending used
its full budget and stayed below the no-flip limit. `publication` proves
that a run either preserves the displayed picture and frame number or
publishes the drawing buffer exactly once and resets the counter.
Executable examples cover the paddle, floating-point arithmetic, clipped drawing
and the 2,048th step. The model takes number formatting from the host.
These are checks of the model, not a proof of the JavaScript
implementation, parser, diagnostic locations or worker transport.

### Diagnostics

Return the revision, `main.tb`, phase, stable code, one-based line and
column, and a short explanation. Count columns in UTF-16 code units. Point
to the failing token, or the insertion position for a missing token. Stop
at the first error; never replace an invalid program with a previous one.

| Source or event | Expected result |
| --- | --- |
| `while 1` without `:` | Syntax, `MISSING_COLON`, 1:8, “Expected ':' after the condition.” |
| Two spaces before `flip()` under `while 1:` | Syntax, `INDENT`, 2:3, “Indent this line by four spaces.” |
| `x = missing + 1` | Runtime, `UNSET`, 1:5, “Set missing before reading it.” |
| `clear(16)` | Runtime, `COLOR`, 1:7, “Use a palette index from 0 to 15.” |
| A loop exhausts the no-flip limit | Runtime, `NO_FLIP`, “Game did not reach flip().” |

## PromptByte crafting table

In an editable simulated town, open **Capital → Code → Create TownByte game**
to start a local draft with an empty black screen. **Open .tb** loads a local
file. Choose **Resume TownByte draft** to return to your work.
For an existing game, choose **PromptByte crafting table** under the Simulator
to remix the selected revision.

From the default branch's crafting table in a local town, **Open pull request**
proposes a changed `main.tb` without changing main. Play the proposed version
in the pull request's simulator. Another reviewer must approve it before it
can merge. In a solo town, assign a resident the **Review open PRs** playbook
to let the town review and land it.
If the town has a Pages workflow configured for pushes, merging starts that
workflow; play the deployed snapshot from the Pages airport.

**On start** runs once. The **Game loop** reads its blocks left to right,
top to bottom, shows the picture, then repeats. Open a local file containing
the paddle example at the top of this guide, then try changing its movement:

1. Choose a rule to load it into the 3×3 grid, or **+** to make a new one.
2. Pick up **Hold Right** from the inventory and place it in the grid.
   Place **Change** beside it. You can also drag or Shift-click a block.
3. Lift **By**, pick `2` from the value blocks, choose **Done**, then
   **Apply rule**. The crafted rule moves `x` by two each frame while
   you hold Right. **Press** moves it just once per press.
4. Use the ordering arrows to run the rule before drawing the paddle.
   Focus the preview for keyboard controls or use its on-screen pad.

Lift a value or **Test** to build an expression from blocks or type it.
Try `0.5` or `1 / 2` in **By** for half-pixel movement.
After clicking a digit or typing, Enter activates **Done** without changing
the game. Review the rule, then choose **Apply rule** to update the preview.
Enter and Space activate a keypad token you focus with the keyboard.
While typing with **Done** focused, Space inserts a space and Enter finishes.
Escape puts the held block back.

If the preview stops because a variable was read before it was set, choose
**Add On start: Set x to 0** (shown with the missing variable's name).
This adds one editable rule at the beginning and restarts the preview.
You can undo it or leave the error in place and edit the rule yourself.

The editor accepts one `while 1:` loop ending in a single `flip()`. It
retains nested `if` / `else` groups. A rejected edit leaves the previous
draft intact. Accepted edits restart a private preview at 15 ticks per
second, independent of the town clock. They never change the repository,
the published site, a shared game or lesson progress. **Original game** reloads
the inspected source. The viewer remembers drafts while the same source
is open; **Download main.tb** to keep a copy across page loads.
If the editor worker fails, **Retry** opens a new worker with the last
accepted draft. Unapplied edits are not restored.

## Simulator

When main or any PR contains `main.tb`, **Simulator** is the selected tab
on ordinary open. It is part of the existing inspector, not a new browser tab.

| Open | First view | Still available |
| --- | --- | --- |
| PR | Simulator for the exact PR head, even if merging conflicts | Files for the proposed source; Details for checks, reviews, related work and back navigation |
| Town Hall | Simulator for current main | Team and Code, with `main.tb` open by default |
| Pages run or airport | Simulator for the published snapshot | Files for the deployed source and Details |

Show the ref and short revision ID above the console. A shell LED shows the
state, with a tooltip and a live status label for assistive technology. Preserve
explicit destinations such as **Code** and the user's selected tab during
ordinary refreshes. No Simulator tab or worker work for other repositories.

- **Loading** clears the previous picture while the revision is resolved.
  **Playing** shows a compact rectangular green console with a flat, vent-free
  shell. The 4:3 screen sits above a cross-shaped D-pad and round A/B keys.
  Small slanted playback buttons sit below A/B.
  Keep the hardware layout fixed across states: disable unavailable buttons
  instead of hiding them. **Paused** enables Step and Resume. **Finished**
  retains the last presented picture and Restart.
- **Broken** replaces the screen contents with the selected revision's diagnostic and a
  link to the highlighted source line. **Missing source** means this revision has no `main.tb`.
  **Unavailable** reports a worker, connection or display failure separately
  and offers retry. Neither is a syntax failure.
- Keep the surrounding tabs, status and controls in [RepoTown's theme](branding.md).
  Use named buttons, visible focus and text for errors, not color alone.
  Route arrow keys and Z/X (A/B) only while the game has input focus.
  Provide equivalent on-screen controls with independent pointer tracking.
  Release inputs on blur, pointer cancellation, loss of control or departure.
  Escape and tab navigation remain available. Announce state changes, not frames.

### One session per viewed revision

Each town keys runs by repository, source revision and exact normalized
text, **not** the global city revision or a tab ID.
First visible subscription starts a run;
later viewers get its current state and a full picture. Two refs at the
same revision share a run. Different revisions never share mutable state.

The first viewer controls input, Pause, Step and Restart. Others spectate.
On controller departure, clear input and pass control to the longest-waiting
subscriber. The worker ignores duplicate or older command sequences and
controls from spectators or expired run generations.
For replay tests, capture accepted button samples by game frame, not by
browser timestamp. Live runs only need the current sample and pending bits.

When a ref advances, release its old subscription and join the new revision.
Hiding the tab, closing the inspector, leaving the town or disconnecting
also unsubscribes. Last departure releases all interpreter state, pending
input, frames and delivery queues. Reopening starts a fresh run. Never
terminate a shared town worker just to close a game.

A dedicated `MessagePort` identifies a local subscription. Rooms use a
connection-scoped RPC stream and encode packed pictures as base64 in JSON.
Deliveries carry a run generation, revision and sequence. Restart advances
the generation. Closing the old port or cancelling the stream prevents a
slow healthy frame from painting over a broken new head.

## WebGL presentation

The server computes pixels once. The viewer draws **one textured quad**,
not one object per game pixel. No WebGL context is needed on the server.
The binary frame stream is separate from [city document revisions](city-server-spec.md).

1. Pack rows top to bottom, two pixels per byte, even x in the high
   nibble. A full frame is **9,600 bytes** before transport encoding.
   A row starting with colors 7 and 3 starts with byte `0x73`.
2. Send completed frames only. Keep at most one unacknowledged picture
   per viewer and replace pending work with the latest complete picture.
   Compare against that viewer's last delivered pixels before sending;
   skip identical pictures without suppressing status or step updates.
   Send a full frame to a new viewer. Transfer a delivery buffer, never
   detach the worker's live buffer or another viewer's copy.
3. Allocate one reusable 80 × 120 WebGL 1 `LUMINANCE`/`UNSIGNED_BYTE`
   texture and a 16 × 1 RGBA palette texture with transparent index 0 over the black
   matte. Set both to nearest sampling
   and clamp to edge, without mipmaps. Update with `texSubImage2D` only
   for a new picture. Sample the byte at column `floor(x / 2)` and row y
   at texel centers. Recover `b = floor(sample.r * 255.0 + 0.5)`;
   select `floor(b / 16.0)` for even x or `mod(b, 16.0)` for odd x.
   Look up the palette at `(index + 0.5) / 16.0`. Map row zero to the top.
4. Preserve 4:3 with a black matte and integer scaling when it fits.
   Redraw on a new picture, resize or context restoration, not on every
   town repaint. Keep the latest packed frame for restoration. Recreate
   resources on restore and release them when the view is disposed.
   No CPU expansion to RGBA, per-frame texture creation or GPU readback.

**Acceptance cases:** two viewers at one
revision see one controller and one run; a stalled spectator catches up
without slowing it. Switching from a running PR to broken main never shows
stale gameplay. Closing the last view leaves no run. Losing the worker
never starts a local interpreter. A test pattern checks both nibbles, all
16 palette entries and all four corners before and after a context loss.
An unchanged frame needs no pixel upload; a changed full frame needs at
most one 9,600-byte pixel upload and one quad draw in steady state.
