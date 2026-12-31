# Design NPC behavior with playbooks

For cross-repository work, [trace a package](ecosystem-map.md) in a
synthetic town with `game.simulation.ecosystem`. Dependency updates enter
the board as `release` pulls, with `security` or `maintenance` priority.
Assign a review playbook and a `pull_request` test workflow to use normal
review and runner scheduling. Policy switches do not assign a playbook.
Scripts can inspect `packageEvidence(name)` and use
`maintainPackage(action, name, detail)` on a participating island. Do not
pass a simulation save, future releases or unobserved failures to an actor.
For an embodied report instead of an automatic one, set `policy.report`
to `false` and assign `cast: { ducky: "dependencyMaintainer" }` on Ferry.
The resident walks to a failed PR and checks it again before sending word.

Start with a question a player can ask about a specific item: **Why is this
PR still waiting?** Write down a cause, what the player should be able to
observe, and a result that would contradict your explanation.

For example, a higher review reward might attract developers away from their
own issues but exhaust payroll earlier. Look for a change in the first
accepted job, coins reserved, and reviews still waiting on Friday. If nobody
is qualified to review the PR, changing pay alone must not unblock it.
Keep that shortage visible. Do not add a fallback worker to hit a merge target.

The loop is **observe the town, find eligible work, rank offers, reserve
resources, execute, observe again**. A playbook describes observations and
offers. The engine controls time, movement, money, randomness and mutations.
Residents persist between jobs. Each has a ranked to-do list derived from
one shared board, not a private copy of the backlog.

The simulation clock starts at Monday 00:00; a new town begins at 09:00.
Set `game.simulation.startSecond` to start at a different nonnegative number
of seconds on that timeline. For example, `403200` starts Friday at 16:00.
Alternatively set `game.simulation.startDate` to a UTC timestamp such as
`"2026-12-25T16:00:00Z"`; this uses Monday 1970-01-05 00:00 UTC as time
zero and exposes the current UTC timestamp in the playbook snapshot. Supply
only one of `startSecond` and `startDate`.
Residents normally work Monday-Friday 09:00-17:00. An individual profile
can override that schedule in `game.simulation.developers[id].calendar`:

```json
{
  "shifts": [
    { "day": 0, "start": 540, "end": 720 },
    { "day": 0, "start": 780, "end": 1020 }
  ],
  "absences": [{ "start": 36000, "end": 39600 }],
  "offsetMinutes": 0,
  "transitions": [{ "at": 604800, "offsetMinutes": 60 }]
}
```

Days run from Monday `0` to Sunday `6`; shift endpoints are minutes after
midnight. Absence endpoints are simulation seconds from Monday 00:00,
or UTC timestamps such as `"2026-12-25T00:00:00Z"`; they must be sorted
and non-overlapping. Intervals exclude their end. Omit `shifts` for
the default workweek, or use an empty array for no shifts. Unfinished work
stays assigned and resumes after the next shift; absence does not transfer it.
Set `game.simulation.calendar` for the organization and
`game.simulation.teamCalendars[team]` for a team. An individual calendar
replaces the team calendar; a team calendar replaces the organization
calendar. A replacement is a complete calendar, not a field-by-field merge.
Available-time totals subtract these absences; scheduled time does not.
`offsetMinutes` is the initial offset from the shared simulation timeline;
`transitions` lists subsequent offset changes in increasing simulation seconds
or UTC timestamps.
`holidays` lists local dates such as `["2026-12-25"]`. They close the
entire local day, even when it lasts 23 or 25 hours. `game.simulation.closures`
and top-level portfolio `closures` use the same UTC intervals as `absences`
and apply to all humans **after** calendar overrides. Overlapping holiday,
closure and absence time counts only once. These exclusions also block
emergency response; use shifts for routine days off with emergency coverage.

To generate a JSON calendar with seasonal offsets for a planning horizon:

```js
const calendar = RepoTown.regionalCalendar({
  timeZone: "America/New_York", fromYear: 2026, throughYear: 2028,
  holidays: ["2026-12-25", "2027-01-01"]
});
```

The helper expands modern US rules (`America/New_York`, `America/Chicago`,
`America/Denver`, `America/Los_Angeles`), European rules (`Europe/London`,
`Europe/Paris`, `Europe/Berlin`) or fixed offsets (`UTC`, `Asia/Kolkata`,
`Asia/Tokyo`, `Asia/Singapore`). Years are inclusive, 2007–2199;
`throughYear` defaults to `fromYear`. The standard offset applies outside
that horizon. These are frozen scenario assumptions, not historical tzdb
data or a forecast of legislation. Supply holiday dates explicitly and
use explicit offsets/transitions for other rules. Production staffing uses
the same individual profiles, sampled at its existing 15-minute cadence;
on-call intervention and automation can continue off shift. An explicit
absence also blocks that resident's emergency response and mitigation;
a page alone does not assign another engineer.
For configured calendars, event-driven NPC cognition can observe its own
local weekday, minute and next available interval. It does not receive other
residents' private calendars.
The `reviewWindow` focus condition uses the actor's local `reviewStart`
and `reviewMinutes`. Set `calendar.reviewWindows` to weekly intervals
in the same format as `shifts` to replace that preference, for example
`[{ "day": 4, "start": 900, "end": 960 }]` for Friday 15:00–16:00.
An empty list disables routine windows. This does not extend working hours
or force an approval; only policies that test the condition use it.
Reviewer flow details also report `meanReviewWorkingLatency` in seconds from
PR opening to completed review, measured on that reviewer's calendar and
excluding configured absences. `meanReviewLatency` remains elapsed seconds.
The working-time measure does not subtract meetings or other competing work.
With calendars enabled, `status(id).cognition.history` distinguishes a
notification's creation and immediate delivery (`created`, `delivered`),
the recipient's first scheduled availability (`firstAvailable`), first
evaluation (`observed`) and acceptance (`acknowledged`). Acceptance is
not a reply. Through acceptance, `calendarWait` counts off-calendar
seconds, `discovery` counts available seconds before observation (including
meeting delays), and `deferred` counts available seconds thereafter.
For board reviews, creation is PR opening, not a direct message. The
bounded deferred-offer queue retains observation while the offer remains
listed. Completed review trace rows carry `reviewTiming` with the verdict
time (`responded`); `reviewSeconds` measures service, not elapsed time
since acceptance. A verdict does not imply merge or issue resolution.
For reviewer accounting use `./repotown studies run cross-model-convergence`
and `./repotown studies results RUN_ID --fields convergence --json`.
`reviewerService.arms.D.fixed.time` separates scheduled and occupied person-hours
from preparation, travel and active inspection. Cognitive constraints overlap
preparation or recovery. `adoption` is a separate four-day observation.
Inspect trial `evidence` for the revision, reviewer, attempts and half-open
intervals. The opt-in treatments are for fresh synthetic Study worlds only;
do not use aggregate reviewer charges as evidence of human inspection.

For management or research, `world.playbooks.scheduleOverlap(ids, start, end)`
returns seconds when all distinct resident IDs are on their configured
calendars within the half-open simulation-second interval. It includes
configured absences and explicit offset transitions, but not meetings or
competing commitments. Each query is limited to 100 × 366 days. This
management query does not add other residents' private calendars to NPC
observations.

