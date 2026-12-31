# Design and modify RepoTown

RepoTown should feel like the GitHub Copilot app as a game. Use familiar
GitHub and Copilot terms and let players assign work, follow progress, and
review results by interacting with the town. Design with
[GitHub branding](branding.md), including dark and light themes.

## Design for mastery

Yesterday's gameplay becomes tomorrow's automation. For every new mechanic,
scenario, card, campaign, NPC rule or workflow, answer:

1. Which engineering responsibility does the player own? What does doing it
   by hand teach? Which observable consequence demonstrates mastery?
2. Who can take it over, through which playbook? Which repeated decision can
   a player automate? Keep the manual route and let the player opt in.
3. What does the player now supervise? What costs, exceptions and competing
   choices remain? How can the player diagnose a failure and verify a repair?
4. How does this enable a larger town or a new responsibility? How will you
   compare it with manual work on identical seeds, including unfinished work?

In **From Contributor to Orchestrator** (`?level=orchestrator`), label the
guide issue **documentation**, approve and merge its linked PR, then assign
**Review open PRs** and **Repair findings** in the residents' playbook editor.
On empty lots build an Actions workflow with a PR test and an Issues-triggered
agentic workflow with **Add labels**. On day 6 check whether replies are being
delivered; add **Add comment** if needed. Preventing this gap up front also
works. Watch two tested team contributions land with both outputs in a
two-day stretch without repository or policy edits. A win unlocks an optional
paid recipe on replay. Reading Clover or inspecting the town is free.

