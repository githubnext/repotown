# Workspace panels: opening, comparing and arranging

Status: **proposal**, not implemented. This PR changes no runtime behavior.

## Recommendation

Add a permanently labeled **Workspace** launcher with separate **Dashboards**
and **Projects** sections. Opening an item adds an independent, non-modal
panel; it never replaces another open item. Start with two dock columns,
optional floating panels, and explicit arrangement commands. Keep the town
visible and interactive. Do not start with a general-purpose desktop window
manager or require players to discover dragging.

The primary task is: "Watch community throughput and delivery health while
moving an issue on the project board." Success means all three remain open,
their identities and controls remain visible, and the player can recover a
useful layout without closing and reopening them.

## What exists today

The implementation explains the one-panel limit; it is not an analytics
registration limit.

| Evidence | Consequence |
| --- | --- |
| [`dashboard-overlay.js`](../src/engine/ui/dashboard-overlay.js) creates one dialog, one `selected` ID, and one set of filters, panels and status. `openDock()` and `configure()` replace its contents. | Opening a dashboard or project displaces the previous one. |
| `updateButtons()` puts named item toggles in the footer; clicking the selected toggle closes it. `view.js` labels their group "Dashboards and projects". | There are already named entry points, but no visible workspace-level explanation of opening, arranging or recovering panels. This is a discoverability hypothesis, not a measured usability result. |
| The title collapses a dashboard but closes a project; full-size and Escape behavior are also handled by the overlay. | Similar-looking panels have different lifecycle controls. |
| [`panel-drag.js`](../src/engine/ui/panel-drag.js) already drags headers and snaps near panel and viewport edges. Positions live in an in-memory map. | Reuse the gesture and snapping math, but snapping is not yet a persistent dock layout. |
| The overlay writes one `dashboard` or `project` plus dashboard filters to the URL. | The address cannot describe a multi-panel workspace today. |
| Contextual dashboards follow the selected town item; analytics requests are serialized and bounded. | Multiple panels must not imply independent contexts, unlimited queries or guaranteed synchronized snapshots. |

The [dashboard spike](dashboard-spike.md) documents the underlying analytics
experiment and limits. Its original "no full-screen view" description predates
the current overlay's full-size control; current code is the interaction baseline.

## Game research and design implications

Research date: 2026-12-19. These are first-party descriptions of shipped or
announced features, not comparative usability studies. Claims below were
checked against search-index excerpts; direct page fetches failed DNS resolution
in this environment. No claim is made that these patterns improve RepoTown
until tested with players.

