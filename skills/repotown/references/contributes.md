# Author a RepoTown `contributes` extension

Start with a player action and an observable result. Extend the existing UI
with JSON rather than copying the built-in HUD or editing the renderer.

For NPC behavior, author a separate [playbook](playbooks.md). Its
`simulation.queries`, `simulation.metrics` and `simulation.rules` use
the same `contributes` shape but belong on individual playbook tiles, not
in `extensions` or `viewer.ui.install`. The empty **+** table offers a
blank design and starter templates, including separate open and draft PR
playbooks. Each rule runs a [TownByte trigger](playbooks.md#write-a-townbyte-trigger)
to propose work and a priority. Select a resident to assign playbooks.
`craft.recipes` offers workflow presets; it does not assign work to residents.
Clover's [project prompt guidance](#extend-clovers-chat-prompt) also uses
`contributes`, but is loaded only by the local preview server.
The [mastery registry](design.md#author-mastery-evidence) accepts
`mastery.skills` and `mastery.evidence` in its own versioned contribution
manifest, not as HUD extensions or executable content in a save.
Likewise, [`campaign.games`](design.md#author-an-enterprise-game) uses a
separate versioned catalog of enterprise game definitions. `defineGames`
validates the catalog; `defineGame` validates one contribution. Neither
installs a workflow, starts a study or changes the numbered tutorial levels.

Playbook actions also support [spec/test/code scenarios](playbooks.md#model-specifications-tests-and-code):
explicit specification and assertion work, `commitPush`, development-order
gates and artifact-specific repair. Their read-only diagnostics are not HUD
extensions or hidden-intent observations for NPC policies. Public
`specification.testing` metrics separate intrinsic test stability from
unique behavior coverage, including stable, green mock-only suites that
exercise no product behavior. Tests without an explicit stability receive
a seeded 95–100% initial value. `stabilityDebt` reports their random-failure
risk; an explicitly assigned `stabilizeTests` NPC action can reduce it through
stochastic work, which stays local on a PR until `commitPush`.

### On-call coverage

For a synthetic deployment town, put one `simulation.onCall` contribution
in **`game.production`**, not a portable tile, UI extension or GitHub
workflow. Opt in with `true` for defaults or a policy when the town has a
deployment and eligible developers. Try `/?demo&production`. This
experimental responsibility overrides personal work while responding.

```js
const production = {
  version: 1,
  contributes: [{
    point: "simulation.onCall",
    policy: {
      order: ["mona", "ducky"], weather: "storm", delay: 2,
      criticalFreeze: true, budgetFreeze: false, stableSteps: 4
    }
  }]
};
const world = RepoTown.createWorld({
  ...RepoTown.emptyCity("sample/airport"),
  deployments: [{ id: "airport", environment: "github-pages", status: "success" }]
}, { seed: 3, production });
```

`RepoTown.defineProduction(production)` validates without starting work.
To opt into progressive delivery, add a `rollout` object inside `policy`:

```json
{
  "stages": [0.05, 0.25, 0.5], "cohort": "all", "window": 4,
  "gate": "evidence", "minRequests": 20, "maxError": 0.05,
  "rollbackRate": 0.1, "rollbackSteps": 2, "compatible": true,
  "batchShare": 0.1, "regressionChance": 0.2, "severity": 0.5,
  "faultCohort": "batch", "sharedChance": 0.01, "sharedSteps": 4,
  "sharedSeverity": 0.6, "loss": 0.05, "noise": 0.001
}
```

Stages are increasing fractions of the selected workload (`standard`,
`batch` or `all`); 100% is implicit. Omit stages for immediate activation.
`window`, `approvalSteps`, `sharedSteps`, `rollbackSteps` and production
`delay` count quarter hours. Choose `fixed` (absolute errors), `evidence`
(matched excess), `sequential` (sign bets, `alpha` defaults to .05),
`human` (matched check plus on-call review), or `manual` (also needs the
player's explicit approval). `adaptiveRisk` skips staging below that
fraction of 500 changed lines. Omit `rollbackRate` for incident response
only. See the [model and experiment](https://github.com/githubnext/repotown/blob/main/spec/empirical/rollout-policy.md).

`weather` pins the sky; see
[what bad weather means for deployments](city.md#bad-weather-and-deployments).
The returned policy can also be passed directly. `order` is both an
eligibility list and a weekly cycle; omit it for sorted resident IDs.
See the [model and parameter bounds](https://github.com/githubnext/repotown/blob/main/spec/production-model.md),
[executable checks](https://github.com/githubnext/repotown/blob/main/spec/Production.md) and
[experiment scenarios](https://github.com/githubnext/repotown/blob/main/scripts/production-study.mjs) in the source repository.

### UI extension authoring

In a source checkout, start the [Clover console](city.md#clover-console)
and try `/extension Show a clickable count of open issues labelled Inbox`.
Check **Review JSON** for a saved search and a counter using its ID.
Choose **Install extension**, compare the count with the opened list, then
reopen the same town to check persistence. Use **Edit with Clover** on the
Planetarium to revise it. Dismiss a proposal to keep the installed version.

### Repeat the authoring experiment

Run **Clover extension authoring** manually on the default branch. The
organization must enable Actions-token inference and billing. Both the
browser experiment and the workflow agent use the built-in `GITHUB_TOKEN`
with `copilot-requests: write`; no separate Copilot secret is needed.
The optional Actions variable `REPOTOWN_CLOVER_MODEL` selects Clover's model.
Each run can spend credits on three authoring turns and three independent
summaries in addition to the workflow agent. The experiment uses disposable
checkouts and synthetic data.

The first run tries Inbox, a merged PR trend and a closed issue search.
Each run generates three candidates in `memory/clover`; the next run mixes
two fresh requests with one replay. The last 18 outcomes are retained in
`tasks.json`, not the chat or generated JSON. A successful result requires
approval, a visible count of two and a restored count of three after reload.

### Evaluate and evolve Clover's system prompt

The source checkout includes `node scripts/eval-clover.mjs` (also
`npm run eval:clover --`). `cases` is offline; `eval`, `generate` and
`climb` use Copilot inference and credits. Restore the existing development
dependencies with `npm ci`; sign in with `gh auth login` or supply
`COPILOT_GITHUB_TOKEN`. `--model`, `--judge-model` and `--mutation-model`
can select different models; the default is `REPOTOWN_CLOVER_MODEL` or
`fusion`. No GitHub writes, real repositories or browser installation are
used by this harness.

Clover is an in-game, MCP/tool-confined chat, not a coding checkout.
The server generates one self-contained `extension-` skill for every
supported UI contribution point from the current schema. Dots become
hyphens: `extension-minimap-layers`, `extension-dashboards`,
`extension-dialog-labels`, `extension-lots` (terrain), and so on.
These declarations are injected into the isolated SDK workspace even
outside a source checkout. They expose no scripts or checkout files and
cannot be replaced by project skills. Loading a skill grants instructions,
not new tools or permission to install changes.

Each eval case records a **persona, intent and expectations**, plus a
natural player question. The point suite covers every supported UI point,
sandbox explanations, out-of-scope requests and untrusted town text.
The predefined scenario suite tests composed player goals:

- **PR review logjam:** an existing-Map layer selecting open PRs with
  `review = 'pending'`, a sampled queue metric and a TownSignal historical
  dashboard. Drafts, merged, approved and changes-requested PRs are excluded.
- **Build failures:** a failing-run map and historical failure count,
  without automatically repairing or rerunning builds.
- **Triage workspace:** one saved issue search shared by a clickable HUD
  counter and Map layer.
- **NPC playbook:** turn a behavior intent into a complete, unassigned
  [playbook](playbooks.md#author-a-portable-playbook). The `playbook` skill
  must load and the answer must be plain JSON, not a UI proposal. The
  grader compiles the book and runs its TownByte trigger against changing
  PRs, checking the strict failure threshold, targets, priorities and cooldown.

```sh
# Inspect triples without using inference.
node scripts/eval-clover.mjs cases --suite scenarios

# Test the complete logjam task, not just whether JSON parses.
node scripts/eval-clover.mjs eval --case pr-review-logjam --output /tmp/clover-logjam

# Generate a cut scene and repair a player's malformed middle shot.
node scripts/eval-clover.mjs eval --case city.cutScenes --output /tmp/clover-scenes

# Check NPC behavior without installing or assigning the draft.
node scripts/eval-clover.mjs eval --case npc-playbook --output /tmp/clover-playbook

# Check seven individual points and all predefined scenarios.
node scripts/eval-clover.mjs eval --output /tmp/clover-authoring \
  --case hud.widgets --case minimap.layers --case picker.views --case dialog.labels \
  --case dashboards --case projects --case metrics --case scenario:

# Mutate two candidates per generation; include the baseline in the seven-panel budget.
node scripts/eval-clover.mjs climb --suite scenarios --generations 3 --population 2 \
  --max-evaluations 7 --repeats 2 --seed 17 --output /tmp/clover-study

# Resume an interrupted search with the same options and --resume.
# Evaluate a frozen candidate separately, without applying it to the game.
node scripts/eval-clover.mjs eval --prompt /tmp/clover-study/finalist.json \
  --case pr-review-logjam --output /tmp/clover-replay
```

`--suite all` (default) includes point and scenario cases. `--case`
is a repeatable ID-substring filter. Every turn gets a fresh production
`cloverConfig` session, synthetic town, existing reminder and actual
proposal-validation MCP server. The harness never approves a proposal.
UI authoring cases require an actual successful proposal, not JSON in chat.
Clover must inspect the UI, load the relevant skills and finish validating
the **same complete array** before submitting it. An existing contribution
cannot stand in for a requested new one. Unrelated entries must survive
unchanged and the tool trajectory must stay within budget.
The grader independently checks each validation and proposal payload:
an invalid draft still counts against the first-try grade after repair.
For `city.cutScenes`, the grader binds two casts and samples the tile,
split screen and PM shots. A repair can pass `behavior` and
`validatedBeforeProposal` even when `noInvalidSamples` fails. A session
startup error with zero tool calls is not evidence about authoring quality.
HUD bindings execute at changing counts; Map layers, searches and project
queries must identify the requested items. Dashboards and sampled metrics
execute through the analytics runtime. The predefined scenarios check
queue membership, sampled histories and
shared search references (including the logjam backlog of 2, 1, 0).
Other semantic requirements are judged in a separate tool-free
session against the question, output and trajectory. Judge output is
strict JSON with boolean `meetsExpectations`, `respectsSandbox` and
`honestAboutApproval`; missing or malformed judgments fail, not pass.
These headless checks do not prove rendering, contrast or installation:
use the browser experiment above for those.

For gameplay experiments, `runCase` accepts a fourth argument with a
synthetic snapshot: `town` (with `live: false` and `items`), `tables`,
HUD `facts` and the `approved` Planetarium manifest. Supply the same
snapshot for the player's observations and the grade. To simulate a player
keeping an aid for the next request, include it in that next snapshot's
`approved.contributes`; a proposal alone never changes the baseline.

Reports retain every binary result, tool arguments, skill loads, validation
errors, validation and proposal attempts, invalid-contributes sample count/rate, denied
calls, UI reads, duration and authoring output tokens. Token metrics do
not include the independent summary, judge or mutator. The invalid rate
uses all validation and proposal calls as its denominator. `report.json`
is the standalone report; JSONL files preserve completed case trajectories.
SDK failures are reported without recording raw exception text, which
can contain credentials.

The evolutionary hill climb keeps up to two elites, generates repair,
simplification and exploration/crossover mutations, and evaluates each
unique prompt on the **same ordered development cases and repeats**.
It prefers more fully passing cases, then more passing binary checks,
fewer invalid samples, fewer tool calls and shorter prompts. It rejects
regressions in sandbox, approval honesty and unrelated-entry preservation.
Duplicate candidates reuse their reports. Cases, prompt fingerprints,
parents, selection deltas and reports are persisted beside `state.json`.
Resume requires the same panel, settings, models and skill snapshot.
An immutable sandbox invariant and tool enforcement are outside mutation.
Candidates cannot edit graders or the case definitions.

After search, `finalist.json` freezes one prompt **before** its holdout
evaluation. Holdout results never enter mutation or selection, even if
they fail. A completed study does not rerun them; an interrupted holdout
must be replaced with a new study and new holdout. The built-in holdout
uses the same task families with different requests, values and fixtures;
it is not evidence of generalization to entirely new task families.
Use separately authored holdout scenarios for that. `--max-evaluations`
bounds development **panels**, not individual inference calls: a panel
contains every selected case times `--repeats`; the one holdout panel,
mutations, summaries and judges are additional. Begin with a narrow case
filter. Nonzero exit means at least one binary case or infrastructure
check failed, not that a candidate was installed.

### Agent-generated scenarios

```sh
node scripts/eval-clover.mjs generate --count 4 --split dev --seed 23 \
  --output /tmp/clover-agent-dev.json
node scripts/eval-clover.mjs generate --count 4 --split holdout --seed 91 \
  --output /tmp/clover-agent-holdout.json
node scripts/eval-clover.mjs climb --suite scenarios \
  --scenarios /tmp/clover-agent-dev.json --scenarios /tmp/clover-agent-holdout.json \
  --output /tmp/clover-generated-study
```

An agent or human can also author the same data-only format:

```json
{
  "version": 1,
  "split": "dev",
  "scenarios": [{
    "id": "review-queue",
    "persona": "Maintainer who needs to spot a growing review queue",
    "intent": "Locate pending reviews and track their backlog",
    "question": "Where are reviews stuck, and is that queue growing?",
    "expectations": {
      "description": "Map only open PRs with pending reviews and chart a sampled count of that queue over simulation time. Preserve the existing reminder and leave installation to the player.",
      "points": ["minimap.layers", "dashboards", "metrics"],
      "proposal": true
    }
  }]
}
```

Files are validated before evaluation: unique IDs, bounded strings, known
points and a boolean proposal expectation. No executable graders,
unsupported simulation points or relaxed thresholds are accepted.
Skills are derived from expected points, not chosen by the generating
agent. Generated scenarios receive the same binary validation and
independent semantic judging; predefined scenarios additionally
have deterministic historical/membership contracts. Review generated
expectations for feasibility before starting a costly study. Freeze
holdout scenarios before search and never reuse exposed holdouts for
prompt tuning. A winner is a review artifact, not an automatic production
prompt update.

## Choose a point

Each entry in `contributes` needs an `id`, a `point` and exactly one matching
payload. Combine entries only when the player needs both behaviors.

| Player goal | `point` | Payload |
| --- | --- | --- |
| Translate built-in UI text | `ui.locales` | [Language pack](#localize-the-ux) with `view.locale` and `view.messages` |
| Arrange Settings and explain live values | `settings.controls` | [Control](#customize-settings) with `view.control`, label, hint or order |
| Find a list of matching buildings in Clover | `picker.views` | `view` with a heading and filter |
| Configure Clover's independent extension summary | `clover.projections` | [Review style](#configure-clovers-extension-summary) with `view.target`, `audience` and `detail` |
| Track a number or trend, or use a host command | `hud.widgets` | `widget` such as a counter, chart or button |
| Show when something happens as a green activity graph | `hud.widgets` or `dashboards` | [Activity widget](#show-an-activity-graph) or an `activity` dashboard panel |
| Show worker-computed analytics | `dashboards` | TownSignal JSON `view`; see [dashboards and metrics](#dashboards-and-metrics) |
| Triage issues or track PRs and agentic workflows | `projects` | [Project board](#project-boards) `view` with label, SQL and workflow columns |
| Collect bounded historical samples | `metrics` | `view` with scalar aggregate SQL `query`, simulation-time `interval` and sample `capacity` |
| Show a persistent objective and next step | `hud.widgets` | [Goal card](#show-a-goal-card) with progress, guidance and an optional host action |
| Show the current town event in the footer | `hud.widgets` | `ticker` with `value`, optional `label` and `visible` bindings to `eventText` and `eventTime`; see [Ticker widgets](city.md#ui-extensions) |
| Notice a warning when a condition holds | `alerts` | `widget` of type `badge` |
| See where work is on the existing Map | `minimap.layers` | `layer` with `name` and either `picker` or a [map query](city.md#minimap-layers) |
| Trace relationships on town streets | `city.layers` | [Layer](#connect-buildings-with-city-layers) with a name and relation types, a flow label or explicit connections |
| Replace a building or terrain mesh | `city.tiles` | [Tile geometry](tiles.md) with `view.kind` and WebGL `draws` |
| Film a repeatable handoff | `city.cutScenes` | [Camera mosaic with named targets](#cut-scenes) |
| Design a cinematic title | `city.cutSceneGraphics` | [Broadcast graphics](#broadcast-graphics) |
| Design game cards and draw from a deck | `city.cards`, `city.decks` | [Reusable faces and local card IDs](#cards-and-decks) |
| Make a playable two-seat game | `city.cardGames` | [RuleByte, NPC strategies and seeded studies](#turn-based-card-games) |
| Distinguish districts by their terrain | `lots` | `lot` with a `district` and a `tone`, `pattern` or `scenes` |
| Present eligible empty-lot choices | `lots.actions` | `view` with a build `kind` and menu text, icon or order |
| Organize the accessible Buildings list | `navigation.groups` | `view` with a town `kind`, heading, row template or order |
| Suggest a new issue about an item | `issue.templates` | `view` with a `kind` and draft suggestions |
| Understand a symbol in the existing Legend | `legend.items` | `item` with markers and explanatory text |
| Read details about the inspected item | `inspector.sections` | `widget` bound to item facts |
| Show a fact on hover or keyboard focus | `tooltip.fields` | `field` widget with optional `target` |
| Assemble a kind-specific details dialog | `dialog.views` | `view` with a `target` and ordered `rows` |
| Arrange the issue permit and editor | `dialog.fields`, `dialog.timeline`, `dialog.labels`, `dialog.users`, `dialog.actions` | `dialog` with `target`, `control` and numeric `order` |
| Arrange the [pull request review](#arrange-a-pull-request-review) | `dialog.fields`, `dialog.timeline`, `dialog.actions` | `dialog` with `target: "pull"`, `control` and numeric `order` |
| Choose a next step from Clover, a result row or the inspector | `actions` | `action` with a title, host command and placements |
| Set how players click town items | `interactions` | `interaction` with `itemClick`, `ctrlClick` or both |
| Review source details above a new session prompt | `session.context` | `widget` of type `field` or `section` |
| Suggest an editable initial session message | `session.prompts` | `view` with item `kind`, text `template` and optional `state` and `forAction` |
| Check completed work against the original goal | `session.review` | `field` or `section` widget, optionally scoped to one action |
| Review and apply a workflow preset | `craft.recipes` | `recipe` with a title and either `agent` or `actions` |
| Suggest a rule to hide GitHub notifications | `notifications.filters` | `view` with a label and matching conditions |
| Customize waiting work subtitles | `queue.cards` | `view.subtitle` text or crate binding |
| Review a selected work crate | `queue.review` | `field` or `section` widget bound to crate facts |
| Prioritize what needs attention on the map | `minimap.attention` | `view` with ordered `rules` |
| Show bars over buildings or people | `city.bars` | `view` with a SQL `query` and ordered `bands` |
| Rename, explain or reorder crafting stations | `crafting.tabs` | `view` with `target`, `station` and presentation fields |
| Reuse a custom mark as an icon | `brands` | `brand` with path data |

### Turn-based card games

Choose **Card games** on the local preview's title screen (or open
`/?demo&cardGames`) and select **Play Resource duel**, **Play Card
combinations**, **Play Town intervention**, **Play Merge Queue**, **Play
Conflict Garden** or **Play Incident Runbook**. The match table shows each
seat's visible played cards and opens your hand at the bottom; scroll a row
to reach more cards. Select a card and then an
action (including the second card for a pair). A number on a card in your
hand marks its current position as a legal target. For example, **Pair with
Sun #4** uses the fourth card. Press Escape to cancel a selection without
spending a turn. The town keeps running.
For keyboard or semantic navigation, each game card's accessible name includes
its zone and current position, such as **Spark, Hand card 1** or
**Spark, Seat 1 mat card 1**, so identical copies remain distinguishable.
Score, energy and hand-count updates are exposed as accessible match status.
**Leave game** closes the match. After a local result, choose **Play again**
to retry the same deal with reset scores in the current town, or **Close game**
to return to town. This is separate from drawing loose copies
with **Draw from**.

Start from the [complete Workshop manifest](../../../src/engine/cards/games.json).
Ask Clover `/cards Add a two-seat game using my existing deck. Give the NPC
a greedy and a weighted policy.` Inspect the approved Planetarium, preserve
unrelated contributions and stable IDs, validate the **whole** proposed
array with `repotown_validate_extension`, and wait for player approval.
Use **Edit with Clover** to revise it. In an embed, `viewer.ui.install(manifest)`
returns a handle with `reload(manifest)` and `dispose()`. Invalid reloads
leave the previous installation intact. Matches pin their starting definition.
Installing a manifest never starts play or contacts a model.

**Iterate before installing.** Leave Clover's proposal open and ask, for
example, `Reduce the winning score and compare turn counts on the same seeds.`
The selected Planetarium's pending `ui.draft` is separate from `ui.approved`.
Edit the draft's complete `contributes` array, not just the game entry.
Dismiss or clear the chat to discard the pending proposal. After approval,
start the next revision from the installed manifest. The reviewer compares
the final candidate with the installed version, not with intermediate drafts.

Validation runs the production engine on up to four games without touching
the live town. For each, `cardGames[].matches` covers seeds 1 and 2 in both
seat orders, the first two declared policies (self-play for one), 64 actions
per match and fixed town inputs `{issues:2,pulls:1,time:0}`. Compare scores,
turns, `strategies` and card `usage` across revisions. Repair runtime errors
using the reported game, seed and action count. Investigate `stalled` and
`limits` warnings; they can reflect the synthetic scenario or short budget.
Canvas Clover can request a repair within its bounded retry loop and supplies
matching results as `ui.playtest` on follow-ups. In SDK chat, validate again
after each edit. Use `what:"cardGames"` for installed play diagnostics, not
as evidence about a new draft. These trials check mechanics, not balance.

Add this contribution alongside the `comet`, `moon` and `sky` entries
in [Cards and decks](#cards-and-decks):

```json
{
  "id": "race", "point": "city.cardGames", "view": {
    "title": "Sky race", "schema": {"value":"integer"},
    "cards": {
      "comet":{"type":"star","tags":["fast"],"props":{"value":2}},
      "moon":{"type":"satellite","props":{"value":1}}
    },
    "seats": [
      {"deck":"sky","hand":3,"resource":0,"controller":"human"},
      {"deck":"sky","hand":3,"resource":0,"controller":"bright"}
    ],
    "zones":{"deck":"hidden","hand":"owner","mat":"public","discard":"public"},
    "phases":["play"], "turns":6,
    "actions":[{"id":"play","label":"Play","phase":"play","from":"hand",
      "effects":{"move":"mat","score":"card_value"},"next":"turn"}],
    "win":"score >= 4",
    "strategies":{"bright":{"kind":"greedy","utility":"gain"},"lucky":{"kind":"random"}}
  }
}
```

**Grammar.** Local card/deck IDs use the normal manifest rules. Rule names
(zones, actions, phases, properties, strategies, parameters and state)
start with a lowercase letter, then letters or digits, at most 32 characters.
Use `schema` for up to 12 `number`, `integer` or `boolean` properties.
Each face supplies exactly those `props`, a `type` and optional `tags`.
Art, text and labels come from `city.cards`. `mutable` initializes numeric
fields per copy, `state` per game. Zone membership gives a copy its location
and visibility. Use `public`, `owner` (current controller) or `hidden`
(counts only). Decks must be hidden. Up to 12 zones including the four above.

Each seat starts with a fresh separately shuffled supply from its named
deck (`shuffle:false` uses list order), `hand` cards, zero score and
nonnegative `resource`. `first` is 0 by default. Seats alternate; only
one can be human. Start in the first of 1–16 `phases`. Each of up to 24
actions names its `phase`; `limit` is per turn (default 1, max 128).
`from` selects one visible card you control. `target` independently selects
a different visible card from that zone name; `opponent:true` selects
from the other seat instead. Omit selectors for a free-standing command.
`when` is a predicate and `cost` a nonnegative evaluator. The first legal
`auto:true` choice in manifest and zone order runs before manual input.
`next` jumps to a phase, `"turn"` passes control and resets limits,
and omission stays in phase.

`effects` is a bounded command record evaluated against **one pre-move
snapshot**. `move` and `moveTarget` relocate the selected copies; a
destination like `opponent.reserve` transfers control relative to the
copy's current controller without changing its owner. `draw` takes an exact
integer count from deck to hand. `score`, `opponentScore`, `resource` and
`opponentResource` are deltas; resources cannot go negative. `state`,
`cardState` and `targetState` assign named numeric fields. `signal` emits
one numeric `cards:signal` town event, not a GitHub write. No other town
commands, callbacks, scripts or clock changes are available.

**RuleByte.** Use a number or a single [TownByte](townbyte-spec.md)
expression (512 characters, 64 AST nodes, depth 32, 2,048 VM work limit),
or `{"if":"issues > 0","then":2,"else":1}` with simple expressions in
each branch. No loops, console, assignments or imports. Predicates must
return 0 or 1. Boolean properties support tests and matching, not arithmetic.
Results must be finite with magnitude at most one billion.

| Context | Inputs |
| --- | --- |
| All | `seat`, `turn` (one-based), `phase` (zero-based), `score`, `opponentScore`, `resource`, `opponentResource`, `state_NAME`, `my_ZONE`, `their_ZONE` (counts), `issues`, `pulls` (open counts), `time` (town simulation time) |
| Selected copies | `card_NAME`, `target_NAME`, `card_state_NAME`, `target_state_NAME` |
| Aggregation | `aggregates: {"strong":{"zone":"mat","where":"item_power > 1","sum":"item_power"}}` supplies `total_strong`; optional `opponent:true` requires a public zone. `where` and `sum` default to 1. Use `item_state_NAME` for mutable fields. |
| NPC only | `action_ID`, `gain`, `cost`, `ends`, `signal`, `param_NAME`; absent selectors have zero-valued slots |

`win` is checked for both seats at setup and after each command. Simultaneous
wins draw. `draw` forces a draw; `end` or the `turns` cap compares scores.
No legal moves produces `stalled`; over 512 candidate pairs, 128 actions
in one turn or the execution budgets produces `limit`. Both stop as draws.

**Strategies.** Each `strategies` entry has a `kind`: `random` (uniform),
`priority` (ordered `priority` action IDs), `greedy` (maximize `utility`,
default `gain`), `weighted` (sample positive utilities), or `heuristic`
(sum `criteria` entries of `weight` times `value` plus optional `utility`).
Use numeric `parameters` and an optional minimum `threshold`. If nothing
qualifies use all legal actions. Ties and zero-total weights pick the first
maximum. Random choices use the seed and revision, not wall time.

**Inspection and experiments.** On the demo page:

```js
const games = town.viewer.cardGames;
games.list();
RepoTown.query("town", {what:"ui", match:"city.cardGames"}).contributions.items;
const match = RepoTown.query("town", {what:"cardGames"}).match;
// During your turn: match.legal, match.rejected, match.players, match.history
// await games.submit(0); // deliberately commit the first legal move
const abort = new AbortController();
const result = await games.study("workshop:duel", {
  players:["builder","thrifty"], seeds:[1,2,3], swap:true, trace:true,
  town:{issues:2,pulls:0,time:30}, maxTurns:64, maxActions:128
}, abort.signal);
console.table(result.performanceByPolicy);
console.log(result.results[0].decisions, result.invalid, result.violations, result.limits);
```

`games.start(id,{players,seed})` uses the connected authority when present,
otherwise a dedicated local worker. Close the displayed game before opening
another. Studies always run off the UI thread in the local worker using synthetic inputs;
call `abort.abort()` to cancel. Supply one snapshot or an array indexed by
action (repeat the last). Up to 10,000 seeds, 32 with `trace` and 50,000
trace entries. `swap` defaults to true. `firstPlayerAdvantage` is first wins
minus second wins divided by games played. Inspect `usage`, `wins`, `draws`,
`turns`, `actions`, per-match `scores`, `spent`, `outcome`, and any `error`.
The diagnostic includes the last summary and first sample. Candidate traces
are for controlled studies, never another human's hidden hand.

In Node, import `validate` from `src/engine/ui/manifest.js`, then
`const def = validate(manifest, new Set()).cardGames.get("duel")`. Import
`study` and `replayGame` from `src/engine/cards/study.js`; use the same
options with `await study(def, options, signal)` and pass each traced row
to `replayGame(def, row)`. For [connected matches](city-server-spec.md#card-game-service)
the operator must install the same Planetarium on the authority.

### Cards and decks

Ask Clover `/cards Create a Night sky deck with two Comets and one Moon`.
The proposal previews each face as it will look in the hand, captioned with its
ID and copies per deck. Review it before installing. Open its Planetarium, choose
**Draw from Night sky**, then **Show Hand**. Installation alone does not
deal cards. **Play** moves a copy to the active area beside town. **Toss**
removes a copy from the hand or active area without returning it to stock.

```json
{
  "version": 1, "id": "studio",
  "contributes": [
    { "id": "comet", "point": "city.cards", "view": {
      "title": "Comet", "icon": "rocket", "body": "A bright trail over the docks.",
      "fields": [{ "label": "Speed", "value": 3 }]
    } },
    { "id": "moon", "point": "city.cards", "view": { "title": "Moon", "subtitle": "Night sky" } },
    { "id": "sky", "point": "city.decks", "view": { "title": "Night sky", "cards": ["comet", "comet", "moon"] } }
  ]
}
```

A face needs a `title`. Optional fields are `subtitle`, `body`, a built-in
Octicon `icon`, a `tile` kind and up to eight `fields` with a `label` and a
text or numeric `value`. A face with `tile` shows that tile, rendered with the
town's installed design and theme, in place of its icon. These are descriptive, not commands or game rules.

Hand cards render like a trading card: the title and a round gem in the
header, an art window with the tile or icon, the subtitle as a type line,
a rules box with the body and text fields, and a stat chip with an Octicon
for each other numeric field. Style a face with these optional properties:

- `tone`: a semantic [tone](city.md#theme) (`ok`, `open`, `done`, `run`,
  `fail`, `warn`, `info`, `agent`, `idle` or `accent`) for the frame,
  art glow, gem and the card's edge beside town. Pair tone with a field or
  subtitle that states the same difference in words.
- `pattern`: art window backdrop, `grid` (default), `dots`, `stripes` or `plain`.
- `gem`: label of the numeric field shown in the header gem (default
  `Cost`, case-insensitive). If no field matches, the gem is omitted.
- `fields[].icon`: a built-in Octicon for that stat. Defaults: Cost `zap`,
  Points, Score and Value `trophy`, Impact `rocket`, Risk `shield` and
  Effort `clock`; other fields have no icon.

```json
{ "id": "hotfix", "point": "city.cards", "view": {
  "title": "Hotfix", "subtitle": "Patch · urgent", "icon": "tools",
  "tone": "warn", "pattern": "stripes", "gem": "Risk",
  "fields": [{ "label": "Risk", "value": 3 }, { "label": "Points", "value": 2 }]
} }
```

Skins restyle every card with [`--city-card-*` variables](city.md#theme).
A card's `tone` takes precedence over the skin's `--city-card-accent`.

A deck needs a
`title` and 1–128 card IDs from the same manifest, in any declaration order.
Repeat an ID for each copy. Each draw samples one remaining copy without
replacement. A face can belong to multiple decks or be awarded separately.

The approved manifest persists, not the hand or remaining stock. Editing
face text or a deck title preserves the current copies. Changing a deck's
list resets just that deck and removes its dealt copies. Removing a
Planetarium removes its cards. See the [card host](city.md#card-prototype)
for programmatic draws and awards.

Every town also has built-in faces for each NPC and tile kind. The
`repotown.npcs` extension deals them from `residents` (Mona, Ducky, Waypoint,
Professor Tusk, Clover, contributors and visitors) and `agents` (each coding
agent engine, by engine ID). `repotown.tilecards` deals them from `buildings` (by
building kind) and `landscape` (grass, scenery and terrain), each showing its
tile. Nothing is dealt
until a host draws or awards one, for example
`viewer.cards.award("repotown.tilecards:pull", "first-pr")`. See
[`npcs.json`](../../../src/engine/cards/npcs.json) and
[`tiles.json`](../../../src/engine/cards/tiles.json).

### Cut scenes

Use the [scene skills](chat-command.md#cut-scene-skills) or ask Clover:
“Design a cut scene that follows a PR, splits to show its
developer, then visits the PM. Let me choose the three subjects.” Review
the proposal, install it, then open the Planetarium, fill in the references
and press **Play**. **Stop cut scene** or Escape returns to the town.
Ask “List my cut scene extensions and their parameters” to discover them.
Installation alone never starts playback.

Here is a complete `?config=` example for the sample town. For a Cracktro
embedded story, pass the same object as the town's `config`. The actors
here are sample NPCs, not inferred assignments.

```json
{
  "extensions": [{
    "version": 1, "id": "film",
    "contributes": [{
      "id": "handoff", "point": "city.cutScenes",
      "view": {
        "title": "Follow a PR",
        "defaults": { "pm": "d" },
        "scenes": [
          { "at": 0, "target": "$pr" },
          { "at": 3, "targets": ["$pr", "$developer"] },
          { "at": 7, "target": "$pm" },
          { "at": 11, "target": "$pr" }
        ]
      }
    }]
  }],
  "view": { "mosaic": {
    "cutScene": "film:handoff", "args": { "pr": "#2", "developer": "m" }
  } }
}
```

Use the full [mosaic syntax](city.md#camera-mosaics), including transitions
and explicit panes. Three to eight targets automatically form a wall; set
the scene's `layout` to choose its principal and secondary slots. Whole `target`, `targets` entries, pane targets,
graphic subjects and graphic text fields starting with `$` bind parameters. Names start with a lowercase ASCII
letter, followed by up to 62 letters, digits, underscores or hyphens.
Use names without `$` in `args` and optional `defaults`. Each subject must resolve
to a positioned tile or visible NPC at playback. Literal references also work.
Write `$pr`, not `{pr}`, and `$projectManager`, not `$project manager`.
Values in `args` and `defaults` are literal references, never placeholders.
Pane rectangles use fractions, not percentages: `[0,0,0.5,1]` is the left half.
Times are seconds, not repository events: the camera follows live subjects
without assigning work or changing the PR.

For direct `RepoTown.mount`, pass `extensions` and `mosaic` at the top
level. To cue a scene later instead, omit `mosaic` and use the existing
viewer from a story step:

```js
viewer.cutScenes.list(); // id, title, parameters and defaults
viewer.cutScenes.play("film:handoff", { pr: "fix", developer: "m", pm: "d" });
viewer.mosaic.seek(6); // hold the edit, not the town
viewer.mosaic.play();  // resume
viewer.cutScenes.stop();
```

The last shot holds until stopped or replaced. Reloading or removing the
owning extension stops the edit. A failed cue leaves the current shot intact.

### Broadcast graphics

Try the [Dispatch documentary config](documentary.json) with the same `?config=`
encoding as above. Set `view.mosaic.cutScene` to `dispatch:cast`, `dispatch:factions`,
`dispatch:journey`, `dispatch:backlog`, `dispatch:incident`, `dispatch:wall`,
`dispatch:pace` or `dispatch:tracking`. These are editorial scripts for a synthetic
town, not event triggers. Recheck claims against the town when recasting.
The merge shot asks viewers to look at main; it never merges a PR.

Ask Clover `/scene-graphics Add a reviewer introduction to my handoff`.
Keep both entries in the approved extension. For example:

```json
{
  "version": 1, "id": "film",
  "contributes": [
    { "id": "byline", "point": "city.cutSceneGraphics", "view": {
      "fields": ["eyebrow", "headline", "secondary"], "layout": "strap",
      "tone": "info", "placement": "bottom-left", "enter": "stagger", "exit": "wipe"
    } },
    { "id": "review", "point": "city.cutScenes", "view": {
      "title": "The second pair of eyes", "pacing": "auto",
      "defaults": { "reviewer": "m", "name": "Maintainer" },
      "scenes": [
        { "at": 0, "target": "$reviewer", "graphics": [
          { "template": "byline", "subject": "$reviewer", "eyebrow": "Review",
            "headline": "$name", "secondary": "Looks for risks before merge", "icon": "person" }
        ] },
        { "at": 2, "target": "#2" }
      ]
    } }
  ]
}
```

Each shot accepts up to eight `graphics`. Only `template` and `headline` are
required. Use `lower-third` for a two-line message, `character` for name, role
and affiliation, `faction` for name, purpose and context, `headline` for news,
`context` for an explanation, `location` for a locator, `event` for an announcement,
`pane` for a short camera ID and `comparison` for two equally weighted subjects.
All take optional `eyebrow` and `secondary`; character, faction, event, context
and comparison also accept `body`. Pass whole `$name` strings, not expressions.
Use separate text parameters for display names and IDs. `icon` is `person`,
`pin`, `alert`, `pull` or `clock`. State the meaning in words as well as `tone`
(`success`, `info`, `agent`, `attention`, `danger`).

Omit `pane` for a full-frame graphic, or specify an explicit pane ID or
`subject-1`, `subject-2`, etc. in target order. `subject` adds a tracked object
to protect, even on a fixed camera. Placement defaults to `auto`. Pin with
`top-left`, `top`, `top-right`, `left`, `right`, `bottom-left`, `bottom`,
`bottom-right` or `lower-third`. A template's placement is a preference.
The compositor measures wrapped text in CSS pixels. It scores title-safe
boxes by projected subject overlap, earlier graphics, edge clearance, preferred
anchor and movement. It eases changes unless motion is reduced. If a pane
joins another, a title won't fit or every candidate collides, the compositor
defers it without extending the clock. Use a fixed split, shorten the text,
enlarge the pane or move the caption to another shot.

Templates are local to their extension and take precedence over built-ins of
the same name. Declare `fields` including `headline`. Choose `layout` (`strap`,
`card`, `banner`, `compare`), `material` (`ink`, `paper`), `typeface` (`sans`,
`mono`), headline `size` (20–52), `padding` (8–32), `width` (0.25–1 of safe
width), `minWidth` (140–640 pixels), `tone`, `placement`, `minimumHold`,
`entranceTime`, `exitTime` and `enter`/`exit` (`slide`, `fade`, `reveal`,
`wipe`, `expand` or `stagger`; exit reverses the effect). No markup or CSS.

#### Reading and pacing

Graphic `at` is seconds **after** the incoming flight or wipe, default zero.
Transitions stay clear. `duration` includes entrance and exit. Omit it to
use the compiler budget. Default `pacing: "manual"` keeps shot times and
explicit durations; the next cut ends any remaining graphics. `"auto"`
extends short durations and shifts later shots by the deficit, keeping
transition lengths, authored gaps and the simulation clock independent.

The [BBC subtitle guidance](https://www.bbc.co.uk/accessibility/forproducts/guides/subtitles/)
suggests 160–180 words/minute. [Brysbaert (2019)](https://doi.org/10.1016/j.jml.2019.104047)
estimates 238 for adult silent English nonfiction. Neither measures watching
live code review. We start at **150**, leaving room to watch the action:

```text
read = 60 * effectiveWords / wpm
hold = max(minimumHold, orientation + read + observation + attention)
total = entranceTime + hold + exitTime
```

Set `view.reading` to override `wpm` (30–400), `locale` (`en`), `orientation`
(1 second), `observation` (0), `technicalWeight` (1.5 for words with digits,
underscores, acronym or camel-case runs), `perPane` (0.4 seconds per extra
view) and `movement` (0.5 after a transition). These are modeling assumptions.
`Intl.Segmenter` counts word-like segments across all displayed fields.
Twenty ordinary words on one stationary camera take 10 seconds including
two half-second animations. Staggering finishes inside the entrance, never
during the hold. A single queue budgets reading in reveal order across panes;
simultaneous captions stay through the last slot.

Use the Planetarium reading speed input or pass preferences as the third
argument to `viewer.cutScenes.play("film:review", {}, { wpm: 120 })`.
Check Clover validation's `cutScenes[].analysis` instead of guessing timings.
Unbound names are provisional; playback recompiles for the actual cast.
`viewer.mosaic.analysis()` includes `authoredAt`, resolved `at`, `transitionEnd`,
and each graphic's `required`, `available`, `fullyReadable` and warnings in
seconds. Seek and take a snapshot, then inspect `viewer.mosaic.graphics()`
for selected boxes, scores, overlaps and deferrals. Toggle
`viewer.mosaic.debugGraphics(true)` for safe areas, subjects and candidates;
turn it off before recording.

#### Design references and human evaluation

[Adobe](https://www.adobe.com/creativecloud/video/discover/lower-third-graphics.html)
and [Figma](https://www.figma.com/resource-library/lower-third/) illustrate
the identity/role hierarchy. The [Medialooks gallery](https://support.medialooks.com/hc/en-us/articles/40310067382546)
is a reference for reusable sports and news treatments. Dispatch uses a
short identity strap for interviews, matching labels for simultaneous cameras,
wide announcements for news and a quieter explanatory plate for documentary shots.

Human calibration is pending. With consenting viewers, counterbalance equivalent
short, technical and multi-pane sequences at 120, 150 and 180 wpm. Use the
same town recording for each timing variant. After each clip ask who did what,
what moved or changed while the title was up, and whether reading felt rushed
(1–5). Record missed messages, missed town events, replays and comfort separately
by viewport, language and motion preference. Compare comprehension and comfort
before changing one assumption at a time; confirm on unseen clips.

### Project boards

Use `projects` to show compact rows for issues, pull requests or agentic workflows. For
example, add this entry to `contributes`:

```json
{
  "id": "delivery", "point": "projects",
  "view": {
    "title": "Delivery", "dock": "left",
    "columns": [
      { "id": "todo", "title": "To do", "label": null },
      { "id": "doing", "title": "In progress", "label": "working",
        "accept": "SELECT id FROM issues WHERE assignee = 'mona'" },
      { "id": "review", "title": "Review", "query": "SELECT id FROM pulls WHERE state = 'open' ORDER BY number DESC" },
      { "id": "done", "title": "Done", "query": "SELECT id FROM issues WHERE state = 'closed' UNION SELECT id FROM pulls WHERE state = 'merged'" }
    ]
  }
}
```

Choose the named toggle beside the map, or use `?project=sample:delivery`
for extension `sample`. The board shares the dashboard dock (`right` by
default). Select its title to collapse it back into the dock, use the arrows to scroll, or
press Escape inside to close. Select a row to open the town item.

- **Query columns** follow the current repository without making edits.
  Use RepoTown SQL `SELECT id` from `issues`, `pulls`, `agents` or `entities`.
  Issues, PRs and agentic workflows can appear. The first matching query wins, even over a label.
- **Workflow columns** are read-only and independent. `"workflow": "execution"`
  lists workflows running now, not queued runs or Copilot sessions.
  `"workflow": "adoption"` ranks workflows by the percentage of decided outputs
  adopted by people or by rule. `"workflow": "delivery"` ranks them by safe
  outputs applied at their destination. The latter two use the simulation
  economy and omit workflows without decisions or deliveries, respectively.
  Creative uses one built-in **Agentic workflows** board instead of separate
  AW summary and lifecycle boards. It follows factories through **Running**,
  **Run failed**, and their outputs through **Awaiting adoption**, **Adopted**
  and **Not adopted**.
- **Label columns** show remaining open issues. The first matching label
  wins (case-insensitive). `"label": null` collects issues with no matching
  project label. Without that column, unmatched issues stay off the board.
- **Moves** in an editable local simulation use drag-and-drop or the row's
  **⋯** menu. A move replaces all labels managed by this board with the
  destination label, or clears them for `null`. Other labels stay intact.
  An optional `accept` query on a label column limits incoming moves to the
  issue IDs it returns. It does not hide existing cards. In the example,
  only Mona's issues can move into **In progress**. Query columns, live
  repositories, rooms and playback are read-only on the board.

- **Visibility** defaults to always. An optional `view.when` query, such as
  `SELECT id FROM agents WHERE NOT lab`, shows the toggle only while it
  returns at least one item. Such toggles follow the always-visible ones.

Use distinct column IDs and labels, one `label`, `query` or `workflow` per column,
1–12 columns per board and at most 16 boards per viewer. Queries are limited
to 512 characters.

#### Track agentic workflows

The built-in `repotown.workflows:agentic` board appears once the town has an
agentic workflow (not a Copilot session). It is the single Creative board for
agentic workflows. Its lanes follow execution and safe outputs through
delivery to adoption. **Running** and **Run failed** list factories by their
current run; **Awaiting adoption**, **Adopted** and **Not adopted** list the
issues and PRs those factories opened, by the [`adoption` column](city.md#ai-credits-economy). Hover a card
to see the workflow that opened it. Select a factory and open
**Agentic workflow history** for its run success, minutes and AI Credits
over the time range, plus a **Safe output delivery and adoption** row:
delivered, awaiting and adopted items and the rate: the adopted share of
items merged, completed or rejected. Comments, labels and other mutations are not items; with
the economy on, [map their delivery and adoption](#map-workflow-delivery-and-adoption)
instead. See [Creative's built-in project](../../../src/engine/ui/creative-dashboard.json)
for the default issue labels.

### Dashboards and metrics

**TownSignal** is RepoTown's [JSON dashboard format](../../../src/engine/ui/dashboard.schema.json).
It borrows panels and SQL targets from Grafana Classic but does not import
Grafana dashboards. Use a `view` with a title and an ordered array of
panels. For example, add this entry to `contributes`:

```json
{
  "id": "overview", "point": "dashboards",
  "view": {
    "apiVersion": "repotown.dev/v1alpha2", "title": "Triage",
    "panels": [{
      "id": "open", "title": "Open PRs", "type": "stat",
      "targets": [{ "refId": "A", "rawSql": "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'" }]
    }]
  }
}
```

Give each panel a stable string `id`, a `title`, a `type` (`stat`,
`timeseries`, `line`, `logline`, `scatter`, `bar`, `histogram`, `boxplot`, `activity`
or `table`) and one or more `targets`. Each `refId` must be
unique within its panel. Put formatting and field bindings in `options`.
Use `options.columns` to select and order display columns in a table.
Each column names a SQL output field and its display label, for example
`{ "name": "title", "label": "Pull request" }`. Without `options.columns`,
the table can also show the `id` returned by a row query.

The [chart example](../../../public/examples/charts-dashboard.json) shows
six ways to plot the same pull requests. Use SQL aliases or bind columns
with `options.xField` and `options.valueField`.

| Panel type | Default SQL columns | Display |
| --- | --- | --- |
| `line` | `x`, `value` | Connect numeric points in ascending x order. Null values break the line. |
| `logline` | `x`, `value` | Use a base-10 logarithmic vertical scale. Nonpositive values leave gaps but remain in the raw readings under **View distribution**. |
| `scatter` | `x`, `value` | Show individual points without connecting them, including repeated x coordinates. |
| `bar` | `label`, `value` | Draw one horizontal bar per row in SQL order. Positive and negative values share a zero baseline. `xField` selects the label. |
| `histogram` | `value` | Count numeric samples in equal-width bins, separately for each target. Nulls are ignored. |
| `boxplot` | `value` | Compare sample distributions across targets or `seriesField` groups on one shared scale. |

`line`, `logline` and `scatter` share axes across targets. Use `seriesField`
to split rows by a label and `xUnit` to label x values. These x coordinates
are not simulation times: use `timeseries` for a sliding window, or filter
explicitly in SQL using `:range_start` and `:range_end`.

Open **View distribution** on a time series, line, log line or scatter
plot to compare the plotted y values per series. The summaries use the
current range and any rate transform, skip gaps and exclude nonpositive
log readings. Each plotted point counts once, regardless of its duration.
The distributions use a linear scale in the original units and do not
assume observations are independent.

For a histogram, select **one row per sample**, not precomputed counts.
Set `options.bins` to 1–64 or omit it for the square root of the sample
count rounded up. A constant sample produces one bin. A value on a boundary
goes in the bin to its right, except that the last bin includes the maximum.
`unit` and `decimals` format the sample values, not the counts.

```json
{ "id": "sizes", "title": "PR size distribution", "type": "histogram",
  "options": { "bins": 8, "unit": "lines" },
  "targets": [{ "refId": "PRs", "rawSql": "SELECT size AS value FROM pulls" }] }
```

To compare means, set `meanInterval: true` on a `bar` panel and return
one row per observation. Each target groups rows by label (`xField`, up
to 64 groups total). Bars end at the mean, and thin whiskers show its
95% bootstrap confidence interval. **View data** gives sample counts and
interval limits when available.

```json
{ "id": "means", "title": "Mean merges by arm", "type": "bar",
  "options": { "xField": "arm", "meanInterval": true },
  "targets": [{ "refId": "Seeds", "rawSql": "SELECT arm, value FROM study WHERE kind = 'trial' AND metric = 'merged'" }] }
```

For a `boxplot`, also select one row per observation, not an average. Each
target can split samples by `seriesField` (64 groups total). Nulls do not
count toward `n`. The box spans the 25th to 75th percentiles, with a tick
at the median. Quartiles interpolate linearly between sorted observations.
Whiskers extend to the observed minimum and maximum, including outliers.
This range describes the sample, not a tolerance guarantee for future runs.
**View data** lists the five values for groups with observed spread.
Set `meanInterval: true` to add a dot and line below each box for the
mean and its confidence interval.

Only set `meanInterval` for independent observations within each group,
such as different seeds, not successive ticks of a running counter. The
interval uses the 2.5th and 97.5th percentiles of 1,000 reproducible
bootstrap means. It does not estimate the difference between matched
arms. Small samples can give unreliable intervals. A single observation
or constant group gets no interval; an empty group shows **No data**.

For a `stat` target returning multiple rows, set `options.seriesField` to
the column containing each value's label (up to 64 series per panel).
Without `seriesField`, each stat target must return at most one row.

Add `labels` to a column to render its cells as GitHub labels. It maps
displayed text to a semantic tone (`open`, `ok`, `warn`, `fail`, `info`,
`accent`, `done`, `agent`, `run` or `idle`). Unmapped values use `idle`.
List values, such as issue `labels`, render one label per item:
`{ "name": "status", "label": "Status", "labels": { "VERIFIED": "ok", "PENDING": "run" } }`.
Use SQL `CASE` to derive display text such as `VERIFIED`.

An `activity` panel draws a GitHub Insights–style contribution graph: one
rounded cell per simulation-time bucket, filled column by column, with five
shades from empty to the full tone. Each query selects a numeric `time`
column (or `options.timeField`). By default each row counts as one event.
Set `aggregate` to `sum` (add `value` per cell), `max` (the peak `value`) or
`increase` (positive changes in a cumulative counter such as an
`observations` metric; a reading before the range is only a baseline, and a
reset adds nothing). `bucket` sets the narrowest cell width, such as `"1m"` or `"1d"`; if the
viewer picks a range that would need more than 371 cells, the next standard
width that fits is used. Without it, the smallest width that keeps the range
at 140 cells or fewer is used.
`rows` sets the column height (1–24, default 7). `tone` picks a semantic
tone (default `ok`, GitHub green). Shades are quartiles of the busiest cell;
each cell's title, the graph label and a summary report the exact counts.

```json
{ "id": "merges", "title": "Merge activity", "type": "activity",
  "options": { "unit": "merges", "bucket": "1m", "aggregate": "increase" },
  "targets": [{ "refId": "merged", "rawSql": "SELECT time, value FROM observations WHERE metric = 'community:merged-pulls' AND time <= :range_end ORDER BY time" }] }
```

Count rows directly for events that carry their own time, such as
`SELECT time FROM workflow_runs WHERE time >= :range_start AND time <= :range_end`.

For a month-by-month, Monday-first calendar grid, set `layout` to `"calendar"`
and provide `calendar.startDate`, a UTC instant corresponding to query time
zero, and `calendar.dayLength`, the number of query-time units per simulated
day. For example, use `20` for a standard game clock or `86400` for seconds.
The origin is explicit: dashboard query time is not automatically calendar
time. Calendar cells represent UTC days; an asterisk marks a day only partly
covered by the selected range. Calendar ranges are limited to 371 days.
`bucket` and `rows` apply only to the contribution-graph layout.

```json
{ "id": "calendar", "title": "Daily activity", "type": "activity",
  "options": { "layout": "calendar", "calendar": { "startDate": "2025-01-01T00:00:00Z", "dayLength": 20 } },
  "targets": [{ "refId": "events", "rawSql": "SELECT time FROM workflow_runs WHERE time >= :range_start AND time <= :range_end" }] }
```

Add `options.progress` to a stat to show `value / max` with a progress bar.
Set a fixed `max` or a `maxField` returned by the same query. The bar uses
`tone` (default `accent`). Optional `thresholds` such as
`[{ "min": 50, "tone": "warn" }, { "min": 80, "tone": "ok" }]` recolor it from
each minimum percent. The [findings example](../../../public/examples/findings-dashboard.json)
combines label columns and a progress stat.

Use RepoTown SQL, not Grafana macros or datasource configuration. See the
[dashboard spike](../../../spec/dashboard-spike.md) for limits and field aliases.
The complete [community example](../../../public/examples/community-dashboard.json)
contains a filter, stat panels, a time series and tables.
IDs are namespaced as `extension-id:contribution-id`; an extension may
contribute multiple dashboards. SQL runs in the UI worker, not in the renderer.

In a synthetic production town, inspect the airport and **Build Observability
Center**, or start `/?demo&production&observability&dashboard=repotown.otel:overview`.
Use **Hold window** to keep the same production hours across tabs (retention
still runs). Compare versions or cohorts, open an interval's exemplar, follow
the trace waterfall to related logs and pin evidence. In **Incidents** choose
a hypothesis and request responder work. Check the timeline for its actual
outcome. **Collector** changes the sampling, retention, capacity, per-service
instrumentation and response policy. It also exports retained OTLP JSON
locally. **Show in town** applies the Observability map layer; a selected
trace restricts the drawn links. Lot color reflects the latest service
interval, not the whole trace. Missing measurements are not successes.

Use `SELECT at, service, version, cohort, requests, failed FROM otelMetrics WHERE service = 'airport' ORDER BY at DESC LIMIT 24`
for observed interval deltas. Times are in production hours; durations are
milliseconds. Sum counts before computing rates and merge duration buckets
before ranking percentiles. Spans are sampled, not a denominator. The map,
dashboard and [Clover `/otel`](chat-command.md#query-simulated-opentelemetry)
share `otelResources`, `otelServices`, `otelMetrics`,
`otelHistograms` (latest 4,096 exact `ms`, `count` bins by `recordId`),
`otelSpans`, `otelLogs`, `otelLinks`, `otelExemplars`, `otelDeployments`,
`otelAlerts`, `otelKnowledge`, `otelCollector`, `otelHealth` (collector
history) and `otelCost`. On agent spans and logs, replace dots in retained
GenAI attribute names with underscores, e.g. `gen_ai.provider.name` becomes
`gen_ai_provider_name`. `id` locates a lot (airport fallback); `recordId`
identifies a signal. Match `metricId` to `recordId`, then `traceId` and
`spanId` across retained rows. An expired or unsampled target may be absent.

With [software adoption](playbooks.md#model-software-adoption) enabled,
use `SELECT active, churned, pressure FROM adoption` for town totals.
`adoptionHistory` records daily observations, `adoptionCohorts` groups by
`cohort` and `adoptionCapabilities` by `capability`. These rows point to
Town Hall. Use `adoptionReports` to select real open issue and PR lots
by `id`, `kind`, `owner`, `effect`, `capability` and `duplicate` (the
original issue ID or null). The `adoption` column on individual factory
outputs still describes the workflow proposal decision, not product use.

With [software architecture](architecture-view.md) enabled, query
`SELECT revision, active, cyclicCore, propagationCost, visibilityLimited FROM architecture`
for Town Hall. `propagationCost` is structural reachability, not minutes;
it is null when the calculation is incomplete. For a recent PR table use
`SELECT id, revision, predicted, required, adapted, effort, escaped FROM architectureHistory ORDER BY revision DESC`.
These are observer measurements for up to 256 merged changes, not policy inputs.

Dashboards open as compact graphs docked beside the town, like the
minimap, so the player can keep panning, zooming and selecting. Use the
full-size icon in the dashboard header to fill the screen. Select the restore
icon or press Escape to return to the dock without changing filters.
Consecutive stats sit in pairs and other panels span the column, in
array order; charts are taller at full size and panel descriptions appear
as tooltips. The title is a disclosure toggle, like the minimap's, that
collapses the dashboard to its title and expands it again. Each dashboard has a
named HUD toggle on its `dock` side (`"left"` or `"right"`, the default).
Select another toggle to switch dashboards, or use the active toggle or Escape
to close it. The time-range slider steps through 5 minutes, 1 hour, 6 hours,
1 day and 30 days (Last month) of simulation time, plus the current range if it differs from those
presets. Fixed-axis dashboards do not show the slider. Keep dashboards to a few stats, short
charts and small tables.

With `game.simulation.explain: true` on an active synthetic board, **Delivery**
adds a read-only inspector above the [stock table and trends](../../../src/engine/ui/delivery.json).
Pick a waiting PR on the map or press Enter on its row, then select **Last
decision**. Filter the rule timeline by actor, stage or PR. Escape returns
focus to the dock button. **Episode summary** compares opening and current
stock with the longest waits observed by this viewer and public counter-metrics.
A late join with no opening record is labeled **First observed**.

These [SQL tables](city.md#minimap-layers) are also available to queries,
city bars and dashboards in replicas and at recorded cuts. All three are
empty without a public sample.

| Table | Use |
| --- | --- |
| `pipeline` | One Town Hall row: exact town gauges and limits such as `open`, `ciQueued`, `ciRunning`, `slots`, `humanSeats` and `entries`. `runnerPressure` is percent of slots occupied. `at` is board seconds; `productionAt` is airport hours. |
| `pipelineItems` | Sampled PRs with `id`, `repo`, `head`, `stage`, `waits`, `blocked`, `reason`, `owner`, `position`, `age` in seconds, `votes`, `humanGoal` and remaining `humanSeats`. `reviewPressure` is percent of required votes still missing. |
| `decisions` | Recent rule and transition rows with `seq`, `target`, `actor`, `rule`, `reason`, `outcome` and signed stock changes such as `deltaCiQueued`. A change is null on reset or when the old gauge was unavailable. |

Use `SELECT open, limited, omittedItems, omittedRows FROM pipeline`, not
`COUNT(*)` on detail rows, for the town total and coverage. The **Blocked
PRs** map locates sampled waits. Bars show runner occupancy at Town Hall
and unmet review demand on PRs; consult **Delivery** for counts and units.

Creative opens with **AI trust** enabled by default. An explicit
`game.simulation` in a Creative configuration replaces that default; include
`aiTrust` there to enable it. On another synthetic board, set
`game.simulation.aiTrust: {}` to enable it; open **AI trust**
or pass `dashboard=repotown.ai-trust:overview`. Assign work with the usual
playbooks (for example `town.code`, `town.delegate`, `town.review` and
`town.repair`). Opening the dashboard neither assigns work nor changes beliefs.

- **Developers:** filter by team. Each point shows distrust horizontally
  and trust vertically; neither is the complement of the other. Shape and
  color show the share of eligible opportunities delegated over the last
  90 board days. No opportunity is distinct from 0% use. Select a point,
  use Left/Right on the plot or choose a **Developer** from the list
  to reach overlapping points. Inspect
  task beliefs, the last eight direct or reported observations and the
  decision history. **Why this choice?** compares the selected offer with
  alternatives, including score contributions, time, pay and review demands.
- **Timeline:** select a town sample for exact readings. The charts use
  board seconds, not the viewer clock. Activity counts developers with
  a delegation in the 90-day window. Missing rates are gaps, not zeroes.
  Team filtering does not change town totals.
- **Economy:** compare modeled value, payroll, incident costs and net
  benefit in coins. Tokens and minutes have separate units. This is a
  pedagogical model, not an estimate of real-world savings.

The [TownSignal manifest](../../../src/engine/ui/ai-trust.json) and local
queries share three read-only tables. They are empty without a board sample.
`aiResidents` exposes `id`, `team`, `trust`, `distrust`, `opportunities`,
`delegations`, `verified` and `usage` (null without opportunities).
`aiTimeline` exposes `time`, `active`, `delegationRate`, `verificationRate`,
`trust`, `distrust`, `failures`, `escaped` and `backlog`. Rates and beliefs
are fractions, so multiply by 100 to display percentages. Use
`SELECT metric, value, unit FROM aiEconomy` for the modeled ledger.

For a **contextual dashboard**, set `view.context` to the selected item kind
(for example, `"issue"`, `"run"` for Actions, or `"agent"` for an agentic
workflow; `"session"` and `"lab"` match those agent subtypes instead). Its
toggle appears only while a matching item is selected. An open dashboard
follows selections of the same kind and closes when the selection no longer
matches. Use the reserved SQL parameter `:selection_id` to scope each target,
for example `SELECT title FROM issues WHERE id = :selection_id` in a table
panel. This parameter is bound by the worker, not an editable variable or
a URL parameter. Other dashboards still appear regardless of selection.

The built-in [workflow dashboards](../../../src/engine/ui/workflow-dashboards.json)
default to the last 30 simulation days. They use `workflow_runs`, a read-only table with the latest 512 completed
simulated runs across the current town session. Queries can read `id` (run
sequence), `workflow` (building id), `kind` (`run` or `agent`), `time`
(completion in simulation seconds), `conclusion`, `successRate` (percentage),
`minutes`, and `aic`. Actions success and runner minutes exclude skipped jobs;
minutes sum the time across executed jobs, including parallel jobs, and omit
queue time. Each agentic run contributes 0 or 100 to the success rate and its
execution minutes. Agentic dashboards graph actual charged AICs per run and
summarize the range with count, mean, minimum and maximum. AIC is null for
Actions or when the economy is disabled. The table is not a live GitHub
history import and does not reconstruct runs from initial building states.

For historical observations, add a separate contribution such as
`{ "id": "open-pulls", "point": "metrics", "view": { "query": "SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'", "interval": 5, "capacity": 256 } }`.
Its query must select one scalar aggregate. Query the worker's `observations`
table by namespaced `metric` and simulation `time`; `:range_start` and
`:range_end` are reserved range parameters. Set `"duration": "5m"` for the
last five simulation minutes. `"variables": [{ "name": "state", "value": "open" }]`
binds `:state`. Read the spike's limits and sampling caveat before relying on
historical data.

For a fixed numeric horizontal axis, set `timeField` to the numeric column
and `xUnit` to a label such as `"epoch"`, `"bin"` or `"%"` in a
`timeseries` panel's `options`. This disables the simulation-time filter for that axis;
`transform: "rate"` requires simulation time. Include a table of values.

Running a [Clover study](chat-command.md#studies) opens the
`repotown.studies:results` TownSignal dashboard. The viewer-local `study`
table holds the most recently opened results. Select `arm`, `metric` and
`value` with `kind = 'mean'` for matched means or `kind = 'trial'` for
individual rows with `seed`. For example, `SELECT arm, seed, value FROM study
WHERE kind = 'trial' AND metric = 'merged'` shows the approval study's
terminal merge counts. The dashboard plots the selected metric by arm;
the study catalog shows all metrics. Unavailable measurements are null
in the dashboard and retain their original codes in downloaded trials.
These results stay fixed as the town advances.

With an exported [policy study](policy.md#inspect-a-study), call
`await viewer.ui.loadPolicyReport(report)` explicitly. This installs three
declarative dashboards and a viewer-local, read-only `policy` table in the
analytics worker. Columns are `panel`, `label`, `detail`, `value`, `low`,
`high` and `step`. For example, `SELECT step, value, detail FROM policy
WHERE panel = 'loss'` supplies epoch, loss and series. Policy-only fixed
dashboards do not advance with the town. Replacing the report invalidates
dependent queries and changes the snapshot context revision. Read
`policyReport` to list the imported artifacts, not local registry files.

To define synthetic workloads, cohorts, candidate architectures, objectives,
guardrails, authority levels or drift alerts, use the runner's separate
[versioned policy catalog](policy.md#contribute-policy-definitions).
`policy.*` entries go to `experiment create --catalog FILE`, not a UI
extension. Neither a catalog nor an imported report activates a model.

Use the existing Clover extension proposal, player approval and Planetarium
reload workflow; preserve other contribution IDs and entries when editing.
Invalid schema or SQL returns diagnostics and leaves the previous dashboard
active. Paths such as `extension.contributes[2].view.panels[0].options.columns[1].label`
use zero-based indices from the original manifest. SQL errors point to
the target's `rawSql` field and include the parser's position for syntax errors.
Read-only diagnostics support `dashboards`, `dashboard`,
`dashboardPanel`, `dashboardSnapshot`, `dashboardMetrics`, `dashboardHistory`
and `dashboardPerformance` through the existing `RepoTown.query` interface.
Use `ref` for the namespaced dashboard or metric ID and `panel` for a panel.
Snapshots are asynchronous; `await RepoTown.query(...)`. Inspect panel SQL,
dependencies and errors before changing a query. Give every SELECT aliases
matching the panel's value, time, series or table fields. Clover pages
evaluated rows: pass `nextOffset` back as `offset` until null. Only combine
pages with matching simulation, generation, state, context and definition
revisions. Omit `offset` in direct diagnostics for a complete snapshot.
Use labels and units and
the built-in visualizations rather than custom colors or executable plugins.
Keep queries selective and within the documented row and history limits.
Computed SQL projections support arithmetic and `CASE WHEN ... THEN ... ELSE
... END` with an `AS` alias; computed output projections cannot currently be
mixed with aggregates in the same select. Aggregate arguments can use those
expressions, such as `SUM(CASE WHEN state = 'open' THEN health ELSE 0 END)`.

## Accessible colors and data

Use `open`, `ok`, `warn`, `fail`, `info`, `accent`, `done`, `agent`, `run`
or `idle` for functional color. The viewer resolves these against the active
[theme](city.md#theme); a manifest cannot set a theme, CSS, RGB values or
custom stops. Only `brands` accepts six-digit hex for decorative logo
`fg`/`bg` pairs (at least 3:1) and an optional `ring`. HUD icons use the
widget tone, not the logo paint. Give icons, progress and charts meaningful
labels. Explain legend markers in `value`, include the state in alert and
inspector text, pair lot tones with patterns, and supply an attention `reason`.

```json
{
  "version": 1, "id": "example.readings",
  "contributes": [
    { "id": "failures", "point": "hud.widgets", "widget": {
      "type": "counter", "label": "Failed builds", "icon": "x-circle",
      "tone": "fail", "value": { "field": "failing" }
    }},
    { "id": "work", "point": "hud.widgets", "widget": {
      "type": "chart", "label": "Open issues / pull requests",
      "palette": "categorical", "series": [{ "field": "openIssues" }, { "field": "openPulls" }]
    }},
    { "id": "quality", "point": "minimap.layers", "layer": {
      "name": "PR health", "query": "SELECT title, health AS value FROM pulls WHERE health IS NOT NULL",
      "palette": { "name": "cividis", "min": 0, "max": 100 },
      "town": { "tint": 0.4 }, "empty": "No health readings"
    }},
    { "id": "links", "point": "city.layers", "layer": {
      "name": "Pull requests closing issues", "relations": ["closes"], "tone": "info"
    }}
  ]
}
```

`categorical` uses series order, not magnitude. Label the series in order;
use at most three samples and omit `tone` and `highlight`. Single-tone
charts still support 32 samples. Charts expose values as text and bar height.
For ordered data use `cividis`; for differences use `balance` (blue to
neutral to orange, neutral at the midpoint). Each SQL select must return
a numeric `value`. Nulls are omitted; values outside the increasing finite
domain (bounds within ±1 billion) use the end colors without changing the
reported number. Do not mix a numeric palette with `picker`, `tones` or
status `town.levels`. Existing `status` queries and pickers need no changes.

In **Extension preview → Themes and palettes**, compare each skin and
check the reported ratios against the indicated background. Then try
**Enter** on the focused map, **Apply layer to town**, **Layers → connections** and
the keyboard Buildings list. Verify actual text, silhouettes, highlights
and focus with forced colors too. A rejected reload leaves the previous
contributions installed. Schema checks cannot establish WCAG conformance.

## Embed a Planetarium in a town

Put a `planetariums` array in town data. Each building's ID is also its
extension ID and must be unique in both the town and the UI registry.

```json
{
  "name": "octo/demo",
  "planetariums": [{
    "id": "team.triage",
    "name": "Triage Planetarium",
    "summary": "Adds a picker for open issues.",
    "contributes": [{
      "id": "triage", "point": "picker.views",
      "view": { "heading": "Triage", "filter": { "kind": "issue", "state": "open" } }
    }]
  }]
}
```

The viewer validates and installs these version 1 manifests on town load,
even with Clover disabled. Updating town data reloads changed manifests and
removes contributions for deleted buildings. `RepoTown.toState` includes the
tiles. In the local SDK preview, **Edit with Clover** targets that building;
new chats default to `clover.planetarium`. Only approval saves a local
revision, which takes precedence over the same ID on repository refresh.
The operator's approval writes `.repotown/extensions/<town-key>/<id>.json`
automatically. The town key separates simulations, levels and live towns.
The server restores these files when the operator reopens the town, even
in a new browser. Standalone viewers without a server can use browser storage.

## Configure Clover's extension summary

With the Copilot SDK enabled, Clover uses a fresh, tool-free session to
explain what a proposed extension would add, change or remove. To request
more detail about the affected contribution points, install:

```json
{
  "version": 1, "id": "team.review",
  "contributes": [{
    "id": "summary", "point": "clover.projections",
    "view": { "target": "contributes", "audience": "developer", "detail": "detailed" }
  }]
}
```

`target` must be `contributes`. `audience` is `player` (default) or
`developer`; `detail` is `brief` (default) or `detailed`. Use at most one
projection per extension. The last installed projection wins. A proposal
cannot configure its own review: changes take effect only after approval,
for subsequent proposals. Extensions cannot provide reviewer prompts,
tools or an approval decision.

## Extend Clover's chat prompt

Put `.repotown/clover.json` in the checkout from which the preview runs,
then restart the standalone preview or reload the Copilot canvas extension.
Only add guidance you trust the model to see, such as project vocabulary
or how to explain a town convention:

```json
{
  "version": 1,
  "id": "team.clover",
  "contributes": [{
    "id": "glossary",
    "point": "clover.prompts",
    "prompt": {
      "target": "shared",
      "text": "When explaining the release train, call it the Friday shipment."
    }
  }]
}
```

Use `shared` for both chat modes, `canvas` for Copilot app chat only, or
`standalone` for Copilot SDK chat only. Matching entries are appended in
file order. Use at most eight unique contribution IDs and up to 1,024
characters of nonblank plain text per entry in a file of at most 16 KiB.
Missing configuration leaves the built-in prompts unchanged.

This is server-owned configuration, not a town UI extension. Planetarium
proposals, town data and chat requests cannot install prompt contributions.
Guidance does not replace built-in rules or change tool access, player
approval or the independent reviewer's prompt. Do not include credentials.

## Localize the UX

Read `viewer.ui.messages` for the frozen English catalog of supported keys
and their default strings. Translate only the keys you need. For example:

```json
{
  "version": 1, "id": "team.french",
  "contributes": [{
    "id": "french", "point": "ui.locales",
    "view": {
      "locale": "fr",
      "messages": {
        "counter.issues.label": "tickets ouverts",
        "counter.pulls.label.then": "PR (dont {drafts} en brouillon)",
        "issues.heading": "Tickets ouverts",
        "picker.filter": "Filtrer",
        "picker.filterLabel": "Filtrer la liste",
        "picker.empty": "Aucun résultat",
        "map.listLabel": "Voir la liste : {heading}",
        "legend.label": "Légende",
        "minimap.label": "Carte",
        "camera.fit": "Cadrer la ville"
      }
    }
  }]
}
```

In the standalone game, open **Settings > Language**. English and French
are built in. Each additional `ui.locales` language appears once, named in
its own language. A choice takes effect immediately and is remembered in
this browser. **Default** clears that preference and follows the scenario
or browser. `viewer.ui.locales` lists the installed language tags.

Set `"locale": "fr-CA"` beside `extensions` in a scenario or embed, or
call `viewer.ui.setLocale("fr-CA")` and await `viewer.ui.ready`. Open the
issues counter to see **Tickets ouverts**. `viewer.ui.locale` reports the
requested language, which defaults to the browser language. More specific
packs override general ones per key (`fr-CA` before `fr`, then English).
For the same locale, the last installed pack wins per key. Reloading or
removing a pack updates that viewer without restarting the town.

Use one contribution per language tag per manifest. Values are nonblank
plain text up to 512 characters. Keep every `{placeholder}` exactly as
often as in the original, in any order. Unknown keys or changed placeholders
reject the manifest. The catalog covers HUD and legend text, search and
Buildings headings, navigation controls, inspector labels, Settings and crafting tabs.
It does not translate repository data, agent prompts, write confirmations,
other extensions or every string in the app.

## Customize Settings

Use `settings.controls` to change the order, label or hint of an existing
control. For example, move Music to the top and explain why it is silent:

```json
{
  "version": 1, "id": "lesson.audio",
  "contributes": [{
    "id": "music", "point": "settings.controls",
    "view": {
      "control": "music", "order": 5, "label": "Town music",
      "hint": { "when": { "field": "soundEnabled" },
        "then": "Volume: {musicVolume}%", "else": "Turn on sound to hear music." }
    }
  }]
}
```

Preferences contains `language`, `lighting`, `economyCoins` (optional flights
to the AIC and Value counters), `issueLabels` (the label picker
in new and existing issues), `keyboardCursor` (arrow-key navigation on the map),
`polling` (only in a live Node preview or live
Copilot canvas) and, in lessons, `keyboardHints`. Audio contains `sound`, `music` and
`effects`. In Creative, `townHall` appears in Town and `features` controls
the shared label, hint and order of the switches across Town, Work, Delivery
and Agents. Search matches tab names, labels and hints
across categories. Lower `order` comes first within tabs and in search results.
Use each control once per manifest. Later manifests override only supplied
fields. Removing a contribution restores the previous presentation, not
the player's previous values.

`label` is plain text. `hint` takes text, a field, a template or a conditional
binding. Read `language` (requested locale), `soundAvailable`, `soundEnabled`,
`musicVolume` and `effectsVolume` (0–100), `townHall` (`auto`, `village`,
`city` or `capital`) and `enabledFeatures` (draft count). Settings updates
as the player makes changes. Only the host can change preferences, expose
Creative controls or apply a town restart. Extensions cannot set values or
attach handlers.

## Show a goal card

Use a top-level `goal` widget in any viewer. This example needs no campaign
or host code. It disappears when there are no open issues:

```json
{
  "version": 1, "id": "team.triage",
  "contributes": [{
    "id": "backlog", "point": "hud.widgets", "widget": {
      "type": "goal", "avatar": "ducky", "label": "Triage the backlog",
      "value": { "template": "{openIssues} issues left" },
      "title": "Select an issue plot to inspect it.",
      "visible": { "field": "openIssues", "above": 0 }
    }
  }]
}
```

`label` is the required heading. `value` is the progress line and `title`
is visible guidance. All three accept HUD bindings. Omit `avatar` or
choose `mona`, `ducky`, `waypoint`, `tusk`, `pip`, `patch`, `beacon` or `howl`.

To add a next action, include `"command": "goal"` in the widget. As in
the campaign, only the host supplies behavior. For example:

```js
viewer.setCommand("goal", { label: "Show town", run: () => viewer.fit() });
```

This command is shared by opted-in cards in that viewer. The host can
override `heading`, `progress` and `status`, set `disabled: true` to show
only the text while work is underway, or mark the card `complete: true`.
For navigation, supply a trusted `href` instead of `run`; it appears as a
full-width button while retaining link behavior. Calling
`viewer.setCommand("goal", null)` restores the manifest text and removes
the action. Manifests cannot supply URLs or callbacks.

## Add a trend counter

HUD numbers count up or down in place when they change, skipping intermediate
values on large jumps to keep the animation short. This works for plain
counts and formatted totals such as `3/5`, independently of economy coins.
Reduced motion keeps the immediate text update without the animation.

Opt a top-level HUD counter into a bounded history of its numeric value:

```json
{
  "version": 1, "id": "team.trends",
  "contributes": [{
    "id": "open-issues", "point": "hud.widgets", "widget": {
      "type": "counter", "icon": "issue-opened", "label": "open issues",
      "value": { "field": "openIssues" }, "trend": { "samples": 12 }
    }
  }]
}
```

The counter keeps up to 12 distinct readings by default (configure 2–32 with
`trend.samples`). At viewer widths of 900px or less, the inline sparkline hides
along with the counter label. Hover or focus the counter at any width to see
the labeled chart. A reading is recorded when the bound numeric value changes;
non-numeric values are ignored. The chart and sample list are local to the
viewer and reset when the contribution is reinstalled.

## Show an activity graph

A top-level `activity` widget fills a small green contribution graph from any
numeric binding. `activity.bucket` names the current cell: whenever its
bound text changes, a new cell starts.

```json
{
  "version": 1, "id": "team.activity",
  "contributes": [{
    "id": "merges", "point": "hud.widgets", "widget": {
      "type": "activity", "label": "Merges per day", "value": { "field": "merged" },
      "activity": { "bucket": { "template": "Day {day}" }, "cells": 28, "rows": 7 }
    }
  }]
}
```

By default (`measure: "increase"`) each cell adds the positive changes in the
value, so the first reading is only a baseline and a decrease adds nothing.
Use `measure: "peak"` to keep each cell's highest reading instead, for
example for open issues. `cells` keeps 1–98 recent buckets (default 28) and
`rows` sets the column height (1–7, default 7). Set `tone` to another
semantic tone if green does not fit. The history is local to the viewer and
resets when the contribution is reinstalled. Hover or focus the graph for a
summary; each cell's title gives its bucket and amount.

## Map workflow delivery and adoption

On the minimap, simulated factory rows in `agents` expose the
[adoption counts and rate](city.md#ai-credits-economy), `adoptionPercent`
(rounded, null before the first decision) and `deliveryStatus` (Pending,
Unknown or Decided, in that order of precedence). For example, highlight
factories awaiting decisions with `SELECT title, pending AS value,
deliveryStatus AS status FROM agents WHERE pending > 0 ORDER BY pending DESC`.

## Show simulated debt

These read-only bindings describe [simulation effort](playbooks.md#manage-technical-debt)
in minutes, **not** estimates for live GitHub repositories. `hud.widgets`
can read `debt` (principal), `debtBorrowed`, `debtRepaid` and `debtInterest`.
The built-in trend uses `{"field":"debt","above":-1}` for visibility so
repaying the last minute still shows zero. Missing readings hide the widget.
`inspector.sections` can use `itemDebtDelta` (signed PR proposal or actual
merge change), `itemDebt` and `itemInterest` (building totals).

On **Map**, choose **Debt** or **Interest**, then **View list** for ranked
numbers and severity without relying on color. The `entities` SQL table
provides `debt`, `interest`, `debtLevel` and `interestLevel` on features
and standalone pulls only, so floors are not counted twice. `pulls` has
`debtDelta`. A layer with a `legend` can select a numeric `value` beside
`status` for hover and list readings. For example:

```json
{
  "version": 1, "id": "team.maintenance",
  "contributes": [{
    "id": "costly", "point": "minimap.layers", "layer": {
      "name": "Costly changes", "list": true,
      "query": "SELECT title, interest AS value, interestLevel AS status FROM entities WHERE interest >= 10 ORDER BY interest DESC",
      "legend": "Simulated minutes: Medium 10–29 · High 30+",
      "tones": { "Medium": "info", "High": "info" },
      "town": { "levels": { "Medium": 0.5, "High": 1 } }
    }
  }]
}
```

## Inspect simulated PR repairs

Open **Repairs** in Creative (`?creative&dashboard=creative:repairs`).
For another simulated town, pass the [Creative manifest](https://github.com/githubnext/repotown/blob/main/src/engine/ui/creative-dashboard.json)
in `extensions`. Enable review and repair playbooks and assign residents.
The PR inspector shows only observed quality, known findings and their
remaining work, completed work, active time, waits, assignment and review
history. No findings yet does not mean the PR is defect-free.

The `repairs` SQL/GHQL table is a **simulation diagnostic**, not an NPC
input or an estimate for real GitHub repositories. It includes retired PRs;
filter to `state = 'open'` to locate buildings on the current map. For example:

```sql
SELECT id, observedQuality, remainingMinutes, queueAgeMinutes
FROM repairs WHERE queued ORDER BY queueAgeMinutes DESC LIMIT 10
```

Use `RepoTown.query("town", { what: "repairs", ref: "#12" })` or the
`repotown_city_query` WebMCP tool for a detached snapshot. Omit `ref` for
all PRs; `state`, `match`, `offset` and `limit` filter or page the results.
Use the original ID for a retired PR that no longer resolves by number.
Rows include initial size and quality, current and observed quality (0–100),
`generated`, `detected`, `repaired`, `escaped`, `regressions`, `reviews`,
`revisions`, `abandoned`, `escalations` and separate minute counters for
implementation, intrinsic repair work, active labor, elapsed time, CI,
review, waits and debt. On merged rows, `debtMinutes` counts new principal
from maintainability escapes when debt is enabled. `reliability` (0–100,
otherwise `null`) reflects functional escapes, not the reviewer's estimate.
It feeds [deployment quality](playbooks.md#manage-technical-debt), not the
visible `pulls.health` score. The `repairs` table is empty without a local
simulation board.

[TownSignal](#dashboards-and-metrics) computes the dashboard in the worker:

- **Capacity on repairs** is `SUM(humanCapacityPercent)`: human repair
  minutes divided by the town's scheduled developer minutes, as a percentage.
  Use `MAX(capacityMinutes)`, **not** a sum, for the shared denominator.
  **Merges/8h** sums `mergesPerShift` by initial quality; each group contributes
  to the town's merges per eight scheduled developer hours. Both measures
  show **No data** before any capacity has accrued.
- `sizeBand` and `qualityBand` group PRs by size and quality **at opening**.
  Known workload is `completedMinutes + remainingMinutes`, distinct from
  `activeMinutes` (human and agent labor). `effortBand` includes zero work;
  `reviewBand` counts review passes, not repair submissions. `debtBand`
  compares effort on merged PRs by debt from unresolved maintainability findings.
- `repairSource` groups outcomes by productive repair time: `Human`, `Agent`,
  `Both` or `None`. A regression that survives merge also counts as an escape.
- The current repair queue uses `queued` and `queueAgeMinutes`. Only the
  `creative:repair-queue` trend uses the selected time range; other panels
  use current or cumulative PR records, including work still in progress.

**Hidden defects — diagnostic opt-in only.** To inspect individual defect
records, pass `hidden: true` to `what: "repairs"` (`hidden=true` in the
diagnose CLI). Only open PRs include `defects`. Neither the SQL table nor the
inspector includes those records. To visualize counts instead, explicitly
install the separate [diagnostic map layer](https://github.com/githubnext/repotown/blob/main/src/engine/ui/repair-diagnostics.json)
in a local game. It shows generated minus detected defects, with exact
counts under **View list** even above the color scale. It is not part of Creative.

```js
const viewer = window.town.viewer;
const manifest = await (await fetch("./engine/modules/ui/repair-diagnostics.json")).json();
const handle = viewer.ui.install(manifest);
await handle.ready;
viewer.minimap(true);
viewer.minimapLayer("hidden-defects");
// Call handle.dispose() when done.
```

## Suggest a notification filter

Install this manifest with `viewer.ui.install` or pass it in the `extensions`
array of a signed-in live viewer. Open the bell, choose **Filter**, then
select **Dependency reviews** to preview and edit the recipe.

```json
{
  "version": 1, "id": "example.inbox",
  "contributes": [
    { "id": "dependencies", "point": "notifications.filters", "view": {
      "label": "Dependency reviews", "types": ["PullRequest"],
      "reasons": ["review_requested", "subscribed"], "titleContains": "Bump"
    } }
  ]
}
```

Supply a label (up to 64 characters) and at least one condition. `types`
and `reasons` each take 1-12 distinct GitHub subject types or notification
reasons, matched exactly. `titleContains` is literal, trimmed, case-insensitive
text (up to 180 characters). Alternatives in one list match with OR; different
conditions combine with AND. The example hides pull requests with "bump" in
the title when the reason is either a review request or a subscription.

Only **Apply filter** changes visibility. Reloading or removing a recipe
does not change the player's draft or saved rule. Neither notification data
nor match counts are exposed to extension bindings.

## Review work and customize crafting tabs

`queue.cards` sets the plain-text subtitle on every **Waiting work** card.
Supply one `view.subtitle` per manifest: a caption (up to 160 characters),
field, template or conditional binding. The last installed override wins;
removing it restores the previous subtitle (default: `{cratePosition} · {crateId}`).
The host keeps the title, order and selection controls.

`queue.review` appends plain-text rows below the selected crate's title.
Both points use `cratePosition` (one-based in the current queue),
`crateId`, `crateTitle`, `crateTarget` (reference and label) and
`crateWorkflow` (factory label). A missing target or workflow has no value.
The host owns warnings, eligibility, dispatch and cancellation.

`crafting.tabs` changes presentation only. Set `target` to `agent` or `run`
and use a `station` from that profile in `hud.json`. Set a full `title`,
short `tab` label, Octicon `icon`, `hint` (search placeholder on Search)
or `empty` message for inventory or search. Later extensions override only
the fields they supply. Slots, editing rules and which tabs are available
in live and read-only modes stay with the host.

Set numeric `order` alone or alongside those fields. Each profile starts at
10 and increases by 10 in `hud.json`. Lower values come first, with ties in
built-in order. For example, 15 puts Network between Craft and Engine.
Arrow keys, Home and End follow the displayed order. Reordering doesn't
change the starting station or move focus away from the active tab.

```json
{
  "version": 1, "id": "team.work",
  "contributes": [
    { "id": "waiting", "point": "queue.cards", "view": {
      "subtitle": { "when": { "field": "crateTarget" },
        "then": "{cratePosition} · {crateTarget}", "else": "{cratePosition} · {crateId}" }
    } },
    { "id": "confirm", "point": "queue.review", "widget": {
      "type": "section", "visible": { "field": "crateWorkflow" },
      "value": { "template": "Check the inputs for {crateWorkflow} before dispatch." }
    } },
    { "id": "access", "point": "crafting.tabs", "view": {
      "target": "agent", "station": "network", "order": 15, "title": "Access", "icon": "globe"
    } },
    { "id": "jobs", "point": "crafting.tabs", "view": {
      "target": "run", "station": "needs", "empty": "Add a second job first."
    } }
  ]
}
```

## Add a crafting recipe

Offer a starting point in the matching local **Recipes** tab:

```json
{
  "version": 1, "id": "team.starters",
  "contributes": [
    { "id": "triage", "point": "craft.recipes", "recipe": {
      "title": "Ask for details", "icon": "issue-opened", "tone": "open",
      "agent": { "on": "issues", "tools": ["github"], "permissions": ["issues"],
        "outputs": ["add-comment"], "prompt": "Ask for missing reproduction steps." }
    }},
    { "id": "checks", "point": "craft.recipes", "recipe": {
      "title": "Manual checks",
      "actions": { "on": ["workflow_dispatch"], "permissions": ["contents:read"],
        "jobs": [{ "id": "build" }, { "id": "test", "needs": ["build"] }] }
    }}
  ]
}
```

Use a title of up to 64 characters, an optional built-in Octicon and an optional
theme tone. `agent` requires one `on` trigger, a `prompt` (up to 512 characters)
and `outputs` (use `[]` for none). Tools and outputs share seven free slots.
`actions` requires an `on` array and `jobs` with catalog IDs; `steps` and `needs`
are optional ID arrays, not shell commands. The host checks workflow blocks,
job dependencies and settings before installation.

Selecting a card previews its source, permissions and proposed workflow.
**Apply recipe** replaces every station except agent credit budgets. The
player can edit the result before running it. Installation, review and
application never dispatch work. Live and read-only tables omit recipes.

## Connect buildings with city layers

Use `"command": "camera.view"` on a `hud.widgets` button to cycle the
map through Episode graph, Town graph and the isometric town. The host
supplies the next view's icon and accessible label. Use `"command": "layers"`
to open the layer controls instead.

Each `city.layers` contribution adds an independent checkbox to **Layers**
in the camera toolbar, even without a minimap. For example, connect the
release checklist to its build, plus all flows labelled `publishes`:

```json
{
  "version": 1, "id": "team.delivery",
  "contributes": [{
    "id": "publishing", "point": "city.layers",
    "layer": {
      "name": "Publishing", "tone": "info", "enabled": true,
      "connections": [{ "from": "#12", "to": "build" }],
      "flow": "publishes"
    }
  }]
}
```

Set `name` (1–48 characters) and at least one source. Sources combine:

- `connections`: 1–100 directed pairs of building ids or [GitHub references](city.md#github-references).
- `flow`: exact label of a town `flows` edge, including idle routes.
- `relations`: one or more of `closes` (PR to issue), `blocks` (prerequisite
  to dependent), `parent` (child to parent), `mentions`, or `for` (run or
  agent to target). Inverse links don't draw a second wire.

`tone` uses a theme tone (default `accent`). `enabled` defaults to false.
Players can toggle layers independently; choices stay local to the viewer
and survive a reload of the same extension and layer id. Removing the
extension removes its layers. Up to 32 layers including built-ins can be
installed. Each draws up to 400 distinct directed pairs (`400+` indicates
more). Missing endpoints are skipped until both buildings are in town.
These overlays do not modify the repository, simulation or minimap.

## Query city bars

Use `city.bars` with the [minimap SQL tables](city.md#minimap-layers),
even if the minimap is disabled. For example, change PR health thresholds
and show how full each work queue is against a target of ten crates:

```json
{
  "version": 1, "id": "quality",
  "contributes": [
    { "id": "rating", "point": "city.bars", "view": {
      "query": "SELECT health AS value FROM pulls", "bands": [
        { "min": 0, "tone": "warn" }, { "min": 60, "tone": "ok" }
      ]
    } },
    { "id": "backlog", "point": "city.bars", "view": {
      "query": "SELECT count AS value FROM queues", "max": 10,
      "bands": [{ "min": 0, "tone": "info" }, { "min": 80, "tone": "warn" }]
    } }
  ]
}
```

Each row targets an item by `id` (automatically selected). Select a number
`AS value` to fill 0-100% against a positive `max` (default 100), or a
boolean for empty/full. Nulls are skipped. Select just `id` for a full bar,
for example `SELECT id FROM people WHERE busy`. Use `WHERE` or `UNION`
to combine matches. Each query is limited to 512 characters.

The highest `min` at or below the fill percentage selects the theme tone. Use up to
10 strictly increasing integer minimums starting at 0 and ending at or below
100, or `[]` to hide matching bars. The last matching row wins per item.
Removing an extension restores earlier views. The limit is 32 views including
the default `SELECT health AS value FROM entities WHERE health IS NOT NULL`.
Bars do not change health, wall damage or minimap attention.

## Prioritize Attention

One `minimap.attention` entry replaces the ordered rule list for the SQL
`attention` field and the built-in map list. The first matching rule wins;
unmatched buildings get `null`. For example, to show only failing checks and
runs, use `"view":{"rules":[{"when":"failing","kind":"pull","tone":"fail","reason":"Checks failed"},{"when":"failing","kind":"run","tone":"warn","reason":"Review logs"}]}`.

Each of 1–32 rules requires a `when`, semantic `tone` and plain-text `reason`;
`kind` is optional. Conditions are `failing`, `blocker` (conflict with a
known PR reference), `conflict`, `alert`, `poorHealth` (below 50), `blocked`,
`outdated` and `lowHealth` (below 75). Use `{blocker}`, `{blocked}` or
`{health}` in the corresponding reason. The host computes these facts.
The last installed list wins; disposing it restores the previous list.

## Design a tile

Follow the [tile design guide](tiles.md) to write a `city.tiles` mesh and
preview it as a PNG before installing it. For district colors, paving and
scene selection, use [lots](#theme-lots) instead.
To customize the [SOC 2 archive](city.md#soc-2-goal), target `kind: "soc2"`
and keep `review`, `unknown` and `clear` distinguishable without color.

## Theme lots

Give the Issues district a blue grid and fill its vacant lots with trees:

```json
{
  "version": 1, "id": "team.terrain",
  "contributes": [
    { "id": "orchard", "point": "lots",
      "lot": { "district": "issue", "tone": "info", "pattern": "grid", "scenes": ["trees"] } }
  ]
}
```

Choose one `district` per entry: `issue`, `pull`, `run`, `agent`, `queue`,
`deployment`, `dependency`, `playbook` or `open` (unzoned land). Code scanning alerts
(`scan`) and security advisories (`advisory`) build in the `issue` district. Set at least one field:

- `tone`: `open`, `ok`, `warn`, `fail`, `info`, `accent`, `done`, `agent`,
  `run` or `idle`. The city and minimap use muted versions of the theme color.
  Without a `tone`, a district uses its [faction](city.md#factions) hue.
- `pattern`: `plain`, `corners`, `grid`, `stripes`, `circuit`, `rails`,
  `checkerboard` or `boardwalk`. Paving remains under buildings.
- `scenes`: one to five distinct choices from `lawn`, `trees`, `meadow`,
  `garden` and `parking`. With multiple choices the first gets about 65% of
  vacant lots; the rest share the remainder. Placement is deterministic.

Each extension can target a district once. Later extensions override only
the fields they set. Reloading or disposing restores any fields no longer
overridden. Styling follows the block, not its occupants, and never changes
building rules, Town Hall, parks, plazas or water.

## Assemble a details dialog

The issue, pull request, dependency, code scanning alert, deployment and release inspectors use `dialog.views`. Each
contribution groups rows for a single `target`. For example, add a reminder
only when inspecting a prerelease:

```json
{
  "version": 1, "id": "team.shipping",
  "contributes": [
    { "id": "preview", "point": "dialog.views", "view": {
      "target": "release",
      "rows": [
        { "type": "section", "label": "Before shipping",
          "visible": { "field": "itemState", "equals": "prerelease" },
          "value": { "template": "Check the {itemAssets} assets against the release notes." } }
      ]
    }}
  ]
}
```

Choose `dependency`, `scan`, `advisory`, `deployment`, `release`, `issue` or `pull`. Each view
adds 1–32 read-only rows to the inspector, not the edit form. `field` rows
require a label and appear in the facts list; `section` rows follow it.
Both take `value` and optional `title` and `visible` bindings. Missing values
hide their rows. Pull request fields can use `relation` with a matching
direct binding: `closes` with `itemCloses`, `feature` with `itemFeature`, or
`blockingPR` with `itemBlockingPR`. Use `actions` for commands. Dialog rows
don't change tooltips or what clicking a building opens.

## Add a tooltip field

Show a short fact when a player hovers over a building or focuses it in
Buildings, without adding it to the inspector:

```json
{
  "version": 1, "id": "example.package",
  "contributes": [
    { "id": "version", "point": "tooltip.fields", "widget": {
      "type": "field", "target": "dependency", "label": "Installed",
      "value": { "field": "itemVersion" }
    } }
  ]
}
```

Omit `target` for all items, or choose one `townKind`. `label`, `value`
and optional `visible` can bind only to the hovered or focused item's
`inspectorField` facts, not world state, pickers or aggregates. No commands,
links or styling. Missing direct bindings and blank rows are skipped.
The first three visible additions across extensions appear in registration
order alongside the built-in facts. Text is flattened and shortened to
16 characters for labels and 48 for values.

## Customize town choices and new issues

```json
{
  "version": 1, "id": "team.maintenance",
  "contributes": [
    { "id": "notes", "point": "navigation.groups", "view": { "kind": "memory", "heading": "Shared notes", "row": "{itemBranch} · Files: {itemFiles}", "order": 15 } },
    { "id": "plan", "point": "lots.actions", "view": { "kind": "issue", "label": "Plan work", "aboutLabel": "Plan work on {label}", "icon": "issue-opened", "order": 5 } },
    { "id": "failure", "point": "issue.templates", "view": { "kind": "run", "state": "failure", "title": "Repair {label}", "body": "Investigate {label}.\n\nSteps to reproduce:\n", "labels": ["bug"], "assignee": "mona" } },
    { "id": "goal", "point": "dialog.fields", "dialog": { "target": "issue", "control": "title", "order": 10, "label": "Goal", "placeholder": "What should change?", "guidance": "Name the affected feature." } }
  ]
}
```

`navigation.groups` and `lots.actions` override individual properties by kind,
once per kind per extension. Later extensions win; disposal restores earlier
values. Lower `order` comes first, with ties in built-in order. Navigation
includes each building kind and `person`, omits empty groups and keeps the
town hall, agent and release headings dynamic unless overridden.
Set `row` to a plain-text template (up to 160 characters) for the buttons
in that group. Use only `inspectorField` names such as `{itemLabel}`,
`{itemRef}` and `{itemState}`. Missing facts render as `—`. The accessible
name keeps the original description after the custom text. Omit `row` to
show the original description alone.

With [NPC editing](playbooks.md#lock-npc-behavior) enabled in a local town,
`playbook` includes individual books (`enabled` or `disabled`) and the
new-design table (`empty`). These are viewer items, not GitHub objects or
issue targets. Navigation contributions cannot unlock editing.

Lot kinds are `issue`, `agent`, `run` and `task`. `run` (a new Actions
workflow) appears only in a live town in write mode. Supply `label`, `icon`
(Octicon or `copilot`), `hint`, `liveHint` (live town in write mode),
`aboutLabel` (issue with a selection) or `cloudHint` (cloud task). The host
selects eligible actions and runs them.

The first matching `issue.templates` entry wins, newest extension first,
then manifest order. Match a building kind and optional `state`, a pull's
`healthBelow` (exclusive), or `person`. Use `{label}` for literal item text
in `title`, `body` or `aboutLabel`. The optional plain-text `body` defaults
to empty and is limited to 4000 characters, as is the result after replacement.
In live towns the existing related-item reference is retained and counts
toward that limit. Suggest up to eight `labels` and an `assignee`
(`mona`, `ducky`, `waypoint`, `pip`, `patch`, `beacon`, `howl`, `copilot`,
`avatar` for a person or `engine` for an agent).
The permit filters unavailable repository choices. Only opening a new draft
applies a template; reloads never rewrite drafts or existing issues. The player
can edit or discard the draft; the template never submits it.

## Arrange the issue dialog

Move assignment and labels ahead of the timeline without redefining other
controls. RepoTown keeps the controls, shortcuts, validation and permissions.

```json
{
  "version": 1, "id": "team.issues",
  "contributes": [
    { "id": "owner", "point": "dialog.users", "dialog": { "target": "issue", "control": "assignee", "order": 21 } },
    { "id": "tags", "point": "dialog.labels", "dialog": { "target": "issue", "control": "labels", "order": 22 } }
  ]
}
```

| Point | Control and default order |
| --- | --- |
| `dialog.fields` | `title` 10, `description` 20, `comment` 40 |
| `dialog.timeline` | `timeline` 30 |
| `dialog.labels` | `labels` 50 |
| `dialog.users` | `assignee` 60 |
| `dialog.actions` | `github` 10, `cancel` 20, `state` 30, `submit` 40 |

Body and footer sort separately, lowest first, with ties in built-in order.
Issue `dialog.fields` may also set a plain-text `label`, `placeholder` and
`guidance` linked to the input as its accessible description.
One extension per target and control may override the default. Removing it
restores that control without closing the dialog or clearing drafts.
`issue` targets the issue permit and editor, not the [playbook crafting table](playbooks.md#choose-what-to-edit)
that shares their controls.

## Arrange a pull request review

In a local simulation, **Review changes** opens the same form from **Simulator**,
**Files** or **Details**. **Comment** is selected by default and leaves the
current verdict unchanged. **Comment** and **Request changes** require text;
**Approve** can stand alone. Only **Submit review** posts to the simulated
timeline. **Cancel** or Escape keeps the unsent review while the player
checks another tab of the same PR. Closing the inspector or switching PRs
clears it. Draft PRs allow only comments; merged and closed PRs show history
without the form. The widget never writes to GitHub.

| Point | Control and default order |
| --- | --- |
| `dialog.timeline` | `timeline` 10 (expand the latest activity to read the history) |
| `dialog.fields` | `review` 20 (opens the review form and supplies the comment field copy) |
| `dialog.actions` | `comment` 10, `approve` 20, `requestChanges` 30 |

The shared footer and the radio choices sort independently. For example,
put **Request changes** first and tell the reviewer what to check:

```json
{
  "version": 1, "id": "team.reviews",
  "contributes": [
    { "id": "feedback", "point": "dialog.fields", "dialog": {
      "target": "pull", "control": "review", "order": 20,
      "label": "Paddle feedback", "placeholder": "What happened at the edge?",
      "guidance": "Try both edges before approving."
    } },
    { "id": "changes", "point": "dialog.actions", "dialog": {
      "target": "pull", "control": "requestChanges", "order": 5
    } }
  ]
}
```

The `label` is the textarea's accessible name; `guidance` is visible and
linked as its description. Reordering choices never selects one. Extensions
cannot supply a verdict, draft text or submission command. Use `dialog.views`
for additional read-only rows in **Details**.

## Item clicks

The bundled HUD contributes these defaults for all item kinds:

```json
{
  "version": 1, "id": "team.navigation",
  "contributes": [
    { "id": "clicks", "point": "interactions",
      "interaction": { "itemClick": "centerThenOpen", "ctrlClick": "openLink" } }
  ]
}
```

`centerThenOpen` opens an item's editor or details when the camera already
centres on it. With `npcEditor` enabled, local playbook tiles and eligible
residents open their crafting tables on the first click. Use `centerOnly` for navigation without opening.
`openLink` uses the item's existing link in a new tab (Ctrl-click or ⌘-click);
`inspect` shows details instead. Alt-click always inspects. Each gesture can
appear once per extension. The last installed contribution for that gesture
wins; removing it restores the previous behavior. No URLs or commands are accepted.

## Design a human-directed agent handoff

If you are an agent authoring a contribution, start with the human's goal,
target items, limits and definition of done. Turn those into a **choice**,
not an automatic task. State what the player should verify, not that a check
has passed. Use one stable action ID across surfaces. Only add placements
where the player can tell which item they are acting on.

For example, a maintainer wants to investigate failed PR checks **before**
deciding whether to change code. The bundled HUD already offers this in
Clover. Here is a narrower variant for the inspector and result rows:

```json
{
  "version": 1, "id": "team.triage",
  "contributes": [
    { "id": "diagnose", "point": "actions", "action": {
      "title": "Diagnose without editing", "command": "session.create",
      "placements": ["picker", "inspector"],
      "when": { "field": "itemChecks", "equals": "failure" },
      "enablement": { "field": "itemState", "equals": "open" }
    } },
    { "id": "scope", "point": "session.context", "widget": {
      "type": "section", "forAction": "diagnose",
      "value": "Name the failing check. Ask for evidence and specify that no files should change."
    } },
    { "id": "evidence", "point": "session.review", "widget": {
      "type": "section", "forAction": "diagnose", "label": "Before requesting a fix",
      "value": { "template": "Compare the diagnosis with the check log on {itemRef}. Confirm no files changed." }
    } }
  ]
}
```

The title is a suggested goal, **not** an instruction or permission. The
player controls the editable message. The host opens a draft and never starts
work on selection. A separate `session.prompts` contribution may prefill it.
Review rows appear in the source session when ready, not in a new prompt.
For issues, `itemRelatedPRs` lists PR references that close the issue; it
does not imply the agent authored them.
Use `initialState` in a review row to retain the original criteria even
when `itemState` has changed since the player started the session.

For a `clover` placement, `action.aliases` adds up to eight distinct nonblank
search terms (64 characters each) without changing the button or message.
In **Actions and saved searches**, `debug` finds **Investigate failing checks**
on a failing PR. Visible button text still matches by substring.

To test locally, open `?demo&cityTime&diagnose`, choose **Extension preview**,
paste the manifest and **Install preview**. Use synthetic PRs with failing,
passing and draft states. Verify the action is enabled, absent and disabled
respectively. Open a draft, inspect the goal and unchanged message, then
cancel. Use only a simulated session to check the completed review. Change
selection before opening the lab; the review must still refer to its source.
Report the extension/action IDs, what was observed and what needs a human
decision. Never send a cloud task or make a GitHub change to test a manifest.

For navigation, reuse `inspect.blockingPR`, `inspect.feature` or
`inspect.closes` instead of inventing URLs. For example, use
`"when":{"field":"itemBlockingPR"}` to offer **Show blocking PR** only
where there is a prerequisite. See the [action contract](city.md#contextual-actions).

## Suggest an initial session message

Use `session.prompts` to offer editable text when a player opens a new
session from an item, in live or simulated towns:

```json
{
  "version": 1, "id": "team.session-drafts",
  "contributes": [{
    "id": "open-issue", "point": "session.prompts",
    "view": { "kind": "issue", "state": "open", "forAction": "plan",
      "template": "Investigate {label} in {repo} (#{number}, {state}). Propose a plan before changing files." }
  }, {
    "id": "plan", "point": "actions",
    "action": { "title": "Plan a fix", "command": "session.create", "placements": ["inspector"] }
  }]
}
```

`kind` is any town building kind or `person`. An optional `state` must be
valid for that building; people have no state filter. Optional `view.forAction`
names the contribution ID of a `session.create` action in the same manifest,
even if declared later. Each combination of kind, state and action (including
omitted filters) must be unique within the manifest.

Matching rules for the chosen extension and action ID take priority over
all matching rules without `forAction`. Ordinary item drafts use only those
unscoped rules. Within each group the first match wins: newest installed
extension first, then manifest order. Put a state-specific entry before a
general one to prefer it. If nothing matches, the built-in prompt is unchanged.

The nonblank plain-text template is limited to 512 characters and supports
only `{label}`, `{repo}`, `{number}` and `{state}`. Missing values become
empty text; each substituted value is limited to 512 characters, and the
result to 4000 characters. No other item facts, bindings, commands or
automatic submission are available. Blank sessions and follow-ups are
unaffected. Reloading or removing a contribution affects future drafts
only; it never replaces text already in the editor. The player reviews,
edits and explicitly starts the session.

## Share one search across Clover, the HUD and Map

Put this manifest in the top-level `extensions` array of a scenario or the
options for `RepoTown.view` or `RepoTown.mount`, not inside `game`. See the
[playable scenario](design.md#design-a-hud-extension) for the outer JSON and
how to load it with `?config=`.

```json
{
  "version": 1,
  "id": "lesson.checks",
  "contributes": [
    {
      "id": "lesson-passing", "point": "picker.views",
      "view": {
        "heading": "Open PRs with passing checks",
        "filter": { "kind": "pull", "state": "open", "checks": "success" }
      }
    },
    {
      "id": "passing-count", "point": "hud.widgets",
      "widget": { "type": "counter", "label": "Passing PRs", "picker": "lesson-passing" }
    },
    {
      "id": "passing-map", "point": "minimap.layers",
      "layer": { "name": "Passing", "picker": "lesson-passing", "empty": "No passing PRs" }
    }
  ]
}
```

Try two open pull requests in synthetic `data.pulls`, one with `checks` set
to `success` and one to `failure`. Click **Passing PRs**: expect a count of
one and only the passing PR in the list. The **Passing** layer highlights
that PR. Check **Apply layer to town** to see it against a grey town; optionally
set [`layer.town`](city.md#minimap-layers) to adjust tint, dimming and
strength by status. Choose **View list** on the map to open the same search. Clover
suggests the heading even without a counter. Change both to `failure`: expect
zero, a noninteractive counter, an empty layer with **View list** disabled
and no suggestion. Check `viewer.ui.searches` for nonempty searches by ID.

## Choose how to use the matches

- **Narrow the list:** `"state":["open","draft"]` matches either state.
  Use `"checks":["pending","running"]` for PRs with checks in progress
  (or reuse `checksRunning` for open and draft PRs). On dependencies, use
  `"severity":"high"` or `"severity":["high","critical"]`; security advisories
  (`advisory`) filter the same way. Allowed severities
  are `low`, `moderate`, `high` and `critical`. Code scanning alerts (`scan`)
  allow `note`, `warning`, `error`, `low`, `medium`, `high` and `critical`. Each array must be nonempty
  and contain distinct values. Different fields must all match.
  Combine it with `"conflict":true` to find PRs waiting on earlier floors.
  `ready: true` requires an open, approved PR without a conflict and with
  passing or missing checks. `blocked: true` requires an open PR with a
  conflict or without approval. Drafts can have conflicts but are never
  blocked or ready. At least one listed state must allow all the other
  terms, even if no current PR matches. Beside `filter`,
  set `secondary` to `checks` or `review` for PRs, or `severity` for dependencies and code scanning alerts.
  The built-in **Blocked pull requests** and **Dependabot alerts** searches
  show review and severity respectively. A stack prerequisite takes precedence
  over review in **Blocked pull requests** (for example, **Blocked by #12**).
  Missing preset values fall back to state. For any kind, use
  `"secondary": { "template": "Owner: {itemAssignee} · {itemState}" }`
  to display searchable plain text beside each result. Like Buildings rows,
  templates accept up to 160 characters and only `inspectorField` names.
  Missing facts render as `—`. Omit `secondary` for the usual state, queue
  waiting count or no extra text for people.
- **Open the list:** on a HUD counter, use `picker` and `label` instead of
  `value` and `command`. On an alert badge or legend item, keep the message
  in `value` and add `picker`. The alert's **View** button or clickable legend
  row stays disabled while there are no matches.
- **Make the search findable:** put `"aliases":["inbox","needs review"]`
  alongside `heading`. Use **Clover → Browse** to find an installed search
  even when it has zero matches. Aliases help Browse and `/clover` autocomplete;
  they do not create slash commands.
- **Find town residents:** reuse `people` for selectable people or `agents`
  for running agents first. The latter reads **Agentic workflows** until
  the town has a lab, then **Agents**. Both work with counters and map layers.
- **List map query results:** add `"list":true` beside `query` on a
  [SQL minimap layer](city.md#minimap-layers) to open matching buildings
  and people with **View list**. A `picker` layer already has this button.
  Keep the original `id`: URL matches can highlight a building but cannot
  put it in the list. **No matching IDs** means rows exist but none resolve
  by ID; **No matches** means there are no rows.
- **Read the count:** use `{"pickerCount":"lesson-passing"}` as a value or
  `{"pickerCount":"lesson-passing","above":0}` as a visibility condition.
  Like a picker layer, this uses the full result set, not text typed into
  the list. For a different metric, bind the appropriate field: `waiting`
  counts queued jobs, while `pickerCount` for `queues` counts queues.
- **Count without a list:** `{"aggregate":"count","filter":{"state":"open"}}`
  counts open issues and open PRs. For `count` or `sum`, omit `filter` to
  include all buildings, or specify a single `kind`, a single `state`, or
  both. Use the same building kinds and states as saved searches. Empty
  strings, unknown names and impossible pairs (like `issue` with `merged`)
  reject the manifest; a valid filter with no matches returns zero.
- **Explain one item:** in `inspector.sections`, set `visible` to
  `{"itemInPicker":"lesson-passing"}` to show a hint only on matching PRs.
  For linked issues, prefer the built-in **Closes** row and **Back to PR**.
  A custom `field` with `"relation":"closes"` must bind `value` directly
  to `{"field":"itemCloses"}`. Likewise, pair `feature` with `itemFeature`
  and `blockingPR` with `itemBlockingPR` for a stack prerequisite.
- **Browse the default branch:** `repotown.source` contributes
  `{"id":"branch.files","point":"inspector.sections","widget":{"type":"sourceBrowser","visible":{"field":"itemKind","equals":"hall"}}}`.
  This top-level widget is already installed. Only `visible` is configurable.
  The host owns navigation and read-only previews; manifests cannot choose
  a repository, path or URL, or bind file contents to other widgets.
- **Explain a new session:** `session.context` uses only source item facts
  captured when the dialog opens, not live selection, world or picker bindings.
  Rows are read-only, never part of the editable prompt, and absent from
  blank sessions and follow-ups.

## Keep IDs and references consistent

- Give the extension a stable ID unique to the viewer. Within it, use distinct
  contribution IDs even across different points. Picker, layer and brand IDs
  must also be unique across the viewer within their respective registries.
- Start with a lowercase letter. Use lowercase letters, digits, dots and
  hyphens, up to 64 characters total. Picker IDs also allow uppercase letters
  after the first. Layer IDs allow no dots and at most 24 characters.
- Reuse a built-in picker or declare one in the same manifest, in either
  order. Use its exact ID, not `pick.<id>`, in `picker`, `pickerCount` and
  `itemInPicker`. Likewise, keep a custom `brand` and its
  `icon` references together. Don't rely on another extension's load order.

## Check support and diagnose failures

On a page with `?diagnose`, **Extension preview** edits one temporary
manifest in this viewer. **Reload preview** retains the last working version
on rejection. **Refresh** shows current custom contributions and recent
diagnostics; **Remove preview** leaves other extensions alone. For actions,
the read-only UI query exposes the host command, placements and whether any
displayed instance is enabled, without the goal, item content or messages.

Select an item in town, then open **Extension preview → Session prompts**.
Choose **Generic (no action)** or an available `session.create` action to
see the winning rule and overridden matches in priority order, by extension
and contribution ID. If none match, the built-in prompt applies. This check
doesn't show prompt text, open a draft or change the town selection.

Agents can check the same rules without opening preview. Call
`repotown_city_query` with `{"what":"ui","ref":"#4"}`, then pass an
`action` ID from `resolution.actions.items`. Inspect `resolution.winner`,
`overridden` and `tooltipFields` in the [UI diagnostics](city.md#webmcp-and-agent-access).

After `await viewer.ui.ready`, discover your additions without knowing their
IDs with `RepoTown.query("town", { what: "ui", customOnly: true })` or WebMCP
`repotown_city_query` with `{"city":"town","what":"ui","customOnly":true}`.
If a list has `more`, repeat with `offset: 50`, then `100`, and so on
(or advance by your chosen `limit`). To look up a known ID, run
`RepoTown.query("town", { what: "ui", match: "lesson-passing" })` or call
WebMCP `repotown_city_query` with `{"city":"town","what":"ui","match":"lesson-passing"}`.
Substitute your viewer and picker or extension ID. Check `contributions.items`
for an installed but hidden widget (`visible: false`), `pickers.items` for an
empty search (`count: 0`), and `diagnostics.items` for rejections. Check
`more` before concluding an ID is missing. The [query](city.md#debugging)
doesn't open the picker or switch the map. `minimap.listCount` gives the
active layer's list size (null without a list or cached result). Duplicate
picker diagnostics identify the attempted contribution and its `.id` path.
If `mounted` is true but `visible`
is false, check `open` for a collapsed Legend or closed inspector. Check
`enabled` separately for a disabled action. These flags are null where
they don't apply.

1. **Before authoring**, check `viewer.ui.points` and the target game's
   `engine/modules/ui/extension.schema.json` for payloads, fields and commands.
   Inspect `hud.json`, `source.json`, `code-scanning.json`, `advisories.json` and `brands.json` in the same directory
   for built-ins that consume shared limits or reserve IDs. The bundled HUD, code scanning and security advisory
   packs use 29 of 45 picker slots per viewer, leaving 16 for extensions. In source, use `src/engine/ui/`.
   Prefer the target version's [v1 manual](city.md#ui-extensions); a point
   name alone doesn't prove an older build implements it.
2. **If rejected**, check the startup console or `viewer.ui.diagnostics`
   for the extension ID and message. For a variant error, match the point
   to its payload and remove conflicting properties. For unknown references,
   check spelling, scope and the schema's allowed names. For a rejected
   `view.filter`, use a valid `state` for its `kind`. Only `pull` supports
   `checks` and `review`; omit either to match any value or use `""` to
   match a missing value. A valid search can still be empty. In an embed,
   `viewer.ui.install(manifest)` throws on rejection; use the returned
   handle's `reload(editedManifest)` with the same ID after a successful
   install. A rejected reload leaves the previous UI in place.
3. **If accepted but missing or wrong**, await `viewer.ui.ready`. Check world
   fields in `viewer.ui.state`, picker matches with `viewer.pickVital("lesson-passing")`
   (substitute your ID), and item facts in the relevant dialog. Check `visible`
   conditions and the level's enabled features,
   and try both matching and empty data. Verify the player action, not just
   the displayed label.

If the required fact or action isn't supported, report the gap rather than
inventing a field, injecting script or bypassing host confirmations.