To author a variant, copy the `orchestrator` contribution and use the
[challenge validator](#author-a-declarative-challenge). Version 1 uses one
`arrivals` count per day (0–3, none on day one), `replyDay` and six ordered
`responsibilities`. Each `id` names an evidence rule; `requires` can only
refer to earlier IDs. Give each a `role`, `skill`, observable `objective`
and concrete `handoff`. Keep the opening pair and named residents for this
scenario. A new kind of proof needs an event observer and tests, not a new
engine or a simulated success. Compare `/studies run gameplay-balance` with
the study design and findings in `spec/empirical/gameplay-balance.md` in
a source checkout.

In **The Automation Dividend** (`?level=automation-dividend`), start with
an assigned reviewer and an Issues workflow. Add tests and repair capacity,
then compare hiring, changing playbook assignments and expanding the runner
pool. Inspect `/mastery organization` before spending an operation on
`/mastery runner` or `/mastery audit`. An installed policy is not a delivery:
check that labels and replies actually arrived and that the merged revision
passed tests. A missed request may still need a manual correction. Compare
days with `/mastery dashboard`; `/mastery shadow` only logs suggestions.

Both challenges use the same measurement ledger. A manual dispatch costs
one delegation and its delivered outputs can complete intake, but cannot
prove hands-off delivery. Check the team review, tested head and automatic
outputs together. Removing a required label reopens the obligation without
revoking prior mastery. Count each player command once, including repairs,
policy changes and explicit supervision, not the downstream events.
Dividend awards three points per qualified pair, minus one per operation
and one per failed PR still awaiting a passing test, floored at zero.
A verified fix missing a reply earns no delivery points but no longer
incurs a technical penalty. Compare only studies with the same
`measurementVersion` (currently 2 for these campaign studies).

For a variant, keep `dividend`'s named `reviewer`, inherited labeling
workflow and runner pool. Use 4–30 days with 0–4 arrivals per day, none on
day one and some from `replyDay` onward. Keep minimum tested output and
reserve constraints separate from the score. For a from-scratch comparison
use `/studies run organizational-leverage` and the paired graders in
`spec/empirical/organizational-leverage.md`. Keep personal evidence separate
from system throughput; never use the workload tape to make player decisions.

### Author a director contract

In **The Growing Organization** (`?level=growing-organization`), start
with the guide fix, assign review and repair, set up PR tests and build an
Issues workflow. `/difficulty challenging ci-cd` favors verification;
try `delegation`, `automation` or `agent-governance` for other paths.
`/director explain` shows what is safe now. Inspect `/contracts` before
accepting: a new offer expires at day end. Delivery is rechecked tomorrow.
Use `/mastery organization` to find missed outputs and `/mastery audit`
after independent work. To play only the baseline choose `/director fixed`
before accepting. The same objectives can be met without a bonus.

In a source checkout:

1. In `src/engine/growing-organization.json`, extend named profiles in
   order. Override bands (0–3) explicitly. Supply a stable id, version,
   registered skill, mastery target (0–1), capabilities, observed service
   minima in `after`, objective, two viable solutions, risk, recovery,
   handoff, cooldown in days and valid `next` ids. Bump the version when
   the workload or evidence requirement changes.
2. Check the resolved vector against `spec/empirical/gameplay-director.md`.
   Explain the whole obligation in the objective, including test, review
   and supervision requirements. Use the observed result of the specific
   published batch, not total merges or installed policies. Never edit a
   check, actor, existing request, eligibility rule or simulation parameter.
3. Keep the fixed `arrivals` tape and `replyDay` in the `growing` level.
   Test opt-out parity, consent, pressure rechecks, missed deadlines and
   actual deliveries in `test/director.test.mjs`. Run `npm run build`,
   export with `/director export` and run
   `node scripts/adaptive-director.mjs repotown-director.json`. Replaying
   frozen inputs checks decisions, not what a different world would do.
   Use `spec/empirical/adaptive-director.md` for matched study comparisons.

### Author an enterprise game

Open `going-viral.html?seed=7` or **Automation control room → Automation Workshop**.
Week 2 includes two manual weeks. Under **Test product pull requests**,
advance to keep testing by hand, or propose **Automate product PR tests**.
Check **Operations** for the reviewed push and repair any workflow defects.
Open **Product pull requests and testing** to trace individual revisions,
including defects that escaped testing and review. Compare uptime over the
entire observation window with uptime since first deployment. Only working
features count toward velocity, not repairs or additional deployments.

Use `?seed=23&developers=4` to see a failed `main` check at week 4. Advance
without proposing a workflow. The whole team pauses product work, not the
running service. The author opens a repair PR. The first repair also fails;
the next passes in week 5. **Run to week 16** and **Run to week 52** keep
the same attempt and do not make decisions for you.

Workflow checks for recurring duties are separate from product testing.
Select **Prepare release notes** in the city
or the recurring work picker. Compare an issue trigger with manual dispatch
under **Test events and preview YAML**. Propose the change in shadow, advance
twice, and inspect the reviewed push, runner hours and zero automated deliveries.
Choose **Canary** or **Activate production** explicitly. Roll back to shadow,
disable, repair or retire when ownership costs outweigh accepted work.
Retiring a file leaves the duty in place. Leaving a duty alone costs no decision.

For a different experience, copy one entry from
`src/engine/gameplay.contributes.json`. Set a new `id` and increment `game.version`
for each incompatible revision. Keep `point: "campaign.games"` and the named
simulator. Use `defineGame` from `src/engine/gameplay-definition.js` for one
draft, `defineGames` for the whole catalog. No scripts, live repositories or
untrusted worker paths. This is separate from `campaign.levels`.

- `scenario` controls synthetic starting customers, weekly acquisition, runners,
  credits and validated Automation Tax inputs. `developers` selects a team of
  1, 2 (default) or 4. The solo developer buys independent review, not coding
  capacity. `features` sets weekly slots, arrival probability, growth per
  hundred customers and the range of author hours. `scenario.quality` sets
  defect, detection and outage probabilities, manual effort and repair policy.
  `mainDetection` applies only to defects missed by PR checks and review.
  Use `mainBlocked` or `mainBlockedHours` for a branch-health objective.
  `capabilities` attach recurring
  requests to observed pressure, not chapter number. Each has a target repo,
  threshold, weekly probability in percent and manual effort in hours.
- `scenario.market` sets `capital` (USD), `price` (USD/customer/week),
  `competition` (customers lost per elapsed week) and `demand`: `linear`
  (zero growth is stable), `viral` (`turn` is elapsed weeks before acquisition),
  `seasonal` (`turn` is the period), or `declining`. Competition is modeled
  market pressure, not network multiplayer. For solvency require
  `graders.financialSurvival: { "min": 1 }`; final profit alone misses earlier
  cash deficits.
- Use one or two `scenario.repositories`. `scenario.opening` maps base duty
  IDs to `assist`, `actions`, `shared` or `agentic`. Initial workflows go
  through paid review and deployment. Optional `scenario.technology` thresholds
  count shipped changes, not elapsed weeks. From Zero opens staffing and
  practices at one, PR test infrastructure at three, Actions at five and
  agentic options at ten. Protected review and deployment rules still apply.
- `actions` enables staffing, workflow templates and rollout modes. `pacing`
  sets the week horizon, playtime budget in minutes, decisions per turn and
  repetition threshold. Each duty can change once per turn. A **Central
  campaign** takes one decision but pays for every caller in both repositories.
- `chapters` are ordered inclusive cutoffs. Their targets are milestones, not
  resets. Only the final target, competing `objectives` and an unresolved
  `crisis` determine the win. `scoring` weights measured quantities separately.
  `ui.inspectors` selects views; omit `ui.mentor` to remove hints. `policies`
  lists eligible players. `graders` sets independent minimum or maximum checks.
  Use `crisis.pacing` of `predictable`, `stochastic` or `adaptive` for fixed,
  seeded or review-load-dependent crisis thresholds. For open exploration
  omit technology restrictions, allow all commands, and use reachable targets
  with a high crisis threshold. All attempts are bounded to 1–52 weeks.
- Use `./repotown studies workshop --json` or MCP `study_workshop` to inspect
  legal commands, grader definitions, scope and units. Both accept the same
  trace object (CLI: supply its file path). For example:

```json
{
  "policy": "llm", "gameVersion": 3, "seed": 7, "week": 4,
  "decisions": [
    { "week": 2, "task": "notes", "action": "actions",
      "draft": { "trigger": "issues", "jobs": ["test"], "rollout": "shadow" } }
  ],
  "preview": { "task": "links", "action": "agentic" }
}
```

Return the prior inputs plus the next decision and cutoff; this is stateless
replay, not a remote session. `definition` accepts a JSON-encoded contribution
in a trace or as a study arm parameter. `settings` in a trace accepts the
same `developers` (1, 2 or 4), `growth`, `decisions` and `repetition`
overrides as a study arm. If MCP marks a long replay `truncated`, repeat the
same input with `fields: ["rows"]` or `fields: ["assets"]` to retrieve
the omitted history. `fields` is an MCP option, not part of a saved trace.
**Advanced** edits the same bounded
workflow JSON as `draft`, not arbitrary runner code. Use **Export trace** for a
human attempt. See `spec/empirical/going-viral.md` in a checkout for private
cohort evidence and matched analysis. Try `./repotown studies optimize going-viral`
to search discovery and pacing; never install a proposal automatically.
See `spec/empirical/automation-gameplay.md` in a checkout for policy archetypes,
sensitivity analysis, disjoint confirmation panels and the human playtest protocol.

### Optimize gameplay policies

Choose **Studies → Optimize gameplay policies**, or open **Optimization
dashboard** in the adaptive players Cracktro slide. Select **Adaptive
director** or **Progressive deployment**. Run, cancel or resume on the
same build. **Download proposal** preserves the actual observations.
Use **Search specification and local proposals** to reopen a CLI result.

```sh
./repotown studies optimize director --jobs 2 > director.json
./repotown studies optimize rollout --checkpoint run.json > rollout.json
# After interruption, use the same specification and checkpoint:
./repotown studies optimize rollout --checkpoint run.json --resume > resumed.json
./repotown studies optimize --replay director.json --jobs 1 > replay.json
```

Copy `public/cracktro/studies/optimize-director.json` or `optimize-rollout.json`
to a new file and pass its path instead of the benchmark name. Start with
the real defaults. Declare objectives, guardrails, budgets and disjoint
scenarios and populations before running. Keep measured inputs, player
traits, fault tickets and worker seeds out of the parameter space. Use a new
holdout after inspecting results. Report each objective, negative results,
uncertainty and failure seeds; simulated engagement is not human enjoyment.
The engine makes **no** change to your town or policy registry.

For **Robust · adaptive director** or **Robust · deployment and rollback**,
download the expanded specification or run `./repotown studies optimize
robust-rollout --jobs 2 > rollout.json` (also `robust-director`). In the
Cracktro demonstration, predict whether the gain will survive, compare
**Pilot** with **Held out**, then switch policies and inspect the cohort
heatmap. Expand a loss and replay both sides with `./repotown studies
optimize --replay rollout.json --case INDEX` using its zero-based trial index.

In a v1 specification add `robust` as in the downloaded examples. Use a
fixed grid (at most 16 challengers), a reference vector index, increasing
block `looks` ending at the development replication limit, and a first look
large enough for `folds`. Set `repeats`, `alpha`, clipping magnitude, lower
tail mass, unacceptable loss tolerance and risk weights before sampling.
Supply a positive `mass` per population × scenario in panel order and
alternative development `shifts`. Declare a `cohort` threshold and candidate
`rules` using only observable pre-trial `context` (mastery, capacity, workload,
pressure, evidence). Do not encode identity, privileged outcomes or future
events as ratings. Each rule must split development scenarios. Treat every
inspected confirmation panel as retired, including when a result disappoints.
See `spec/empirical/robust-optimization.md` for limits, formulas and the
versioned archive.

For **Online · adaptive director** and **Online · deployment and rollback**,
predict whether continuing to fit beats freezing. Open a loss in **Decision
timeline** and choose **Replay pair** to verify the entire trace and both
terminal grades. The adjacent town on the Cracktro slide is illustrative.

```sh
./repotown studies optimize online-director --jobs 2 > director.json
./repotown studies optimize online-rollout --checkpoint state.json > rollout.json
./repotown studies optimize --replay rollout.json --case 204
```

Copy the downloaded v1 specification. Keep the archived comparator grid
order (`learning.reference` and `global` are vector indices), choose
`algorithm` (`epsilon`, `ucb`, `thompson` or `linear`), feedback `window`,
per-trial exploration `budget` and first post-shift decision `shift`.
Change all stream roots for fresh evidence. Never select an algorithm on
inspected holdouts. See `spec/empirical/online-adaptation.md` for the ODD,
reward definitions and negative results.

In a new trusted adapter, instantiate `createPolicy` per worker trial.
Pass only bounded observable features, eligible action names and a legal
fallback to `decide(time, context, eligible, fallback)`. A singleton means
abstain. Apply the returned `action` through existing rules. Call
`feedback(id, laterTime, reward)` once on receipt, with a reward in [0,1];
leave censored outcomes pending. `save()` includes the window and pending
decisions; pass the JSON snapshot as the second argument to `createPolicy`
to continue that trial, or `reset()` to return to its starting prior.
Never copy a checkpoint into a different evaluation cell.

In a source checkout see `spec/empirical/optimization.md` for the ODD,
grader interface and stopping rules. Add domain logic to a trusted adapter
and reusable worker, not the optimizer. Check the same synthetic trial in
both hosts, including cancellation and job-count invariance.

### Author synthetic players

In a source checkout, read `spec/empirical/adaptive-players.md`. Add an
archetype in `public/cracktro/studies/player-profiles.json`. Set initial
skills and rates for all six modeled mastery IDs, attention in ticks
(1–600), and risk tolerance, trust, automation preference, exploration and
persistence in [0,1]. Use `population(seed)` from `population.js` with
CracktroSim loaded to draw one member per archetype. Keep player draws
independent of the environment, not indexed by town seed.

Add four named arms to `adaptive-players.json` with identical `profile`
and `playerSeed`, crossing `learning` false/true with `director` fixed/adaptive.
Retain the original static policies. Reuse real commands and the attempt's
evidence; never give a player the future demand tape or a director the
profile, private skill vector or grader. Teach only from a distinct personal
consequence or an explicit audit, not an installed workflow or team output.
Compare verified deliveries with unfinished work, credits and interventions.
Run `node --test test/adaptive-players.test.mjs` after building. Keep the
ODD, worker fields, registry metrics and replay slide aligned. Do not infer
enjoyment from synthetic persistence or use this panel to tune a policy.

### Author mastery evidence

Read `spec/empirical/player-mastery.md` and `src/engine/mastery.contributes.json`
in a source checkout. Keep the named responsibility's skill aligned with its
evidence rule. Add a `mastery.skills` contribution before referring to it;
use one of the six domains, earlier IDs in `requires`, and concrete
`objective`, `opportunity`, `positive`, `negative`, `difficulty`, `transfer`
and `automation` descriptions. Define each `mastery.evidence` rule with a
unique `id`, `skill`, `dimension`, `actor`, `source` and `quality`. For
example, a separate source-only registry can extend an existing skill:

```js
import { createMastery, masteryRegistry } from "./mastery.js";
const catalog = masteryRegistry({ version: 1, contributes: [{
  point: "mastery.evidence", id: "grade-spec", skill: "requirements",
  dimension: "knowledge", actor: "player", source: "rubric:graded", quality: "proxy",
}] });
const observer = createMastery({ catalog });
```

In a registered challenge use the injected `mastery` instead. A manifest
does **not** grade events on its own. In a trusted observer verify the
actor, target, head, explicit assistance and actual consequence before
calling `mastery.record({activity, target, domain, tick: world.frame,
attempt: 0, assistance, difficulty, success, consequence})`. Use stable
IDs, difficulty 1–3, and `null` for no assistance. Never send chat or issue
text. Stop observers when the round ends. Expose `mastery.snapshot()` in
the attempt; never include the persistent profile in a world or study.
Check wrong actor, duplicates, a correction, new-domain work, hints scoped
to one target, and absence of writes in a matched replay. Compare
`/studies run player-mastery` with `spec/empirical/player-mastery-study.md`.

## Design a scenario

Use the [engine manual](city.md) to author [repository data](city.md#data),
choose a [map](city.md#maps) and assign [a built-in game and NPC scripts](city.md#games-and-npc-scripts).
Try changes with a [standalone scenario](city.md#standalone-play).
For an embedded game, see [the loading API](city.md#loading) and
[theme tokens](city.md#theme). Use [rooms](room.md) for phone participants
or [shared multiplayer](city.md#shared-multiplayer) for desktop players.
For a hosted simulation behind GitHub App sign-in, read the
[setup guide](city.md#hosted-github-app-sign-in) and
[authentication specification](hosted-auth-spec.md).

To let players **play a PR**, supply a `main.tb` snapshot for each revision.
The [TownByte guide](townbyte-spec.md) includes two small games for the
worker-hosted Simulator, three-way source merges and deterministic NPC
edits that build a game across six pull requests.

Use the latest verified [runtime](runtime.md) for scenarios supported by
its existing options. Changing mechanics, adding a built-in game or NPC
script, or changing the renderer requires modifying the source.

### Design a campaign level

Start with one decision the player should learn to make. For example:
“Does the agent's change keep the paddle on screen?” Give the player a
specific action, an observable result and a reason to withhold approval.
Across lessons, demonstrate a skill, let the player try it, then ask them
to check it again while reviewing a different change. Only enable
[features](#level-features-and-town-hall) needed for that lesson.

For a [catalog lesson](city.md#levels), edit `src/engine/levels.contributes.json`,
not the JavaScript loader. Add a `campaign.levels` contribution with a
stable `id` and a `level` payload to `contributes`. The order determines
level numbers; `requires` can only name earlier entries. The catalog is
separate from HUD extensions and NPC playbooks.

For example, this entry reuses two existing game revisions. Insert it after
`agent-context` as an optional exercise, or require it from the next lesson
to make it part of the main progression.

```json
{
  "id": "paddle-boundaries",
  "point": "campaign.levels",
  "level": {
    "goal": "Check the paddle at both edges",
    "icon": "code",
    "requires": ["agent-context"],
    "features": ["task", "merge"],
    "events": ["tile", "task", "review"],
    "brief": "Move the paddle with Left and Right. Keep the whole paddle visible.",
    "changes": "The proposed change moves the paddle two pixels per frame and stops at each edge.",
    "reviewCriteria": [
      "Hold Right until the paddle stops. Is the entire paddle visible?",
      "Hold Left to reach the opposite edge. Can you move back toward the center?"
    ],
    "townbyte": { "base": "drop", "head": "movement" },
    "metric": { "name": "pullsMerged", "target": 1 },
    "config": {
      "data": { "name": "octo/three-in-a-row", "host": false },
      "game": { "seed": "paddle", "maxRepos": 1, "economy": false, "map": { "grid": "Hi", "ring": 0 } },
      "links": false,
      "islands": false
    }
  }
}
```

Store each runnable TownByte revision
once as a named array of lines in `sources` (end with `""` for a final newline).
Players can open the PR's **Simulator** before approving; Professor Tusk merges
the reviewed head to main. Use the same source on both sides when the lesson
changes a workflow rather than the game. Scenarios are independent, so seed
each lesson with its intended starting revision instead of assuming progress
persists. Set `inherits` to an earlier lesson ID to seed its installed Actions
and agent workflows; the new lesson's `townbyte.base` still selects its game.
Fixed snapshots and structural rules are authored examples, not
proof that Copilot interpreted a prompt or that a workflow ran.

For an automation lesson, put the proposed configuration in `level.adds.agents`
or `level.adds.runs`. Ask who starts the work, what it can read and what it
may change. Compare manual dispatch with a schedule. A merge installs the
configuration; it does not demonstrate that a run produced useful output.

**Playtest the lesson.** [Build and serve](#modify-the-engine) the checkout,
then open `?practice&level=paddle-boundaries` (substitute your ID). Inspect
Town Hall for the starting game. Assign the task, play the PR and try each
review criterion. Close the simulator without merging: main should still
have the starting game. Reopen the review, approve and check Town Hall
again after Professor Tusk merges. Verify prerequisites and saved progress separately outside practice
mode. Update campaign expectations in `test/levels.test.mjs` and
`test/play.browser.test.mjs` when changing the sequence.

For an automated player pass over every guided tutorial, run
`npm run build && npm run playtest:tutorials`. The script uses isolated local
practice towns, drives accessible controls, and requires each visible
completion state. It emits one JSON result per tutorial and exits nonzero
on a failure. Pass tutorial IDs after `--` to run a subset. Timed challenges
are separate from guided tutorials and are not included.

**Hot reload an open tutorial.** In a source checkout, run
`node src/runtime/serve.mjs --city --port 4329` and open
`http://127.0.0.1:4329/#level=poem-generator&theme=night`. After changing
`goal`, `brief`, `changes` or `reviewCriteria` in the catalog, you or a
coding agent can run this from the same checkout (substitute the preview port):

```sh
npm run build && curl -fsS -X POST -H 'X-RepoTown-Reload: copy' http://127.0.0.1:4329/.repotown/tutorial
```

This notifies all open, top-level lesson tabs on that local simulation
server. `{"notified":1}` means one tab was notified, not that the edit
was valid. HTTP 409 means no lesson is connected. Check the visible text
or query `level` in that tab. Invalid text or structural changes leave the
last good copy in place and report an error in the browser console.
`copy` keeps the attempt and does not rewrite issues or pull requests.
For code, markup, TownByte or structural changes, use `X-RepoTown-Reload: page`
instead. This reloads the same URL, **restarting the attempt and discarding
unsaved edits**. Neither trigger is available on hosted, shared, live or
packaged previews.

**Inspect without changing the attempt.** In [Clover](city.md#clover-console),
use `/levels paddle` and `/level paddle-boundaries`. With the SDK skill
available, try `/level-design Review paddle-boundaries for regressions`.
For automation, query `repotown_city_query` with `{"what":"levels"}` then
`{"what":"level","ref":"paddle-boundaries"}`. Compare the authored sources
with the intended behavior and watch `attempt.step` separately from saved
progress. These reads neither play the PR nor prove the criteria passed.

### Design NPC behavior

For a local synthetic town, start with a [playbook](playbooks.md) rather
than a new script. Create one from scratch or a template at the **+**
crafting table. Select its tile to edit shared rules or select a resident
to assign competing playbooks and personal priorities. Put conditions and
base priorities in the declaration,
skills and incentives in `game.simulation`, and the scope of work on each
issue or PR. Inspect a losing offer as well as the one that won.

Before changing the engine, [formalize the state transitions](playbooks.md#formalize-a-change)
and [validate a counterexample](playbooks.md#validate-in-layers). For a single
task, [check a small JSON state machine](statebyte.md) alongside the prose. A shortage,
an idle specialist or a queue of unreviewed agent PRs can be the intended
result of the scenario.

### Design a HUD extension

Start with what a player needs to do. Use `hud.widgets` for a count, trend,
instruction or toolbar command, `alerts` for an actionable warning badge,
and `minimap.layers` to show **where** work is. Add a layer to the existing
Map, not a second map. None of these needs an engine edit.

For example, teach players to find open issue plots. URL-encode this whole
scenario as the value of [`?config=`](city.md#standalone-play). For an embed,
pass just its `extensions` array in the options to `RepoTown.view` or
`RepoTown.mount`. Keep it beside `game`, not inside it.

```json
{
  "data": { "name": "sample/clock", "issues": [{ "id": "clock", "title": "Repair the clock" }] },
  "extensions": [{
    "version": 1,
    "id": "lesson.triage",
    "contributes": [
      {
        "id": "plots", "point": "minimap.layers",
        "layer": {
          "name": "Plots", "hint": "Open issue plots",
          "picker": "issues",
          "tones": { "open": "info" }, "empty": "No open issues"
        }
      },
      {
        "id": "guide", "point": "hud.widgets",
        "widget": {
          "type": "text", "visible": { "field": "minimapOpen" },
          "value": { "when": { "field": "minimapLayer", "equals": "plots" },
                     "then": "Open issues: {openIssues}", "else": "Select Plots on the map" }
        }
      }
    ]
  }]
}
```

Press **N**, choose **Plots**, then click the highlighted plot. Expect
**Open issues: 1** and the camera to centre on **Repair the clock**.
Try an empty `issues` array too: the caption should say **No open issues**.
Use a viewer at least 560 × 420 px with the `minimap` feature enabled.

- Use [bindings and commands](city.md#ui-extensions), not JavaScript. Bind
  counts to facts or filtered aggregates; use `pick.issues` on a counter to
  open the issue picker, or `minimap.toggle` on a button to show or hide Map.
  Counter tooltips show the current value and label on hover or focus. Use
  `title` for a short explanation of what the counter measures; counters
  that open a picker also show a navigation hint.
- Use `picker` to highlight the same results as a counter. For richer
  layers, select `status` in every branch of a
  [layer query](city.md#minimap-layers); `id` is automatic. Use semantic
  tones and pair colour with a clear name, hint and empty state.
- Check the target runtime's `engine/modules/ui/extension.schema.json` and
  `hud.json` in that directory. Older versions may list a point without
  implementing it. In an embed, await `viewer.ui.ready`, inspect
  `viewer.ui.diagnostics` for rejected manifests and `viewer.minimapLayers()`
  for installed ids. [Reload the extension](city.md#ui-extensions) to try
  edits without restarting the town.

### Level features and town hall

To explain a scenario-specific symbol, add a
[`legend.items` contribution](city.md#ui-extensions) to a scenario's
`extensions` array. Pair each icon or swatch with plain language. Gate the
row on the corresponding feature, not a count, so players can learn the
symbol before the first building appears.

For a [catalog lesson](city.md#levels), `features` is an allowlist.
Start with `["task", "merge"]` for a first pull request. Add tools only
as you teach them. Clover is available without an allowlist entry; set
`config.game.features.clover` to `false` to disable her.
Lessons [lock NPC behavior](playbooks.md#lock-npc-behavior) by default.
Add `npcEditor` and an eligible resident in `config.data.people` to let
players craft playbooks. `editor` controls workflows separately.

For a score challenge, use `kind: "challenge"`, a fixed `config.game.seed`
and a `metric` with a finite minimum `target`. Use `challenge.days` for a
time limit, or name a built-in `challenge.controller` that decides when to
finish. Optional `challenge.constraints` entries are additional `{name,
target, label?}` minimums checked at the end. A run can set a personal best
below the primary target, but only if it reaches every constraint. The
primary goal and all constraints must pass to clear the level.

Every challenge appears automatically under **Play games** on the standalone
landing page. Use `goal` for the game title, `brief` for a short pitch, and
`icon` for a built-in Octicon key. Omit `requires` for games players can start
immediately. Each card shows the saved best for that level ID and seed as
`Personal best · <metric.label or metric.name>: <value>`. Changing the seed starts a separate record.

### Author a declarative challenge

Ask Clover `/campaign-game Design a one-week issue intake challenge` for a
JSON draft, or copy the `factory-tycoon` contribution from the catalog.
Save one `campaign.levels` contribution object to a file, then validate it:

```sh
npm run build
node scripts/validate-challenge.mjs draft.json
```

The validator checks the draft in catalog order, replacing an existing
entry with the same ID for a revision, without changing the catalog or
launching a town. Errors identify the level and the invalid field. Once
reviewed, add or replace the entry in `src/engine/levels.contributes.json`,
build again and playtest it on loopback with `?level=<id>`. Set
`config.data.host` to `false` and use only synthetic setup. Give players
the features and a reproducible starting town needed to reach the goal.

`challenge.observations` maps local metric names to read-only observations.
Use `{ "event": "issue:filed", "where": { "by": "You" } }` to count human
filings. `where` compares literal event fields for exact equality; omit it
to count all matching events. Supported events and filter fields:

| Event | Filter fields | Numeric sum field |
| --- | --- | --- |
| `pull:merged` | `by` | — |
| `issue:filed` | `by`, `assignee` | — |
| `actions:completed` | `conclusion`, `failed` | — |
| `economy:value` | `adopted`, `output`, `outcome` | `value` |

Set `field` to the numeric field to sum instead of count. An economy
observation can also read `{ "economy": "spent" }`; supported ledger
fields are `spent`, `value`, `runs`, `failures`, `stalledDays` and
`exhaustedDay`. Set `config.game.features.economy: true` and leave the
economy on to use these measures. `stalledDays` and `exhaustedDay` refer to
the current budget month; `exhaustedDay` is zero until funds run out.

Combine metrics with `{ "weighted": { "issuesClosed": 20, "tilesUsed": -2 } }`.
Each term must name a registered metric or a non-weighted observation; positive
and negative weights reward and penalize measurable outcomes.

Use `challenge.results` to add rows such as
`{ "label": "Value per credit", "metric": "valueEarned", "per": "creditsSpent", "decimals": 2 }`.
`per` is an optional divisor metric, `decimals` formats with 0–6 digits,
`prefix` prepends text, and `zero` supplies alternate text for a zero
value or divisor (the default for a zero divisor is “Not applicable”).
All challenges share the same Victory/Defeat dialog. It shows the primary
metric, its target and the seed-specific personal best. **Scorecard** groups
`constraints` under Required goals and `challenge.results` under Statistics.
Report explanations appear in **Run notes**. These sections start collapsed
on victory and expanded on defeat. Use short, meaningful labels: the dialog
names missed constraints in text and needs no per-game styling or markup.
`challenge.action` sets `label` and optional `hint`; an optional
`when: {metric, atLeast, hint}` replaces the hint once a threshold is met.
`changes` supplies the directions.

Definitions never emit events or perform GitHub actions. For mechanics
that don't exist yet, keep reusable code in a built-in capability:
`registerMetric` supplies numeric readers, and `registerChallenge` supplies
attempt-specific behavior or rich reports. A controller's `action()` may
return `progress` to replace the live “metric: score” text, for example
when the score stays hidden until the round ends. Its optional `challenge.config`
holds controller-specific data, validated by the registered controller;
keep game-specific settings out of the level's top-level fields. Import the
trusted capability from `public/levels.js`; JSON may only select registered
names.

**Crew Chief** (`?level=crew-chief`) uses the `crew` controller. Its `arrivals`
array lists the number of seeded backlog issues entering on each day, starting
on day one. Use `config.game.playerActions: false` to lock the player's direct
repository and roster controls while leaving the NPC crafting grid available.
The real-time city clock pauses in the resident or playbook crafting table.
Residents use the ordinary work, check, review and merge rules. The score
counts closed backlog issues and green merges, and charges for red PRs left
open, distinct tiles enabled during the round, repeated completed actions on
the same work/head, and resident shifts without work while the backlog waits.
The chooser shows the browser's local personal best for this level and seed.

### Town Hall sizing

Omit the hall size to scale it with the number of distinct features:
up to 2 gives **Village Hall** (1×1 lot), 3–4 **City Hall** (2×1), and
5 or more **Capital** (2×2). To override, set `config.game.map.townHall` to `"city"`.

For a [standalone scenario](city.md#standalone-play), `game.features` is
instead a set of boolean switches. Omitted switches are **on**. Use
`game.map.townHall` to set the size explicitly, especially when creating a
small tutorial without changing all the switches:

```json
{
  "data": { "name": "octo/poem-generator", "host": false },
  "game": {
    "features": { "dependencies": false, "releases": false, "minimap": false, "npcEditor": false },
    "map": { "grid": "Hi", "ring": 0, "townHall": "village" }
  }
}
```

Use `"village"`, `"city"` or `"capital"`, or omit `townHall` for
[automatic sizing](city.md#maps). In Creative, try the same choices in
**Settings > Town > Town hall size**, then **Apply features**.
Check that the lesson's first action is available and the hall's CI icon
opens repository details.

### Extend item details

Use [`inspector.sections`](city.md#ui-extensions) in a scenario's `extensions`
array to add a labeled field or a short explanation to an item's dialog.
Filter by `itemKind` or `itemState`, not the map selection. Inspect both a
matching and a nonmatching item. For example, open a dependency with an
alert, then a healthy one. **Create agent session** already drafts the
appropriate task when available; don't duplicate the button or embed a
prompt. To show a read-only reminder alongside that draft, contribute a
`field` or `section` to [`session.context`](city.md#ui-extensions) using
the source item's facts. In playtests, review the draft in a simulation
and confirm the reminder stays outside the message.

## Modify the engine

For deterministic continuation, compose private domains in the host, not in
a viewer, game definition or Study. Use `world.checkpoint()` and
`createWorld(null, game, { checkpoint })` with matching host capabilities.
Keep locals that survive a yield in the script's serializable program object;
set its next phase **before** yielding. Retain the original draw addresses
and pending effects. Never replay an external write or charge to reconstruct
locals. Test a JSON cut during actual work against a continuous control, with
and without extra inspection. Run `./repotown studies run deterministic-continuation`
from a built checkout. The [cut matrix](https://github.com/githubnext/repotown/blob/main/spec/modeling-inventory.md#phase-2f-continuation-contract)
lists supported boundaries and clocks.

Use Node.js 26.15.1+. If you are not already in a RepoTown source checkout,
clone it into a separate directory; do not overlay the project that
installed the skill. To contribute without write access, use a
[fork](https://github.com/githubnext/repotown/fork) as your writable remote.

```sh
gh repo clone githubnext/repotown repotown
cd repotown
npm ci
npm run build
node src/runtime/serve.mjs --port 0
```

Use the [source layout](city.md#source-layout) to find the owning module:
`src/engine/games.js`, `scripts.js` and `world.js` own the built-in
games, NPC scripts and simulation loop. `src/engine/playbooks/` owns
declarative work selection and execution. Theme and rendering live in
`src/engine/render/`; the game page and controls also use `public/`.
Edit source, not the generated `public/engine/city.js` or
`public/engine/modules/`. Rebuild after engine changes; never commit
the generated output.

The build, `--check` and runtime packager validate each engine JSON module
against both the server source and the browser copy in the release file list.
They also [check the behavior](statebyte.md#playbook-machines) of `*.sb.json` files.
Keep new HUD manifests under `src/engine/` and rebuild after editing them.
When changing the public `contributes` contract, update the
[authoring guide](contributes.md) and verify its examples against the same revision.

- Keep zero runtime dependencies: use browser APIs and Node built-ins.
  Use native ES modules with relative `.js` imports. Keep game logic
  independent of the page and simulation steps deterministic.
- Keep fixed page structure in static HTML. Build dynamic HTML and SVG
  with DOM operations (`createElement`, `createElementNS`, `append`,
  `textContent`), not markup strings. Pass server settings as data.
- Treat repository data, history, URLs and room frames as untrusted data.
  Select built-in games and NPC scripts by id. Load fixture games only
  in tests (see `test/fixtures/game.js`). Do not evaluate code, use string
  timers or Blob scripts, or import code selected by user data.
- The room owner controls the connection. Borrow only the game channels;
  never close or replace the host connection. Keep anonymous participants
  distinct by room id. For wire changes, update `spec/city.proto`,
  `test/net.test.mjs` and the models under `spec/` together.
- For changes to RepoTown's own agentic workflows, edit
  `.github/workflows/*.md` and run `gh aw compile --no-check-update`.
  Never edit generated locks by hand.

## Playtest and contribute

1. Use synthetic fixtures, fake GitHub runners and loopback listeners.
   Never start live writes, cloud tasks, workflow runs or a release as part of
   a playtest. Never log tokens or share private server URLs.
2. Add focused regression coverage for the changed behavior. Run the
   affected `node --test` selection (for example, `node --test test/net.test.mjs`),
   plus `node scripts/build.mjs --check`, `npm run lint` and `npm run typecheck`.
3. For visible changes, use a WebGL browser and act as a player. Compare
   before and after on the same seeded scenario. The preview URL with
   `?config=%7B%7D` enables **Capture City trace**; see
   [Debugging](city.md#debugging) for diagnostics. Report skipped browser
   checks and keep screenshots or traces free of private data.
4. Update the relevant manual in this skill. Put breaking changes and
   migrations under Unreleased in the checkout's `release-notes.md`.

In `cityTest` browser tests, pass JavaScript functions to `evaluate`, never
script strings. The callback runs in Chrome with the current `window` as its
first argument. Pass JSON fixture values explicitly after the callback;
Node variables and imports are not captured. The initial demo waits for
Clover's startup promise, which includes its catalog and Planetarium restore,
before checking chat registration. For example:

```js
const label = await evaluate(async ({ town, frames2 }, id) => {
  await frames2();
  return town.viewer.model.byId.get(id)?.label;
}, issueId);
```

To share a patch, propose an upstream pull request from your branch or fork.
Include the player task, the behavior that changed, and the smallest way to
verify it. If you have feedback rather than a patch, use
[reflection](reflection.md) to prepare a GitHub issue instead.

### Evaluate TownSignal authoring

After `npm ci`, run `node scripts/eval-townsignal.mjs` with a Copilot-enabled
`COPILOT_GITHUB_TOKEN` or `GH_TOKEN`. This makes live Copilot model calls
using Clover and the extension skill, with synthetic town data and no GitHub
repository access. It checks live stat/table values, simulation-time history,
and editing a dashboard without changing unrelated contributions. Each case
must pass on one proposal attempt, with one or two UI reads and at most
four authoring tool calls.
The output reports tool calls, available authoring output tokens, and wall
time including the independent review.