Start with the [crafting table](#try-two-developers-and-five-prs) or
[JSON contract](#author-a-portable-playbook). For a simulation study, see
[scenario settings](#build-the-surrounding-town), [revision quality](#follow-quality-through-a-revision),
[formalization](#formalize-a-change) and [validation](#validate-in-layers).
To compare rework policies, [schedule repairs and re-review](#schedule-repairs-and-re-review)
and [read the Repairs dashboard](contributes.md#inspect-simulated-pr-repairs).

Use a **local synthetic town**. No playbook starts a real agent, writes to
GitHub, runs JavaScript from a declaration, downloads a model or needs inference. Stories,
history playback, hosted, live and multiplayer games do not offer playbooks.
The workday demo and catalog lessons [lock editing](#lock-npc-behavior) by default.

## Try two developers and five PRs

Use the [Node example](#reproduce-the-decision-in-node) below to print a
scenario query. Append it to the [local preview URL](runtime.md#start-a-local-game).
It starts a paused town on Monday at 09:00. For ordinary play without a
manual clock, open **Creative** or a synthetic town in `?picker`.

1. Find the **Playbooks** district south of the plaza. Click the empty
   crafting table with the **+** sign, or activate **New playbook** in
   the keyboard-accessible Buildings list. Choose **Investigate failing PRs**
   and enter `team.triage` in the ID field above the tabs.
2. In **Rules**, change the percentage under the eye icon (**Above**) to `40`. Two of five
   open PRs fail. Exactly 40% is **not above** 40%. Lower it to `25` and
   choose **Create playbook**. The table closes and selects the new tile.
   The starter is unchanged and the **+** table is still empty. Nobody has a job.
3. Click **Ducky** in town or choose Ducky under **People**.
   Pick up `team.triage` in **Inventory** and click an empty grid slot.
   Under **Priorities**, enter `12`. The preview shows `investigate #1`.
   Choose **Apply changes**. In the paused example, run
   `RepoTown.advanceTime("town", { game: 0.1 })` in the browser console.
4. Close Ducky's table and select **Mona**. Shift-click `team.triage`
   and click the Mona result slot to apply. Advance again. Ducky keeps
   PR #1 and Mona takes PR #2, using the shared priority of `10`.
   Alt-click either resident (Alt+Enter in Buildings) for **Doing**, **To do**
   and **Last outcome**. Inspect a PR to see its owner or blocking reason.
5. Advance by `{ game: 140 }` (one simulated week). Expect two claims total,
   even though the checks are still red. Investigation reports an outcome;
   it does not fix CI. Only a confirmed recovery followed by another failure
   creates another alert on the same open PR. Test that transition below.

### Choose what to edit

**New behavior:** click **+** and choose **Start from scratch** or one of
the starters, including **Attend a meeting** and **Attend team standup**.
Expand **Tile catalog and examples** to browse the
vocabulary, starters and ten additional designs. **Use template** opens a
draft; it never schedules work. The blank design starts with open issues.
Hover over a crafting slot or focus it with **Tab** to see the Octicon's
name and what it does. References, values and units stay visible.
Choose the **+** slot beside a query to see only filters that fit that set.
To target failures instead,
choose **Pull request + offer review** as the source, add **Check status**
and select **failure**, then open **Rules** and switch the offer to **investigate**. **Templates**
returns to the choices without creating anything. **Create playbook** saves
an unassigned definition. A different ID on an existing tile also creates
an unassigned copy, never a rename or an overwrite of another tile.

**Shared behavior:** click a book to use the same crafting table as agentic workflows.
The heading shows the action, the copyable playbook ID and its current
state. **Queries**, **Metrics** and **Rules** share one draft. The preview
shows predicted choices, and the timeline shows recent activity. Invalid
edits cannot be saved. The table has no file import or export controls.
The timeline shows up to three recent events for this book from the board's
trace. **Preview** predicts choices, not past activity.

- **+ Query** starts from an entity or another query (`@name`). **+ Metric**
  starts a ratio; choose the numerator and denominator from the same kind.
  **+ Rule** adds an offer on a query. Each rule can test a different metric
  or reuse the same one at a different threshold. Set priority and cooldown
  on the rule. Only issue offers have an implementation strategy.
- Rename a contribution to update all its references. Use the arrows to
  reorder rows within a tab or filters within a query. Remove references before removing their source;
  one rule must remain. Changing a simple source across kinds also replaces
  its offer as labeled. Changing offers resets default timings; custom models
  keep their common distributions. Only investigations have outcomes.
- Expand **Statistical model** to edit values, units, weights and ticket order.
  Adding a choice splits the largest weight; removing one transfers its weight
  to the first remaining choice. To rebalance, edit both weights. Structural
  controls pause until the draft validates. Use **Undo** to return to the
  previous valid draft, or fix the highlighted value.
- Tab through the controls, use arrows on menus and tabs, and press Space
  on buttons and disclosures. Inspect a playbook with Alt+Enter in Buildings
  for the compact, read-only version. See the [grammar and translation
  rules](playbook-tiles.md) and [research bibliography](playbook-research.md).

The shared table edits rules, not assignments. A new playbook stays inactive
until a resident adds it in their personal grid. On an enabled book,
**Save playbook** updates the rules and preserves existing assignments
and personal priorities. The close button and Escape discard
edits. Enter in a single-line field can create or save, never assign work.

**One resident:** select the person, not a book. Add several blocks to
let rules compete. Drag between grid and inventory, or use Shift-click or
Shift+Enter to add or remove a block. Grid positions do not rank jobs.
Under **Priorities**, a value from -100 to 100 replaces the base priority
of every rule in that book for this person only. Leave it blank to inherit
each rule's priority. The result slot and **Apply changes** both commit
the whole grid. Escape puts back a held block, then closes without applying
unsaved changes. Skills, team and agent proficiency belong to the scenario.

Preview evaluates the draft with the other enabled playbooks. The town can
change while you edit; an offer is not a reservation. Save or close edits
before choosing **Disable playbook** to stop new claims for everyone on that book.
Removing the last resident through their personal grid also disables it,
but leaves the tile. Accepted jobs retain their terms unless invalidated.
Enrolled PRs still require valid reviews. If they stall, inspect the PR and
assign a suitable playbook rather than bypassing the requirement.

### Rehearse historical work

In [GitHub replay](city.md#replay-a-github-window), the server sends a
`replay:nudge` to the recorded actor **before** applying a log entry. The
replay-only NPC script evaluates playbook queries and metric thresholds
against the current town. For state changes the driver compares the current
row with the next recorded state. For example, an open issue going to
`closed` gives the recorded closer's `town.closeIssue` offer 20 extra priority
points. The nudge cannot make a closed issue eligible for `town.code`.

When the matching offer wins, the NPC performs a local operation: file or
assign an issue, delegate it, open a linked draft, review, repair or comment.
Replay uses `town.ready` when a draft becomes open. Only `town.closeIssue`,
`town.reopenIssue` and `town.merge` are replay-only transitions.
A close uses the recorded reason
when available; if GitHub doesn't identify the actor, only the log applies
the change. `replay:choice` reports the action and playbook
(`null` without a matching rule); `replay:attempt` reports whether it applied.
These attempts do not run unrelated jobs, dispatch Actions or write to GitHub.

The next `replay:activity` marks the recorded result. The server reconciles
all changed rows, even if the NPC couldn't act. For example, a failed check
can block the NPC's merge attempt, but the recorded merge still arrives
without manufacturing a successful check.

### Lock NPC behavior

Decide whether players should **change the rules** or **observe the results**.
The `npcEditor` feature controls the whole town, independently of the
workflow editor. It covers both personal grids and shared books, including
imports, templates and assignments.

- **Catalog lesson:** omit `npcEditor` from `features` to lock behavior.
  Use `features: ["task", "merge", "npcEditor"]` to teach crafting. Add a
  resident such as `{ id: "ducky", avatar: "ducky", script: "idle" }` to
  `config.data.people`. The lesson's Professor Tusk is a guide, not an editable worker.
- **Standalone scenario:** editing is on by default. Set
  `"game": { "features": { "npcEditor": false } }` to lock it. Leave
  `people` and `pulls` on so residents and their work remain in the world.
- **Creative:** toggle **Settings > Work > Edit NPC behavior**
  and choose **Apply features**. Applying restarts the scenario, not a
  saved game. Players in a catalog lesson cannot change its switches.

To start an embedded lesson with fixed assignments, prepare them in an
editable world with the same data and game options. Save the board before
the first step. For example, using `data`, `game` and `book` from the
[Node example](#reproduce-the-decision-in-node):

```js
const setup = RepoTown.createWorld(data, game);
setup.playbooks.enable(book, ["ducky"]);
const locked = RepoTown.createWorld(data, {
  ...game, features: { ...game.features, npcEditor: false }
}, { playbookState: setup.playbooks.save() });
locked.step();
assert.equal(locked.playbooks.status("ducky").doing.target, "p0");
```

For `RepoTown.mount`, pass `playbookState` alongside `data` and `game`.
In a locked world, existing assignments still generate claims and pay.
Inspect a resident or PR to follow progress. The tables are absent,
`viewer.editPlaybooks()` returns `false`, and `pin`, `enable`, `disable`
and `setAssignments` throw without changing the board. Do not use the
host option `playbooks: false` for a lock: it removes the simulation itself.

## Author a portable playbook

For a continuation fixture, enable the manifest once and save the **world**
between frames. The board owns claims, remaining labor, calendar fractions,
focus, review and testing receipts; the host owns the actor's actual walk,
wait and random cursor. Do not re-enable the manifest, allocate another
runner, or charge the same transaction after restoring. A bare
`playbookState` import is not a full city checkpoint.

With the local Copilot SDK and `/playbook` listed in Clover's `/skills`,
describe the behavior you want. For example:

> /playbook Review green open PRs of at most 80 lines. Give security work priority 20 and other reviews priority 5.

Clover drafts one complete JSON object in chat. PromptByte is the crafting
interface; per-candidate decisions use [TownByte triggers](#write-a-townbyte-trigger)
in `rule.townbyte`. This is not a Planetarium proposal. Review the draft,
save it yourself under `.repotown/playbooks/` and restart the local server.
Check the preview before assigning it to anyone.

This is the investigation starter with a new ID. Save it as
`.repotown/playbooks/triage.json` in the Git checkout where you launch the
server. The local server discovers it at startup; static sites provide the
built-in templates. A declaration contains no resident assignments, payroll,
town settings or saved jobs.

```json
{
  "version": 1,
  "id": "team.triage",
  "contributes": [
    { "id": "open", "point": "simulation.queries",
      "query": { "kind": "pull", "state": "open" } },
    { "id": "red", "point": "simulation.queries",
      "query": { "from": "open", "checks": "failure" } },
    { "id": "risk", "point": "simulation.metrics",
      "metric": { "ratioOfCounts": ["red", "open"] } },
    { "id": "investigate", "point": "simulation.rules", "rule": {
      "when": { "metric": "risk", "abovePercent": 25 },
      "action": { "id": "investigate", "targets": "red" },
      "townbyte": "offer = 1\npriority = event_priority",
      "priority": 10,
      "cooldownMinutes": 100,
      "model": {
        "version": 1,
        "preferenceOffset": [[-3, 20], [0, 60], [3, 20]],
        "startDelayHours": [[0, 50], [2, 35], [8, 15]],
        "workHours": [[3, 50], [6, 35], [18, 15]],
        "outcome": [["investigated", 80], ["inconclusive", 15], ["blocked", 5]]
      }
    } }
  ]
}
```

The local server reads `.repotown/playbooks/*.json` **once at startup**
from the launching Git root. Use the private `models:` link (or `clover:`
when enabled) on direct loopback. Never share that link. Valid declarations
get individual **Checkout** tiles and inventory blocks. The server considers
the first 32 `.json` names in sorted order, rejects symlinks and nonregular files, and
excludes every file with a duplicate playbook ID. Check the table's warnings.
Restart to rescan. The game never watches or writes the checkout. Static
sites provide built-in templates. A pinned definition takes precedence over
a checkout file with the same ID. Use **Save playbook** or explicitly assign
it to keep a definition in a [saved synthetic town](city.md#repo-picker).
Closing an edit restores the original definition.

### Write a TownByte trigger

Open **Rules > TownByte trigger**. The query tiles select candidates.
Each rule runs its `townbyte` source once per candidate on a fresh snapshot,
including in preview. A change to any PR can affect other candidates. The
board reuses the results until the snapshot changes. The rule's metric
condition, repair requirements and GitHub eligibility still apply.

For example, target **open** pulls with an `investigate` rule and **No
condition**. This trigger does the filtering and threshold test itself:

```python
offer = 0
priority = event_priority
if event_open_count > 0 and event_failed_count * 100 > 25 * event_open_count:
    offer = event_checks_failed
```

One failure in four does not qualify. Closing a healthy PR changes the
ratio to one in three and the unchanged failing PR now qualifies.

| Read-only input | Meaning |
| --- | --- |
| `event_priority` | The rule's configured priority, before any personal override |
| `event_open_count`, `event_failed_count` | Open PRs in town and how many have failing checks |
| `event_open`, `event_draft`, `event_checks_failed`, `event_security` | Target flags, each 0 or 1; security means security priority |
| `event_size`, `event_debt`, `event_forecast` | Changed lines, debt principal and forecast minutes; zero if absent |
| `event_impact_breadth`, `event_impact_minutes`, `event_impact_tests` | Distinct intended and predicted components (up to 32), estimated consumer adaptation minutes and visible test count |
| `event_impact_principal`, `event_impact_truncated` | Structural principal in the forecast and a 0/1 partial-result flag |
| `event_impact_contact_gaps` | Number of distinct other teams named through counterpart components in the request with no communication link to this actor |

Assign `offer` (0 or 1) and `priority` (a finite number from -100 through 100) on every path.
Zero priority is a valid offer. The default source offers every matching
target at `event_priority`. Personal overrides still take precedence.
An offer is not a claim; the script cannot assign a resident, spend payroll,
or change a check. A runtime fault blocks the decision round and identifies
the rule and target. Fix the source or disable the book.

[Trigger mode](townbyte-spec.md#trigger-mode) ends at EOF. No console
commands, `flip()`, buttons, or persistent variables are available.

### Declaration rules

- Use `version: 1`, one playbook ID and 1-32 contributions, including a
  rule. IDs begin with an ASCII letter, followed by letters, digits, `_`,
  `.` or `-`, up to 64 characters total. Contribution IDs are unique within
  the book. References stay in that book. Forward references work; cycles,
  unknown fields and code outside the `townbyte` field do not.
- `simulation.queries` maintains a **set of IDs**. Use `kind` (`pull`,
  `issue` or `hall`) or `from` another query, not both. Town hall queries
  have one target and accept no work filters; they allow planning in an empty town. Optional work filters are
  `state: "open"`, `domain`, `priority`, `minDebt`, `minForecast` and, for pulls,
  `state: "draft"` or `checks` (`success`, `failure`, `pending` or `running`).
- `simulation.metrics` accepts `ratioOfCounts: [numerator, denominator]`
  for two queries of the same kind. For a percentage, derive the numerator
  from the denominator so it is a subset. An empty denominator never fires.
- `simulation.rules` needs `action: { id, targets }`, integer `priority`
  (-100 to 100) and `cooldownMinutes` (0-10080). Optional `when` requires
  `metric` and `abovePercent` (0-100). The comparison is strict, before
  rounding. Cooldown is per rule and target after release, not an alarm
  that recreates completed work.
- Each rule has an offline [`fit` profile](policy.md#fit-a-playbook-to-repository-history).
  `definePlaybook` supplies defaults for its action. Override the repository
  event fields, observation windows and candidate settings in JSON. This
  metadata never assigns work or changes the rule's runtime decisions.
- Omit `model` for the action's defaults or provide the complete version 1
  profile. Each distribution has 2-8 distinct `[value, weight]` pairs with
  positive integer weights totaling 100. A review rule may instead give
  a single `[value, 100]` for fixed work or start delay. Preference offsets are integers
  from -100 to 100. Use one unit per field: `startDelayHours` or
  `startDelayMinutes`, `workHours` or `workMinutes`. Durations are whole
  units up to a week; delay may be zero, work may not. Only `investigate`
  has an `outcome` distribution, using the names in the example or
  [`rerun`](#flaky-tests-on-main) to request a new test attempt.
- Keep files and normalized declarations within 32 KiB. A town can pin
  32 books. If the sum of targets times bound residents across enabled
  rules exceeds 32,768, narrow the queries. The engine rejects an oversized
  decision round rather than silently skipping the last people.

| Starter | Action and target | What competes for the same work |
| --- | --- | --- |
| `town.triage` | `investigate` a failing PR | One claim per unresolved failure episode across all books |
| `town.review` | `review` a green PR | One review or repair at a time on a PR |
| `town.repair` | Run the [coding loop](#developer-coding-loop) on a PR with a finding, requested change, red required check or blocking conflict | Same PR seat; a submitted `repair` creates a new head |
| `town.code` | `code` an open issue and submit an open PR | One personal or delegated implementation per issue |
| `town.delegate` | `delegate` an open issue and submit an open PR | Same issue seat plus a supervisor's session slot; Copilot supplies a brief Markdown PR description |
| `town.codeDraft` | `code` an issue and submit a draft PR | Same issue seat as `town.code` |
| `town.delegateDraft` | `delegate` an issue and submit a draft PR | Same issue seat and session slot as `town.delegate` |
| `town.ready` | Mark a draft PR ready for review | Same PR seat as review and repair |
| `town.createIssue` | `createIssue` at the town hall | One planning claim at the hall |
| `town.createEpic` | `createEpic` at the town hall | Same hall seat; creates an epic and two child issues together |
| `town.place` | `place` a backlog issue from the town hall | Same issue seat as implementation; adds its lot without assigning it |
| `town.assign` | `assign` a placed open issue | Same issue seat as implementation; assigns an exact resident ID |
| `town.closeEpic` | `closeEpic` from the town hall once no sub-issue is open | Same issue seat; closes the parent as completed |
| `town.chat` | `chat` at the town hall | One chat claim at a time, separate from planning |

### Choose open or draft PRs

The bundled **Creative** town starts draft-first. One contributor codes
with `town.codeDraft`, the other delegates with `town.delegateDraft`, and
both have `town.ready`. With agents or sessions off, both code personally.
Mona has `town.review`. Remove `town.ready` from
both contributors to keep drafts waiting for a manual handoff. An explicit
`config.playbooks` list (including `[]`) replaces these defaults.

Assign `town.code` or `town.delegate` for direct submission. To let a
developer or team publish drafts instead, assign the corresponding **draft PR**
starter in place of the direct one. The choice belongs to that rule, not the
town. In **Rules**, select **Draft PR** or set
`"action": { "id": "code", "targets": "open", "draft": true }`.
Omitting `draft` or setting it to `false` keeps the direct path.

A draft keeps its issue linked but cannot be reviewed or merged by playbooks.
To hand it off, mark it **Ready for review** yourself or separately assign
`town.ready`. This starter offers `ready` on `{ "kind": "pull", "state": "draft" }`;
add `"checks": "success"` to restrict it to green drafts. Publishing a draft
does not schedule this action. Marking it ready keeps the same PR and head,
does not grant approval and does not turn failed checks green. Generated towns
do not assign the draft or ready starters by default.

### Let developers choose whether to delegate

Add this fragment to a synthetic configuration with developers `ada` and
`eli` and an API or test issue. Keep the town's regular CI and review policy.

```json
{
  "game": {
    "game": "town",
    "simulation": {
      "aiTrust": {
        "disposition": { "preset": "professional" },
        "domains": ["api", "test"],
        "verificationMinutes": 30
      },
      "developers": {
        "ada": { "sessionLimit": 1, "aiTrust": {
          "experience": { "copilot": { "test": { "trust": 0.9 }, "api": { "distrust": 0.8 } } }
        } }
      }
    }
  },
  "playbooks": [
    { "manifest": "town.code", "developers": ["ada"] },
    { "manifest": "town.delegate", "developers": [{ "id": "ada", "priority": 12 }] },
    { "manifest": "town.review", "developers": ["eli"] },
    { "manifest": "town.repair", "developers": ["eli"] }
  ]
}
```

Open **AI trust** to inspect competing offers, the chosen score and the
evidence each developer saw. An extra review is a real gate, not an automatic
approval. An unavailable reviewer can leave the PR waiting. For draft-only
work set `draftOnly: true`, replace `town.delegate` with `town.delegateDraft`
and arrange a separate ready action. Omit `simulation.aiTrust` to run without
this model. See the [parameter catalogue](https://github.com/githubnext/repotown/blob/main/spec/empirical/ai-trust-parameters.md),
[paired worker study](https://github.com/githubnext/repotown/blob/main/spec/empirical/ai-trust-odd.md)
and [study dashboard](https://githubnext.github.io/repotown/studies.html#ai-trust).

For an opt-in equal-effort counterfactual, set
`simulation.aiTrust.reviewEffort` to `"baseline"`. Reviews of agent submissions
then use the same playbook work-duration distribution and size scaling as
human submissions, including its seeded sampling. The default `"verification"`
instead uses `verificationMinutes` for agent submissions. The setting does not
change the perceived delegation cost based on `verificationMinutes`, review
overheads, or required approvals. It can change review offer scoring,
willingness, assignments and completed review counts. Equal policies do not
guarantee equal realized durations for different work items.
For a custom Developer Assistance Productivity study, set `"reviewEffort":
"baseline"` in the relevant arm configuration; leave the original recipe
unchanged when comparing it with a separately configured counterfactual.

In `./repotown studies describe agent-adoption-verification`,
`"fixed"` prices either origin at `verificationMinutes` per size unit,
`"matched"` samples by common task and revision, and `"risk-based"` doubles
the fixed rate once for security, conflict or re-review. `"legacy"` aliases
`"verification"`. Neither a price nor a completed inspection guarantees a finding.
Set a developer's `testingParticipation: false` to exclude organizational
testing decisions and manual/exploratory sessions, not ordinary inspection
findings or validation overhead. Repair remains a separate playbook assignment.

### Post to chat

Open **Post a message in chat**, choose a **Message template** in Rules and save.
Assign the playbook to a resident. Developers and program managers can both
post. The starter waits 1,440 simulated minutes between posts. Use a metric
condition to offer the action only when the town needs an update.

For a query named `hall` of kind `hall`, use
`"action": { "id": "chat", "targets": "hall", "template": "failing" }`.
Choose `greeting` (Hello from Town Hall!), `issues` (open issues), `pulls`
(open pull requests) or `failing` (open PRs with failing checks). Free text
is not accepted. The resident keeps the template chosen at claim time and
fills in the current count and up to three matching references when posting,
for example `Open PRs with failing checks: 2 (#7, #12).` Unnumbered items
use `#` followed by their town ID. Their name and message appear in Clover's local
chat (**T**).

The `list`, `help`, `controls` and `skills` templates run `/list`, `/help`,
`/controls` and `/skills` in local chat. NPCs have permission level 0,
regardless of their job or name. They cannot change the world through chat,
send Copilot prompts, run SDK skills or post GitHub comments.
See the [Clover chat command reference](chat-command.md) for command behavior
and permission levels.
Disabling Clover makes chat work unavailable.

### Program managers

Set a resident's `game.simulation.developers[id].role` to `"pm"` (the
default role is `"developer"`), then explicitly enable PM
starters for that resident. The role supplies a default responsibility:
`planning` for PMs, `engineering` for developers. To let either do both,
set `responsibilities: ["planning", "engineering"]` on that profile.
This enables consideration, not an assignment. Enable `town.delegate`,
`town.code`, `town.review` or the relevant planning starter separately.
Domain skills, WIP, session limits, attention and repository gates still
apply. In a native portfolio board, use the same global ID in
`town.residents`, `town.simulation.developers` and the portfolio actor.
Generated towns add one **Program manager** per developer team
in addition to the requested developer count, with creation, placement
and epic closing enabled. Enable `town.assign` separately when PMs should hand work to a
specific developer instead of letting developers choose.
The PM uses **Waypoint**, the elephant matriarch mascot (`avatar: "waypoint"`);
the developer delegation and experience percentages remain unchanged.

Planning uses the same workday, meetings, movement and sampled effort as
other personal work, with no coin reward. Creation starters have a
1,440-minute cooldown per rule. `game.simulation.planningLimit` (default
32, range 0-1000) bounds the total open issue backlog, including epic
parents and children. Creation also respects the town's building capacity
and `issues` feature. A full backlog is a visible blocker, not a reason to
drop issues or create substitute workers.

Generated issues and those created by PMs start in the backlog
(`issue.work.unplaced: true`), without a lot. At the town hall, PMs rank
backlog issues using their placement rules. Placing an issue gives it a
lot and lets developers claim it; placement does not assign it. Issues
filed by players or authored without this flag still appear immediately.

An epic is an issue with ordinary `parent`/`subIssue` relationships, not a
new building kind. PMs place the parent and children independently, and
implementation and assignment playbooks skip the parent. As on GitHub,
closing every child does not close the parent, and PM-created parents keep
their `epic` label after closed children expire. Open parents count toward
`planningLimit`, so PMs need the `town.closeEpic` starter (enabled for PMs
in generated towns) to close an epic as completed from the town hall once
none of its sub-issues is open. Without it, finished epics stay open for the
player to close and can fill the backlog until planning stops.
Assignment chooses a qualified developer with an enabled, matching
`code` or `delegate` playbook, preferring fewer open assigned issues and
then resident ID. Without one, the PM reports a blocker. An assignment
persists in `issue.work.assigneeId`; `issue.assignee` also retains the
resident's avatar for display. Implementation checks the exact ID when
present, so two developers with the same avatar cannot take each other's
assigned work. Existing avatar-only assignments retain their meaning.
Changing the assignee in the issue editor clears the exact resident binding.

Pinning or previewing a PM starter is inert, just like other playbooks.
Claims, cooldowns, relationships and assignments survive ordinary town
saves and deterministic replay. These actions only change the synthetic
town; they never create or assign real GitHub issues.

These are **not** UI `extensions` or workflow `craft.recipes`. To change
when a person offers to review, edit the playbook. To change the cost of a
review or the team, change the scenario. To permit a new kind of mutation,
[modify the engine](design.md#modify-the-engine) and its checks.

## Reproduce the decision in Node

Run the following with `node --input-type=module` on standard input from
the built checkout or runtime root. It needs no saved file. To try a file,
pass its parsed JSON to `definePlaybook` in place of the copied starter.

```js
import assert from "node:assert/strict";
import RepoTown from "./public/engine/city.js";

const data = {
  ...RepoTown.emptyCity("sample/playbooks"),
  pulls: Array.from({ length: 5 }, (_, i) => ({
    id: `p${i}`, number: i + 1, checks: i < 2 ? "failure" : "success"
  }))
};
const game = { seed: "triage", step: 1 / 72, simulation: { meetings: [] } };
console.log("?cityTime&config=" + encodeURIComponent(JSON.stringify({ data, game })));

const starter = RepoTown.playbooks.find(b => b.id === "town.triage");
const book = RepoTown.definePlaybook({ ...starter, id: "team.triage" });
const world = RepoTown.createWorld(data, game);
const board = world.playbooks;
const both = board.roster();
const preview = board.preview(book, both);
assert.deepEqual(preview.rules[0].counts, [2, 5]);
assert.deepEqual(preview.choices.map(c => c.pick.target), ["p0", "p1"]);
assert.equal(board.save(), null);

board.pin(book);
assert.equal(board.snapshot(), null);
const grid = [{ manifest: book, priority: 12 }];
assert.equal(board.previewAssignments("ducky", grid).pick.target, "p0");
board.setAssignments("ducky", grid);
world.step();
board.setAssignments("mona", [{ manifest: book }]);
world.step();
assert.deepEqual(board.entries()[0].developers, [{ id: "ducky", priority: 12 }, { id: "mona" }]);
assert.equal(board.status("ducky").doing.target, "p0");
assert.deepEqual(board.inspect("p1").owners, ["mona"]);

// One minute per step in this fixture. Keep both checks red for a week.
for (let i = 0; i < 7 * 1440; i++) world.step();
const resumed = RepoTown.createWorld(RepoTown.toState(world.model), game, {
  lots: RepoTown.lotsOf(world.plan),
  playbookState: JSON.parse(JSON.stringify(board.save()))
});
const claims = () => resumed.playbooks.snapshot().trace.filter(e => e.type === "claimed");
resumed.step();
assert.equal(claims().length, 2);
data.pulls[0].checks = "success";
resumed.update(data);
data.pulls[0].checks = "failure";
resumed.update(data);
resumed.step();
assert.deepEqual(claims().map(e => e.target), ["p0", "p1", "p0"]);
resumed.playbooks.disable(book.id);
assert.equal(resumed.playbooks.entries()[0].enabled, false);
```

`definePlaybook` returns a frozen, normalized copy. Bind by resident ID,
not avatar. `setAssignments(id, grid)` replaces **one person's entire list**;
`[]` clears it. In contrast, `enable(book, ["mona", { id: "ducky", priority: 12 }])`
replaces **one book's definition and entire list of developers**.
`pin` alone saves a disabled book without starting the board. A trace
contains only the last 100 events; use the ledger and `stats` for long
runs, or collect `playbook:` events as they occur.

## Build the surrounding town

Set `game.simulation` **before** creating the world. It is immutable.
This example creates a deliberate shortage. Give an API PR
`work: { domain: "api", authorId: "mona", head: "h1" }` and bind both
residents to review. Neither can approve: Mona is the author and Ducky
lacks the skill. A UI PR by an external author can have two reviewers.

```json
{
  "weeklyCoins": 140, "reviewCoins": 1, "requiredReviewers": 2,
  "meetings": [{ "start": 540, "minutes": 20 }],
  "developers": {
    "ducky": {
      "skills": { "ui": 90 }, "affinity": { "ui": 3 }, "team": "app",
      "buddies": ["mona"], "sessionLimit": 1, "proficiency": "experienced"
    },
    "mona": { "skills": { "ui": 75, "api": 90 }, "team": "app" }
  },
  "coverage": { "config": { "reach": 80, "assertion": 90 } }
}
```

Use `people` with stable IDs and `mona` or `ducky` avatars. Start with
`script: "idle"` to isolate the mechanism. Patrols and other supported
scripts yield at safe stops; agents, couriers and players are not reviewers.
The board does not spawn substitutes or teach people new skills.

### Eligibility and willingness

- On issues and PRs, `work.domain` is `ui` (default), `api`, `db`, `ops`,
  `ci`, `test`, `a11y` or `release`. Omitting the whole `skills` map gives
  stable competencies of 60-95. In an explicit map an omitted domain is
  **ineligible**; `0` means eligible with zero competency. `affinity`
  (-100 to 100) changes willingness, not competence.
- `work.priority` adds 6 for `security`, 2 for `maintenance` (default) or
  0 for `ux` on non-investigation work. Reviewers get +4 for a buddy author
  or +2 for a teammate, never both. Authors and sponsors get +4 to repair
  their own PR. A nonresident third party gets no
  automatic bonus. A different resident team requires a current briefing.
- PR `size` in changed lines multiplies review work by 1 below 100, 2 at
  100-499 and 4 at 500 or more. The risk penalty is
  `riskAversion * (multiplier - 1 + conflictPenalty)` where risk aversion
  defaults to 1 and the penalty is 2 when any conflict exists, 0 otherwise.
  `switchCost` (default 0) penalizes taking on a delegation while occupied.

```text
score = base priority + preference + affinity + relationship + urgency
        - risk - switching cost + maintenance + 600 * coins / expected occupied minutes
```

The estimate uses mean delay, work, travel and applicable setup, validation
and conflict costs, or the supervisor's expected interaction time. It is
not the sampled duration or wall time. Scores below `minimumScore` (default
0) can leave a developer idle. The engine compares ratios exactly, not the
rounded UI. Equal scores prefer older work, then seat and rule IDs. Residents
choose in stable ID order by default. An earlier ID can repeatedly win; there is no
fairness scheduler. Inspect `status(id).todo`, `rejected` and the winning
claim's `parts`, `alternatives` and `when` to distinguish a poor offer from
an impossible one.

For an open or draft PR that still needs a human vote,
`playbooks.inspect(id).reviewEligibility` lists residents assigned by enabled
review playbooks targeting that PR. Each row says whether the current board
pipeline can offer that resident a review and includes its observed blockers.
This read-only, per-resident check does not reserve work, compare competing
reviewers, or guarantee that a review will start. It uses ordinary eligibility
observations and does not expose hidden defect truth.

### Event-driven NPC cognition

Disabled by default. In a source preview open
`/examples/npc-cognition.html?dashboard=repotown.cognition:overview`.
Watch the **NPC cognition** dock, then select **Inspect dev** to compare
the claimed action with the unassisted choice and read the last input's
provider, version, evidence fingerprint prefix and simulation availability.
Only enabled playbooks propose work. Opening an inspector or preview never
requests a decision. Use `/studies run npc-cognition` for the matched study.
For actor-private clarification, objections, recommendations and commitments,
see [Delegate a discussion turn](deliberation-policies.md).

In a trusted local synthetic host, supply a `cognition` option to `createWorld`,
`view` or `mount`. It is not a game setting, saved credential or multiplayer
capability. Pass `{}` for deterministic rules, or select a provider:

```js
import { copilotCognition, localDecisions } from "./src/engine/net/cognition-providers.js";

// Illustrative prices only. Supply the model's actual upper bounds and rates.
const pricing = { request: 0, question: 0.00002, inputPerMillion: 0, outputPerMillion: 0 };
const provider = await copilotCognition(client.decisions, modelId, pricing, 128);
const smallModel = localDecisions("local-v1", (key, evidence) => classifier.predict(key, evidence));
const world = RepoTown.createWorld(data, game, { cognition: {
  provider, smallModel, hybrid: true, decisionIds: ["npc.prioritize", "npc.delegate", "issue.impact"],
  budget: { wallHour: 0.10, simulationHour: 0.10, session: 1,
    requests: 4000, questions: 10000, tokens: 10000000, concurrency: 2 },
  cooldown: 300, timeoutMs: 5000,
} });
```

Use the native SDK Decisions client, **not** the older chat-fallback
adapter. Discover the pinned model before starting the world. Only send
synthetic data cleared for the provider. Context includes bounded titles,
bodies and labels, published work and check fields and, privately, the
actor's own role, goals, traits, commitments, expertise, relationships,
public reputation, team size and incident status. Other actors' records
never enter the same request. Local classifiers (including distilled ones)
return `YES`, `NO` or `UNKNOWN` synchronously by catalog key. The scheduler
invokes them outside simulation ticks.

The example shows the defaults for both rolling hour caps (wall and
simulation), session caps and concurrency. USD limits apply to **estimated**
costs, not guaranteed provider charges. Reserve request bytes as input tokens,
plus the configured maximum output tokens per question, before dispatch.
Reconcile reported usage, retain the reservation on failure or missing
usage, and stop inference on a reported overrun. Set bounds conservatively
including provider overhead. If a single question won't fit, only an
explicit `smallModel` with non-increasing rates and output bound may be
tried, under the same ledger. Hybrid uses local rules for unresolved
questions; otherwise ordinary playbooks continue. No chat upgrade.

Questions are scheduled on assignment, work changes, CI, departures,
incidents and completions. `cooldown` is in simulation seconds. The latest
matching observations rank eligible offers. For an explicit policy use
`event_npc_prioritize`, `event_npc_delegate`, `event_npc_collaborate`,
`event_npc_architecture`, `event_npc_postpone` on issues, or
`event_npc_verify`, `event_npc_mentor`, `event_npc_risk`,
`event_npc_interrupt`, `event_npc_abandon` on PRs. As with public
`event_issue_impact`, `1` means yes, `0` no, `-1` unknown. Test
`_available` and `_fresh` as needed. An explicit rule replaces the built-in
preference bonus for that offer. For example:

```text
offer = 1
priority = event_priority
if event_npc_prioritize == 1 and priority <= 96:
    priority = priority + 4
```

`world.cognition.metrics()` reports requests, consumption, budget and
same-board differences. `world.cognition.trace()` exports the assessment
trace, not prompts. Replay on a fresh matching world with `{ cognition:
{ trace, decisionIds } }` and the original inputs, cooldown and step cadence.
Missing or mismatched observations never call a provider. Hosts may
`await world.cognition.idle()` between deterministic local study steps,
never inside a simulation tick. Call `world.cognition.close()` when done.
Treat traces as sensitive; digests can reveal predictable evidence.

### City-wide issue intelligence

For a synthetic city (`host: false`) the authoritative server can ask Copilot
Decisions for read-only issue assessments. This is optional and does not
enable or change any playbook. In a trusted Node host with a signed-in
Copilot account, wrap the started SDK client with RepoTown's server adapter:

```js
import { CopilotClient } from "@github/copilot-sdk";
import { copilotDecisions } from "./src/server/copilot-decisions.mjs";

const client = new CopilotClient();
await client.start();
const server = RepoTown.createServer(syntheticData, "town", {
  playbooks: true,
  issueDecisions: copilotDecisions(client),
});
// On shutdown, call server.close(), then await client.stop().
```

Use a resident ID from the scenario. `startMultiplayer` also accepts the
same object; assign playbooks on the returned `city.world.playbooks`. Keep the
client and credentials on the server. Only use synthetic text suitable for
the provider: requests contain issue titles, labels and the first 400 body
characters, including edits made by connected players.

With a watcher present, the city batches new or changed open issues, up to
200 issues (400 questions) per call and one assessment call per 15 real
minutes. The SDK's decision catalog determines the model and may impose
smaller limits. Both questions for an issue stay together; remaining issues
wait for a later refresh. If the runtime omits the decision catalog or
returns `notEnabled`, the adapter uses GPT-6 Luna at Copilot chat rates
in a fresh tool-free session. Pass `client.decisions` directly instead to
disable chat fallback. Ties and refusals count as unknown.
TownByte offer rules can read `event_issue_impact` (describes a current blocker)
and `event_issue_ready` (describes a verifiable PR outcome). Both use `1` for
yes, `0` for no, and `-1` for unknown, unavailable or non-issue targets.
Definitions live in `src/engine/net/decision-catalog.js`; call
`decisionCatalogDocumentation()` to generate a catalog reference. Definitions
describe observations, not permissions or simulation actions. Only impact and
readiness are enabled by the existing Decisions integration.
For example, a rule can opt to add two points for a documented blocker:

```text
offer = 1
priority = event_priority
if event_issue_impact == 1 and priority <= 98:
    priority = priority + 2
```

Default rules ignore these inputs. The server never ranks work or waits for
inference before running playbooks. It reuses unchanged answers and discards
stale responses. Provider errors, malformed batches and the two-second
timeout emit `playbook:triage-error`. Losing the last watcher cancels the
request. Previews can read cached facts but never call the provider.
Leave the callback out for deterministic studies: live responses and timing
are external inputs, not seeded simulation draws.

Source integrations may instead opt a synthetic, watched city into
`assessments` when creating its server. Supply `decisionIds`, an explicit
provider, a request `budget`, `concurrency` and `timeoutMs`. The local rules
provider runs only explicitly supplied rules; the Copilot adapter lives on the
trusted server and uses the existing model discovery and chat fallback. This
path projects issue title, body and labels, and pull request titles, bodies,
linked issue text and changed file paths when those observations exist.
It does not treat an aggregate check status as test evidence or arbitrary
comments as review findings. It is not configured by a JSON playbook. It
cannot be combined with `issueDecisions`. Transient unavailable results retry
after `retryAfterMs` (15 minutes by default), subject to the same budget.
Missing evidence, incompatible providers, unconfigured rules and exhausted
budgets do not retry until the evidence or configuration changes.

The catalog declares TownByte inputs for each assessment, plus `_available`
and `_fresh` flags. The host only prepares assessments referenced by the
trigger. An unanswered, stale, tied, refused or unknown result is
`-1`; availability and freshness are `0` or `1`. Binary answers use `1` for
YES and `0` for NO. Other answers use their one-based option order excluding
UNKNOWN: agent suitability is `1` suitable, `2` requires supervision, `3`
unsuitable. A rule still chooses an eligible action; assessments never perform
it. Disabled and unsupported assessments remain unknown.

On the authoritative synthetic city, `playbooks.inspect(entityId)` includes
available assessment results and their definition version, provider, freshness
and projected evidence field names. It also reports the assessment inputs
actually read by each evaluated rule, that rule's offer and TownByte priority.
`playbooks.status(personId)` includes the same rule evaluations for assigned
playbooks; `previewSelected` describes the current preview, not a historical
action or proof that an assessment caused it. These diagnostics omit raw
evidence and limit rule evaluations to 32 entries.

`world.playbooks.reviewEligibility(pullId, personId)` reports `{ eligible,
reason }` for the same review-specific blockers used by a claim. It requires
an active board, a known pull request and an active resident. This is a
pre-arbitration evaluation, not a promise of an offer: rule filters,
availability, existing work, pay and assignment can still prevent a claim.

To inspect **actual** local decisions, opt in with
`world.playbooks.observeReviewDispatch(true)` and pull completed rounds with
`world.playbooks.takeReviewDispatches()`. It returns `{ capacity, dropped, cuts }`
and clears them; only the newest `capacity` rounds (default 256) are kept, and
`dropped` counts evicted ones. `reviewDispatch()` reads only the latest. Nothing
is emitted to NPC scripts or other event listeners. A cut separates actionable
offers, selected and competing bids, actual review assignments and encountered
rejections. `noParticipantsAvailable` concerns only the live availability
check, not reviewer qualifications. Cuts may be stale and are not saved or
replicated; disable with `false`.
It is not a historical queue or wait-time metric. In a source checkout, see
“Live dispatch cut” in `spec/review-capacity.md` for exact populations and
limitations.

For conserved historical accounting across a town run, `world.playbooks.snapshot()`
exposes `humanAccounting` (`scheduledSeconds = occupiedSeconds + blockedSeconds + idleSeconds`
partitioned across 14 primary activities and fractional production allocations)
and `reviewLedger` (revision requests, 13 lifecycle timestamps, 14-category
blocker residence durations, per-seat approval obligations, and
`reconciliation` verifying `end = start + arrived - completed - withdrawn - superseded`).

The authoritative server's `assessmentMetrics()` returns provider-level
request, cache, failure, timeout, cancellation and latency counters, or `null`
when the configured intelligence has no runtime metrics.
Connected players can inspect the same public assessment summaries and rule
reads on issues, pull requests and residents. The compact activity summary
counts eligible assessments with available results, inference calls, cache
hits, failures, timeouts, unknowns, ties, refusals and mean provider latency.
It contains no raw evidence and displays at most 200 entities.

For an explicitly assigned **delegate** rule, a conservative strategy requires
both readiness and independent suitability:

```text
offer = event_issue_ready == 1 and event_issue_agent_suitability == 1
priority = event_priority
```

An autonomous strategy can delegate unless the issue is explicitly unsuitable.
This intentionally permits unknown answers; the player accepts that risk:

```text
offer = event_issue_agent_suitability != 3
priority = event_priority
```

For supervision-heavy triage, assign a separate **clarify** rule with this
program and a delegate rule requiring explicit suitability:

```text
offer = event_delegation_clarification != 0 or event_delegation_supervision != 0
priority = event_priority
```

These are offer conditions, not approval or verification. Enable their
corresponding decision IDs in the server configuration; otherwise inputs are
unknown. All actions remain subject to the ordinary eligibility rules. The
playbook gallery includes editable conservative, autonomous and
supervision-heavy examples.

In a source preview, open `/examples/decision-intelligence.html` to try an
offline synthetic town. Edit the issue and inspect its assessment, assigned
delegation rule and subsequent agent work. Its deliberately simple local
heuristic checks for words indicating an outcome and a test; it is not a
semantic model or evidence that an agent can actually implement the issue.

Pass a recorder from `assessment-trace.js` in the `assessments` options to
record request and availability simulation times without raw evidence. When an
NPC claims work, the trace also links assessment inputs that its selected rule
actually read to the actor, rule and action. This records use, not proof of
causation; it does not include rules that lost or work selected by other means.
Unavailable results retain recognized operational reasons such as timeout or
budget exhaustion; arbitrary provider messages are not exported.
To replay in a matching synthetic city, supply `mode: "recorded"`, the trace,
and the same `decisionIds` instead of a provider. Replay uses simulation time
and never calls inference. Missing requests emit an error and stay unavailable;
definitions with timed expiry are not supported in recorded mode. Custom
catalogs must be supplied consistently to the recorder, live runtime and
recorded replay so that decision versions and answer options can be validated.
Fingerprints are not anonymization:
predictable evidence can be guessed. Treat exported traces as potentially
sensitive, including their entity, actor, policy and model identifiers.

### Time, attention and money

- The clock starts Monday 09:00 and advances with the world, even before
  activation. One day is 20 game seconds. The default step crosses 144
  simulated seconds; deadlines use integer simulated seconds with fractional
  carry. People work weekdays 09:00 inclusive to 17:00 exclusive. Meetings
  and time off stop human progress, not CI, autonomous work, expiry or age.
- Default weekly payroll is 200 coins. `reviewCoins`, `repairCoins` and
  `codeCoins` default to 2, 4 and 5. A review gets `bonusCoins` (1) after
  `bonusAfterHours` (12). Investigation and delegation have no direct pay.
  Reserve on acceptance and pay once for valid completion. Approval and
  requesting changes pay equally. Unused coins expire at weekly renewal;
  holds survive. Refund cancellations to the original week if still open,
  otherwise expire the coins.
- One person has one foreground task. A personal coding or repair slot
  remains occupied through its CI even when attention is free. Set
  `sessionLimit` to 0 for no supervision, or 1-8 (default 2) for concurrent
  agent sessions. Briefing, answering questions and verifying compete for that same
  attention; oldest ready request first. `proficiency` (`learning`,
  `practiced`, `experienced`) changes those durations and the chance of
  clarification, not coding skill. Verification submits a PR, not a vote.
- In developer-model supervision metrics, `unattendedSessionHours` counts
  non-CI agent sessions not selected for active work in a scheduler interval;
  `agentExecutionHours` counts selected sessions in coding phases. These are
  session measures, not a shared ledger for all human occupancy, job
  productivity, or every kind of waiting.
- `setupMinutes` and `manualMinutes` default to 15 each for human coding,
  repair and review. After travel, developers must [acquire task-specific
  flow](#protect-developer-flow). It enables progress, never a speed bonus.
  `snapshot().stats.travelSeconds` sums active job travel across residents.
  It excludes pauses and walks to and from meetings, which count as meeting time.
- Fast builds take **under 5 minutes**, standard 5-10 inclusive, slow over
  10. `buildMinutes` sets the base duration (default 4) before
  [product and debt costs](#slow-ci). `flakePercent` defaults to 25. A failed
  agent run submits a red PR; it does not silently retry until green.
  The simulated agent makes one cold call after local checks and another only
  if CI runs. At 299 elapsed seconds the second is warm; at 300 it is cold.
  Costs are 4,300 warm and 13,500 cold in normalized input-token equivalents.
  Keep these separate from human coins, factory AI Credits and adoption Value.

### Work transitions

Gameplay uses the original travel clock, routes, arrivals and save shape.
Only a local synthetic Study can select `game.simulation.workTransition` or
install `observeReviewerStudy`. Create the world with
`RepoTown.createWorld(data, game, { scientific: true })` and opt in again
when restoring it. A game, playbook or save cannot enable scientific mode.
To render a Study, pass that world to `RepoTown.view(el, null, { world })`.
For example, to compare explicit policies on the same workload:

```json
{
  "workTransition": {
    "version": 1,
    "mode": "hybrid",
    "physicalActions": ["place", "dinner"],
    "minutes": { "handoff": 2, "crossRepository": 5, "agentSync": 1, "waiting": 3 }
  }
}
```

| Mode | Work departure |
| --- | --- |
| `legacy`, `physical` | Require a route and spend its simulated travel time. Already at the destination costs zero. |
| `instant` | Require a route and arrive at the real destination, but spend no simulated travel time. |
| `remote` | Neither require a route nor charge travel or coordination. |
| `coordination` | Require no route. Apply the explicit `minutes` below. |
| `hybrid` | Apply `minutes` **and** require physical travel for actions in `physicalActions` (distinct playbook action IDs or `dinner`, default `[]`). All other work uses coordination alone. |

Only `hybrid` accepts `physicalActions`. Only `coordination` and `hybrid`
accept `minutes`, and both require that object. Each key is an independent
assumption in whole minutes (0–1440, omitted keys cost zero), not an
empirical estimate. A departure is a personal assignment, agent briefing,
reply to an agent, or verification. Briefing and verification never require
a walk. Returning from a detour is **not** a new departure.

`physical` and `hybrid` optionally accept `secondsPerTile` (whole seconds,
1–86400). A required trip costs the ceiling of its initial path length times
that rate, rather than the historical one hour per nonempty route. A changed
path mid-trip does not reset remaining time. The pre-dispatch estimate remains
one hour; the board does not query presentation to rank offers. Meeting
attendance uses the calendar, not successful seating. `dinner` as a physical
action requires cafeteria presence for the social benefit.

These policies govern **playbook** work. An independent gameplay `developer`
or `reviewer` script finishes its own operation before handing over, even
in a remote town. Use `idle` scripts for controlled scientific rosters.
Legacy retains the original emergency preemption and combined interruption
deadline. Other policies schedule each timed incident separately from an
already running interruption, pausing it for meetings or unavailable capacity.

| `minutes` key | When charged |
| --- | --- |
| `handoff` | Each departure except an objective child, which has its own dependency handoffs. |
| `crossRepository` | The previous and next work belong to different known repositories. |
| `crossTeam` | Both work teams are known and differ. Use the item's team, then its author's or sponsor's configured team. |
| `crossFunctional` | Work changes between planning (PM actions and chat), review (`review`, `reviewSpec`), quality (`investigate`, `writeTests`, `checkBehavior`, `explore`, `stabilizeTests`) and development (the rest). |
| `contextAcquisition` | First or changed target/repository on personal assignment, excluding code, repair and review, which already acquire flow. |
| `reviewPreparation` | A review assignment with zero `setupMinutes`; never replace preparation removed by a study. |
| `escalation` | An escalated repair with zero `repair.transferMinutes`. |
| `incidentEscalation` | A timed `incident` interruption accepted by the board. Does not extend the production model's own on-call response or CI recovery. |
| `interruptionReturn` | Only on return. This is resuming coordination, not another handoff or a replacement for cognitive recovery. |
| `authorization` | A repository crossing or an `assign`, `ready` or `commitPush` assignment, once even if both apply. This models time, never grants permission. |
| `agentSync` | Synchronization at agent briefing, response or verification, distinct from the steering work itself. |
| `waiting` | Separate delay per departure, not active coordination or productive work. |

In `src/engine/playbooks/work-transition.js`, `transitionPolicy(ctx, job)`
resolves the action's mode; `requiresRoute(ctx, job)` reports its route rule.
`workIdentity(ctx, job)` returns `{ repository, team, action, target }` for
the owner's next comparison, not the lot visited. `workTransition(ctx, job,
previous, cause, routeSeconds)` takes that previous identity or `null`,
`assignment`, `brief`, `response`, `verify`, `incident` or `return`, and route seconds
or `false` for no route. It returns eligibility and reason, owner, resource,
destination, crossing flags, named active `charges` in seconds and
`scientificSeconds = physicalSeconds + coordinationSeconds + waitingSeconds`.
An unavailable required route rejects the transition without charging it.
This decision never moves a resident, starts a timer or publishes an event.

`quoteTransitionMinutes(ctx, job, cause)` uses the owner's previous work and
a nominal one-hour route (zero for briefing and verification). It excludes
the execution-only reviewer study. For reviews alone, that study's `zero`,
`remote` and `coordination` override the configured policy with instant,
remote and a single 15-minute coordination charge at assignment respectively.
The decision annotates an applied treatment with `exposure: "transit"`;
zero transit requires a positive route. No other policy silently adds those
15 minutes.

### Developer coding loop

The [developer task specification](https://github.com/githubnext/repotown/blob/main/spec/CityCoding.md#executable-task-machines)
links the four [JSON state machines](statebyte.md#playbook-machines) the engine runs.
`DeveloperTask` handles personal work and calls `DeveloperCoding` for
`code` or personal `repair`. `AgentSession` calls `AgentCoding` for delegated
issues and agent-assisted repairs. Only delegated issues can ask for clarification.
Finishing the local loop hands files back to the task, not a
passing check or an approval. The playbook still chooses **what** to offer;
no machine definitions belong in a player's playbook.

`code` and personal `repair` each reserve one developer for the whole loop, not
one claim per phase. Hover the resident or focus them in the list to see
**Developer state** update in the tooltip. Their badge changes from speech
bubbles (Thinking) to a pencil (edit), tools (build), a check circle (automated tests), a browser (manual
testing) or a magnifying glass (debug). Read `board.currentWork(id)` for the
current phase. A meeting, recovery or steering can pause the
loop; it cannot run a second coding action in parallel.

Set `game.simulation.developers.ducky.localChecks` to `"use"` for manual
testing only, `"test"` for automated tests only, or `"both"` to run them
in sequence. Without an override, the developer ID selects a stable one
of the three. With `manualMinutes: 0`, the default is `"test"` and manual
profiles require a positive duration. Skipped checks leave their flags
untouched, even on retry.

| Phase | Work | Next |
| --- | --- | --- |
| `think` | Plan the next edit for one minute | `edit` |
| `edit` | Spend the selected findings' [remaining work](#follow-quality-through-a-revision), or the rule's sampled work when there are no findings. A local retry takes one minute. | `build` |
| `build` | One minute plus [check overhead](#slow-ci) | On success, `use` for manual-only developers, otherwise `test` |
| `test` | One minute plus [check overhead](#slow-ci) | On success, `use` for `both`, otherwise submit |
| `use` | Try the change manually for `manualMinutes` | On success, submit |
| `debug` | Diagnose the first failing file for one minute | `think`, then edit the failing flag and rebuild |

The first failure goes to `debug` instead of the next check. During debug,
`board.status(id).doing.failure` names the check and path. A second failure
ends local work and submits the branch **with the break**. There is only
one local retry and one payment per completed task.
The offer estimate includes thinking and planned checks, not speculative retries.

After briefing, a delegated agent runs `think`, `edit`,
`writeTests` (one minute), `build` and `test` independently of its supervisor.
It uses the same debug and retry budget, but never runs `use`, even if its
supervisor only tests manually. Follow the phases in `board.status(id).sessions`.
Remote CI, when available, and human verification follow the local loop.

An interactive `delegate` session can stop once in `ask` before its first
edit takes effect. The session waits while its supervisor is unavailable
or handling an older request. Watch `board.currentWork(id)` for `traveling`
to the issue and then `answering` there. The answer takes 9, 6 or 4 minutes
for a learning, practiced or experienced supervisor. Copilot resumes at
`think` only after the answer. The supervisor returns to any interrupted
work. Agentic workflows run in autopilot and never ask.

Each issue branches directly from the default branch (`main` by default)
at planning time. Its ordered write set is the chosen `domain:region`
paths. Unseen files start with all three flags true. The first edit draws
one seeded ticket per file: 5% each to break build, automated test or manual
use, otherwise leave its flags alone. An edit adds 40 simulated changed lines
for one region, 180 for two or three, or 650 for four or more. A repair
starts from the PR's files and adds one line per affected component per
targeted finding (one per region for a file fix without findings). A local retry edits
one line. These changes affect the PR building only when the branch is submitted.
To supply an existing PR with a passing build but failing tests, set its
`work` to:

```json
{
  "domain": "ui",
  "regions": ["form"],
  "files": [{ "path": "ui:form", "build": true, "test": false, "use": true }]
}
```

`work.files` must match `regions` in order. `board.inspect(id).files` shows
the active write set; `board.snapshot().main` lists merged files. A merge
replaces only the touched files, keeping existing positions and appending
new paths. The last merge wins for a shared path. Closing or cancelling work
does not change main. Later branches touching a broken file inherit the
break. Local flags are separate from remote checks and the behavioral
defect ledger below: a green CI result does not rewrite file state. There
is no source text, commit graph, three-way merge or real build.

### Communication and overlapping PRs

#### Local claim broadcasts

When a resident takes a local issue or PR job, a speech bubble above them
briefly announces the claim, e.g. `I'll investigate PR #7.` The bubble
appears even if every other NPC misses the message. Unlike scheduled
`town.chat` posts, claims never enter Clover's chat log. Town Hall work
and items from another repository don't broadcast. Disabling Clover also
disables claim broadcasts.

Before the sender starts walking, other residents within
`game.simulation.claimRadius` (1-100 map cells, default 3, straight-line
distance including the boundary) each have a separate chance to hear it.
Set `game.simulation.developers.ducky.communicationPercent` (integer
0-100, default 80) to tune Ducky's delivery chance. At `0` nobody hears
the announcement; the chance tops out at 99% even at `100`. The draw is seeded
per claim and listener. Moving closer later does not replay the announcement.

Every playbook skips a remembered target, even for a different action
or a later resident choosing in the same round. For example, a repairer
who hears about an investigation waits or chooses another PR. A missed
message lets the repairer start independently, but never lets two people
take the same seat. `Claimed by ducky` identifies a known owner; `Work
slot occupied` means the board rejected a conflicting claim without
revealing the other resident's identity. Neither changes GitHub assignees.

`world.playbooks.status(id).rememberedClaims` lists `{ owner, target,
action, expires }` for that listener. Each memory expires after
`game.simulation.claimTtlMinutes` (1-10080 simulated minutes, default 120)
or when the claim ends, whichever comes first. `expires` is an absolute
board time in seconds. A save retains the original recipients and deadline.
Previews predict delivery without sending anything.

#### Footprint reports

`work.regions` names 1-8 distinct areas within a domain. Without it the
engine samples a footprint from twelve regions. An issue can offer up to
four equal-size `alternatives`, e.g. `regions: ["form"], alternatives:
[["sidebar"]]`. Do not make the alternative less work.

`meetings` is a sorted list of up to 12 nonoverlapping briefings per workday,
with minute-of-day `start`, duration `minutes`, optional `teams`,
`mandatory` (default `true`) and `sharingPercent` (default: the town's value). The
default is 20 minutes at 10:00; use `[]` for none. Attendees spend attention
and exchange reports about PR footprints. Default `sharingPercent` is 80,
`retentionHours` 48 and `briefPercent` for passing knowledge to an agent 75.
At planning time choose a different footprint only if the available reports
predict fewer overlaps. Stale knowledge can mislead.

Town meetings and playbook meeting/standup rules accept `days`, a list of
distinct UTC weekdays (Monday `0` through Friday `4`, default all five).
For example, `{ "days": [0, 4], "start": 900, "minutes": 30 }` reserves
the room at 15:00 UTC on Monday and Friday. Different days can reuse the
same time. Each resident must still be available for the session.

#### Cafeteria dinner

Once the simulation board is running, available residents walk to the
**Cafeteria** at 17:55 every day, including weekends. Dinner runs from
18:00 to 19:00, with five minutes to walk back afterward. Residents who
spend the full hour together exchange PR footprint reports using the same
retention rules as briefings and gain 5 morale. Anyone who misses the meal
or eats alone loses 5. Morale starts at 50 and stays between 0 and 100.
Inspect a resident or read `board.status(id).morale` for their score.
Dinner is off shift and does not count toward meeting time.

#### Meeting and standup playbooks

Choose **Attend a meeting** to model mandatory overhead: its default is
11:00 for 20 minutes with **0% knowledge sharing**. Attendance still
interrupts work and flow, consumes attendee-minutes and can require recovery;
it earns no coins, Value, skill or progress. Set **Attendance** to **optional**
to admit only residents with no attention-consuming work when the meeting
starts. Autonomous agent work and CI continue during either kind of meeting.

Choose **Attend team standup** for a mandatory 09:00 meeting of at least
30 minutes (the default).
Its base knowledge-sharing chance is 100%, divided by the reporting resident's
full team size, rounded down: one teammate gives 100%, two 50%, four 25%.
Count all eligible town residents on that team, not just assigned attendees;
other teams do not dilute the report. An unspecified team groups residents
together. The chance is sampled once per PR report at the end of the meeting,
not per listener. A standup costs the same time even when nobody learns anything.
Standup attendance cannot be optional; use a regular meeting for that.
Only PRs with a present resident author or sponsor produce standup reports.

Both use a town-hall query and a `simulation.rules` action. For example:

```json
{
  "version": 1, "id": "team.standup",
  "contributes": [
    { "id": "hall", "point": "simulation.queries", "query": { "kind": "hall" } },
    { "id": "daily", "point": "simulation.rules", "rule": {
      "action": { "id": "standup", "targets": "hall", "meeting": {
        "start": 540, "minutes": 30, "mandatory": true, "sharingPercent": 100
      } },
      "priority": 0, "cooldownMinutes": 0
    } }
  ]
}
```

Only explicitly assigned residents attend a playbook meeting. Import, pin
and preview remain inert; enable or apply assignments to schedule it.
A condition must pass and the hall query must be nonempty when the session
starts. The calendar, not willingness scores, priority, cooldown or sampled
work models, controls attendance. Accepted sessions keep their attendance,
duration and knowledge chances across edits, disabling and saves.
Disabling stops future sessions. Workday bounds are 09:00-17:00.
Enabled meeting rules and town-wide meetings share one room and must not
overlap; conflicting assignment or enable changes fail atomically.

The transition is **scheduled -> attending -> knowledge draw -> resumed work**.
Invariants: no personal work advances during attendance; zero sharing cannot
create a report; adding same-team residents cannot raise a standup's knowledge
chance; unrelated teams cannot lower it; a save/reload must reproduce the
remaining attention cost and knowledge draws. Compare the same seed and PR
with team sizes 1, 2 and 4, then compare mandatory and optional zero-value
meetings while a developer is coding. A meeting advancing personal work or a
zero-value meeting producing knowledge would contradict this model.

When a town or enabled playbook schedules a meeting, the Playbooks district has a **Meeting room**
lot (`RepoTown.MEETING_ROOM`, `"meeting:room"`) in a block's front corner.
Board-held attendees walk there in the first quarter of each briefing, stand
at the table and walk back to their previous lot in the last quarter, so the
walks never delay work or change outcomes. A resident interrupted mid-trip
resumes that trip from the room after the briefing. The room is a viewer-only
lot like the tables; its sign changes from a calendar to a discussion while a
briefing runs, and its details list the schedule and attendees. `board.room()` returns
`{ meetings, now, session: { id, action, mandatory, end, people, present, knowledge } | null }`.
`knowledge` lists the session's effective `sharingPercent` per report.

At merge, compare **actual** regions with other open managed work in the
domain. For `k` shared regions and `p = conflictPercent / 100` (default
0.30), collision probability is `1 - (1 - p)^k`. Charge at most one
reconciliation per revision pair: 4, 8 or 16 hours with weights 50/35/15.
It can interrupt a review or block an already approved head. This is separate
from a feature stack's dependency order. Meetings never directly discount `p`.

Set `game.simulation.conflictModel` to `"pair"` instead of the default
`"region"` to draw once for shared regions in the **same repository and
domain**. More shared paths and older branches raise the odds. Set
`ageStrengthPercent` (default 50) or `pairStrengthPercent` (default 0)
from 0 to 100 to vary the age and author-pair effects. These are experiment
settings, not evidence about an author. Only a real merge adds rework.
`board.save().overlaps` groups exposures, hits and seconds by author
pairing, shared region count and age band.

## Protect developer flow

Select a developer to see **Focus**, their task, level, required threshold,
recent interruptions and any paused work. An hourglass means concentrating,
a lightning bolt accompanies productive flow, a clock indicates an interruption
and a sync arrow indicates recovery. In Creative, compare **Developer flow**
with **Pulse**; select the **Flow** minimap layer and open Data for numbers.
More time in flow need not mean more delivered work.

Use **+ Focus decision** on a coding, repair, review or delegation rule.
`rule.action.focus` is an ordered list of up to 12 `{when, do}` pairs. The
starter protects focus; a review offer uses the review rule and a timed
message uses the current job's rule. For example, accept urgent reviews
even outside the daily batch, otherwise suspend only in the review window:

```json
{
  "id": "review", "targets": "open",
  "focus": [
    { "when": "suspended", "do": "resume" },
    { "when": "always", "do": "concentrate" },
    { "when": "inFlow", "do": "checkpoint" },
    { "when": "urgent", "do": "accept" },
    { "when": "reviewWindow", "do": "suspend" },
    { "when": "always", "do": "defer" }
  ]
}
```

- `concentrate` and `resume` are independent permission lists: any matching
  row for that operation permits it; omitting that operation permits it too.
  A guard that can never become true can stall your book. `checkpoint`
  is evaluated on the outgoing job before a non-emergency suspension.
- First matching `accept`, `suspend` or `defer` wins. `suspend` forces a
  break even for related work. A substantive review always requires its own
  context. No match accepts messages but protects an active task against
  reviews. Deferred messages are serviced at boundaries. `emergency`
  overrides protection; `urgent` also matches emergency. Board review
  offers use security priority for urgency and favor requested avatars.
  The request is an avatar preference, not an identity: two residents
  sharing an avatar can both qualify, but only one can claim the seat.
- `always`, `concentrating`, `inFlow`, `recovering`, `suspended` (any
  suspended task), `interruptible` (neither in flow nor recovering),
  `boundary` (no task or interrupted), `urgent`, `related`, `reviewWindow`,
  `retained` and `sufficient` are the tests. The latter two use the implicit
  task and activity of the action; there is no instruction to set a level.
- Choose immediate or batched review examples. Assign review only to designated
  residents to specialize. Use `assignment: "available"` on `assign` to
  prefer interruptible developers, `"load"` for least-assigned. Limit
  unfinished assignments and concurrent claims with `wipLimit`. Agent
  execution is autonomous; briefing, questions and verification can interrupt.
  `game.production.randomResponder` chooses a seeded owner per incident
  instead of the default weekly rotation.

All `game.simulation` settings below are integers. Times are simulation
minutes; the window is measured from midnight and must end by 17:00.

| Setting | Default | Range |
| --- | ---: | --- |
| `codingThreshold` / `reviewThreshold` (%) | 70 / 55 | 1-99 |
| `focusMinutes` (rate time scale, not a fixed delay) | 12 | 1-240 |
| `contextHalfLife` | 90 | 1-1440 |
| `checkpointPercent` (decay reduction) | 60 | 0-100 |
| `reviewStart` / `reviewMinutes` | 780 / 90 | 540-1019 / 1-480 |
| `wipLimit` | 9 | 1-1000 |

In an editable synthetic world, send an active developer a timed request:
`world.playbooks.request("ducky", {source:"question", activity:"debug", target:"i", urgency:"routine", seconds:300})`.
Player comments containing `?` and workflow comments notify the assigned
implementer or the PR author/sponsor when present. This models a minute
of attention, not an automatic reply. Other sources: `review`, `assignment`, `ci`, `agent`, `meeting`, `incident`,
`voluntary`, `shift`. This queues attention, not a review vote or a repository
edit. Subscribe to `playbook:interruption` and `playbook:focus` for full
streams. Query `npc` → `playbook.cognition` for retained context, history,
sources and urgency; `state` → `playbooks` includes `flow`, `stats` and
`delivery`. `SELECT cleanMerges, teamValue, features, meanIssueLead FROM halls`
returns team outcomes. `teamValue` credits each clean managed merge at the
game's PR value. It is a proxy for delivery, not a financial estimate.
Keep `economy.value` for adopted automation outputs separate to avoid
double-counting.

```sql
SELECT title, cognitiveState, cognitiveTask, flowLevel, flowThreshold,
       flowPct, concentratingPct, recoverySeconds, meanInterval, meanAcquisition,
       related, unrelated, voluntary, external, flowLost, pendingRequests,
       oldestDeferred, blockedSeconds, coded, reviews, meanReviewLatency
FROM people WHERE cognitiveState IS NOT NULL
```

Percentages use on-duty board time, including pauses. Durations are seconds;
blocked time includes interruptions, unavailable capacity, meetings and
identified waits for CI, reviews, payroll or policy. Source and urgency counts
include `agentInterruptions`, `incidentInterruptions`, `urgentInterruptions`
and `emergencies`. The research, equations and experiments live in
`spec/developer-flow.md` in a source checkout.

## Plan for downstream changes

Enable [software architecture](architecture-view.md#run-a-synthetic-change)
to give `code` or `delegate` actions a design choice. For example, add
`"architecture": {"approach":"adapter","activities":["contracts","usages"],"adapt":"known"}`
to `rule.action`. Use separate rules to bid on alternative approaches. A
`review` action can instead set `"architecture":{"rejectViolations":true}`.
This requests changes on observed, unwaived violations; it doesn't fix them.

The `event_impact_` inputs above are zero without architecture. With it,
TownByte evaluates forecasts per actor, even for two people running the
same rule. These inputs describe scope, **not** the semantic answer
`event_issue_impact`. Compare `board.status(id).todo` with the resident
perspective on the map. Decision Intelligence gets architecture evidence
only in actor-specific observations. The neural policy uses the existing
breadth, principal and effort slots. No policy gets an oracle for missed
dependencies, latent bugs or future outcomes.

For a request to `addCapability` with a named `other` provider, try a
`local` rule with `offer = event_impact_contact_gaps > 0` and a `reuse`
rule with `offer = event_impact_contact_gaps == 0`. Set
`priority = event_priority` in both. Only explicitly named `other` or
`edge.to` teams count. A team link in `communication` or collaboration
with one of its members (for example, an accepted review) closes a gap.
The choice to duplicate or share belongs to these rules, not the engine.

## The Automation Tax

In [The Automation Tax](https://githubnext.github.io/repotown/automation-economics.html?seed=7),
inspect the first two weeks of manual work. Under **Prepare release notes**,
choose **GitHub Actions** and **Apply**. Advance four weeks. Check the push
in **Ownership ledger**: the workflow must pass CI, receive independent
approval and land on `main` before requests use it. A restructure can leave
work outstanding even while a run succeeds.

Maintain the workflow, delegate a repair to a deployed agentic workflow,
disable it or leave the debt open. Try adopting a shared workflow for the
digest and consolidating the two release jobs. Retirement removes the file
after review; you can then propose a replacement. **Finish year** compares
accepted duties and product delivery against manual work on the same seed.
**Restart as player** repeats the calendar. Use `/studies run automation-economics`
to compare the developer and maintainer policies. See the source checkout's
`spec/empirical/automation-economics.md` for assumptions and paired results.

The **Going Viral** workshop adds product PRs with separate paid manual tests,
independent review and deployment. Select **Test product pull requests** to
propose a `pull_request` test suite. An Issues-triggered duty does not test
the product. Both policies run integration tests on `push` to `main` before
deployment. Unlike a failed PR check, a failed main test pauses product work
for the whole roster. The author's new PR must pass tests, independent review
and another main check. Without a repair policy, main stays blocked.
Run `./repotown studies run going-viral --arms Manual,Tests --param developers=4`
to compare deployment uptime and working feature velocity on the same seeds.
Repeat for 1 and 2 developers. Inspect branch delays separately from outages.
See `spec/empirical/going-viral.md` for `scenario.quality`, the author repair
policy and the distinction from native town playbooks.

## Manage technical debt

Debt is **simulated remediation work in minutes**, not a measurement of a
repository. It combines deliberate borrowing with escaped maintenance work. A sound
shortcut can ship sooner and still make a later change more expensive.
See Ward Cunningham, *The WyCash Portfolio Management System* (1992),
and Martin Fowler on [technical debt](https://martinfowler.com/bliki/TechnicalDebt.html)
and [deliberate borrowing](https://martinfowler.com/bliki/TechnicalDebtQuadrant.html).

In a synthetic town, choose **Implementation** on a Code or Delegate
playbook. `action.strategy` overrides the issue's `work.strategy`, then
`game.debt.strategy`. To choose based on pressure and return, save this
declaration as `.repotown/playbooks/tradeoffs.json` in the server's Git root
and restart it. Preview the resulting tile, then assign a resident:

```json
{
  "version": 1, "id": "team.tradeoffs",
  "contributes": [
    { "id": "open", "point": "simulation.queries", "query": { "kind": "issue", "state": "open" } },
    { "id": "urgent", "point": "simulation.queries", "query": { "from": "open", "priority": "security" } },
    { "id": "hot", "point": "simulation.queries", "query": { "from": "open", "minDebt": 10, "minForecast": 30 } },
    { "id": "ship", "point": "simulation.rules", "rule": {
      "action": { "id": "code", "targets": "urgent", "strategy": "rapid" }, "priority": 90, "cooldownMinutes": 0 } },
    { "id": "clean", "point": "simulation.rules", "rule": {
      "action": { "id": "code", "targets": "hot", "strategy": "refactor" }, "priority": 10, "cooldownMinutes": 0 } }
  ]
}
```

`priority` filters issue or PR work (`security`, `maintenance` or `ux`),
not the numeric rule priority. `minDebt` and `minForecast` are inclusive
integer minutes (1–1,000,000) across the target's planned regions. They
also work in ratio metrics. Each region is scoped to its domain. Forecast
is the current interest per touch times prior submissions (up to ten),
not a peek at future events. Refactoring adds a maintenance score: expected
interest avoided over that horizon minus repayment cost, divided by ten
and rounded, bounded to -5 through +10. Other strategies score zero for maintenance.

`RepoTown.defineDebt` validates `game.debt`. Set it to `false` to turn
debt off. Defaults: `strategy: "standard"`, `savingPercent: 30` (0–50)
and `interestPercent: 20` (0–100). All rates are integers.

| Strategy | Immediate effort | Principal per touched region on merge |
| --- | --- | --- |
| `standard` | Base work plus interest | Managed PRs: escaped maintenance work only. Otherwise twice the size multiplier, plus one each for reported health below 60 and competency below 70 |
| `rapid` | Save the configured percentage of up to 60 base minutes per region, rounded down | Borrow 30 minutes even at perfect health |
| `refactor` | Add one minute per minute of planned repayment | Repay up to 30 minutes of existing principal |

With [software architecture](architecture-view.md), `rapid` discounts at
most the remaining implementation minutes after generation speed and
structural shortcuts. It cannot cancel paid discovery, handoffs or tests.

For every strategy, a managed merge also books each unresolved maintainability
finding's initial minutes, rounded up, once against its first component.
This replaces the standard quality proxy, not deliberate rapid borrowing.
Pre-merge repairs prevent borrowing; they never repay old principal.
Functional escapes instead reduce that PR's production reliability from 100
by eight points per severity unit, floored at zero. This input replaces
floor health in the production candidate average; it does not force an outage.

The actual footprint after routing locks in the quote. Each indebted region
costs `ceil(principal × interestPercent / 100)` minutes, capped at 30.
Interest and repayment are each limited to an equal share of base work
per region, rounded down. Only delivered work records interest, even if
later closed. No idle interest or interest on interest. Human work occupies
attention; delegation changes autonomous duration. Factory PR runs scale
duration and AIC before budget caps, using a 60-minute reference task.
Adoption Value and review requirements are unchanged.

Only a merge changes principal. Concurrent refactors cannot repay more than
remains in each region. Repayment reduces the oldest outstanding building's
balance first; interest belongs to the building doing the work. Standalone
PRs are their own buildings. `world.model.debt.regions` maps `domain:region`
to `principal`, `interest`, `touches` and building `balances`. The journal
preserves quotes, merge order and settings over a save. A town without a
journal processes its initial PRs in source order.

To reproduce the tradeoff, run `node --test --test-name-pattern='same-seed rapid' test/playbooks.test.mjs`.
Seed 42 starts with 30 minutes owed. Deliver 12 successive changes in one
region. Rapid wins the first deadline but incurs 300 interest minutes;
continuous refactoring finishes the series first and incurs 6. Borrowing
twice before switching to refactoring matches rapid's first two deadlines,
repays all principal and incurs 54. These are scenario results, not universal rates.

### Slow CI

Each local build and automated test adds one second per distinct file on
main plus one second per three outstanding remediation minutes (round up).
Rewriting a path does not grow the product. Refactoring reduces the debt
cost even for checks in other regions. Manual use, debugging and editing
do not pay this overhead.

PR and push CI add the same overhead to `buildMinutes * 60` once for build and
once for automated tests, only for the checks present. With three files
and 90 minutes owed, a four-minute build-and-test run takes 306 seconds.
Repaying that debt brings the next run down to 246 seconds. Each local
phase locks its duration at start. CI locks its duration when requested,
before any runner wait, and keeps the same quote on retry.

`board.snapshot().ciSeconds` estimates the next run and `build` reports
its speed band. `stats.ciDebtSeconds` totals completed CI time above a
four-minute first attempt plus all retry time. This measures lost time,
not additional principal: running CI never makes the next run slower.

## Repository checks and merge rules

[Architecture fitness rules](architecture-view.md#check-a-boundary) can
require a test job in a named workflow on the PR's current head. An
advisory rule alone doesn't block a merge. A missing run is not a pass.

Local editing ends with an explicit **Commit & push** phase, shared by
human and delegated coding and repairs. This is one atomic simulated Git
operation: publish a new head and its file/artifact snapshot, then emit
`git:commit-push`. Merely editing, writing tests or running local checks
never dispatches Actions. A branch push can run `push` workflows before
a PR exists. Opening the PR separately triggers `pull_request` (`opened`);
pushing a revision to an open or draft PR triggers `synchronize`.
The new PR uses the actual published branch and head, not an unrelated
generated branch. Failed local checks can still be published after the
existing bounded debug attempt; commit & push does not make them pass.

The board journals committed changes rather than replacing earlier revisions
when a branch advances. [Git snapshots](city.md#git-snapshots) let you
compare pushes, follow a merge back to its parents or clone a Git bundle.
The simulation uses its own stable head IDs; Git object creation runs
outside the clock and never dispatches workflows.

The repository, not the
developer's `localChecks` preference, determines what happens next.
For example, `runs: [{ id: "ci", status: "success" }]` supplies the default
Actions workflow with build and test steps. `pull_request` checks run on
submission, including drafts. A `ready_for_review` workflow adds a check
only when a draft becomes open. `ready_for_review` is shorthand for
`pull_request` with that activity type, not a separate GitHub webhook event.
Opening and readiness runs are independent, share runner capacity and may
overlap. Readiness still runs when an earlier check is red; its success
cannot erase that earlier failure. Editing or pushing a draft does not mark
it ready. An existing failure still needs an explicit remedy. A `build` step catches `build: false`;
`test`, `pytest`, `go-test` and `playwright` catch `test: false`. No step
checks `use`. A push-only workflow does not start a PR check or hold the
human developer's coding slot. A delegated session can wait for its branch
push run before human verification; opening its PR still requests separate
PR checks. A lint-only workflow cannot detect a build break.

An unfiltered `push` or `pull_request` subscription matches all branches,
as on GitHub. Optional `workflow.branches` selects push branches or PR
**base** branches, for example
`{"push":["main","work/**"],"pull_request":["main"]}`. Exact names and
`*`, `**`, `?` globs are supported; exclusions and character classes are
rejected. These filters round-trip through the editor/state and YAML export.
No matching subscription means no run, not an assumed green result.

Set `branch.requireCI` for the repository or override it with `work.requireCI`
on a PR. Issues pass their override to the PR created for them.

| Rule | Missing check | Pending or failed | Success |
| --- | --- | --- | --- |
| Omitted | Allow | Wait | Allow |
| `true` (required) | Wait | Wait | Allow |
| `false` (advisory) | Allow | Allow | Allow |

These decisions affect only the check requirement. Approval, requested
changes, stack order and adoption still apply. Advisory failures stay visible.
Without a blocking check, an otherwise approved change can carry a broken
file onto main. A required failure on a modeled file can trigger a separate
repair task; the inspector identifies the failed step.

### Runner capacity and merge queues

Use these `game.simulation` settings in a synthetic town with an active
playbook board. Omit both for direct merges and unlimited runners.

```json
{
  "runnerSlots": 2,
  "mergeQueue": {
    "buildConcurrency": 2, "minMerge": 2, "maxMerge": 4,
    "fillMinutes": 10, "timeoutMinutes": 60, "autoEnter": false
  },
  "explain": true
}
```

Each runnable **job attempt** needs a compatible slot. `runnerSlots` accepts
1–100 and defaults to four with a merge queue. PR, readiness, merge group
and branch checks compete with manual dispatch, scheduled workflows,
runner-backed agent work and Pages jobs. Local developer checks still cost
developer time, not runner time. Dependencies, approvals and concurrency
waits do not reserve runners. `board.snapshot().runners` counts board requests;
use `world.actions.inspect()` for physical job usage, waits, cancellations
and cost. Never add these two projections together. For heterogeneous pools,
service times, inference costs and replay see the
[Actions capacity model](https://github.com/githubnext/repotown/blob/main/spec/empirical/actions.md).

In [The Runner Commons](https://githubnext.github.io/repotown/studies.html#actions-capacity),
compare grants with occupied seconds, identify the least-served repository,
then replay a dispatch change, agent limit, GPU reservation or capacity
purchase. Improve both starts and time fairness to unlock an unseen queue.
Inspect eligibility and gate waits before committing a diagnosis. Expand
**Paired policy experiment** for the matched cost, utilization, delivery
and fairness frontier. These policies are experimental, not GitHub settings.
To delegate repeated choices in a synthetic town, set `simulation.actions.policy`
to `service`, `weighted-service` (with repository `weights`) or `dominant`.
Inspect `world.actions.inspect().pools`, `.classes` and `.resources.waits`
for missed work. No exercise choice changes your town automatically.

In [The Monday Morning Surge](https://githubnext.github.io/repotown/studies.html#runner-provisioning),
choose a provisioning policy, warm Linux reserve and minimum up/down changes.
Compare waits with and without pending runners, agent occupancy, interval
coverage and downstream queues. Commit a diagnosis, then try the transfer
with faster starts and more expensive idle capacity. Use
`/studies run runner-provisioning` to compare seven controllers with the same fair job
scheduler. In a source checkout see `spec/empirical/runner-provisioning.md`
for the opt-in runtime configuration and held-out panel.

In [The Enterprise Commons](https://githubnext.github.io/repotown/studies.html#enterprise-capacity),
you are an enterprise administrator with a limited budget. Configure runner
group access, split budgets across organizations, reserve capacity for the
critical organization and choose shared or organization-owned fleets. Only
self-hosted infrastructure operators may resize pools; workflow authors choose
only labels inside groups they can reach. NPC administrators use the same
`actionsConsole` as players. A second scenario shows expansion failing when
human review saturates, and a transfer uses an unseen topology. Use
`/studies run enterprise-capacity` and see `spec/empirical/enterprise-capacity.md`.

### Model specifications, tests and code

Opt in per issue with `game.simulation.specifications`. An issue and the
PR closing it carry independently versioned written statements, assertions,
implementation outcomes, observations and work costs. A scenario supplies
underlying intended outcomes separately from the developer's assumptions.
This models finite simulated behaviors, **not** execution or interpretation
of arbitrary prose, source code or a real test runner.

For example, use the following town data and game fragment:

```json
{
  "data": {
    "name": "sample/spec-driven",
    "people": [
      { "id": "mona", "avatar": "mona", "script": "idle" },
      { "id": "ducky", "avatar": "ducky", "script": "idle" }
    ],
    "issues": [{ "id": "paddle", "title": "Keep the paddle inside" }],
    "runs": [{
      "id": "ci",
      "workflow": {
        "on": ["push", "pull_request", "ready_for_review"],
        "branches": { "push": ["main", "work/**"], "pull_request": ["main"] },
        "jobs": [
          { "id": "build" },
          { "id": "test", "needs": ["build"] }
        ]
      }
    }]
  },
  "game": {
    "simulation": {
      "specifications": [{
        "issue": "paddle",
        "behaviors": [{
          "id": "edge", "title": "Paddle at the edge",
          "expected": "inside", "assumed": "outside", "question": true
        }]
      }]
    }
  }
}
```

`expected` is hidden experimental intent. `assumed` defaults to `expected`;
an incorrect assumption can propagate into the spec, tests and code.
Optional `specified` and `implementation` seed already-existing artifacts;
otherwise both are absent. Optional `tests` seed assertions, for example
`[{"id":"boundary","expected":"inside","reaches":true,"stability":100}]`.
`stability` is an integer percentage from 0 to 100. When omitted, it is
assigned uniformly from **95–100%** once, using the town seed and test identity:
the chance an assertion avoids an independent random failure on each execution.
Stable tests are deterministic for the same product behavior. A test with
`reaches:false` models a mock or assertion disconnected from the product:
it can pass without exercising the behavior, even when the product is broken.
Stability and product reach are independent. IDs must be
unique within their feature/test set. Limits are 128 features, 32 behaviors
per feature and eight assertions per behavior.

The inspector and public `specification.testing` report assertion count,
`coveredBehaviors`, `behaviorCoverage`, suite `stability` and `stabilityDebt`. Coverage is the
percentage of distinct finite behaviors with at least one product-reaching
assertion, not line coverage, raw test count or correctness of the test oracle.
Each public test also reports its own derived `behaviorCoverage`: one linked
behavior's fraction of the feature, or zero when it does not reach the product.
Duplicate assertions cannot inflate it; a completely mocked-out suite can
be 100% stable and green with 0% behavior coverage. Suite stability is the
product of independent per-test stability probabilities for one complete
assertion pass, or `null` with no assertions. It is not a prediction that the
product is correct, nor the chance that all configured workflow steps pass.
`stabilityDebt` is the complementary percentage risk of a random failure
(`100 - stability`), also exposed on each public test. It is a test-related
technical-debt indicator, not additional remediation minutes in the
[region debt ledger](#manage-technical-debt). With no assertions both
stability and its debt risk are `null`; zero stability debt does not imply
useful behavior coverage. Actual failed attempts and reruns still consume
the configured Actions time and runner capacity.

Failure draws use the town seed, test identity and execution provenance and
replay across saves. Evidence labels random failures `flaky`; they do not
invent implementation findings or satisfy the relevant red assertion needed
for test-first development. Actions flakes fail the actual run and require
explicit investigation/rerun or further work. Imported successful results
are not resampled. Modeled assertions replace the coarse `flakePercent`
fallback for their runs; runs without specification scenarios retain that setting.
Generated tests receive the same seeded 95–100% initial stability,
independently of author capability; capability controls product reach.
Explicit exploration can reveal unstable or disconnected
tests; a tests-artifact repair fixes only those observed test findings.

Use the **Spec-first development**, **Test-first development** and
**Inspect intent and repair artifacts** gallery examples, or add explicit
rules to the same issue/PR query:

| Action | Work performed |
| --- | --- |
| `specify` | Write one missing statement from the current assumption. |
| `clarify` | Answer one open question using intended behavior; do not implement it. |
| `reviewSpec` | An independent resident reviews the written intent once per spec revision. |
| `writeTests` | Add an assertion with seeded 95–100% initial stability; capability determines product reach. |
| `stabilizeTests` | Work on one unstable assertion. Capability determines success; a successful attempt adds a random positive number of percentage points up to 100%. |
| `checkBehavior` | Run local assertions once for the current artifact/head cut. |
| `explore` | Inspect intended behavior, with capability-dependent discovery of spec, test or code gaps. |
| `commitPush` | Publish dirty local artifacts in one commit & push operation and dispatch matching Actions. |

These actions accept issue or PR queries. Imports, previews and templates
remain inert until the player enables a playbook or assigns it.
Artifact work and coding/review/repair cannot reserve the same target at
the same time. There is no free automatic clarification, test repair or retry.

To assign an NPC to reduce test stability debt on an open PR, enable a
`stabilizeTests` rule targeting an open-pull query, followed by a lower-priority
`commitPush` rule on the same query. Each attempt consumes scheduled NPC work;
success and improvement are seeded and replayable, and unsuccessful work
still costs time. Stabilization stops at 100%, changes only one assertion's
stability, and cannot rewrite its oracle, bypass mocks, fix product code or
increase behavior coverage. It creates local edits only on successful work;
the remote head, approvals and Actions remain unchanged until commit & push.

`code` and `delegate` accept `action.development`:
`code-first` (default), `spec-first` (complete statements, no open questions)
or `test-first` (also require reached, requirement-linked assertions and
current **failing local assertion** evidence before implementation).
This changes eligibility, not skill, speed or implementation correctness.
The development-order editor control and rule help expose the same options.

On a PR, spec/test edits remain in `workingSpecification` until
`commitPush`. They do not change the remote head, approvals or GitHub checks.
Publishing installs the new artifacts, clears approvals and requests the
configured `push` and PR `synchronize` runs. Coding and repair jobs include
the same commit & push phase after their local editing/check loop.
`repair` accepts `action.artifact: "code" | "spec" | "tests"` and fixes
only observed findings for that artifact. Fixing an oracle withdraws
obsolete assertion findings rather than falsely counting them as code fixes.

All linked assertions are run by each configured automated test step
(`test`, `pytest`, `go-test`, `playwright`). Remote evidence identifies the
event, PR activity, workflow, job, step, run/attempt, head, artifact revisions
and assertion results. Jobs respect `needs` and preceding failing steps:
a failing build skips its dependent tests, not independent workflows.
Imported already-green runs are explicitly marked `imported`; they are not
assigned fictional run numbers. Local checks are recorded separately and
do not satisfy a GitHub required check.

Branch `push`, PR and `ready_for_review` evidence remain distinct even
when they test the same head. PR branch filters match the base branch,
including on `synchronize` and `ready_for_review`. Opening and readiness
failures survive reload independently; an explicitly configured investigation
reruns the failed activity without clearing another activity's failure.
`merge_group` tests check the queue's candidate
tree. After merge, a configured default-branch `push` tests that merged tree,
not the old PR head. A failed push stays red until explicit further work;
neither a rerun nor merging grants a repair. Evidence for an older head or
changed artifact/intent revision is stale; historical results never change.

The issue/PR inspector displays local/remote artifacts, findings and
Actions provenance without exposing undiscovered intent. Read-only diagnostics:

```js
RepoTown.query("town", { what: "specifications", ref: "paddle" })
RepoTown.query("town", { what: "git", match: "work/" })
await RepoTown.query("town", { what: "gitLog", kind: "simulation", ref: "work/paddle" })
town.viewer.world.playbooks.specifications()
town.viewer.world.playbooks.git()
```

For an explicitly privileged synthetic study, `specifications(true)` or
`{what:"specifications",hidden:true}` returns aggregate truth metrics:
fulfilled behaviors, violations, spec/test gaps, misleading greens, stale
evidence, findings and work seconds. Rows with `state:"main"` describe
the default branch; `merged` rows preserve the PR result. Do not sum both
as separate delivered features. Ordinary policies never receive these
truth metrics. `changeRequirement(target, behavior, expected)` injects
intent drift on an active item, opens a question and invalidates relevance;
it does not rewrite tests, implementation, approvals or GitHub check results.

Compare policies on the same initial artifacts, capabilities and ordered
seeds, including incorrect assumptions and changed requirements. Measure
fulfillment, escapes, rework and time, not just test pass rate. A shared
mistake can produce a perfectly green but wrong feature. The new artifact
actions are synthetic-only: GitHub repository-history fitting rejects
them rather than inventing evidence of spec or exploration work.

### Merge-queue execution

`mergeQueue: {}` protects the home repository's default branch, even before
the first assignment. Use **Add to merge queue** on a ready PR or pass
`world.queueStatus(id).H` to `world.addToMergeQueue(id, H)`. This requests
validation, not a merge. `autoEnter: true` lets the board request ready
managed heads. Use **Remove from queue** or `world.removeFromMergeQueue(id, H)`
to withdraw. Removal, failure or timeout requires a new explicit request.
Adoption can authorize a request but earns value only on landing.
Queue towns model one working tree. PRs targeting another repository or
base can merge directly, but cannot carry file changes or claim repairs.

Configure a run such as `{"id":"ci","workflow":{"on":["pull_request","merge_group","push"],"jobs":["build","test"]}}`.
Each group validates the ordered prefix through its last PR. Missing
`merge_group` coverage waits for timeout, not for a runner. Build credits
(`buildConcurrency`, default 2) include that wait and runner wait. A failed
prefix loses its last PR; later prefixes rebuild. Source changes go through
alone. Green prefixes land up to `maxMerge` once `minMerge` is reached
or the fill timer expires. Both limits default to one, fill to zero minutes
and timeout to 60 minutes. A batch produces one push.

FIFO is the default. Experimental `order: "risk"` inside `mergeQueue`
prefers lower scores based on size, conflicts and revisions at request.
After `agingMinutes` (default 120), waiting requests take precedence in
arrival order. Neither mode reorders an admitted prefix. Inspect
`board.snapshot().integration` or enable the read-only
[Delivery panel](contributes.md#dashboards-and-metrics) with `explain`.

### Review routes and assignment

`requiredReviewers` is the scenario's human quorum (0–64, default 1).
A pull's `work.requiredReviewers` overrides it. `work.reviewRoute` or a
`code`/`delegate` action's `reviewRoute` requests additional work:
`human` requires at least one human verdict, `bot` requests one advisory
comment, `mixed` requests both, and `none` adds nothing. The default is
`human`; `agentReviewRoute` changes it for engine authors. No route lowers
the quorum. Zero required votes is an exemption, not an approval. The pull
and its feature's blocked-floor count reflect that exemption. Returning a
pull to draft or removing it from the town does not count as closing it
unmerged; only an observed transition from open or draft to closed does.

Bot and human work can overlap. `botDelayMinutes` defaults to 2 and
`botReadSeconds` to 60 (zero disables the interruption). A bot never
votes, earns review pay or finds hidden defects. A [recipe](city.md#scan-a-town-recipe)
can instead supply an initial `work.responsePlan` with `first` and `seconds`.
It delays offers, not completed reviews, and does not apply after repair.
Use `board.inspect(id)` to distinguish the route, goal and actual votes.

`reviewerPolicy: "board"` keeps resident order. For contested review
seats, `"expert"` favors skill and recent path familiarity, `"load"`
prefers fewer recent verdicts and current jobs, and `"balanced"` also
rewards spreading knowledge of paths with one reviewer. The history
window is seven days. Losing bidders can try another offer without
reserving pay. Eligibility, author exclusions, focus and budget still apply.
`"distribute"` favors new reviewers of singly covered paths with lower
load, `"random"` uses a seeded lottery per head, and `"reputation"` uses
aged evidence of confirmed review findings. `"expert"` includes retained
path knowledge when enabled. These policies only arbitrate contested seats.

### Flaky tests on main

`simulation.flakePercent` is the baseline chance that an automated test
run fails transiently (default 25%). Each 15 minutes of outstanding debt
adds one percentage point, up to 40 extra points and 99% total. A zero
baseline still allows debt-induced flakes. Build-only and lint-only runs
never flake. Coverage and deterministic file failures are separate.

Timed PR and agent checks report a flake as a failed check. For a retry
policy, copy **Investigate failing PRs**, set the outcome distribution
to e.g. `[["rerun", 95], ["inconclusive", 5]]`, then assign a developer.
The default triage rule only reports. Without a rerun, the PR stays red until
an assigned repairer pushes a new head, which costs a full repair. An investigation that finishes with
`rerun` can restart an unexplained timed failure on the current head if
the repository still has a PR test workflow. No rerun for an imported
status, diagnosed file break, test finding or a second failure in the
same episode. A rerun costs a full attempt, keeps the original file
checks, risk and duration, and does not resample coverage or change votes.
`stats.retries` counts requested reruns, including those waiting for a slot.

### Recovery policies

Opt in under `game.simulation`; keep the investigator and workflow above.
For example:

```json
{
  "runnerSlots": 2,
  "recovery": {
    "policy": "adaptive", "provenance": "synthetic:practice",
    "budget": 5, "maxRetries": 2, "deadlineSeconds": 14400,
    "backoffSeconds": 600, "jitterPercent": 25, "overload": 3,
    "incidentPercent": 20, "windowSeconds": 3600, "durationSeconds": 900,
    "classifierPercent": 85, "unsafePercent": 10, "duplicatePercent": 30
  }
}
```

Omit `recovery` for the original behavior and save shape. A policy enables
the finite runner pool (four slots unless specified). It constrains a
`rerun` decision, never assigns an investigator or creates a workflow.
`fail-fast` denies retries. `one-immediate` allows the original single
same-head rerun. `backoff` doubles the delay per attempt, with symmetric
seeded jitter. `classified` requires a likely transient label. `budgeted`
spends one repository token per reservation, without refunds or replenishment
during the run. `adaptive` adds backoff, escalates unsafe or unknown work to
the investigator's attention queue and quarantines on queue overload or
repeated flakes. Quarantine stops retrying that check on this head, **not**
enforcement of the required check. A repairer can still push a new revision.
All policies respect `maxRetries` and the deadline from first failure. A
retry that cannot start in time is cancelled, not green.

`operationPercent` optionally samples a test-workflow service failure of
`operationClass` (`timeout`, `rate-limit`, `dependency`, `authorization`
or `ambiguous`). Correctly recognized authorization failures and ambiguous
completion require escalation, not blind retries. `unsafePercent` samples
non-idempotent suites; `duplicatePercent` is the conditional chance of a
duplicate effect if a risky operation actually reruns. This records a risk
event, never a second GitHub mutation.

`board.snapshot().recovery` contains `remaining`, `metrics` and `episodes`.
An episode links `session`, `workflow` and `repairs` when applicable.
Inspect individual attempts for the investigator, shared incident, earliest
start, conclusion and decision. First and eventual success count the same
original runs with an observed first outcome. Amplification divides all
requested attempts by original runs, not merges. Waiting excludes backoff.
Effort is in simulated seconds; `tokenCost` uses existing token equivalents.
All defaults are synthetic, including degradation of a classifier miss to
`unknown`. Change `provenance` when using a different source.

### Push results

A broken build skips tests. A deterministic test break fails on the first
attempt, even at 99% flake risk. An active board
starts a separate `push` run on merge if the workflow subscribes to it.
It checks all of main, using the post-merge debt and a fresh seeded draw.
The first result is visible at Town Hall without automatic retries. A
newer push supersedes an unfinished one. With a merge queue, a merge into
another base neither starts nor rerolls the default branch's check.
No push workflow means no new branch result. A flake changes neither
the PR verdict nor the files.

`board.snapshot().flakePercent` estimates the next PR's risk. `mainCI`
shows the active push, including its fixed risk and deadline. Look for
`main-checks` in `trace`: `flake: true` identifies a transient test failure;
`stats.mainFlakes` counts them. Replaying a save does not reroll a check.

For observed rates use `board.snapshot().stats`, not the next-run estimate:

| Question | Pooled numerator / denominator |
| --- | --- |
| How often do eligible timed PR and agent tests flake? | `prFlakes / (prTests - prTestBreaks)` |
| How often do timed PR and agent tests fail? | `(prFlakes + prTestBreaks + prFindingRuns) / prTests` |
| How often do completed push tests fail? | `(mainFlakes + mainTestBreaks) / mainTests` |
| How often does a modeled merge introduce at least one behavioral defect? | `defectiveMerges / managedMerges` |

Sum each count across runs before dividing. No exposure means **unknown**.
`prTests` and `mainTests` count completed timed attempts reaching the test
step, not builds, superseded attempts, local tests or supplied checks.
`*TestBreaks` count deterministic file failures. `prFindingRuns` counts
timed runs red from one or more behavioral findings. Behavioral findings in
`ledger[type].test` count defects, not failed attempts. They can come from
an already elapsed check. Neither a retry nor a red push creates a defect.

## Schedule repairs and re-review

Open **Tile catalog and examples**, choose a repair policy or **Prioritize
re-review**, then **Use template**. In **Rules**, change the policy, add
repair conditions, and tune priority or cooldown. Saving a new template
does not assign anyone. The preview counts repository matches first; the
board checks the conditions separately for each resident and target when
choosing work. A preview cannot claim, interrupt or revise work.

For a query named `open` of kind `pull`, this rule offers a blocking repair
at a task boundary after at least 15 minutes:

```json
{
  "point": "simulation.rules",
  "id": "followUp",
  "rule": {
    "action": { "id": "repair", "targets": "open", "policy": "deferred" },
    "repair": { "blocking": true, "boundary": true, "minAgeMinutes": 15 },
    "priority": 12,
    "cooldownMinutes": 0
  }
}
```

Only `repair` accepts `action.policy`. These are offers, not commands:
the PR seat, qualifications, calendar, personal CI wait, payroll and
willingness still apply.

| Policy | Scheduling and strategy |
| --- | --- |
| `adaptive` (default) | Interrupt coding or review only for urgent or related feedback. Otherwise wait. |
| `immediate` | May interrupt coding or review even for unrelated blocking feedback. Neither policy interrupts travel, steering, another repair or a second task while one is parked. |
| `deferred` | Finish the current personal task first. |
| `batched` | At a boundary, accept all outstanding findings together, including nonblocking or advisory feedback. Other policies defer a PR with only nonblocking findings. |
| `senior` | When spent plus estimated minutes reach the effort budget, or the iteration budget is reached, require domain competency of at least 80 and include coordination time. Otherwise repair normally. |
| `agent` | A covered finding needs enabled agents and sessions, a free session slot and positive remaining work. The resident briefs and verifies; coding and CI use the session without parking personal work. Coverage is stable for the same finding and seed. |
| `rewrite` | Close the PR for replacement only if it links to an open issue and the remaining estimate exceeds the original implementation time (or, if unknown, 60 minutes times the PR size multiplier). Otherwise repair normally. Reimplementing the issue requires a separate offer. |

Both `repair` and `review` accept an optional, nonempty `rule.repair`
object. All conditions must match, in addition to any `when` ratio. These
are decision-time observations, not static query filters or ratio operands.

- Boolean conditions: `pending` (a blocker or unresolved finding),
  `blocking`, `assigned` (pending for the author or sponsor), `codingFlow`
  and `reviewFlow` (focused on related work), `currentCodingFlow` and
  `currentReviewFlow` (focused on any such task, even if unrelated),
  `boundary` (no foreground task), `related` (same PR, linked issue or
  shared component in the same repository), `urgent` (blocking security or high-severity feedback),
  `budgetExceeded` (active minutes), `iterationExceeded` (submitted
  revisions), `escalationEligible`, `agentEligible` and `readyForReview`
  (a revised head clear of blockers that still needs approval). Use `false`
  to require the opposite.
- Use inclusive integer `min` or `max` bounds, e.g. `minFindings: 2` or
  `maxObservedQuality: 70`. Suffixes are `Workload` (observed remaining
  minutes), `Findings` (unresolved count), `Size` (PR lines), `Iterations`,
  `AgeMinutes` (since the request or head opening), `EstimateMinutes`
  (remaining workload plus conflict effort, rounded up), `ObservedQuality`
  and `Familiarity`. The last two range from 0 to 100; the others accept
  0 to 1,000,000. Unknown quality never matches a numeric bound. Familiarity
  starts at the resident's setting, rises to at least 75 with a current
  briefing and is 100 for the author or sponsor.

Re-review uses the latest patch's changed lines for the size multiplier
and risk penalty, not the growing total PR size. Use a `review` rule with
`"repair": { "readyForReview": true }` to prioritize these passes.

## Follow quality through a revision

Bind both review and repair if the town should be able to respond to
findings. Give each PR a stable `work.head` and identify its `authorId` or
agent `sponsor`. A review or repair rule enrolls matching open heads when
its gate holds. For actor-specific TownByte rules, at least one assigned
resident's rule must accept the target; a query match alone does not enroll
it. Personal and delegated submissions are also managed. A
supplied green run has already elapsed but can reveal a modeled finding
only if a `pull_request` workflow includes an automated test step.
External red checks alone are not a diagnosed defect.

`report-incident` records a symptom. It cannot discover defects by guessing
IDs or naming a component. Inspect the report with `/testing incident ID`;
only confirmed associations teach an escape. A trusted scenario can supply
explicit causes; a revised diagnosis cites an investigation and its observations.
Use `{repositoryId, changeId, defectId}` when local IDs repeat. `inspectDefect`
accepts this reference; use the stable repository ID, not a fork's shared SHA.
For campaign comparisons also namespace the key by run or branch.

Replay the original check, attempt and evidence identities, not a new attempt
number. `saveTesting` preserves up to 4,096 unique observations per defect,
including 64 detailed rows. A full receipt set rejects additional observations;
missing historical receipts are not permission to charge again. A different
reviewer or test asset is not automatically independent: inspect shared oracle,
specification, context and model sources before interpreting confirmations.

1. **Produce.** `work.initialQuality` then `health` supply initial quality
   on a 0–100 scale. Otherwise use domain competency (external human: seeded
   60–95), engine health or the mean of sponsor competency and engine health,
   plus -12, 0 or +12 with weights 20/60/20, clamped to 0–100.
2. **Introduce.** Draw a count once from changed lines and contribution
   quality, then one type per finding from the domain mixture. After seven
   simulated days, repeated merges into the same repository, domain and
   region can raise the rate. The inspector compares the previous day to the
   daily average over the preceding six days. Steady traffic adds no risk.
   `game.simulation.burstStrengthPercent` (0–100, default 50) sets the
   maximum multiplier to `2^(percent/100)`; zero disables it. Average the
   original regions' burst scores and hold this history fixed through review.
3. **Observe.** Test detection needs both behavioral reach and an effective
   assertion. Override either percentage under `coverage[type]`. Review
   uses productive minutes and reviewer capability once per completed pass.
   Unchanged findings retain their ID, category and test tickets. A new
   revision permits a fresh review sample.
4. **Repair.** Blocking review and required test findings prevent approval.
   A surviving review-only finding does not turn a passing test red.
   A finding's remaining work replaces the rule's sampled edit duration.
   The latter still applies to requests without a finding, such as file
   failures. Agent-assisted repairs use the existing autonomous coding
   loop, supervised session slot and verification, without a clarification
   exchange or a separate factory output. Only completed, verified
   attempts can settle. If a repairer leaves, the replacement inherits
   completed work but must still acquire context and verify the patch.
   A paid fix can fail;
   failed attempts restore that finding's workload. A revision samples
   regressions from patch lines and fixer ability, never derived PR quality.
5. **Recheck.** A new head invalidates outstanding claims and votes and
   reruns configured CI. Exclude the author, the sponsor and the most recent fixer
   from independent review, like GitHub's most-recent-push rule. Earlier fixers may approve.
   Require distinct approvals on the current head (`work.requiredReviewers`
   overrides the town's `requiredReviewers`, default 1). Quorum does not
   override changes requested, conflicts, required checks, earlier floors or adoption.

| Type | Reach | Assertion | Reviewer factor | Repair factor |
| --- | ---: | ---: | ---: | ---: |
| `perf` | 35% | 65% | 55% | 85% |
| `security` | 45% | 70% | 60% | 90% |
| `correctness` | 80% | 90% | 80% | 100% |
| `ux` | 25% | 60% | 90% | 100% |
| `config` | 55% | 80% | 65% | 95% |

Only **observed findings** may affect a decision or appear in the PR
inspector. Use the aggregate ledger for experiments. Never feed hidden
quality or unobserved defects back into a developer's score.

### Repair parameters

These are **uncalibrated assumptions**, not industry benchmarks. See the
[evidence review](https://github.com/githubnext/repotown/blob/main/spec/repair-research.md),
[bounded model](https://github.com/githubnext/repotown/blob/main/spec/CityRepair.md)
and [paired experiments](https://github.com/githubnext/repotown/blob/main/spec/repair-study.md). Configure
`game.simulation.repair`; percentages below use 100 for unity.

| Setting (default) | Meaning |
| --- | --- |
| `defectDensity` 4, `sizeExponent` 0.85, `qualityExponent` 1 | Poisson mean before burst adjustment: `density * (lines/100)^sizeExponent * (1-Q/100)^qualityExponent`. Zero lines or perfect quality gives zero. |
| `dispersion` 0 | Positive integer selects negative binomial via a gamma rate mixture with this shape and unchanged mean. The lifetime cap of 64 IDs per PR, including resolved IDs, censors both tails at high rates. |
| `categories`, `sigma` 1 | Up to 16 unique `{kind, category, weight, meanMinutes}` rows; positive integer weights total 100. `category` is `maintainability` or `functional`. For arithmetic mean `m`, draw `m * exp(sigma*Z - sigma²/2)` with standard normal `Z`. |
| `componentFactor` 0.15, `couplingFactor` 0.1, `debtFactor` 1, `scopeFactor` 0.1 | Add to multiplier 1 the factors times extra components, `work.coupling/100` (default zero), affected principal divided by 600 min (cap 1), and lines divided by 500 (cap 3), respectively. Round to hundredths of a productive second, min one unit, max 10,080 minutes per attempt. |
| `blockingPercent` 80 | Independent of workload and severity. Severity 1/2/3 has weights 60/30/10. |
| `thoroughness` 100, `toolingPercent` 0 | Multiply review detection by thoroughness and `1 + toolingPercent/100`. Detection before these multipliers is skill fraction times `(0.75 + familiarity/200)`, notice fraction, 0.9 for functional or 1 otherwise, and `1-exp(-productiveMinutes/(12+lines/15))`. Cap final probability at 99%. |
| `repairQuality` unset | Override human contribution quality; normally domain competency. Successful removal probability is contribution quality fraction times repair factor fraction. `developers[id].familiarity` defaults to 50/100. Human speed percent is `40 + 0.6*skill + 0.3*familiarity` before flow and on-call capacity. |
| `budgetMinutes` 120, `iterationBudget` 3, `transferMinutes` 10 | Active repair minutes and revision thresholds, and additional preparation minutes per senior handoff. No automatic timeout, reassignment or abandonment. |
| `agentCoverage` 100, `agentSpeed` 100, `agentCost` 100, `agentQuality` 75 | Percent of findings eligible, percent of baseline edit rate, percent of normal token cost, and quality out of 100. Session briefing, checks, verification, payroll and independent re-review still apply. |

Default weights/mean minutes: maintainability includes style 25/5,
documentation 15/10, maintainability 20/25 and refactoring 15/45;
functional includes logic 15/60, integration 7/120 and architecture 3/240.
Override the rows to introduce other kinds such as testing or security.
The separate domain type above selects coverage, not cost. A finding spans
a uniformly sampled number of regions starting at a seeded region, wrapping
around the PR footprint. Comments do not mint findings or extra work.

Harm is severity, doubled for functional findings. Actual quality is
`clamp(Q + (100-Q)*resolvedOriginalHarm/(1+originalHarm) - 4*unresolvedRegressionHarm, 0, 100)`.
Observed quality is `max(0,100-4*knownUnresolvedHarm)`, initially 100
because nothing has been reported. Review changes only the observation.
Setup and verification run once per claim. A failed attempt counts as
completed work and a new allocation, not a newly generated defect.
Progress survives interruptions, but waits for recovery and task-specific
focus. No fair-service assumption can overcome permanently inadequate
staffing, zero repair ability or a missing rule. Use explicit escalation,
replacement or human intervention. There is no in-place PR split operation;
plan smaller issues before coding rather than erasing an existing head.

## Formalize a change

Write a small transition contract before tuning probabilities. For example:

| Transition | Guard | Atomic effect |
| --- | --- | --- |
| Create from template | Valid declaration, unused ID, room in town | Pin one inactive book; no owner, reservation or active board required |
| Close shared edit | Open crafting table | Discard only the draft; do not change rules, assignments, jobs or balances |
| Save enabled book | Valid definition, same ID, eligible residents, within limits | Replace this book's rules while preserving assignments, personal priorities and accepted jobs |
| Apply personal grid | Eligible resident, distinct books, valid priorities and unchanged shared rules, within limits | Replace just this person's bindings; preserve other people and accepted jobs |
| Reject a grid | Any assignment fails validation | Leave all definitions, bindings, jobs and balances unchanged |
| Disable | Pinned book | Stop future offers from this book; keep accepted terms and existing review requirements |
| Claim review | Current green head, eligible independent human, open seat, enough coins | Bind person and head, reserve price |
| Complete review | Same claim and head, still valid | Free seat, pay once, add a vote **or** request changes |
| Replace head | Revision changes | Invalidate old claim, release unearned hold, clear votes; keep earned pay |
| Resume | Working hours, no higher-priority attention request | Continue the same job and samples, not a new claim |

For a new behavior, specify the authoritative key, observations, guards,
exclusive resources, deadlines, cancellation and settlement. State which
data survives a save and which is derived. Include a counterexample such as
an old completion arriving exactly as a new head replaces it. Require
progress only under stated assumptions: an unfunded or unstaffed seat may
remain open indefinitely.

For one finite task, turn the rows into a [JSON state machine](statebyte.md).
Write a `never` pattern for the bad outcome and a `reach` pattern to show
that the intended path is possible. Check the actual events in that witness.
For an existing developer phase, edit the corresponding `*.sb.json` under
`src/engine/playbooks/` and run `npm run statebyte`. Keep time, work units, seeded
tickets, file effects and CI outcomes in the engine. Test the handoff to
the next machine in a seeded town, including a save and reload.
Use the TLA+ models below for interference or progress under fairness assumptions.

Keep decisions pure. A world update changes the matching ID sets immediately;
even recovery and failure between frames must be distinguishable. At a
deadline, validate completions in owner and seat order, publish check results
as a batch, update the calendar, then choose and reserve work once. Defer a
newly triggered round to a later simulated instant. Never use a render tick
or a loop that keeps firing until the town is quiet.

Use a versioned random key, not a shared stream. Preference depends on seed,
resident, seat, episode, head (except for alerts) and repository. Delay, work
and investigation outcome also include the winning rule ID and variable
name. Freeze those samples at acceptance. Give independent attempts separate
keys, but keep the identity of an unchanged defect. Renaming a rule can
change sampled delay or rule-based effort, not a finding's intrinsic work.
Keep IDs fixed in a pay comparison.

Check these invariants after transitions, not just at the end:

- At most one owner per seat, one personal coding assignment per resident,
  bounded sessions, no second investigation of a persistent failure.
- No stale or duplicate payment, self-approval or vote carried to another
  head. No off-duty human progress. Verification cannot count as human review.
- `issued = available + reserved + paid + expired`; reservations equal
  the sum of outstanding job prices.
- Per category for simulated outcomes:
  `initial + regressions = removed + escaped + pending` and
  `test + review = removed + knownPending + knownEscaped`. `knownEscaped`
  counts detected defects that escaped because they were nonblocking or
  found by advisory checks. Withdrawal or replacement is not repair.
  `withdrawn` and `knownWithdrawn` are subsets, not additional totals.
  Open-head defects equal `pending - withdrawn`.

In a source checkout, use `spec/CityPlaybooks.tla` for two residents, two
alerts, competing rules, tickets, cooldown, recovery and cancellation
(`Ownership`, `ClaimOnce`). `spec/CityReview.tla` abstracts two humans, two
session slots, two possible heads, two required votes and three coins
(`Ledger`, `Policy`, `Payment`, `OffDuty`). `spec/CityFlow.tla` checks
task-specific focus and recovery. [CityRepair](https://github.com/githubnext/repotown/blob/main/spec/CityRepair.md)
checks discovery, work conservation, revision continuity, merge charges and
conditional progress under fair service and bounded arrivals.
`spec/CityCoding.tla` interleaves
two developers on shared or separate files. Coding ends at submission,
independently of CI, review and merge. TLC checks phase order, progress to
submission, isolation of optional external merges and the `RequiredCI` gate
for a build-and-test workflow. `PushResult` distinguishes a flaky red
push from a deterministic failure; `PushSettles` requires a result after
the last merge. `spec/CityCheckTime.tla` checks local phase
and CI deadlines, retry accounting and progress across concurrent changes
to file count and debt. `lean spec/CityCoding.lean` proves the effects of
file growth, repayment and retries for arbitrary natural numbers.
It also checks the build prerequisite and
proves untouched-file preservation, last-writer wins and commutation of
disjoint updates for arbitrary file indexes. Represent random branches as
finite choices. Add the smallest interleaving that could break your rule,
run TLC, then reproduce a counterexample as a seeded engine test. These
models check bounded safety, not the JavaScript implementation, probability
weights, all calendar behavior or eventual completion.

If the contract requires a new engine primitive, use the
[source layout](city.md#source-layout). For a new query filter, update both
`manifest.js` and the change detection in `simulation.js`; test incremental
membership against a rebuild. For a new action, define the allowed target,
seat, hard guards and price before implementing phases, cancellation,
settlement and restore. Use the same selector for preview and execution.
Expose the reason for waiting in the inspector, not just a new animation.

## Validate in layers

1. **Exact laws.** Enumerate the 100 tickets of each distribution. For two
   independent default preference offsets, `0.2^2 + 0.6^2 + 0.2^2 = 0.44`
   ties. Otherwise equal offers give the stable first option 72%, not 50%.
   Duplicate rules for the same work share a ticket. Separately sample many
   seeds and report the count and tolerance. Do not use a frequency check
   as a proof. For one defect let `t = reach * assertion`, `r` be reviewer
   detection and `f` removal, all as fractions. With one review if needed
   and one attempted fix, `D = t + (1 - t) * r`. Removed `D*f`, known
   unresolved `D*(1-f)` and missed `1-D` sum to one. A miss is not an escape
   until merge.
2. **Deterministic replay.** Fix the engine revision, seed, IDs, data,
   definitions, bindings, settings and ordered inputs. Compare incremental
   queries to rebuilding, including equal-count target swaps. Compare
   preview to actual choices at the same instant. Reload mid-walk, in a
   meeting and during a retry; compare jobs, traces, ledgers and final
   repository state. Repeated preview, polling and reduced motion must not
   change tickets. Permute IDs separately to expose arbitration bias.
3. **Paired experiments.** Change one mechanism at a time on the same seeds
   and workload. Keep an unchanged control, try zero and high settings, and
   add a case where the mechanism cannot help. For example, disable agent
   briefing on fixed-scope issues: outcomes should be identical. Report
   absolute counts, denominators, unsubmitted issues and unfinished work.
4. **Player check.** Create a template copy and a blank design. Reopen a
   saved town before assigning either: expect one tile per ID, one empty
   table and no claims. Select a resident, close the editor, then reopen the
   tile: expect **Nobody** and no activation. Save a custom distribution,
   reopen the tile and confirm the values persist. Give two residents the same
   book; reject an invalid grid without changing either resident. Remove one
   binding mid-job and verify the accepted terms and the other person's
   priority survive.
   Inspect both a chosen and a rejected task. Distinguish waiting for someone,
   money, checks, knowledge, a repair or adoption. Resume the same board
   with `npcEditor: false` and inspect a traveling resident. No editor should
   open, and the completed jobs and payroll should match the unlocked run.

From a source checkout with Node.js 26.15.1+, Chrome or Chromium (`CHROME_PATH`
if needed), Java 17+ and the verified CI-pinned `tla2tools.jar` at the
absolute path `TLA_JAR`:

```sh
npm run build
node --test test/playbooks.test.mjs test/playbook-study.test.mjs test/serve.test.mjs
node --test --test-concurrency=2 test/playbooks.browser.test.mjs test/diagnose.test.mjs
node scripts/playbook-study.mjs
node scripts/playbook-study.mjs --bursts
(
  set -e
  cd spec
  for model in CityPlaybooks CityCoding CityCheckTime CityReview; do
    java -Xmx512m -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup "$model"
  done
)
```

### Read a paired study

`scripts/playbook-study.mjs` runs the production engine with ten fictional
developers, 20 initial PRs (14 by agents), 24 issues, 16 scenarios and the
same 16 seeds per scenario. The window is Monday 09:00 to Saturday 09:00.
These are means per run except the last column, which pools defects over
merges. The baseline uses one coin per review before bonuses, 140 weekly
coins, one required reviewer, a PR build and test workflow and a daily 09:00 meeting.

| Change from baseline | Day-one reviews | Weekly reviews | Merges | Open PRs | Pending defects | Escapes / 100 merges |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| None | 0.81 | 26.63 | 25.44 | 18.56 | 4.69 | 5.41 |
| Five coins per review | 2.69 | 17.94 | 17.25 | 26.75 | 7.06 | 3.99 |
| Five coins and 350 weekly | 2.69 | 27.44 | 26.25 | 17.75 | 5.50 | 3.81 |
| Review priority 12 instead of 5 | 2.81 | 28.19 | 26.75 | 17.25 | 5.06 | 5.37 |
| Two required reviewers | 0.88 | 29.63 | 6.69 | 37.31 | 5.81 | 0.00 |
| All suites at 90% reach and assertion | 0.75 | 24.25 | 23.81 | 20.19 | 3.56 | 2.10 |

Five coins attracted earlier reviews but used 138.75 of 140 coins on
average, versus 106.00 at baseline. Increasing only the budget left the
merge count unchanged; raising both changed it. Two reviewers produced no
observed escapes here but left 37 PRs open. Stronger tests increased actual
removals from 3.31 to 5.38 per run. Compare removals and pending work before
calling a lower escape count an improvement. These are sensitivity examples,
not a recommended policy or a forecast of developer productivity.

The JSON includes scenario overrides (`cases`), individual `runs`, `means`
and paired `comparisons` against baseline. `interaction` is the effect of
raising review pay at 350 weekly coins minus its effect at 140. For merges
that difference is +9.00 per week (95% bootstrap interval +8.06 to +9.94).
Each of 1,000 deterministic resamples draws whole seed blocks across policies
and recomputes the pooled escape rate. `n` counts matched seeds, not PRs.
Missing durations are excluded, not zero. A rate without merges is `null`;
intervals are `null` with fewer than two observations or an undefined draw.

- `medianHours` and `p95Hours` measure elapsed time from Monday 09:00 to
  the first completed review of each **initial** PR, including nights and
  time blocked. They exclude `unreviewed` PRs; `cappedHours` instead
  averages all 20, counting each unserved PR as 120 hours. Later submissions
  contribute to weekly throughput, not this cohort.
- `busiestShare` is the largest share of all completed reviews by one
  resident. `revisits` counts personal claims A–B–A within one hour, excluding
  delegated work; inspect the trace before calling a return a mistake.
  `cancelled` counts abandoned claims, not completed tasks.
- `exhaustedHours` measures time until available payroll first hits zero,
  including reservations. `payrollBlocked` and `idleWithOffers` count idle
  residents with insufficient funds or a selectable offer at noon each
  workday (50 observations). Expensive offers can be blocked before zero.
- `noBudget` checks starvation. In `delayedReviewers` only Ada can take
  reviews until Tuesday 09:00; `recoveryHours` measures time from then to
  the first completed review by a returning teammate.

Replay an individual case with `node scripts/playbook-study.mjs --trace review-0 --case higherPay`.
Match the checkout and local changes. Inspect the claim's score components,
sampled alternatives and rejections, available coins and eventual settlement.
The trace follows events throughout the week, not just the inspector's tail.

### What if Waypoint places the backlog?

Two runs per seed add the same Waypoint PM with only `town.place`.
In `waypointPreplaced`, all 24 issues already have lots. In `waypointBacklog`,
they start unplaced. Waypoint places them without assigning them. The same
ten developers can review the 20 existing PRs while they wait for new work.

| Mean per simulated town | First-day submissions | First-day reviews | Five-day submissions | Five-day merges |
| --- | ---: | ---: | ---: | ---: |
| Already placed | 20.44 | 0.81 | 24.00 | 25.44 |
| Placed by Waypoint | 8.75 | 5.00 | 24.00 | 27.00 |

The staged backlog shifted the first day toward reviews. Both groups
submitted all 24 changes by Saturday. The difference in merges, including
initial PRs, averaged +1.56, but the paired 95% bootstrap interval includes
zero (-0.25 to +3.38). This compares when work becomes available, not
having a PM versus having none. Inspect the study design and run matched pairs with
`./repotown studies describe waypoint-placement` or `./repotown studies results 2026-12-14-waypoint-placement`.

### Search review policies

For the game AI literature, metric definitions and three follow-up studies,
see `spec/npc-tuning.md` in the source checkout. Run
`./repotown studies list` before starting a new study. See
`spec/experiments/README.md` for historical archived records and reproduction.

For bounded neural preferences, use the [policy validation lifecycle](policy.md).
It captures alternatives **after** the same eligibility and willingness checks,
keeps complete towns together and tests behavior against the utility policy
and simpler models. A trained checkpoint cannot activate a playbook.

Run `node scripts/tune-playbooks.mjs` for an offline search. Policy IDs are
`weeklyCoins-reviewCoins-reviewPriority`. Each method evaluates ten policies
on the same eight training seeds. They share five starting policies including
the baseline. Random search samples without replacement; evolutionary search
changes one setting of a current non-dominated policy at a time.

The frontier keeps policies where no other candidate delivers at least as
many merges with no higher `cappedHours`, `escapesPer100` or `paid` and
improves at least one of those measures. Missing objectives disqualify a
candidate. Approval, accounting and claim violations stop the experiment.
The combined frontier and baseline are frozen before `validation` runs on
eight new seeds per workload: standard, no delegation, delayed reviewers
and slow, flaky CI with more conflicts. Inspect each workload separately.
The intervals describe sampling variation, not a guarantee after searching
many policies. Use fresh seeds if you tune again using these results.

No search result changes player towns. Before adopting a setting, compare
it with the baseline in synthetic play sessions, alternating which comes
first. Ask players to predict the next task, explain the choice, and redirect
the resident. Record successful redirections, perceived control and enjoyment
separately from simulated throughput.

### Study change bursts

Use `--bursts` for a separate seven-day warm-up and five-day experiment.
Compare `stats.defectiveMerges / stats.managedMerges` (fraction of modeled
merges with any surviving defect) with ledger escapes per 100 modeled
merges (counts every surviving defect). Neither measures outages. The
study reports null for rates without exposure. See `spec/change-risk.md`
in the source checkout for the research, formula and paired comparisons.

### Model an outside community

By default only residents and PMs create work. To model an open repository,
set `game.simulation.community`, for example
`{ "issuesPerWeek": 6, "pullsPerWeek": 8 }`. Outside contributors file issues
and open small PRs at any hour, as two seeded Poisson processes. Most appear
once (`newcomerPercent`, default 50); returning contributors are drawn in
proportion to past contributions. Their PRs carry `work.authorId:
"contributor-N"` and need the same checks and resident reviews as any other
PR. The engine never reviews or merges them. If no review or repair revision
arrives within the author's patience (0.5–1.5 × `patienceHours`, default
336), the author closes the PR. After each outcome a contributor stays
active with `mergedReturnPercent` (default 50) or `unmergedReturnPercent`
(default 25).

Optionally set `issueHourlyPercent` and/or `pullHourlyPercent` to arrays of
168 integer percentages (0–1000), starting Monday 00:00 UTC. Each entry
scales the corresponding baseline hourly arrival intensity; 100 is unchanged
and 0 sets the intensity to zero. Arrival times round up to a second and are
processed on board steps, so an event can appear just after an interval ends.
The resulting expected weekly total
is the baseline rate times the mean percentage divided by 100. These profiles
are scenario hypotheses, not calibrated populations or inferred working hours.
Omitting them preserves the original stationary arrival process.

Read `world.playbooks.community()` for arrivals, one-time and returning
contributors, abandoned and unanswered PRs and first-response hours. In the
perf probe, pass the setting with `--policy`; rows then add outside merges,
`abandonShare`, `responseHours` and `oneTimeShare`. Every row reports
`heroShare`, the share of merges by the most prolific fifth of authors.
Compare abandonment with response time: impatient authors censor slow
responses. See `spec/community-model.md` in the source checkout for the
literature, gaps and a paired study.

### Model software adoption

Start with [the synthetic Atlas town](https://github.com/githubnext/repotown/blob/main/public/examples/adoption.json)
in a source checkout. Load its JSON as the town configuration, or add
this to `game.simulation` in a town with assigned playbooks:

```json
{
  "adoption": {
    "population": 10000, "initialActive": 500,
    "mode": "hybrid", "mechanism": "network",
    "changes": [{ "target": "export-issue", "capability": "export", "effect": "feature" }]
  },
  "community": { "issuesPerWeek": 3 }
}
```

Use a real issue, PR or feature ID from your town for `target`. A merge
changes the next build, not the experience of current users. Watch the
release or airport rollout, then wait for the next board midnight.
`adoption: {}` uses only experience-driven reports; `hybrid` adds scheduled
arrivals and `exogenous` keeps only those arrivals. Choose `bass` for
imitation by cumulative reach, `network` for influence by active peers
and reputation or `independent` to remove imitation. Omit `adoption` to
disable the model. Enabling it also supplies the organization and outside
contributor models if not configured separately.

Open **Product adoption** (`?dashboard=repotown.adoption:overview`).
Compare **Users** with **Demand**: if churn rises without reports, check
unmet needs, satisfaction and failures before assuming the team caught up.
Choose an open report or PR and **Inspect in town**, or select the **User
demand** minimap layer. In **Decisions**, choose a resident to improve
`documentation`, `onboarding`, `support` or `infrastructure`. Each takes
two hours of resident time before it helps. Compare the queue and review
time with a town where that resident kept coding. `features` favors
requested capabilities by unmet demand, `reliability` favors fixes and
compatibility, and `balanced` removes the bonus. `rapid` and `conservative`
set daily and weekly package releases. Airport deployments still obey
their own workflows and gates.

The equivalent editor call is `world.playbooks.product("support", "pip")`.
Delegate through a rule with `"stewardship": { "action": "support",
"everyDays": 7 }`. Read `world.playbooks.adoption()` for a detached
snapshot, not the [factory ledger](city.md#ai-credits-economy). Run
`/studies run price-of-success` for matched scenarios. See the source
checkout's [model specification](https://github.com/githubnext/repotown/blob/main/spec/empirical/adoption.md)
for units, caps, assumptions and replay limits.

### Invest in community health

Omit `organization` for the existing arrival model. For a synthetic town
with assigned playbooks, add this to `game.simulation`:

```json
{
  "community": { "pullsPerWeek": 6, "patienceHours": 72 },
  "organization": {
    "maintainers": ["ada"], "dormantDays": 30, "exitPerTenThousand": 3,
    "mentorMinutes": 60, "documentMinutes": 90, "halfLifeDays": 90
  },
  "reviewerPolicy": "distribute"
}
```

Use resident IDs from the town. `lifecycle`, `knowledge`, `memory`, `social`
and `reputation` default to true inside `organization`; turn each off separately.
Lifecycle lets outside authors reply to questions and revise their own PRs
after actionable feedback. A new head still needs checks and review. A failed
check alone does not give the contributor hidden information. Only an active
author can abandon their own PR. Dormancy or departure leaves the PR open
for maintainers to review, merge or close.

At merge, each person who fixed a confirmed finding gets maintenance credit
once, even if someone else pushed the final revision. Only affected components
retain the fix as a knowledge source.

Start with the **Community health** dashboard. Inspect a sole owner and a
component, then mentor a second resident or document it. Compare the time
other work waits with the backup's retained knowledge. In JavaScript:

```js
const board = world.playbooks;
const { components, actors, metrics } = board.organization();
const path = components[0].path;
board.intervene("mentor", "ada", { path, recipient: "bea" });
```

Use `document`, `decision`, `example`, `investigate`, `read` or `ai-onboard`
with `{ path }` instead. A participant can only join one project at a time.
Resident participants must be present in the town; outside contributors
can join as learners. New hires do not inherit a former resident's history.
`invite` requires two PRs and a merge; `promote` requires an invitation.
`resign`, `depart` and `reengage` are distinct: only dormant participants can
return. These calls take just the action and actor ID. They never grant GitHub
permissions. Inspect `projects`, `invested` (person-seconds), `history`
(weekly), `metrics.cohorts`, `metrics.survival` and `metrics.criticalDependencies`.

To hand off the repeated decision, add this sibling of `action` to the
`simulation.rules` rule in a copy of **Review open PRs**, then assign it:

```json
{ "stewardship": { "action": "mentor", "prefer": "unanswered", "everyDays": 2 } }
```

`prefer` adjusts the bid: `unanswered`, `expert`, `apprentice` or `reputation`.
`action` can instead be `document`, `read`, `ai-onboard`, `investigate`,
`transfer` or `succession` (teach a resident without a recent review on
that path). On code or delegate rules use `request-expert` to request a
review when a PR opens based on past path reviews and confirmed findings.
The request uses the existing reviewer avatar bonus, not a vote or a gate.
Maintainers can choose `invite`, `promote` or `reengage`.
Use an action, preference or both. The action has a per-actor cooldown
(default seven days); without a suitable participant or component, normal
work continues. To delegate an issue, a PM `assign` action can set
`assignment` to `apprentice` or `reputation` instead of `load` or `available`.
The source checkout's `spec/empirical/community-resilience.md` explains
assumptions and replay. A useful comparison is **Departure** vs **Succession**.

### Why these mechanisms

The design borrows [event-driven observation](https://dev.epicgames.com/documentation/unreal-engine/behavior-tree-in-unreal-engine---overview?lang=en-US)
and separates [behavior selection](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter04_Behavior_Selection_Algorithms.pdf)
from [utility scoring](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter09_An_Introduction_to_Utility_Theory.pdf)
and execution. [Software engineering flow](https://doi.org/10.1145/3611643.3616263)
and [task resumption](https://ieeexplore.ieee.org/document/5090030) motivate
opportunities and recovery rather than a permanent speed bonus.
[Workspace awareness](https://ieeexplore.ieee.org/document/5928359) motivates
sharing observable work, and [supervisory fan-out](https://doi.org/10.1145/985692.985722)
and [reorientation costs](https://scholars.duke.edu/individual/pub1108409)
motivate finite attention. The numbers above are synthetic assumptions,
not measurements from these sources.

## Study task decomposition

In a source checkout, play **Agent Swarm** with `node scripts/agent-swarm.mjs`.
Compare the same objective with one agent and many small issues. Inspect
the revealed dependencies, choose the critical chain, grouping, review
route and WIP cap, then choose concurrency on a different objective.

For a paired run use `extensionDesign("decomposition")` and the ordinary
playbook study runner. `game.simulation.objective` is opt-in; declare
matching issue IDs and regions and explicitly enable implementation,
review and repair playbooks. Inspect `world.playbooks.snapshot().objective`
for input heads, evidence, slack, cost and join status. The
[ODD+D](https://github.com/githubnext/repotown/blob/main/spec/empirical/decomposition.md) specifies the schema,
assumptions and limits of inference. Do not count child merges as parent value.
