# Author a RepoTown `contributes` extension

Start with a player action and an observable result. Extend the existing UI
with JSON rather than copying the built-in HUD or editing the renderer.

For NPC behavior, author a separate [playbook](playbooks.md). Its
`simulation.queries`, `simulation.metrics` and `simulation.rules` use
the same `contributes` shape but belong on individual playbook tiles, not
in `extensions` or `viewer.ui.install`. The empty **+** table offers a
blank design and five templates. Select a resident to assign playbooks.
`craft.recipes` offers workflow presets; it does not assign work to residents.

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
| Show worker-computed analytics | `dashboards` | TownSignal JSON `view`; see [dashboards and metrics](#dashboards-and-metrics) |
| Collect bounded historical samples | `metrics` | `view` with scalar aggregate SQL `query`, simulation-time `interval` and sample `capacity` |
| Show a persistent objective and next step | `hud.widgets` | [Goal card](#show-a-goal-card) with progress, guidance and an optional host action |
| Show the current town event in the footer | `hud.widgets` | `ticker` with `label`, `value` and optional `visible` bindings to `eventText` and `eventTime`; see [Advisor ticker](city.md#ui-extensions) |
| Notice a warning when a condition holds | `alerts` | `widget` of type `badge` |
| See where work is on the existing Map | `minimap.layers` | `layer` with `name` and either `picker` or a [map query](city.md#minimap-layers) |
| Trace relationships on town streets | `city.layers` | [Layer](#connect-buildings-with-city-layers) with a name and relation types, a flow label or explicit connections |
| Replace a building or terrain mesh | `city.tiles` | [Tile geometry](#design-a-tile) with `view.kind` and WebGL `draws` |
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
`timeseries` or `table`) and one or more `targets`. Each `refId` must be
unique within its panel. Put formatting and field bindings in `options`.
Use `options.columns` to select and order display columns in a table;
without it, the table can also show the `id` returned by a row query.
Use RepoTown SQL, not Grafana macros or datasource configuration. See the
[dashboard spike](../../../spec/dashboard-spike.md) for limits and field aliases.
The complete [community example](../../../public/examples/community-dashboard.json)
contains a filter, stat panels, a time series and tables.
IDs are namespaced as `extension-id:contribution-id`; an extension may
contribute multiple dashboards. SQL runs in the UI worker, not in the renderer.

Dashboards always open as compact graphs docked beside the town, like the
minimap, so the player can keep panning, zooming and selecting. There is no
full-screen view. Consecutive stats sit in pairs and other panels span the column, in
array order; charts stay short and panel descriptions appear
as tooltips. The title is a disclosure toggle, like the minimap's, that
collapses the dashboard to its title and expands it again. Each dashboard has a
named HUD toggle on its `dock` side (`"left"` or `"right"`, the default).
Select another toggle to switch dashboards, or use the active toggle or Escape
to close it. The time-range slider steps through 5 minutes, 1 hour, 6 hours
and 1 day of simulation time, plus the current range if it differs from those
presets. Fixed-axis dashboards do not show the slider. Keep dashboards to a few stats, short
charts and small tables.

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
active. Read-only diagnostics support `dashboards`, `dashboard`,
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

Preferences contains `language`, `lighting` and `issueLabels` (the label picker
in new and existing issues). Audio contains `sound`, `music` and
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
choose `mona` or `ducky`.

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

Use `city.tiles` to replace geometry, not to add an entity, reserve space,
change routing or start work. For example, save this **view** as `pine.json`
to replace each group of trees with one four-sided evergreen:

```json
{
  "kind": "trees",
  "draws": [{
    "mode": "TRIANGLES", "tone": "accent",
    "vertices": [
      -0.3, 0, -0.3,  -0.577, 0.577, -0.577,  0.7, 0.7, 0.7, 1, 0,
       0.3, 0, -0.3,   0.577, 0.577, -0.577,  0.7, 0.7, 0.7, 1, 0,
       0.3, 0,  0.3,   0.577, 0.577,  0.577,  0.7, 0.7, 0.7, 1, 0,
      -0.3, 0,  0.3,  -0.577, 0.577,  0.577,  0.7, 0.7, 0.7, 1, 0,
       0, 0.85, 0,     0, 1, 0,               1, 1, 1, 1, 0
    ],
    "indices": [0,4,1, 1,4,2, 2,4,3, 3,4,0]
  }]
}
```

### Preview before installing

With a [local preview](design.md#modify-the-engine) and Chrome, compare
the installed mesh to the draft. Substitute your server's port:

```sh
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?demo' city town tile kind=trees --out original.png
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?demo' city town tile --tile pine.json --out pine.png
```

In an open tab, call `repotown_city_query` or `RepoTown.query("town", query)`
with `{"what":"tile","kind":"run","state":"failure"}` for a synthetic
sample, or `{"what":"tile","ref":"#2"}` for an actual building. Add `tile`
with the draft **view object** to either query, or pass just `what` and
`tile`. The selector must match. The result includes a 512 × 512 PNG
`dataUrl`, triangle and line counts and the winning `extension:id` (null
for drafts). The CLI saves the PNG and prints metadata instead. The sample
uses the viewer's theme and angle in daylight with still effects and no
sprites, labels or neighbors. It never installs the draft, moves the camera
or steps the world. Scenery samples include the grass base.

To install, use the same view object as `pine` below. Inspect the result
in the town at normal zoom as well as in isolation.

```js
const handle = viewer.ui.install({ version: 1, id: "team.forest", contributes: [
  { id: "pine", point: "city.tiles", view: pine }
] });
// handle.dispose() restores the previous design.
```

### Tile JSON and WebGL layout

- `kind` is one of `hall`, `issue`, `scan`, `advisory`, `feature`, `pull`,
  `run`, `deployment`, `release`, `agent`, `memory`, `dependency`, `portal`,
  `planetarium`, `playbook`, `meeting`, `queue`; the free-lot base `grass`;
  scenery `lawn`, `trees`, `meadow`, `garden`, `parking`; or map terrain
  `open`, `park`, `water`, `plaza`. The `open` prefab uses the unzoned
  [lot style](#theme-lots) or seeded scenery over grass. The `park` prefab
  uses `trees` over grass. Replacing either replaces the whole lot.
  Water and plazas cover a full 2 × 2 block.
- For buildings, narrow by `state` and/or `ref` (exact entity ID). Last
  matching entry wins in installation and manifest order. Use each selector
  once per extension. Reload keeps its position; a rejected reload keeps
  the previous geometry. Each contribution replaces the whole tile.
- `draws` holds 1–64 batches. `mode` is `TRIANGLES` or `LINES`. Supply
  interleaved `vertices` as a flat array of **11 floats per vertex**.
  Omit `indices` for `drawArrays` order, or supply zero-based unsigned
  integer indices as for `drawElements`. The renderer expands the indices
  into the existing city buffers and appends `aBorn` at placement. Submit
  whole triples or pairs, up to 93 vertices and 1,024 indices per draw,
  2,048 emitted vertices in total, within the [manifest limits](city.md#ui-extensions).

| Float offsets | Shader attribute | Values |
| --- | --- | --- |
| 0–2 | `aPos` | X and Z from −0.5 to 0.5 about the lot center; Y from 0 (base) to 1 (roof). Terrain is one unit tall. The viewer scales to the footprint and height, fits PRs to their storey, and repeats feature geometry at the lobby and roof when floors intervene. |
| 3–5 | `aNor` | Unit surface normal XYZ, Y up. Duplicate shared positions for sharp edges. |
| 6–9 | `aCol` | RGBA in 0–1. Any alpha below 1 routes the draw to the translucent triangle pass. Lines must be opaque. |
| 10 | `aGlow` | 0 shaded, 1 unlit, −1 night lamp. Values 2–3 use water lighting from shaded to unlit. |

Multiply vertex RGB by a theme `tone`: any [lot tone](#theme-lots), `bg`,
`fg`, `muted`, `line`, `ground`, `road`, `building`, `roof`, `park`, or
`state` for the current status color. White preserves the tone. Optionally
blend the tone first with `"mix":{"tone":"fg","amount":0.2}` (amount 0–1).
Keep state cues recognizable without color. No custom shaders or scripts.

See the [built-in manifest](../../../src/engine/ui/tiles.json) (`repotown.tiles`).
The airport and portal use indexed draws. For data-dependent structures
and seeded scenery, `prefab` instead of `draws` selects the corresponding
engine generator by its exact kind. To keep a built-in animation on a
replacement mesh, set `effect` to the matching kind: `portal`, `deployment`,
`dependency`, `pull`, `run`, `agent` or `memory`. Omit it for static geometry.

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

Lot kinds are `issue`, `agent` and `task`. Supply `label`, `icon` (Octicon or
`copilot`), `hint`, `aboutLabel` (issue with a selection) or `cloudHint`
(cloud task). The host selects eligible actions and runs them.

The first matching `issue.templates` entry wins, newest extension first,
then manifest order. Match a building kind and optional `state`, a pull's
`healthBelow` (exclusive), or `person`. Use `{label}` for literal item text
in `title`, `body` or `aboutLabel`. The optional plain-text `body` defaults
to empty and is limited to 4000 characters, as is the result after replacement.
In live towns the existing related-item reference is retained and counts
toward that limit. Suggest up to eight `labels` and an `assignee`
(`mona`, `ducky`, `copilot`, `avatar` for a person or `engine` for an agent).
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
  even when it has zero matches. Aliases help both autocomplete and `/clover`
  Town Guide ranking; they do not create slash commands.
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