| Source and observed pattern | Apply to RepoTown | Do not copy |
| --- | --- | --- |
| EVE Online, [Improving Photon UI](https://www.eveonline.com/news/view/improving-photon-ui) (2022-11-24): multiple Overview windows allow players to tailor tactical information. [User Interface - Tips and Tricks](https://support.eveonline.com/hc/en-us/articles/7264100568220-User-Interface-Tips-and-Tricks) describes moving an Overview tab into its own window, edge snapping, compact mode and moving snapped windows together. | Simultaneous data views are a first-class task, not just faster switching. Provide real side-by-side panels and predictable edge targets. | Hidden modifier-key gestures as the only arrangement method; compact mode that removes essential identification or controls. EVE's Overview is not a RepoTown dashboard. |
| World of Warcraft, [Get Into the Grid of Things with the Updated UI and HUD](https://worldofwarcraft.blizzard.com/en-us/news/23837944/get-into-the-grid-of-things-with-the-updated-ui-and-hud) (2022-10-25): Edit Mode is reached through the game menu; elements can be moved and configured, and named layouts saved and shared. | A labeled arrangement entry point, visible targets and recovery matter as much as drag mechanics. Remember the player's arrangement. | Requiring an Edit Mode for ordinary opening or closing; named layout libraries and sharing in the first version. This is HUD customization, not evidence for tabbed data-panel docking. |
| Factorio, [Friday Facts #400 - Chart search and Pins](https://www.factorio.com/blog/post/fff-400) (2024-03-01): search results have visible pin buttons as well as a shortcut; a list below the minimap exposes pins for editing and removal. Pins are player-specific. | Pair contextual shortcuts with a stable, inspectable list. Make open views and their state visible in one place; keep layout local to the player. | Treating map pins as dockable windows, or introducing a second meaning for "pin". This evidence supports discovery and recall, not docking. |

The synthesis is **an explicit launcher plus lightweight docking**: EVE's
concurrent views, Warcraft's visible arrangement controls, and Factorio's
stable list. The recommendation is a design judgment, not a feature copied
wholesale from any one game.

## Opening and finding panels

**Workspace** stays visible in the HUD, including repository overview.
Its popover contains a search field, Dashboards and Projects sections, and
an Open panels section. Each entry has a type icon, full name and textual
state: Closed, Open, Collapsed or Hidden in tabs. Empty sections explain
that none are available; they do not imply that content is loading forever.
Show a count in the launcher, for example "Workspace (3 open)".

Selecting a closed item opens it without closing or changing any other
panel. Selecting an open item reveals its tab, expands it if collapsed,
raises it if floating, and focuses its heading. **Opening never toggles
closed.** Closing is an explicit panel action, also available in the
Open panels list. Return focus to the invoking entry when it still exists,
otherwise to Workspace.

Existing contextual entry points should use "Open dashboard" or
"Open project" and the same open-or-reveal operation. Show a one-time,
dismissible hint in the launcher: "Open several views. Use Arrange or drag
a panel heading to place them." No required tutorial or hover-only instruction.

## Arrangement model

Use one instance per `(kind, contribution ID)` per viewer. A dashboard
contains chart/table/stat panels; the new workspace panel wraps the entire
dashboard, not each chart. Project card dragging keeps its existing meaning
and never rearranges workspace panels.

```text
+-----------------------------------------------------------------------+
| Town HUD                         [Workspace (3 open)] [Arrange]        |
+------------------+-------------------------------+--------------------+
| Community        |                               | Delivery health    |
| [Collapse] [More]|       Interactive town         | [Collapse] [More]  |
| throughput chart |                               | checks and traffic |
|                  |                               +--------------------+
|                  |                               | Sprint project     |
|                  |                               | [Collapse] [More]  |
|                  |                               | Todo | Doing | Done|
+------------------+-------------------------------+--------------------+
| Map / legend / ticker remain reachable                                |
+-----------------------------------------------------------------------+
```

This is a low-fidelity proposal, not an After screenshot or implemented UI.
Panel headers also include a named Close action; More contains placement
and focus-view commands. Use Primer/Octicons and existing `--ui-*` tokens,
not new game-specific chrome, gradients or a new accent palette.

| Action | Specified result |
| --- | --- |
| Open first panel | Use its declared dock side as a preference, defaulting right. A project may use a wider column if space permits. |
| Open another | Add it vertically to that column if all panel bodies can retain 180 CSS px of height; otherwise use the other side if it fits. If neither fits, add an active tab in the preferred column and announce where the earlier panel remains. Never silently close or evict it. |
| Drag a heading | Show labeled Left, Right, Stack and Float targets with a preview rectangle. Left/Right moves to that column, Stack makes a tab group with the targeted panel, Float uses the released position. Escape cancels without changing layout. |
| Use panel More | Offer Move left, Move right, Float, Group with another panel, and Focus view. These perform the same operations without dragging. Group selection names the target panel. |
| Resize | Column separators and stacked-panel dividers are draggable and keyboard-adjustable. Floating panels have a resize affordance and a Size menu with Small, Medium and Large presets. Clamp to available space. |
| Collapse | Retain a title strip and location; do not close the panel. Dashboards and projects behave alike. |
| Focus view | Temporarily fill the workspace with one panel, leaving Workspace reachable. Escape or Restore returns the previous arrangement and focus. Other open panels remain listed. |
| Arrange | Offer Tile open panels, Stack on right, and Reset positions. Tile distributes panels to the shorter fitting column; ties use the preferred side, then right. Overflow becomes tabs. Stack makes one right-hand tab group. Reset positions reapplies default placement in open order. None closes a panel or changes filters. |

Docked panels reserve space rather than covering the town's input area.
Floating panels can overlap the town, but not strand their headings or
Workspace offscreen. Bring a floating panel forward on focus or pointer
interaction, not only after dragging. Do not let canvas gestures start from
panel controls or content.

At full scale, retain at least 320 CSS px for the town, 280 CSS px per dock
column, and 8 CSS px gutters. If this cannot fit, use one dock column;
if a column plus town cannot fit, show a single tabbed panel surface with
an explicit **Town** tab. All open items remain in Workspace. These are
initial usability parameters, not measured optimum sizes. Project boards
scroll horizontally inside their panel rather than forcing the viewport wider.

Viewport shrink temporarily adapts the layout and clamps floating bounds;
growing it restores the saved arrangement unless the player rearranged
while narrow. Never require offscreen dragging to recover a view.

## State, accessibility and lifecycle

Keep a small viewer-owned layout model: open-order keys, left/right stacks
and tab groups, active tabs, collapsed state, floating bounds, and the
temporarily focused key. Render each open entry through its own panel
controller with its own heading ID, request cancellation and error state.
The host owns focus restoration; refreshing one panel never steals focus.

Remember placement and open entries locally, scoped to a stable town/scenario
identity and viewer slot. Do not use an ephemeral diagnostic ID as the
persistence key or write player layout into shared simulation state.
Persist layout metadata only, not dashboard results, project contents or
filter values. Storage failures produce a visible "Layout won't be remembered"
notice and leave in-session arrangement working. Reconcile missing
contributions with a named notice and remove only those layout entries.

Retain an explicit single-item URL as an open-or-reveal request applied
after local layout restoration; other local panels stay open. Time range and
variables in that URL apply only to its named dashboard. Do not continuously
rewrite the URL as the workspace changes. Multi-panel share links and
independently filtered duplicate instances are deferred; no legacy format
migration layer is proposed.

Contextual dashboards continue to **follow selection**, with that phrase and
the selected entity's name visible in the header. Selection changes update
all applicable contextual panels. If the selection no longer matches,
retain the panel's position and show "Select a [kind] to view this dashboard"
without querying a stale target. Pinning independent entity contexts is
deferred because the current worker selection is viewer-wide.

All commands must work with keyboard and touch, not just header dragging.
Use non-modal named regions, real buttons, visible focus, and tablist/tab/
tabpanel semantics only for actual tab groups. Separator arrows resize in
10 CSS px steps within announced bounds. Escape first dismisses a child menu,
then cancels an active drag or restores Focus view; otherwise it closes only
the focused panel. It must not close unrelated panels or pause the simulation.
Closing a project panel must not be confused with closing a GitHub project.

Keep controls reachable at 200% zoom. Use labels and shapes alongside state
colors; verify dark, light and forced-colors rendering against the
[branding guide](../skills/repotown/references/branding.md). Reduced motion
removes docking transitions, not simulation work. Announce placement and
tab overflow once per player operation, not on every data refresh.

Refresh only expanded, visible dashboard panels; inactive tabs and collapsed
panels retain their last result and request a fresh snapshot when revealed.
Metric collection remains governed by the existing analytics runtime,
independent of workspace visibility. Preserve worker serialization, cache
sharing and registration/query limits; do not increase budgets merely to
open more windows. Coalesce each visible panel's refresh, cancel on close,
and reject late responses after removal or reload. Compare snapshot revision
and simulation time explicitly; concurrently visible charts are not promised
an atomic cross-dashboard snapshot.

## Implementation sequence and boundaries

1. Extract the current overlay's rendering/lifecycle into per-panel controllers
   and add the viewer-owned workspace host. Preserve project permissions,
   card actions, delivery integration, worker validation and failed-reload
   behavior. Replace singleton assumptions in `view.js`, including containment,
   contextual activity, project status, refresh and teardown.
2. Introduce the launcher and explicit open/reveal/close semantics. Support
   multiple dashboards, multiple projects, and mixed combinations before
   adding floating or persistence. Update navigation/action diagnostics to
   report each panel's identity, visibility, placement and focused state.
3. Add columns, tabs, placement menus, drag previews, resizing, responsive
   recovery and local persistence. Reuse snapping mechanics from
   `panel-drag.js`; do not maintain a second competing drag owner.
4. Run the acceptance tasks below, tune defaults, then update the engine
   manual and dashboard spike to describe shipped behavior.

This proposal does not add a docking dependency, alter TownSignal definitions,
enable NPC playbooks, change GitHub project semantics, or automatically act
on the player's behalf. Existing `dock` declarations become initial-placement
preferences rather than permanent restrictions. Recursive splits, tear-off
browser windows, custom named layout libraries, chart-level docking,
layout sharing and multiple contexts for the same dashboard are non-goals
for the first implementation.

## Alternatives and tradeoffs

| Alternative | Decision |
| --- | --- |
| Only add a dashboard selector or tabs to the existing dialog | Reject as the primary model: improves switching, not simultaneous comparison. Keep tabs as an explicit grouping and small-screen fallback. |
| Open every view as a freely positioned floating window | Reject as the default: creates occlusion and recovery work before a new player understands the town. Retain Float as an intentional choice. |
| A full IDE-like recursive split/docking tree | Defer: flexible, but introduces nested targets, minimum-size conflicts and persistence complexity. Two columns, stacks and tabs cover the initial task. |
| A separate pause-and-edit layout mode | Defer: arranging a data panel should not interrupt observing a running town. Use Arrange commands and transient drop previews. |

## Acceptance and evaluation plan

These are **future implementation gates**, not results from this design PR.
Use a local synthetic town containing at least two dashboards and two projects.

| Task or failure case | Observable gate |
| --- | --- |
| New player opens Community, Delivery health, then Sprint project | Three independently open entries; both dashboards and the board simultaneously visible at 1440 x 900 after Tile. No replaced content or lost filters. |
| Repeat Open on an existing view | Same instance is revealed and focused; no close, duplicate, filter reset or layout reset. |
| Arrange and recover | Keyboard-only and pointer-only runs can move left/right, group, float, resize, collapse, restore, close one, and reset positions without affecting the others. |
| Project interaction | Card moves still honor permissions and labels; dragging a card never docks its board. Closing a panel changes no repository/project data. |
| Resize and reload | At 1440 x 900, 1024 x 768 and 390 x 844, and desktop 200% zoom, no unreachable heading or control. Narrow overflow uses visible tabs. Reload restores supported local layout; an explicit item link reveals only its named item without clearing other opens. |
| Context, errors and removal | Selection-following label stays accurate. Invalid selection shows a placeholder; failed queries/reloads stay local to their panel. Removing one contribution or closing during a request cannot overwrite another panel. |
| Performance and simulation | Measure baseline versus two and four visible dashboards on the same seeded town. No concurrent worker requests, unbounded queued refreshes, background-tab refreshes or worker-budget increases. Report frame time and query cost before setting a performance threshold. |
| Accessibility | Keyboard/touch controls, focus return, screen-reader tab/region names, contrast, forced colors, and reduced motion pass manual checks; simulation continues in every presentation mode. |

For discovery, give five first-time players the primary task without naming
Workspace or dragging. Target at least four finding and opening the first
view within 30 seconds, and opening/arranging all three within 90 seconds
without facilitator help. Record wrong turns, accidental closes, hidden-tab
confusion and recovery attempts; this small formative study is not statistical
proof. Compare with the current singleton UI on matched tasks before claiming
an improvement. Record Before/After screenshots and a short action/result
video when the interaction is implemented, not a mock presented as working UI.
