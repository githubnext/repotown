# Repository city

`engine/city.js` (`RepoTown`) draws each repository's state as an isometric
WebGL "sim city": issues are zoned plots (planned work, nothing built yet: the
issue Octicon laid out on the ground, with survey stakes while open and cones
and a site trailer once assigned), pull requests are distinctive architectural
constructions, Actions runs are factories, deployments are airports,
releases launch cargo boats from the Shipyard, dependencies dock beside it, and
agentic workflows are farms or agent factories.
Town Hall marks the central plaza. The icon above its clock tower shows
default-branch CI. Hover over the icon or building for the repository name,
branch and stars. In the synthetic enterprise portfolio Town Hall is also
the founding engineering house. **Neighborhoods** groups other houses by
function, not repository. **Locate** visits a house on its first island;
its other repository links show where it also serves. The same global
resident never supplies a second worker on another island. Synthetic
`houses` entries have a `house:`-prefixed ID, `neighborhood`, `type` and
optional display `name` and `active` flag. Use the exact type from
`RepoTown.enterprise.neighborhoods` for its 3D design. For example,
`Quality Lab` has three test cylinders and `Legal Chambers` has columns.
Changing the display name keeps the design. Reference the ID in
`people[].home` to start at that facility instead of the plaza. Houses
reuse meeting-room lots, not GitHub issues or new default branches.

Finished work reads from the buildings themselves: merged pull requests and
completed issues hide their floating sign until you zoom to street level
(zoom 60 or closer), hover or select them, so the skyline's signs point at
work that still needs someone. Until you pan, zoom or rotate, the fitted
camera (and the repository map) eases out as towns grow.
Mona (maintainer) and Ducky (contributor) walk between the lots they work on.
They walk without announcing their destination. Stationary residents show
a clock when idle or paused and an action icon while working. Packages for
deliveries and Xs for errors remain visible even in transit.
The icon shifts around the avatar to avoid buildings and neighbors as the camera turns.
Hover over a working resident to see the action and target, such as **Reviewing PR #42**.
In the workday demo, select
either walker to stop them for a greeting, then click again for details.
Select something else or press Escape on the map to let them continue.
The demo keeps closed issues on the map for one game day (20 seconds of
world time). Reopening an issue before then cancels its removal.
In Creative, selecting an editable resident opens their [crafting grid](#npc-playbooks).
Item details show incoming and outgoing flow counts without drawing routes on the map.

Open `/?demo&crew` to meet four residents in a synthetic town. Pip the mouse
opens drafts and makes repairs, Patch the beaver codes and supervises one
Copilot session at a time, Beacon the meerkat investigates failing checks,
and Howl the owl reviews pull requests. The example in `public/examples/crew.json`
sets their profiles and playbooks. Choosing a portrait in **Town Hall > Team**
adds an idle resident, not the example's assignments.

Designers working on the engine can start with the [design guide](design.md).
See [GitHub branding](branding.md) before changing how the game looks.

## Section index

| Heading | Purpose |
|---|---|
| [Standalone play](#standalone-play) | Local startup, controls, recipes, Clover and campaign levels |
| [Hosted GitHub App sign-in](#hosted-github-app-sign-in) / [Shared multiplayer](#shared-multiplayer) | Hosted access and room play |
| [Loading](#loading) / [Data](#data) | Embed the engine and shape the repository data it consumes |
| [GitHub references](#github-references) / [Agentic workflows](#agentic-workflows) | Entity references and simulation of workflow runs |
| [Sound](#sound) / [Theme](#theme) | Presentation settings and theme API |
| [API](#api) | Viewer controls, events, queries and extension hooks |
| [Debugging](#debugging) | [Screenshot framing](#screenshot-framing), [WebMCP](#webmcp-and-agent-access), [paired playtests](#paired-playtests) and [time travel](#time-travel) |
| [Engine](#engine) / [Maps](#maps) | Simulation internals and town layout |
| [Games and NPC scripts](#games-and-npc-scripts) / [NPC playbooks](#npc-playbooks) | Scenario rules, scripts and assignments |
| [Server and clients](#server-and-clients) / [Presenter-only Copilot cloud tasks](#presenter-only-copilot-cloud-tasks) | Replication and presenter handoffs |
| [For real mode](#for-real-mode) / [Repo picker](#repo-picker) | Live GitHub operations and selecting repositories |
| [History playlists](#history-playlists) / [Source layout](#source-layout) | Mine and replay history; find engine source files |

## Standalone play

Run `npm start` from a source checkout or `node src/runtime/serve.mjs` from an unpacked
runtime release. Before using direct Node commands from source, build once
with `npm run build` and rebuild after engine edits. Open
`http://127.0.0.1:4329/` (or the printed URL with `--port 0`).
No installation, room or GitHub access is needed. Press **F** for browser
full screen. Reload to reset the local simulation. The **Settings** gear in
the toolbar opens **Preferences** for [language](contributes.md#localize-the-ux)
and **Audio** for music and sound. **Physical game** exports the loaded towns
for tabletop play. Search settings across all available tabs
in one list. Clear the search to return to the selected tab.
Language changes apply without restarting. Choose **Default** to
clear the saved language and follow the scenario or browser.

**Build a physical game.** Download all three files before closing Settings.
The first download captures the loaded islands together, including local
playbook tiles, without stopping the simulation. Reopen Settings for a new
snapshot. Files are generated locally and can contain repository titles and
resident names.

1. **Print the world** on A4 at **100%** (actual size, not fit to page).
   For a large town, use its assembly guide to trim and join the numbered
   sheets. One grid cell measures 15 mm.
2. **Print cards** and cut along the lines to make 60 × 80 mm cards. A
   feature and its PR floors share a piece number but have separate cards.
   Items without a lot, such as unplaced backlog work, aren't board pieces.
3. **Download 3D models** and unzip the archive. Each piece is a 3MF
   with at most four colors, the same format as the
   [Tile explorer](tiles.md) download. You can
   [print a piece from the CLI](tiles.md#print-from-the-command-line) without opening Studio.
   Pieces use different sets of colors, so group
   pieces that share filaments on a plate. Buildings are solid reliefs of the
   town's tile geometry in their district's colors. Raised numbers always have
   their own contrasting color. Match the raised numbers to the
   board and cards. Set each NPC pawn beside its starting tile (the nearest
   tile for a walker in transit). Print extra copies of the unnumbered
   terrain as needed.

Turn off **Preferences → Show issue labels** to hide the Labels section when
filing or editing issues. The browser remembers this choice. Hiding the picker
doesn't change assigned labels or template defaults. Embeds can call
`viewer.setIssueLabelsVisible(false)` to hide it or pass `true` to show it.
Turn on **Preferences → Animate economy coins** to see a factory send a
coin to AIC when it spends credits or to Value when an output earns Value.
The browser remembers this opt-in. Reduced motion skips the flights, and
busy factories share one flight per counter. The number counts to the latest
total when its coin arrives. Without a flight, counting starts immediately.
Embeds can call `viewer.setEconomyCoins(true)` or pass `false` to turn it off.

Turn on **Preferences → Keyboard cursor** and Tab to the town. Arrow keys move
the ring and announce what is under it. A halo and hatch pattern mark the
tile in the world. Stripes follow the building's visible surfaces without
changing the selection.
Reduced motion makes moves immediate and keeps the halo steady. In Clover,
use `/cursor` for position, `/cursor tile` to inspect the tile or
`/cursor move right 3` to move three steps without clicking.
Enter or Space on the map clicks that spot, just
like selecting a building or choosing a free lot with the pointer. Shift+arrows
pan the map. The browser remembers this switch. It's off by default, so arrows
normally pan. Embeds can call `viewer.setKeyboardCursor(true)` or pass `false`
to turn it off. `viewer.cursorInfo()` reports the destination and tile;
`viewer.moveCursor(dx, dy)` moves in arrow-key steps (right and down are positive)
and returns the same information.

In a playable town, press a button on each connected gamepad so the browser
can expose it. Each gets its own numbered cursor (P1, P2, ...), independent
of the keyboard cursor setting. Move with the left stick or D-pad, press
**A / Cross** to click the map or a toolbar button, and **B / Circle** to
go back. The first press that wakes a controller doesn't click the town.
Gamepads require browser support and permission on HTTPS or localhost.

Tutorial instructions name what to choose or open, not keys. Turn on
**Preferences → Show keyboard hints** in a lesson to add shortcuts such as B
and Enter. It's off by default and the browser remembers it. Pages that call
`createSettings` with a `keyboardHints` callback offer the switch.
Under **Preferences → Town lighting**, select the **Solar cycles** tile (the
default) to follow each game day (40 seconds of live play). As evening falls, streets take
on a cooler tint and the water darkens. Streetlamps, Town Hall windows,
airport terminals, runway edges and boat lights gradually light up.
The **Day** and **Night** slots hold the lighting steady. A corner dot marks
the selected slot.
The lower-left HUD shows **Day** with a sun or **Night** with a moon.
It follows the selected lighting, switching at 06:00 and 18:00 town time
in Solar cycles.
The browser remembers your choice. Lighting changes neither the interface
theme nor the simulation clock. Embeds can call `viewer.setLighting("day")`,
`viewer.setLighting("night")` or `viewer.setLighting("solar")`.
The landing page offers predefined levels, **Random town**, [**Card games**](contributes.md#turn-based-card-games)
in standalone play, or **Creative**, which starts with
every feature enabled. Creative adds four Settings tabs: **Town** for town hall
size, maps, animation and sound; **Work** for issues, pull requests, people
and [NPC behavior editing](playbooks.md#lock-npc-behavior);
**Delivery** for workflows, checks and releases; and **Agents** for sessions,
memory and AI credits. **Apply features** applies changes across all four tabs.
Applying restarts the town; the choices are kept in the URL. Levels keep their predefined
feature sets. The legend describes only enabled features.
Click **RepoTown** at the bottom right to switch levels, change themes
or enter Creative. Choose a theme with the moon (Night shift), sun
(Daylight), cloud (Dark dimmed) or split circle (High contrast).
The town keeps running while the menu is open.
Reduced motion skips effects like camera transitions and pulsing lights
without changing how long agents take to finish their work.
The button shows the release version or short
commit SHA when available. **Source** in that menu opens the game's commit
on GitHub, or the repository for an unversioned build. Use `?picker` for saved cities.

**Random town** generates one synthetic town per repository without connecting to GitHub.
Repository slugs, generated work branches, and random issue and pull request titles
use a fixed English vocabulary. Numeric suffixes distinguish repositories and branches
even when the words repeat. Player-written and imported titles are not filtered.
Choose a developer count, agentic affinity (the percentage who delegate issues to
Copilot instead of coding manually), experience among delegators, and one or two
issues per resident. The nearest whole number of residents gets each role.
Each developer has one resident. Leave **Repositories** on Auto for the fewest
repositories with at most 16 developers each, or specify a higher count up to
the developer count. The workforce is divided evenly across repository islands.
Generating starts simulated work, including reviews and repairs.

Select an island or use **Q** and **E** to switch repositories. The map loads
up to nine consecutive repositories and runs those within the [render budget](#repository-islands).
Use **Random town → Visit repository** or append `&repo=10` to start the
map at a particular repository. Each repository saves its own progress.
The recipe seed determines each `owner/repo`, which in turn seeds its
residents and backlog independently of the starting map position.

Open **RepoTown → Random town → Previous towns** to resume local progress
saved in IndexedDB. The address contains only the starting recipe, not local
changes. Opening it in a new browser reproduces the starting towns; in the same
browser it resumes the matching save. To construct a link:

```js
const world = { seed: 42, size: 250, repos: 20, affinity: 75, experience: 50, workload: 2 };
const search = "?" + new URLSearchParams({ config: JSON.stringify({ world }) });
```

Use integers: an unsigned 32-bit seed, positive safe integer size, percentages
from 0 to 100, and workload 1 or 2. Alongside `world`, you can set
[`view.renderBudget`](#repository-islands) or [`view.mosaic`](#camera-mosaics).
Each generated repository also includes one program manager per developer
team (one team per six developers, rounded up), in addition to the requested
developer count. PMs run [planning and placement playbooks](playbooks.md#program-managers).
Generated issues start in a backlog until PMs give them lots and developers
can claim them.

In Creative or an editable local synthetic town, each [NPC playbook](#npc-playbooks)
has a crafting table south of the plaza. Click the empty **+** table to
design a new one from scratch or a template. Click a book to edit shared
rules in the workflow crafting table, or a resident to assign
playbooks and adjust personal priorities on their crafting grid.
Residents walk to the district's meeting room for each scheduled briefing.
Use the [repo picker](#repo-picker) to keep designs and assignments between visits.

Add `practice` to a scenario or lesson URL for a repeatable synthetic session.
For example, `?practice&level=poem-workflow` starts the third lesson with its
prerequisites complete, independently of the player's saved campaign. Practice
does not connect to live repositories, shared sessions, local model or checkout
services, or persist Planetariums. For a `world` recipe, practice skips saved
towns and starts with the recipe's playbooks. Visiting another repository from
Random town keeps practice on. Reload the URL to start again.

For a focused embed, use `?practice&counters=running,failing,agents&navigationButtons=0`.
Add `&minimal` in a practice iframe to hide the toolbar, bottom HUD, page
footer and automatic trace while keeping the chosen counters and in-town
labels. Explicit `&debug` still shows the trace. Standalone tabs ignore `minimal`.
`counters=` hides all built-in counters; omit it for the normal HUD. The list
filters the usual live counters, without changing their order, visibility
conditions, pickers or extension widgets. Like GitHub without Actions, a town
shows **builds running** and **failing** only once it has workflows, **agents
active** only with agentic workflows, and AI Credits and Value only when it has
or can build agentic workflows. `navigationButtons=0` removes only
rotate, zoom and fit buttons; keyboard shortcuts, gestures and game actions
still work. These URL settings override `config.view` and also work on lessons
and random worlds. In `config.view` or options to `RepoTown.mount` and
`RepoTown.view`, use `counters: ["running", "failing", "agents"]` and
`navigationButtons: false`. Counter names are the built-in widget IDs without
the `counter.` prefix, e.g. `issues`, `pulls`, `people`, `credits`, `calendar`,
`value` or `debt`.

Append `?config=` followed by URL-encoded JSON. For example,
`?config=%7B%22game%22%3A%22stroll%22%7D` changes the game and keeps the
station clock playtest repository. For a custom scenario, encode an object like:

```json
{
  "data": { "name": "sample/test", "issues": [{ "id": "clock", "title": "Repair clock" }] },
  "game": { "game": "town", "seed": "run-1" }
}
```

`data` replaces the sample [repository data](#data). `locale` selects a
[language pack](contributes.md#localize-the-ux) instead of using the browser language. `extensions` adds
[declarative HUD widgets, legend items, minimap layers and brands](#ui-extensions). `game` accepts a built-in
game id or game options including a seed and map. `view` sets the initial
view: `select` and `focus` take an item id, `minimap` takes the same
`{ layer, open }` options as an embed, and `motion: false` or `sound: false`
turn off animation effects or sound for that page. `editor: false` hides
crafting tables without disabling assigned playbooks. `playbooks` lists `{ manifest, developers }`
assignments that start enabled, like **Enable** on the board; `manifest` is a
playbook manifest or a starter id such as `"town.review"`. For example,
`"playbooks": [{ "manifest": "town.review", "developers": ["mona"] }]`.
Assignments need `game.features.npcEditor`, which is on by default. For scenarios too
large for a link, pass the same JSON as `?configz=`, compressed with deflate-raw and
base64url encoded (`deflateRawSync(json).toString("base64url")` in Node). Use only synthetic data:
URLs can appear in logs. Missing level links show a 404 recovery page with
links to the level chooser and Creative mode, preserving the selected theme.
Invalid configurations show a startup recovery page with technical details.
Both pages offer **Capture City trace** even when no city could mount; in
that case the trace has `state: null` and a startup error under `errors.items`.
With `?config` (JSON value required) or `?debug`, click **Capture City trace**
before and after a player action to snapshot the
state, navigation, recent events, errors and entities (up to 12 per list) with the
read-only City debug queries.

### Card prototype

For turn-based play, open `/?demo&cardGames` and follow the
[card game extension guide](contributes.md#turn-based-card-games).
The loose-card demo below does not enforce match rules.

Open `/?demo&cards` on the local preview. **Show Hand** slides the cards
up over the synthetic town. **Swipe up to play** a hand card or **swipe
down to toss** it. Swipe sideways to scroll the hand. You can also select
a card to lift and outline it. Each hand card shows its title and cost gem,
an art window, a type line, rules text and stat chips. **Play** and **Toss** slide up on the card.
Select it again or press **Escape** to hide its actions. An accepted move
slides the card in the indicated direction and leaves the rest of the
hand open. **Hide Hand** retracts the row above its fixed handle.
Reduced motion skips these animations. The town keeps running.

Only active cards lie beside town, on the near-right edge in the default
view. Each occupies 2 × 3 world units and stays put as the camera rotates.
Select one to read it upright or **Toss** it. Tossing removes that copy
from play, with no discard pile or return action. Pan, zoom or rotate
to see the cards from a different angle. Press **0** to fit the town
and its active cards again.
Card moves don't run workflows or change the repository.

The demo starts with three cards and draws one random entry without
replacement every 10 seconds of active play (5 world seconds), until all
six entries have been drawn. Press **I** in the town and file a synthetic
issue to earn **Trailblazer**. Neither arrival opens the hand. The count
on the handle ticks up and briefly grows as cards arrive. Reduced motion
updates the count immediately without animating it. Reloading
starts over, including the seeded draw sequence. This local example has
no persistence, multiplayer, or offline clock.

Use [card and deck contributions](contributes.md#cards-and-decks) in
any town. `viewer.cards.list()` and `viewer.cards.decks()` return faces
and deck inventories with `extension:id` keys, including the built-in
NPC and tile decks such as `repotown.npcs:residents` and `repotown.tilecards:buildings`. `viewer.cards.draw("studio:sky")`
draws into the hand and returns an empty receipt when exhausted.
`viewer.cards.award("studio:comet", "event-1", "Discovery")` delivers once
per face and event ID, independently of deck stock.
`viewer.cards.preview([{ id, title, ... }])` returns a static, validated
row of faces, resolving `tile` art, without dealing them. Clover uses it to
preview proposed cards; an optional `caption` labels each card. The demo manifest
and its timing and reward logic live in `src/engine/cards/demo.json` and
`demo.js`. For a custom host, see `host.js` and these prototype modules:

- `createCardTable(map, onIntent)` mounts inside the existing `.ccity-map`.
  Call `update({ zones, status, hint })` with ordered `{ id, label, placement,
  cards }` zones (`left`, `right` or `bottom`). Supply a unique instance `id`,
  `title`, optional `subtitle`, `body`, built-in Octicon `icon`, `image` URL
  (shown in place of the icon; the host renders face `tile` kinds), `fields`
  (`label`, `value`) and `actions` (`id`, `label`, optional `disabled`).
  Assign `swipe: "up"` or `swipe: "down"` to at most one action per direction
  on a hand card. A swipe submits the same intent as the corresponding button.
  For a hidden copy send only `{ id, face: "down" }` and permitted actions.
  The host checks `{ type: "card-action", zoneId, cardId, actionId }` against
  current state and publishes the next view. No action moves a card by itself.
  The viewer passes its projection to `table.draw` and reserves the
  `margin` from `ground.js` on the active side when fitting the town.
- `createCardSupply({ catalog, pools, zones, random })` delivers into the
  host's map of zone arrays. Call `award({ id, zoneId, definitionId, reason })`
  or `draw({ id, zoneId, poolId, reason })` with a stable event ID. Identical
  retries return the original receipt; conflicting retries fail. Pools list
  definition IDs, including repeats. A draw samples one remaining entry
  using the supplied random source in `[0, 1)`, or returns an empty receipt.
  Keep trigger and schedule decisions outside the table.

### Weather

Simulated towns have seeded weather. Every 12 town hours (10 seconds of
world time) the sky turns `clear`, `rain` (25%) or `storm` (10%). The same
seed always replays the same sky. Rain falls across the town and clouds dim
it and light the streetlamps a little. A storm adds brief lightning. With reduced
motion, rain stands still and lightning stays off. The day/night chip adds
a cloud for rain or a lightning bolt for a storm. Weather is decoration: it
never changes repository state or resident behavior. With
[simulated production](#deployment-airports), the town shows the airport's
weather, which also [stresses the live service](#bad-weather-and-deployments). Live and replayed
repositories have no simulated weather.

The local operator can type `/weather rain` in [Clover](#clover-console),
then `/weather auto` to return control to the simulation. Embeds can read
`world.weather` (`null` when off), call `viewer.setWeather("storm")` and
pass `null` to restore automatic weather. Unlike `world.setWeather`, the
viewer method also repaints a town whose clock is paused. Room replicas read `client.weather`.
Set `game.weather` to `false` to turn weather off or to
`{ hours, rainChance, stormChance }` to change how often it changes and how
likely rain and storms are.

### Zen mode

Open `?zen` (or `?zen=<seed>` for another seeded random town) to watch a town
with no HUD, editor, minimap or player. Combine `?zen` with any `config` to
watch that town instead; its playbooks still start. Zen towns are never saved.
Only **F** (full screen) and **Escape** respond.
In `RepoTown.view` or `config.view`, pass `zen: true`.

A story director reads world events only and never acts. Each issue, its
pull requests and their reviews form one story. The camera follows that
story's beats from person to person: the developer who files the issue, the
triager, whoever assigns Copilot, Copilot's pull request, reviewers, and the
merge. A lower-third caption names the story and the current beat. Each shot
is held for at least 4.5 seconds. The director moves to the next beat of the
current story when one arrives and switches stories only after 9 seconds or
once the story ends. Interest favours recent, weighty events and stories not
shown recently. A quiet town returns to the overview.

The camera rig uses established cinematography guides:

- A dead zone (6% of the frame, 15% zoom) ignores small movements.
- Tracking uses a critically damped spring with feed-forward on the subject's
  velocity. The correction pan is limited to the ASC 7-second rule (an object
  crosses the frame in at least 7 seconds).
- Walking subjects are framed with their destination so they cross a steady
  frame.
- Jumps between shots use van Wijk–Nuij zoom-and-pan flights (2003), timed
  with minimum-jerk easing (Flash & Hogan 1985). Each flight lasts 1.4–4.5
  seconds and yaw turns at no more than 20°/s.
- Subjects stay within the 90% action-safe area.
- With reduced motion, the camera cuts instead of flying.

`viewer.director.state()` returns `{ shot, stories }`.
`viewer.director.metrics(seconds)` measures recent footage: background flow
and tracking flow in frame widths per second against the 1/7 limit, subject
drift on screen, jerk, yaw rate, shot count, average and shortest shot length,
the safe-area fraction and the mean distance from the frame centre. The debug
`summary()` includes the current `zen` shot.

### Camera mosaics

In a playable town, open a tile or NPC's details and choose **Attach camera**
beside **Close**. Keep playing normally. After 10 seconds without input,
the town shows the attached cameras in the automatic layout described below.
Open **Cameras** in the toolbar to change the idle delay (5, 10, 30 or 60
seconds) or search for another subject. You can attach up to four cameras.

Each gamepad cursor automatically takes a free camera slot when it connects.
Use **Cameras** to detach or reattach a cursor without disconnecting it.
If all four slots are taken, new cursors still work on the map. In the idle
mosaic, steer a tracked cursor to move its view without ending the mosaic.
Press **A / Cross** to return to town centered on that cursor, or **B / Circle**
to return to the previous view. Unplugging a controller removes its cursor
and camera.

Click or tap a pane, or Tab to it and press Enter, to return to play centered
on that subject. **Exit mosaic** or Escape returns to the previous view.
The town smoothly splits into live views and rejoins on return. Reduced
motion skips both transitions without changing the idle delay.
The cameras stay attached and reappear the next time you're idle. Choose
**Detach camera** in a tracked subject's details to remove it. Detaching the
last camera turns off the idle mosaic.

Give `RepoTown.mount` or `RepoTown.view` a `mosaic` option, or encode a
whole example below as `?config=` JSON.
These scripted mosaics use Zen's read-only presentation in **one town**, replacing the
automatic story camera and repository island map. All panes share one
simulation, clock and snapshot.

For reusable edits with named tile and NPC roles, contribute a
[cut scene](contributes.md#cut-scenes) and cue it by `extension:id`.

#### Follow a tile or NPC

Start with **subjects, not coordinates**. In the sample town, frame issue
`#1`, follow Mona (`m`), bring Ducky (`d`) into the shot, then return to
town hall. No camera positions, pane IDs or transitions are needed.

```json
{
  "view": {
    "mosaic": {
      "scenes": [
        { "at": 0, "target": "#1" },
        { "at": 2, "target": "m" },
        { "at": 5, "targets": ["m", "d"] },
        { "at": 12, "target": "branch" }
      ]
    }
  }
}
```

Use a positioned tile ID, NPC ID or GitHub reference from the town, not a
display name. `target` tracks one subject. `targets` accepts one to eight
distinct IDs or references, including tiles and NPCs together. Two nearby subjects
share the frame. As they separate, a slanted divider opens and rotates
with them, then closes when they reunite. Tracking continues while the
edit is held with `seek`. All subjects must have positions at startup;
if one disappears, the camera holds its last position until it returns.

Three or more targets form a box wall: the principal view fills the left
side, and secondary views fill ordered slots from top to bottom on the right.
The layout fills the canvas rather than optimizing for 16:9 or square panes.
By default the first target is principal, occupying two thirds of the width,
and the remaining targets keep their order. Override these per scene:

```json
{ "at": 5, "targets": ["$pr", "$developer", "$reviewer"],
  "layout": { "principal": 2, "principalWidth": 0.6, "slots": [1, 0] } }
```

`principal` is a zero-based target index. `principalWidth` is a fraction
strictly between 0 and 1. `slots` lists every secondary target index exactly
once, in top-to-bottom order. Omit any of these to use its default. Use
literal references in a direct mosaic and `$` parameters in a cut scene.
The wall follows all targets live. Opening from or closing to a single shot
flies between the shot and the wall; incompatible multi-pane compositions,
including the two-target split, use a smooth two-second wipe by default.
Reordering wall slots also wipes, so panes do not cross or cover one another.
Set the incoming scene's `transition` to a `wipe` with a custom duration or
to `cut`; compatible compositions also support `fly`. Reduced motion cuts.

For more control, use `panes` **instead** of scene targets. For example,
`{"at":0,"panes":[{"target":"m","camera":{"w":6,"pitch":35}}]}`
frames Mona more closely. A target supplies `x` and `z`; omit them.
The default width is 9. Two targeted panes without rectangles split
automatically unless you specify an angle.

#### Compose cameras by hand

This example establishes the town, reveals two simultaneous views,
then gives the left side more space as it pushes in.

```json
{
  "view": {
    "mosaic": {
      "gutter": 6,
      "scenes": [
        { "at": 0, "panes": [
          { "id": "wide", "camera": { "x": 0, "z": 0, "w": 28 } }
        ] },
        { "at": 4, "panes": [
          { "id": "west", "rect": [0, 0, 0.5, 1], "camera": { "x": -3, "z": 0, "w": 10 } },
          { "id": "east", "rect": [0.5, 0, 0.5, 1], "camera": { "x": 3, "z": 0, "w": 10 } }
        ] },
        { "at": 8, "transition": { "type": "fly", "duration": 3 }, "panes": [
          { "id": "west", "rect": [0, 0, 0.7, 1], "camera": { "x": -3, "z": 1, "w": 7, "yaw": 60, "pitch": 35 } },
          { "id": "east", "rect": [0.7, 0, 0.3, 1], "camera": { "x": 3, "z": 0, "w": 6 } }
        ] }
      ]
    }
  }
}
```

- Use 1–256 scenes. `at` is the **start** of the incoming edit in viewer
  seconds, not game seconds. Start at zero, then increase without overlapping
  transitions. The last composition holds. By default, a full view splits
  smoothly into adjoining tiles or a slanted pair and rejoins the same way.
  Target changes and compatible multi-pane scenes also glide into place. These moves take
  two seconds or less if the next cue arrives sooner. The cameras move
  without fading the screen. Other changes cut. Use `"transition":{"type":"cut"}`
  for an immediate switch; reduced motion always cuts at the cue.
- Give 1–8 panes unique nonempty string IDs (optional for targeted panes).
  `rect` is `[left, top, width, height]`
  in fractions of the canvas, inside `[0, 1]`, defaulting to the full frame.
  Later panes paint over earlier ones for picture-in-picture.
- `mosaic.gutter` sets the space between adjacent panes in CSS pixels
  (0–64, default 6). Each interior edge contributes half the gap. The
  divider follows the theme and moving panes, with no outer frame. Use
  `0` for edge-to-edge shots.
- `x` and `z` centre a ground point (each within ±10,000; inspect
  `viewer.layout.lots.get(id)` for a building). `w` is the horizontal span
  in world units (1–10,000), not pixels. Smaller means closer. Angles are
  degrees: `yaw` defaults to 45 (−360 to 360), `pitch` to 30 (5 to 90).
- For [parallel action and continuity](https://open.library.okstate.edu/introfilmtv/part/editing/),
  keep subjects on consistent sides of the frame. Use `fly` with the same
  IDs in the same order to move the divider and cameras together. The rig
  eases in and out, takes the short turn and pulls back on long moves.
  Scale `w` with pane width to keep a subject the same size, as on the right
  above. Prefer splitting and rejoining the live view to fading out the
  whole screen. For unrelated shots, a [lateral wipe](https://filmglossary.ccnmtl.columbia.edu/term/wipe/)
  (`"transition":{"type":"wipe","duration":1}`) reveals the incoming
  composition from the left without stretching it.
  Explicit `fly` and `wipe` edits require a positive `duration` in seconds
  after the first scene. A `fly` between one shot and rectangular tiles
  requires the tiles to fill the canvas without overlapping.

Playback starts automatically. `viewer.mosaic.seek(5)` holds the edit at
mid-split, `viewer.mosaic.state()` returns the sampled panes (including
normalized `left` or `right` clip edges during wipes), and `viewer.snapshot()`
captures the composite. `viewer.mosaic.play()` resumes from the hold. Seeking
does not rewind or pause the town. For repeatable footage use `?cityTime`
and advance [manual time](#debugging) in wall seconds instead.

Add [broadcast graphics](contributes.md#broadcast-graphics) to each shot.
These render into the captured scene after all cameras, even in zen mode.
Use `viewer.mosaic.analysis()` for the resolved edit, `viewer.mosaic.graphics()`
for the last painted frame and `viewer.mosaic.debugGraphics(true)` for guides.
The read-only `mosaic` diagnostic returns `active`, `graphics` and paged
`timeline` data for the same viewer without forcing a redraw.

#### Slanted split screen

For two moving cameras, set `split` on the scene instead of giving the
panes `rect`s. This example starts together, follows two targets apart,
rotates the divider as they change direction, and returns to one shot:

```json
{
  "view": {
    "mosaic": {
      "gutter": 8,
      "scenes": [
        { "at": 0, "panes": [
          { "id": "town", "camera": { "x": 0, "z": 0, "w": 18 } }
        ] },
        { "at": 1, "split": "auto", "transition": { "type": "fly", "duration": 3 }, "panes": [
          { "id": "west", "camera": { "x": -4, "z": 0, "w": 10 } },
          { "id": "east", "camera": { "x": 4, "z": 0, "w": 10 } }
        ] },
        { "at": 5, "split": "auto", "transition": { "type": "fly", "duration": 3 }, "panes": [
          { "id": "west", "camera": { "x": 0, "z": 4, "w": 10 } },
          { "id": "east", "camera": { "x": 0, "z": -4, "w": 10 } }
        ] },
        { "at": 9, "transition": { "type": "fly", "duration": 3 }, "panes": [
          { "id": "town", "camera": { "x": 0, "z": 0, "w": 18 } }
        ] }
      ]
    }
  }
}
```

`"auto"` uses the projected distance between the **camera centres**, which
can follow live subjects or use authored coordinates. At up to a quarter of the shared frame width,
both targets share one camera. From a quarter to half a frame, the cameras
and gutter ease apart. The divider stays perpendicular to the line between
the targets. `w` describes the full canvas width, so the scene doesn't
stretch as the divider rotates.

To time the opening or closing yourself, use `fly` between a single full-frame
shot and a split. Both cameras start together or land together. The gutter grows
from zero or shrinks to zero over the same duration. A return to the same
shot retraces the opening, so the sequence can run back and forth.

For a choreographed split, replace both `"auto"` values with angles such as
`30` and `-30` (degrees clockwise from vertical, −360 to 360). At `0` the
first camera is on the left; at `90` it's on top. `fly` takes the shorter
turn. Keep the same two IDs in order between splits. Use a cut or `wipe`
to switch between automatic and numeric angles or to a rectangular grid.

### Read-only mode

Open `?readonly` (or pass `readOnly: true` to `RepoTown.view` or
`RepoTown.mount`) to keep the HUD and inspectors but disable every control
that changes the town. Players can select, inspect, follow residents and run
the clock. They can't file or edit issues, use the build menu, start sessions,
review, merge, run workflows or dispatch crates. Crafting tables and playbook
grids open read only. The page that holds the world can still drive it with
`world` calls. Zen mode is always read only.

### Import a GitHub backlog for simulation

In a source checkout with authenticated `gh`, import open issues and pull
requests into a local repository data file:

```sh
node scripts/import-town.mjs cli/cli --limit 40 -o cli-town.json
```

`--limit` applies separately to issues and PRs (default 50, maximum 200 each).
Unlike the town recipe scan, this keeps individual titles, issue labels and
local PR links. The importer saves inferred domain and priority in `work`.
Explicit labels, changed PR paths and titles supply local evidence; ambiguous
fields stay unset and existing engine defaults apply. It doesn't copy file
contents, and the saved town has `host: false`.

Optional `--decisions` uses a signed-in Copilot account, not an OpenAI key.
It prefers the default compatible model in the SDK's decision catalog and
splits requests to fit the model's limits, with at most 400 questions per call.
If the runtime omits that catalog or returns `notEnabled`, the importer
announces a fallback on stderr and uses **GPT-6 Luna at Copilot chat rates**.
Each chat batch uses a fresh, tool-free session and a strict answer schema.
An explicitly empty catalog, incompatible model, sign-in failure, rate limit
or malformed answer does not trigger a chat retry.
Only public repositories are eligible, and requests contain bounded
titles and labels for unresolved fields, not bodies, file paths or file
contents. Unknown, tied or refused answers leave fields unset. If the call
fails, the import exits without writing a partial file; omit `--decisions` to
import using local evidence alone.

Use the JSON as the scenario's `data` in `?config=` or pass it to
`RepoTown.createWorld(data, game)`. Assign the NPC playbooks and skills for
the scenario explicitly. Reloading the snapshot reuses the saved metadata;
the simulation does not call Decisions for import classifications.

### Scan a town recipe

In a source checkout with authenticated `gh`, run:

```sh
npm run scan -- --days 14 --seed 42 --output town.json owner/one owner/two
```

Omit `--output` (`-o`) for JSON on stdout (use `npm run --silent scan`).
Omit `--seed` for a random unsigned 32-bit seed. Choose **Random
town → Town recipe**, select the file, then **Open town from file**. Selecting
a file alone does not start work. Change `world.seed` for a different town
with the same observations. The UTF-8 JSON file is limited to 32 KiB.
The URL contains the starting recipe, not progress. **Previous towns** opens
the matching local save. Loading never contacts the source repositories.

For a preloaded option, place the same JSON file directly in `recipes/`
in the source checkout and run `npm run build`. The build validates and
publishes the recipes in filename order, using the filename without `.json`
as the label. Choose **Random town → Built-in recipes → Open town**.
Both **Backlog sprint** and **Review rush** are synthetic examples. Recipe
names and settings ship with the game, so keep private files outside the folder.

**What the scanner reads.** Version 2 counts issues and PRs **created**
in the last 1–30 calendar days (default 30) through one UTC `world.scan.asOf`
cutoff, inclusive. Each repository counts once, regardless of casing. Open
counts are the state at read of these recent creations, **not** the standing
backlog or an atomic historical snapshot. The scanner reads up to five
100-item pages per repository, newest first. A potentially truncated window
keeps the observed counts but sets both pooled rates to `null`. Otherwise
the rates are human creations, including closed work, divided by repository-days
including quiet repositories. They are comparison targets, not an arrival model.

The scanner checks core quota before starting and reserves 50 requests.
Missing quota, malformed data, permission or API errors stop the scan before
writing. For up to 20 seeded, ranked human PRs per repository, it reads
details, issue comments, review comments and submitted reviews. Each response
list has the same five-page limit. A capped list excludes **all** response
observations for that PR but retains its size and merge outcome.

**Who counts.** `world.scan.observed.activity` separates Copilot logins
even on User accounts, other Bot accounts or `[bot]` logins, humans (User
with a numeric ID), and unknowns. This heuristic cannot detect assisted
humans. Only human work sets staffing, open counts and the PR sample.
The file exports aggregates, not source names, identities, raw events or
content. Small samples can still be identifying. Review before sharing a
file, preset or URL.

**Reading the sample.** `observed.bands` groups changes at read by additions
plus deletions: `small` (0–99), `medium` (100–499), `large` (500+) and
`all` (including missing sizes). `lines` counts known sizes. Timings are
whole seconds from opening through the first of merge, terminal close or
cutoff. `botFirst` (including Copilot) and `humanFirst` split first identifiable
non-author responses. `firstHuman` includes humans responding after a bot;
`firstReview` is the first human submitted review. `merge` measures time to
merge. Each series reports `n` and nearest-rank p50, p75 and p90, or null
quantiles when empty. No response is not zero seconds. See the separate
open (right-censored), closed unmerged, no-response and incomplete counts.
These conditional observations are not survival estimates or reviewer effort.
Short windows, reopening, missing off-platform reviews, truncation and the
choice of active repositories limit comparisons.

**How the town starts.** A scan requires `world.profile`, not `workload`.
Hand-authored towns can still use either without `scan`. Each synthetic
island gets the rounded mean number of distinct human authors per repository
(2–16 developers). A person active in two repositories counts twice.
`issues` (0–32) and `pulls` (0–16) are rounded mean open counts; a quiet
sample can start empty. `reviewers` assigns the review playbook to the mean
number of human PR authors, bounded from two to team size. The floor is for
playability. `affinity` is Copilot's share of human plus Copilot PRs;
`experience` is the share of human PR authors with multiple submissions.
Both round to five percentage points, defaulting to zero without submissions.
These are gameplay proxies, not measurements of individual skill or usage.

Open **Random town → Starting PRs** to inspect the sample and synthetic
comparisons. `world.scan.gameplay` defaults to
`{"mapping":"profile-v2","timing":"reference","tailCap":2}`. Starting PRs
draw a size band by known frequency and interpolate within its quantiles.
Without known sizes, size stays unspecified. First-responder mix and the
selected timing each require ten observations; they fall back independently
to all sizes, then to unavailable. The upper decile is synthetic: `tailCap`
of 1, 2 or 4 multiplies p90 within size or time limits.

`reference` does not change scheduling. To try delayed initial review offers,
set `timing` to `offers`. A human-first draw delays eligibility; a bot-first
draw schedules a bot comment before human offers. Missing timing leaves
standard human policy in place. Actual reviews may come later or never.
Neither mode draws a merge, supplies human approval or reduces protection.

### Replay a GitHub window

Unlike `scan` (a synthetic recipe) or a [playlist](#history-playlists)
(a single viewer), replay runs one authoritative, read-only City server per
repository. From a Node.js 26.15.1+ checkout with authenticated `gh`:

```sh
npm run build
npm run replay -- mine --since 2026-01-01 --until 2026-01-08 -o week.sqlite owner/one owner/two
npm run replay -- serve week.sqlite --rate 1
```

Use ISO dates (midnight UTC) or timestamps with an offset. Both bounds are
inclusive. Use a new output path; a failed mine removes its incomplete file.
Mining makes paginated reads, including individual timelines, PR details and
deployment statuses. No GitHub writes or token are needed to **serve** the
result after building.

Mining shares a quota budget across repositories. At 50 or fewer remaining
requests with a known reset time, it waits before the next read. A throttled
read retries in place up to three times, respecting `Retry-After` and the
reset time for exhausted quota. Without timing information it waits 1, 2,
then 4 minutes. Waits are reported on stderr. Persistent throttling aborts
the mine rather than silently dropping a source or saving a partial log.

Open the printed loopback links in separate tabs. The first connected watcher
starts all towns on the same ordered stream; the clock waits while nobody is
connected. `--rate` targets 0.1–20 transactions per wall second across the set
(default 1). An exponentially weighted mean of log inter-event gaps tracks
local density. Short bursts stretch out and long pauses compress to between
half and twice the target interval, without skipping ties. Clients consume
ordinary City deltas, so a slow watcher may miss intermediate motion, not
the resulting state. The last state stays available until Ctrl+C. Restart
`serve` to repeat, or add `--from 2026-01-04T12:00:00Z` to fold earlier
transactions into the starting rows without playing them in real time.

The SQLite file stores a compressed starting document per town and dated
operations ordered by timestamp and sequence. Developers use stable aliases
across repositories. Issues, pull requests, milestones and releases keep a
title (up to 160 characters) and the first sentence of the description or
release notes (up to 240 characters, excluding HTML comments). Comments,
commit IDs and memory content use short digests. The log stores no GitHub
response objects, task prompts, workflow sources or file contents.
**Not anonymous:** excerpts can contain sensitive text. Names, labels, tags,
numbers, timestamps and linkable hashes can identify the source. Keep the file
and printed launch links private.

**Replay (read only)** is distinct from a live GitHub session or a simulation.
Viewers cannot edit the town, even temporarily. Playback, selection and hover
need no GitHub reads. Opening an issue, pull request, milestone or release
dialog in the private preview fetches its full current title and description
with authenticated `gh`. This is today's text, not a historical revision.
It stays in that dialog, never in SQLite or shared City updates. A multiplayer
invitation does not grant GitHub access. If offline or throttled, the excerpt
remains available and playback continues. Unlike mining, the inspector
reports the wait and lets you retry.

This reconstructs **observable activity**, not an audit log:

- Issues and PRs include quiet open work, creation, close/reopen, draft,
  review, comment, labeling and assignment activity. Milestones stand in for
  features; local closing references yield flows. Queue entries depend on
  recorded enqueue/dequeue events. Default-branch commits, surviving stars,
  `memory/` branch updates and published releases contribute dated events.
- Actions runs update CI and `.lock.yml` agent factories. Deployment statuses
  update the corresponding environment. Accessible Dependabot and code scanning
  alert lifecycles and repository advisory states appear as digests. Copilot
  labs use your latest 1000 visible tasks, filtered to these repositories.
  The CLI warns when an optional source is inaccessible. Deleted objects,
  expired runs, prior edits and permissions can leave gaps. Current metadata
  is an approximation where GitHub has no timestamped history. A merged PR
  alone never supplies a passing check or an approval.
- The log retains all recorded transactions. The map shows the latest 500
  touched buildings, 64 residents and 400 flows; a later touch restores a
  displaced building from its digest. NPCs [choose playbooks and attempt
  operations](playbooks.md#rehearse-historical-work) before the corresponding
  log entries. Viewers may see provisional work, such as a draft PR. At each
  event the server corrects any differences to match the record. Seeking
  with `--from` folds older events directly, without replaying their attempts.

### Repository islands

For synthetic islands connected by published packages, see the
[ecosystem map and three-island example](ecosystem-map.md). With
`game.simulation.ecosystem`, participating towns share simulation time
even outside the render budget. A boat is news, not an installed update.

Open `?islands` or press **G** in Creative mode, a custom scenario or a
town opened from the repo picker. The
starting repository sits in the middle of four empty tiles. Each town you
add opens a tile on every free side. Adjacent towns share empty tiles, so
you can keep building beyond the starting four. Drop a public
GitHub repository URL or `owner/name` on a dashed tile, or click anywhere
inside it to type a name or add a simulated town without GitHub access.
Hover or tab to a tile to highlight it. Public repositories
use the [repo picker's](#repo-picker) anonymous, read-only GitHub client.

Set `game.maxRepos` to a positive integer to count the starting town and
all added repositories, public or simulated. For example, the standalone
config `{"game":{"maxRepos":3}}` lets players place two more towns on any
free tiles. At the limit, empty tiles disappear but travel still works.
Use `1` to turn off the map, even with `?islands`. Omit the option to keep
the scenario's default: free play and custom scenarios have no limit.

The map shares one WebGL canvas across towns. Only towns intersecting the
viewport count toward the render budget, including partially visible rooftops.
Visible towns get priority in order of distance from the selected town.
Other visible towns remain selectable as labeled silhouettes. Configure this separately from
`game.maxRepos` with `{"view":{"renderBudget":{"minFps":30,"minRepos":1,"maxRepos":9}}}`
in standalone config, or pass `renderBudget` directly to `RepoTown.mount`.
These defaults start at up to nine detailed towns, including the current one.
Each second below the target drops one town; three consecutive seconds at
least 20% above it restore one. The FPS target is best effort: the map never
drops below `minRepos` unless fewer towns are visible. Use equal positive
integer bounds for fixed detail. `viewer.islandRendering` reports the latest
sampled `fps` (null before sampling or with manual time) and detailed `slots`,
or is null outside island mode.

If the browser loses its WebGL context, the building list stays available.
After one second without restoration the map retries once at standard pixel
density without antialiasing, preserving the simulation and camera.

Select a town to enter it. **E** cycles forward from the starting town
through the initial tiles clockwise at the starting camera angle, then
through new tiles in the order they appeared. **Q** goes back. Both
skip empty tiles and wrap around. **G** toggles the map;
**Escape** returns to the current town. Detailed simulated towns run together:
their residents move and work even before you visit. Offscreen neighbors and
those outside the detail budget pause until they return to detail. The selected
town keeps running even when panned offscreen. Only it polls GitHub.
Switching keeps each town's work, lots and simulation state separate, even
when two towns use the same issue numbers. The island arrangement and
additional towns last until reload or a new picker selection. Only the
starting town uses the picker's saved-city storage.

**Repository portal.** Add a second simulated town to share one team
across the project's repositories. Enter either town and open the green
portal near the plaza. Choose a developer by ID and current repository,
then **Teleport to** the destination. You can send a local developer or
bring one here from another town. The camera zooms in as they spring out
of the spinning portal in a burst of sparks. Reduced motion skips the
effect without changing the walk to town hall. Their script travels with them;
visits, work items and playbook assignments stay local. Developers with
active playbook work, meetings or less than full production capacity cannot
travel, even if some fractional capacity remains. The list is observational;
teleport checks availability again when selected.
Switching towns with **Q** or **E** does not move anyone. Reloading
returns the team to its home repository. Public GitHub towns and coding
agents do not participate.

When a dependency's `upstream` names another island, a boat sails from
the upstream town to the consumer. It carries the release matching `latest`
or the installed `version` when available (a leading `v` is optional).
Select the boat or use **Visit** in the dock details to follow the cargo.
Without a known dependency, a neighboring town can still share release
news with the starting town. Boats never install updates or write to GitHub.

### Clover console

Clover is the calf who helps you explore GitHub activity from town.
She is available by default, including in guided levels. Set
`game.features.clover` to `false` to disable her. Press **T** or click her
avatar. The rounded composer outlines the prompt when it has keyboard focus.
Type `/clover open` and choose a saved search such as **Open issues**.
Saved searches run locally without a model or Copilot connection. They
open a list of matching items; they do not change the town or GitHub.

Each repository island has its own conversation, including in generated
towns. Switching islands switches chats. [NPC claim broadcasts](playbooks.md#local-claim-broadcasts)
appear in speech bubbles, not the chat log. On the island map, only the
current repository's residents show bubbles. Clearing the chat doesn't
erase NPC memories.

Type `/soc2` to check selected change and workflow controls, or `/soc2 on`
to set the [SOC 2 goal](#soc-2-goal). Both run locally without Copilot.

Select a pull request and ask **Why is this blocked?**, or ask **What is
blocking #2?** with or without `/clover`. Clover reads the current town's
review, checks and merge blockers without a model download or Copilot request.
The reply stays open. Choose **Inspect PR** or, for a local closing issue,
**Show related issue** and **Back to PR**. These controls do not edit or
merge work. Ask again for updated evidence.

After `/clover `, type a letter to see matching nonempty saved searches.
Without Copilot, you can type the search text directly to see suggestions.
Suggestions wrap within the chat and scroll vertically.
Type a heading prefix, or two or more characters at the start of a word or
alias, to narrow the suggestions. Cycle with
**Tab** and **Shift+Tab**. Duplicate headings show their picker ids.
Submit a selected search unchanged to open that exact list. If the search
was replaced, removed or emptied, Clover tells you instead. A free-form
`/clover` request shows help; it does not open a list.
Press **Enter** to send and keep typing, or **Escape** to close chat.
Opening a selected saved search hands keyboard focus to its results.

Choose **+** (Browse, Alt+K in chat, Option+K on macOS) to filter saved searches, including
disabled zero-match rows, and actions on the selected town item. Use arrows
to move, Enter on a button to choose and Escape to return to your draft.
Browsing is local and never asks a model to pick or execute an action.

Hold the [dictation shortcut](#push-to-talk-dictation) in Clover's input to
speak a message.

To chat about GitHub with Copilot, run `npm ci` in a source checkout, then
`npm start -- --copilot-sdk`. In an unpacked runtime, install the optional
SDK with `npm install --no-save @github/copilot-sdk@1.0.34` and run
`node src/runtime/serve.mjs --copilot-sdk`. Sign in to GitHub.com with `gh`
using an account with Copilot Fusion access. The server also accepts
`COPILOT_GITHUB_TOKEN`, `GH_TOKEN` or `GITHUB_TOKEN`, in that order, before
trying `gh`. Only sending a message starts a session and may use credits.
To select another model available to your account, set `REPOTOWN_CLOVER_MODEL`
before starting the server. Both authoring and independent review use it;
only the default `fusion` uses the standard Fusion tier. Set
`REPOTOWN_CLOVER_EXTENSIONS_ONLY=1` to omit GitHub reads, workflow tools
and agent session proposals while authoring extensions.

Clover can propose declarative RepoTown UI extensions for player approval,
but cannot create or edit files or build or publish external websites.
With the local SDK, the [playbook skill](playbooks.md#author-a-portable-playbook)
can also draft unassigned NPC behavior as JSON in chat.
Clover in the Copilot app canvas only proposes UI extensions. It has no tools, so the
canvas reads the approved Planetarium from the tab, validates the reply's
`repotown-extension` JSON block (asking Clover to correct errors up to twice)
and asks a separate, history-free sampling call for the review summary.
The canvas's `repotown` MCP server also exposes `repotown_validate_extension`.
It takes `{"contributes":[...]}` and returns `{valid, error, warnings}`,
using the same checks as Clover, even before the canvas tab connects.
It never proposes or installs anything.
To append project guidance without changing those capabilities, use
[`clover.prompts`](contributes.md#extend-clovers-chat-prompt) in the local
preview checkout.

Signing in to the Copilot app does not necessarily sign in the terminal
running the preview. If Clover asks for a GitHub sign-in, run
`gh auth login --hostname github.com` in another terminal under the same
user account. Press **T**, **Up**, then **Enter** to resend the message.
The preview checks `gh` again without a restart.

Open the private **clover:** link printed by the server and choose
**Creative mode**. In multiplayer,
room or live city mode, use **play:**, **presenter:** or **city:** instead.
Do not share this link: it carries a fresh key for your Copilot account.
The browser removes the key from the address bar and retains it for the
tab. A plain preview in a fresh tab has no assistant. After restarting the
server, open the new private link. See [local GitHub access](city-server-spec.md#31-local-github-access).

Press **T** or click Clover’s avatar to chat. **/** opens the console with a slash.
Choose **↑** to send or **×** to close without sending.
Type **/** to open a menu of commands and skills with their descriptions,
like the Copilot app. Keep typing to filter it, use **Up/Down** to highlight
an entry and **Tab** or **Enter** to complete it; **Esc** closes the menu.
Type a letter to see matching saved searches and use **Tab** or **Shift+Tab**
to complete them. Use **Enter** to send and return to play, **Esc** to cancel, **Up/Down** to recall messages
and **Page Up/Down** or the mouse wheel to scroll. On macOS, use **Return**
to send and **Fn+↑** or **Fn+↓** to scroll. Recent messages disappear
after 10 seconds; reopen chat to see the conversation. The transcript grows
to fill the space above the input before it scrolls. A chat expires after
15 minutes of inactivity. Reloading starts a new conversation.

Clover aims for one short, friendly sentence for simple requests, with more
detail only when needed.

Open chat to follow GitHub and GitHub Pages links in Clover's replies. Long
link titles are shortened on screen; hover to see the full title. Issue and
pull request numbers stay visible beside the title.
In Clover, player and NPC messages, select `#12`, `GH-12` or `owner/repo#12`
to collapse chat and focus the matching issue or pull request in town. The
unsent draft is kept. Hover or focus a
reference, or a GitHub link, to an item in town to see its building tooltip
above the chat. References outside the town link to GitHub when a GitHub
repository is known.
Clover can use **bold** text, bulleted and numbered lists and inline GitHub Octicons such
as `:smile:`, `:issue-opened:` and `:git-pull-request:`. Other markup and
unknown icon names stay as plain text. Player and NPC messages keep `**` literal.
With the Copilot SDK backend, Clover requests concise reasoning summaries and
shows each top-level block as a collapsed, muted **Reasoning** row before the
reply, titled by a leading `**summary**` line. Select it to expand the
reasoning. Collapsed chat hides reasoning, and diagnostics list it as
`{who:"Clover", kind:"reasoning", text}`.

For local slash command usage, permission levels and enabled Copilot SDK
commands, see the [Clover chat command reference](chat-command.md).

- `/review PR #42` looks for regressions and missing tests in a PR or commit.
- `/plan Fix the empty config crash` proposes a plan for your approval.

The bundled local `/research` skill still works without the research flag
and guides the SDK command when it is enabled. Local skills offer
specialized modes. Type a skill alone for a starting question or add a
topic. The mode carries over to follow-ups until you ask to leave or switch
modes or tasks.

- `/research Which changes shipped in the latest release?` traces GitHub
  records, cites sources and flags uncertainty.
- `/dev How should we fix the empty config crash?` investigates code and
  suggests a focused change and tests.
- `/level-design Review agent-context for missing edge cases` inspects
  campaign data from this tab. Ask it to draft a new lesson or propose a
  revision as an agent session. It cannot install campaign data as a HUD
  extension or start the session for you.
- `/campaign-game Design a one-week issue intake challenge` drafts a
  [declarative city challenge](design.md#author-a-declarative-challenge).
  Clover returns JSON; it doesn't register or run the draft in your town.
- `/aw Design a workflow to triage new issues` helps design or troubleshoot
  GitHub Agentic Workflows.

With the `github/gh-aw` CLI extension installed, Clover also starts
`gh aw mcp-server` in the isolated chat workspace. Try `/aw How healthy
are our workflows?` or `/aw Check PR #42`. Clover can read workflow
`health`, PR `checks`, and `work-queue` state or individual entries. An
`audit` can inspect or compare up to two runs in this repository, requesting
only the info and usage artifacts. `gh-aw` caches audit data in its own
temporary logs directory outside the chat workspace. These reads use the preview's GitHub
credentials and require the corresponding repository permissions. Clover
cannot compile, edit or dispatch workflows, or change the queue. If the
extension is unavailable, Clover can still use GitHub Actions metadata.

Ask Clover to suggest a task. Her **Create Agent Session** tool shows a
plan with the exact prompt, without starting any work. **Dismiss** skips
it. **Create session** places a simulated R&D lab on the free lot nearest
the center of your view and focuses the camera on it. Click the lab to
follow up. For presenters with `--city-tasks`, the button instead opens
the editable cloud prompt; only **Start cloud task** launches billable
work. In towns without agent sessions you can still read the plan.

Clover can inspect the current town's item names, IDs, references, kinds and
states. These go to the local server with each message. Its `repotown-ui`
tool reads the sending viewer's WebMCP `ui` diagnostics on demand, along
with supported contribution points and the last approved Clover manifest.
Copilot receives your prompts, skill instructions and any requested tool results. GitHub
reads are **real**, even in a simulated town. The greeting names the
repository: the live city's repository, otherwise `REPO`, `GH_REPO`,
`GITHUB_REPOSITORY`, the checkout's origin, or `githubnext/repotown`.
Changing the simulated town does not change that scope.

Try “Build a picker for open issues.” Clover first checks the complete
contributes array with `repotown-validate_extension`, which reports
`{valid, error, warnings}` without proposing anything. Before showing a
proposal, `repotown-propose_extension` runs the same manifest validator again.
Both return errors to Clover for correction and warn about ambiguous picker
headings or aliases.
A separate Copilot session compares the installed and proposed contributions
without Clover's chat history, tools, skills or memory. This extra request uses
credits. The [review style](contributes.md#configure-clovers-extension-summary)
is configurable. Check the generated summary against **Review JSON**, then choose **Install extension**
or **Dismiss**. Ask for a revision, then choose **Reload extension** to
replace the selected [Planetarium](contributes.md#embed-a-planetarium-in-a-town)
manifest in place. Dismissing or failing validation leaves the installed
version intact. For the server operator, that same approval automatically
saves the contributions, summary and lot under `.repotown/extensions/` in
the target repository's local checkout. Run the server in a checkout whose
`origin` matches the target. Nothing is committed or pushed. Without a
matching checkout, including in the Copilot app canvas, approval saves the
Planetarium in this browser's IndexedDB for that town instead. Reopen the
building and choose **Edit with Clover** to draft another revision.

GitHub MCP runs read-only with selected tools for issues, PRs, reviews,
commits, branches, tags, releases, Actions, collaborators and Dependabot.
Searches use simple terms and filters in that one repository, up to ten
results. Repository metadata and deployment summaries use fixed GitHub
REST reads. Clover cannot change GitHub, run a shell, browse the web or
read arbitrary files. Only the loopback preview offers chat, never hosted
mode, shared join links or room phones.

To add a **single-player data source**, put `.repotown/mcp.json` under
the server's working directory and restart the preview with `--copilot-sdk`:

```json
{
  "mcpServers": {
    "docs": {
      "type": "http",
      "url": "https://docs.example.com/mcp",
      "tools": ["search", "get_page"]
    }
  }
}
```

Use the Copilot SDK's `http` or `sse` configuration with an explicit
tool list, not `*`. HTTPS is required except on loopback. Literal `headers`
and a positive `timeout` in milliseconds are optional. Never commit secrets.
Clover won't start commands from this file or replace built-in servers.
Rooms (including the presenter), shared multiplayer and extensions-only
mode ignore the file entirely.

Only tools the server marks `readOnlyHint: true` can run. The SDK rejects
writes and tools without that annotation. The annotation is a server claim,
not a sandbox: review the file before launching, use trusted servers with
read-only credentials, and remember that tool arguments go to those servers.

To add a skill, put a declaration like this in
`.repotown/skills/triage/SKILL.md` under the server's working directory:

```markdown
---
name: triage
description: Find open bugs that need triage.
---
List recent open issues labeled bug. Group them by assignee and link each issue.
```

Restart the server and type `/triage` or ask Clover to triage bugs. Use a
matching lowercase name with letters, digits and hyphens. Only the Markdown
instructions are loaded (up to 64 skills, 64 KiB each), not symlinks,
scripts, personal skills or other project configuration. Skills do not
grant additional tools or permissions.

### SOC 2 goal

Press **T** and send `/soc2` for a one-time check. Use `/soc2 on` to add
the SOC 2 tile to the current town view, or start with `/?demo&goal=soc2`.
For an embedded town, pass `goal: "soc2"` to `RepoTown.mount` or `view`;
in a `?config=` scenario use `"view": { "goal": "soc2" }`. `/soc2 off`
removes the tile for this view. It never changes repository data, NPC
routes, workflow settings or another player's view.

The tile checks on activation, every six town hours while time advances,
and when new episode evidence arrives. Open **Buildings → Compliance**
or select the tile. Choose **Check now** after a change, follow a link to
inspect a pull request or workflow, then choose **Back to SOC 2**.
Each criterion (↗) and the **AICPA** sources open the official documents
in a new browser tab. They are not town links and send no town evidence.
See [authoritative SOC 2 documentation](soc2.md) for all sources.

**Review** means a RepoTown policy exception was observed. **Unknown**
means evidence is missing or the check failed. **Clear** means no exception
was observed for the rules evaluated, not that the town is SOC 2 compliant.
Compare rule evaluations with distinct changes and the count observed at
promotion. A configured route need never have run. The local simulation
retains up to 200 pull and push events while the tile is on. Rollover is a
coverage gap. Turning monitoring off discards these events. A one-time check
without the tile, a live view or replay cannot recover past merge evidence.
The **Town evidence timeline** shows the latest six observed reviews, merges
and default-branch pushes in event order. It uses the simulation clock. Dated
provider reviews appear separately with their calendar dates.

For a scenario, `view.soc2Policy` can specify `requiredChecks` (workflow
and job IDs), `expectedChanges` (repository, kind and change ID) and `ghec`
(`from` and `through` months and an `asOf` date). An unobserved expected
change is a gap. A required job must have run on the promoted revision;
a green aggregate is insufficient. `view.soc2Reviews` accepts simulated,
dated review decisions for the [listed GHEC reports](soc2.md#provider-evidence).
The Trust Center listing and bridge letters cannot establish a review,
extend an audit opinion or satisfy a customer control. Only use synthetic
review records in scenarios. See `spec/Soc2.md` in a checkout for examples.

Current PR fields cannot establish checks, approval or reviewer independence
at merge time. The checker ignores the placeholder checks and approvals
used to draw merged PRs in GitHub and history imports.
A GitHub run list cannot establish job permissions. These
are evidence gaps, not passes or failures. The tile keeps only the latest
report; it does not scan live GitHub settings or retain an audit history.
In a source checkout, see `spec/Soc2.md` for checking a recorded trace.

### Pages workshop

Choose **Pages workshop** on the title screen, use `/pages` in Clover, or
open `pages.html` on GitHub Pages or a standalone preview. From source, run `npm ci` before
`npm start`. The prebuilt runtime includes the workshop. It uses a
synthetic town, not a live GitHub repository or a shared room.

`index.html`, `style.css` and `main.js` start empty. The blank preview is
intentional. **Run draft** checks the current files against the challenges
in order. The editor shows the first unmet requirement; you can experiment
in any file at any time. Nothing inserts code or activates the counter for you.

1. Create an HTML5 document with explicit html, head and body sections.
2. Give the page a title and a visible main heading.
3. Provide a labeled button and a separate visible count starting at zero.
4. Make the linked stylesheet visibly change the page or counter.
5. Make the linked JavaScript module count visits. Activate the preview
   button twice by mouse or keyboard. Check that zero becomes one, then two.
6. Debug and retest. Compare actual and expected counts, inspect runtime
   errors and use **Go to** to select a JavaScript problem. Verify the same
   sequence on a fresh run with clean diagnostics. Edits require new evidence.
7. Enter a message and **Commit to main**. Only a verified draft can be committed.
8. **Run Pages workflow** queues the factory with that revision. Compare
   **View site** at the airport (or **View Pages**) with **Run draft**.
   A failed run leaves the last successful site in place. Inspect the
   factory and rerun it yourself. Only publication of the verified revision
   completes the workshop.

Choose **Chat with Clover** and ask `/pages` for a local hint. Repeating
the request gives progressively more specific hints for the current challenge,
up to three levels. `/pages checks` and `/pages publish` report status without
using a hint. Clover doesn't read your draft or perform these steps for you.

In a source checkout, `scripts/pages/visitor-counter.js` defines the initial
files, ordered challenges, acceptance criteria, validators and hints. The
workshop combines observations from the sandbox with the current diagnostic,
Git and workflow results. No learner code executes in the parent.

Each file has its own native text area. `main.js` is an ES module, not TypeScript:
JSDoc annotations are optional. A browser worker runs TypeScript `checkJs`
with ES2022 and DOM types and ESLint's recommended rules. These local checks
gate commits, not the simulated workflow outcome. The preview loads the
linked `style.css` and module `main.js` in a sandboxed frame with an opaque
origin. Use the three local files only (4,000 characters each); external
imports and network resources aren't supported.

Draft and published previews get the same isolation (`src/pages-preview.js`):

- `sandbox="allow-scripts"` only: no same-origin access to the workshop,
  its IndexedDB or cookies, and no popups, forms, top navigation, downloads
  or modals. The local server also sends `sandbox allow-scripts`, so opening
  `pages-preview.html` directly still gives an opaque origin.
- The frame's `allow` attribute and the server's `Permissions-Policy` deny
  camera, microphone, geolocation, clipboard, fullscreen, payment, device
  and sensor features.
- The CSP blocks `fetch()`, workers, nested frames, fonts and media.
  Images are limited to `data:` URLs. Inline handler attributes, `eval` and
  `<base>` are blocked. The preview removes `<script>`, `<meta>`, `<link>`,
  `<base>` and embedded frames from `index.html` before rendering.
- Before rendering, the frame restricts script execution to the SHA-256
  hash of the selected `main.js`. Computing the hash requires HTTPS or
  a local preview on localhost or loopback.
- The frame accepts one project over a dedicated `MessageChannel` from
  the parent and returns feedback on that channel. The workshop accepts bounded
  status strings, known interaction events, boolean observations and numeric
  counts before and after trusted clicks, not messages posted to its window.
- Link clicks are cancelled with a runtime message. If `main.js` navigates
  or reloads the frame, the workshop closes the preview and reports it.

Limits: `main.js` can use the CPU and memory of its process, and an infinite
loop can stall the tab. Script navigation can send network requests before
the workshop closes the frame. Navigation diagnostics omit the URL. Static hosts such as
GitHub Pages send only the meta CSP, not the header sandbox or
`Permissions-Policy`; the iframe attributes still apply. Browsers without
Permissions Policy support still enforce the sandbox and CSP.

The `navigation` query includes the workshop's active file and editor or
preview focus. Its bounded history records check results, diagnostic
locations and preview interactions, not source text or field values.

The workshop stores local Git commits, the last completed workflow result
and the last published revision in IndexedDB for this browser and origin.
The current draft, commit message and challenge evidence are saved in
workshop-specific local storage. Reloading restores them without running
learner code. In-progress workflows don't resume. **Start over** asks for
confirmation before replacing this draft and switching to a new empty local
repository. It doesn't clear other projects or browser storage. There is no remote
push or public URL. An embed can supply `onViewPages` to `RepoTown.mount`
to handle **View site** on successful Pages deployments; the engine never
executes repository files.

### Levels

A bare load opens the title screen (`public/landing.js`). It loads
`preview.json` independently of the engine, creates the preview metadata
and any sign-out form with DOM operations, and starts the room presenter
only when configured. Static sites ship empty preview settings. The title
screen shows the engine's loading progress. **Play games** opens the game
chooser. **Tutorial** resumes at the first unfinished unlocked lesson. Each
challenge card shows its pitch and your personal best, if saved in this
browser for the challenge's current seed. **Card games** opens the Workshop Planetarium
in a simulated town (`?demo&cardGames`). **Creative** opens Creative mode, **All levels** opens the in-game
menu and **Random town** generates a new town. **Studies** opens the catalog
with built-in and locally saved studies. The speaker button turns sound on
or off and shares the in-game **M** preference. Deep links, embeds and live rooms
show only the loading bar, which closes once the town is ready. The Copilot
app canvas skips the title screen and loading bar entirely.

Choose an unlocked level or **Creative mode** (`?creative`, also `?town`)
for the full simulation with no goals. **RepoTown** opens the in-game menu
with levels and theme icons. Use the toolbar gear for sound settings.
The bundled Creative town starts with two contributors who publish drafts
and mark them ready for Mona to review. Change their [playbooks](playbooks.md#choose-open-or-draft-prs)
to open PRs directly or leave drafts for a manual handoff.
Choose **Project** to open the
[issue board](contributes.md#project-boards). Drag a row from **Needs triage**
to a default label such as **Bug**, or use its **⋯** menu. Open the issue
to see its labels. Closing it moves the row to **Closed**.
Choose **Pulse** next to **Project** to open the dashboard
beside the map. It tracks open issues and pull requests (including drafts)
over simulation time and shows checks and reviews for the five newest open
pull requests. Try closing an issue and watch the count and trend change.
Open **AI trust** to follow developers' trust and distrust in AI, compare
delegation decisions and inspect observed evidence. It is enabled by default
in Creative; opening it does not assign work or change beliefs. Direct
scenario links still work.

Each guided level runs in real time, twice the usual simulation speed.
Professor Tusk, the campaign's bath-toy walrus guide, takes about two seconds to walk
out of Town Hall and gives you a challenge. The camera follows him for the
opening conversation; choose **View town** or move the camera to explore.
His speech bubble follows him in the town (`public/mona.js`). It shows the attempt's current
phase, and each next action or progress update is typed in as a chat
message on the town clock. Tap the conversation to finish his sentence. The
bubble stays above the town and moves inside any open dialog, such as the pull
request inspector, so it remains usable while you navigate. Inside a dialog,
drag his portrait or the bubble header to move it. The bubble's button toggles
the conversation, and after a quiet spell it collapses until he has something
new to say. In review lessons,
you approve Copilot's pull request using the visible criteria; Professor Tusk then
merges it. In the other lessons he reviews and merges it himself.
Select **Show instructions** or the level button and Professor Tusk explains the step
in more detail, including any review criteria. **Show less** returns to the
short conversation; neither performs the task. Choose an outlined tile,
select **Choose nearest tile** in the guide, or press `B` with the map
focused to open the issue draft. If you cancel, the guide returns to
**Choose a work site** so you can try again. Review or edit the description,
choose **Copilot** under **Assignee**, then **File issue**. If you
already filed it, select its plot and press `Enter` (`Return` on Mac) to
edit it. Choose **Copilot** under **Assignee**, then **Save issue**.
Nothing is sent to GitHub.

1. **Draw a paddle** (`?level=poem-generator`). Start the TownByte game
   **Three in a Row**. Play the PR, approve it, then open Town Hall to
   check the merged paddle on `main` before unlocking Level 2.
2. **Add an Action for Pages** (`?level=pages-action`). Configure publication.
   Professor Tusk's merge triggers the workflow. Open the Pages airport, or the
   Actions factory's **GitHub Pages** deployment link, to play the published
   game. Choose **Run workflow** in the Actions factory if it fails.
3. **Add an Agentic Workflow** (`?level=poem-workflow`). Add a workflow
   that suggests game improvements.
4. **Give Copilot a focused task** (`?level=agent-scope`). Add a falling
   drop that starts over at the top.
5. **Give Copilot context and verify** (`?level=agent-context`). Play the
   proposed paddle movement and check both edges while the drop falls.
6. **Review an agent's game change** (`?level=agent-review`). Play a PR
   that scores three consecutive catches. A miss resets the streak.
   Press A (Z) after winning to play again.
7. **Propose a manual triage agent** (`?level=agent-manual-triage`). Review
   a manually triggered workflow limited to suggesting next steps.
8. **Propose a scheduled audit agent** (`?level=agent-scheduled-audit`).
   Review a scheduled workflow that proposes an issue.
9. **Run the Review Gauntlet** (`?level=review-gauntlet`), a timed
   challenge. Six pull requests to the TownByte game Catch arrive one at a
   time. You approve, merge, request changes or close each one yourself.
   See [Review Gauntlet](#review-gauntlet).

#### Review Gauntlet

`src/engine/review-gauntlet.js` generates a seeded batch from the level's
`gauntlet` options (`count`, `start`, `spacing`, `rework`,
`notice`, optional `authors` and scoring `rules`) and
`config.game.seed`. Each pull request changes one knob line of the Catch
source (`sources.catch`). Its author draws a hidden health from
`quality.js`; below `shoddy` (default 50) it carries a
defect whose category comes from the knob's domain mix in
`playbooks/defects.json`. The town never sees health or defects: play
the PR in **Simulator** or read `main.tb` under **Files**. Mona names the
first PR ready for review and counts only work you can review now, excluding
future arrivals and PRs sent back for changes.

Requesting changes sends the PR back to its author for about `rework`
seconds. A defect is fixed as often as its category's `repair` rate, and
the PR returns for another review. Merging a defect is not flagged. It
lands on main, and with its category's `notice` chance a resident files
an issue about the symptom later. A sound PR that you close or send back is
a needless rejection, and the round's clock keeps running.

The score stays hidden until the round ends after `challenge.days` or
a day after the last decision. Each well-judged review (merging a sound
PR, or rejecting a defective one) earns 100 points times a streak
multiplier that grows by 0.5 every two consecutive good calls, up to 3×.
An escaped defect costs 150 and a needless rejection 50; both reset the
streak. The results list each pull request's consequence, including the
issue each merged defect caused. For escaped defects and needless rejections,
**Run notes** show the reviewed `main.tb` assignment and a check to try on
the next run. The best score is saved per level and seed.
Metrics `reviewScore`, `correctReviews`, `defectsEscaped` and
`needlessRejections` read 0 until the round ends.

Each lesson is an independent synthetic town, seeded with the previous
lesson's game revision and installed workflows rather than the player's
actual changes. The lessons supply authored TownByte snapshots as the base
and simulated pull request head. Use **Show review criteria** in Professor Tusk's bubble,
then open the PR building or select the change from **PRs** and press `Enter`
if needed. Try **Simulator** and inspect `main.tb` under **Files**. If the
change meets the criteria, choose **Review changes**, **Approve**, then
**Submit review**. Professor Tusk's merge publishes that head to the town's main.
The suggested briefs and PR changes are authored: the game does not evaluate an edited
prompt or automatically judge the review criteria.
The last two add a configured workflow on merge; completion does not mean
that workflow has run or that its output was reviewed. Simulated workflow
runs produce their configured safe outputs rather than interpreting the
prompt or checking the game contents.

When the pull request merges, the issue closes. Finishing the lesson saves
progress immediately. Confetti waits until you close any open dialog, such as
Town Hall or the Pages preview. With reduced motion, only the completion
message appears. Professor Tusk previews the next lesson or invites you
to Creative mode at the end of the tutorial. Follow **Next** or select
the completed level button to choose a level. Campaign links use URL fragments
to switch towns without reloading the page; browser Back and Forward revisit
the selected lessons. Existing standalone `?level=` links open the same lesson
and move it to `#level=` in the address bar. Only the current level's task
counts. Creative mode, custom scenarios,
live repositories and shared games do not earn progress.

The version 1 campaign manifest in `src/engine/levels.contributes.json`
lists `campaign.levels` contributions in display order. Each has a stable
`id`, `point` and `level` payload. This is a standalone campaign catalog,
not a HUD extension; the guide's bubble belongs to the play page rather than the
viewer. Rebuild after editing the manifest.
Each step returned by `playLevel().action()` in `public/levels.js` may add
`mona: { say, at }`. `say` is what the guide tells the player instead of the step's
`hint`. `at` names the corner he moves to when the step starts: `top-left`,
`top-right`, `bottom-left` or `bottom-right`. For example, he moves to the
bottom left during review so the centered pull request inspector stays clear.
He stays wherever the player drags him until a later step asks for a
different corner. Phones keep him at the bottom.
Each `level` has a `goal`, an Octicon `icon`, a `brief` and a
`config` with the town's `data` and `game` options. `features` is an allowlist:
use `task` and `merge` for `pullsMerged`. `changes` summarizes the proposed
result; optional `reviewCriteria` lists what the player should verify before
approving. `adds` supplies the new buildings after merge. `inherits` names
an earlier lesson whose workflows should already be installed. Lessons
have no scheduled meetings or meeting room. Opt into `issues`,
`sessions`, `editor`, `npcEditor` and `minimap` individually for additional
tools. `npcEditor` unlocks [resident and playbook editing](playbooks.md#lock-npc-behavior);
the lesson's guide stays on script.
For a playable lesson, add named `main.tb` line arrays to `sources` and
reference them in `level.townbyte`, e.g. `{"base":"blank","head":"paddle"}`.
The loader seeds main with the base. The matching Copilot PR receives
that head when built; unrelated PRs do not. This is a scenario-authored
snapshot, not an edit inferred from the task text. For an automation-only
change, use the same game source for base and head.
[Clover](#clover-console) is on unless `config.game.features.clover` is `false`.
Use `config.game.map.grid` to zone the town and `ring: 0` for no extra
parkland beyond the minimum 3 by 3 blocks around Town Hall.
The hall scales with the number of distinct
entries in `features`: up to 2 for Village Hall, 3–4 for City Hall and 5+
for Capital. Override `config.game.map.townHall` with `"village"`, `"city"`
or `"capital"`.

Set `events: ["tile", "task", "guide-merge"]` for the guided sequence.
The optional first `tile` step requires an empty issue tile (`i` on the
map). `task` waits for Copilot to pick up the issue the player files on
that tile. Finish
with `guide-merge` for Professor Tusk's automatic review, or `review` for the player
to submit an approval on the matching pull request. Professor Tusk merges in either
case. Append `play-main` or `play-pages` to require a frame from the merged
game or its Pages deployment before unlocking the next lesson. `play-pages`
requires a Pages Action with both push and manual dispatch triggers.
Omitting `events` defaults to `["task", "review"]`. Only the matching merge counts;
replaying a completed level starts a fresh sequence.

The `metric` has a `name` and positive integer `target`. Set `requires`
to earlier level IDs; all must be complete before the level can start.
The browser stores the lesson count per level in local storage, not the
town. Clearing site data resets progress.

For a free-play score challenge, set `kind: "challenge"`. A challenge
doesn't need tutorial `events`, a TownByte source, or a guide merge.
`playerMerge: true` exposes the player's merge controls; repository rules
still apply. Explicit `config.game.features` switches override the level
defaults, so enabling `economy` there keeps the city budget and ledger.
`challenge.days` sets the deadline in 20-second simulation days,
`challenge.rate` optionally sets simulation seconds per real second,
and `challenge.constraints` adds minimum goals to the primary `metric`.
On victory, expand **Scorecard** to inspect required goals and statistics,
or **Run notes** for a more detailed account when available. On defeat,
the details open automatically so you can see which goals you missed.
A run that misses a constraint cannot set a
personal best. Best scores and goal completion are saved by level ID and seed.

**Factory Tycoon** starts with an empty factory district and 2,000 AI
Credits for 30 days. Build agentic workflows from empty lots and set the
trigger, engine, safe outputs and credit caps in the crafting table. The
**AIC** counter shows the citywide balance after construction and as factories
run. Adopted outputs earn Value; failed runs and unadopted outputs don't. When the wallet
runs out, the factories break and don't refill during the attempt. The report
shows credits spent, Value per credit, failed runs and stalled days. A
stalled day is a day when any factory hits its daily cap or the city is
out of credits.

The **Greenfield** challenge (`greenfield`, controller in
`public/greenfield.js`) starts from `data.branch.files: []`. Town Hall
shows CI as "no commits yet" in gray. There are no workflows or residents, and
no river until the first release (`map.river: "launched"`). `playerMerge` lets
the player approve and merge. `map.growTownHall` grows the hall from village
to city when main has files, then to a capital when a release is published.
Its `challenge.config.roadmap` names unique `sources` in order. A Copilot task receives the stage after
the current `main.tb` on main. The milestone
metrics `firstMerge`, `ciGreen`, `deployed`, `team` and `released` record what
the repository reaches: a player merge that adds `main.tb`, a passing push
check on main, a live Pages deployment, an agentic workflow or hired resident,
and a release made while main is green and deployed. The score is `stars`
from `stargazer` visitors. Each visitor stars the first Pages deployment
they play without errors, at most once. Your own simulated star in Town Hall
changes the repository count, not the challenge score.

### Push-to-talk dictation

Focus an editable text field in the town or repository picker. Hold the
microphone button or use your keyboard:

- **Mac:** Hold **Control (⌃) + Shift (⇧) + Space**. Use Control, not Command.
- **Windows:** Hold **Ctrl + Shift + Space**.

Wait for **Listening**, speak in English, then release to replace the selection
or insert at the caret. Each recording stops after 30 seconds. **Esc**, leaving
the field or typing cancels the take. Dictation inserts the raw transcript
without cleaning it up or submitting the form.

To correct GitHub and RepoTown terms in typed or dictated text, press
**Ctrl + Shift + Period** (Control on Mac) in a nonempty field to show
**Clean up**. Press **Enter** to confirm or **Esc** to return to the field.
Cleanup edits the selection or, if nothing is selected, the whole field.
It works without microphone support and never starts the microphone.

Each tool checks IndexedDB and asks before downloading its model from Hugging
Face, with one shared worker and dialog. Dictation uses Whisper Base (about
80 to 210 MB); optional cleanup uses Qwen2.5-0.5B Instruct (about 490 to
800 MB). Qwen downloads only after you use cleanup and confirm **Download**.
**Cancel** leaves the text unchanged. Hold again after speech setup and
allow microphone access.
Clearing site data removes the cached models.
The optional inference runtime (Transformers.js and ONNX Runtime) loads
from jsDelivr. Audio and text are processed in a browser worker using
WebGPU or WebAssembly, not sent to a transcription service.

Dictation needs HTTPS or loopback, microphone permission and browser support
for recording, popovers and IndexedDB. Hosts that forbid microphones, including
the hosted sign-in server, do not enable it. The correction pass combines a
base GitHub vocabulary with this checkout's `DICTATION.md`, embedded by
`npm run build`. It never fetches instructions from the repository being viewed.

## Hosted GitHub App sign-in

Hosted mode protects the simulation and its assets with GitHub App OAuth.
Use the web flow (default) when browser redirects are available, or explicitly
select [device codes](#device-code-sign-in). Neither falls back to the other.
Local `node src/runtime/serve.mjs` remains account-free and loopback-only.
Hosted mode cannot be combined with shared multiplayer, rooms, presenter
tasks, `--city-read` or `--city-write`: it never lends the server's `gh`
account to remote users.
The existing public-repository picker still makes anonymous read-only
requests from the browser; signing in does not grant private repository access.

1. Register a **GitHub App**, not an OAuth App, on the GitHub deployment
   you will use. Set its homepage to your public origin. For the web flow, set its user
   authorization **Callback URL** to
   `https://town.example/.repotown/auth/callback`. Use the app's **client ID**
   (not app ID) and generate a client secret. Identity-only sign-in needs
   no additional repository or account permissions, private key, installation,
   device flow or webhook. Turn off active webhooks if the app is only used
   for this server. Keep expiring user tokens enabled.
2. Set `GITHUB_CLIENT_ID` and (web only) `GITHUB_CLIENT_SECRET` through the deployment's
   secret manager. Set `REPOTOWN_ALLOWED_USER_IDS` to a comma-separated
   allowlist of numeric user IDs on that GitHub deployment, for example
   `42,12345`. Resolve and independently verify each ID against GitHub's
   user API before provisioning it. Usernames are display labels, not
   authorization identifiers. Missing/invalid configuration prevents startup;
   everyone outside the list receives 403 after authentication.
3. Run behind an HTTPS reverse proxy that preserves the public Host:

   ```sh
   node src/runtime/serve.mjs --hosted --hosted-url https://town.example \
     --hosted-host 127.0.0.1 --port 4329
   ```

`--hosted-host` defaults to `0.0.0.0` for containers. The Node listener itself
is HTTP; allow access only from the TLS proxy via firewall/container network
policy. Do not expose that HTTP port directly to the Internet. Proxy all
paths to this listener, including assets; do not serve authenticated content
from an unprotected static route or cache. Set body/header/time/connection
limits and per-client rate limits at the edge. The server checks Host against
`--hosted-url` and **does not trust Forwarded or X-Forwarded-* headers**.
Its conservative additional sign-in limits count login and callback requests
together: 30/minute per direct socket peer and 120/minute globally. A reverse
proxy shares its peer budget across its users. 429 responses include
`Retry-After`. Tune edge traffic/admission accordingly.

For GitHub Enterprise Server set `GH_HOST` or `GITHUB_SERVER_URL` before
starting the server and register the app there. Dedicated `*.ghe.com`
deployments use their corresponding `api.*.ghe.com` API. GitHub OAuth/API
traffic must use HTTPS. The web flow requires PKCE support on the selected
deployment; the device flow requires GitHub device authorization support.

Users see **Sign in with GitHub**, authorize the app, and return to the
simulation with an account indicator and **Sign out**. State and PKCE protect
the web authorization code exchange. GitHub access/refresh tokens never reach
the browser and are discarded after the verified identity lookup. Sessions
use opaque, host-only HttpOnly/SameSite cookies, also Secure in HTTPS mode;
they expire after 30 minutes idle or eight hours absolute. Sign-out requires
a same-origin POST and invalidates the server-side session. It does not sign
the user out of GitHub or revoke their GitHub App grant.

For local development only, use
`--hosted-url http://127.0.0.1:4329 --hosted-host 127.0.0.1` and register that
exact callback origin in a separate development GitHub App. HTTP is rejected
for non-loopback origins or non-loopback listener addresses. Never use
production credentials for HTTP development.

### Device code sign-in

Enable **Device Flow** on a dedicated, identity-only GitHub App. Set
`GITHUB_CLIENT_ID` and `REPOTOWN_ALLOWED_USER_IDS` as above. Do not provision
a client secret for this flow. The HTTPS proxy and isolation rules still apply.

```sh
node src/runtime/serve.mjs --hosted --hosted-auth device \
  --hosted-url https://town.example --hosted-host 127.0.0.1 --port 4329
```

Click **Sign in with GitHub** and leave that tab open. Use **Copy code** or
copy the code manually, then paste it on the configured GitHub host's
`/login/device` page. Check the host, app and account before approving.
**Never share a code or approve one sent
by someone else.** Device codes can be relayed by a phisher; approval signs
in the browser that requested the code, not necessarily the one approving it.
Prefer the web flow if policy prohibits this risk.

The original tab checks for approval automatically. **Cancel** discards the
server's pending grant, not a GitHub authorization. Codes expire after at
most 15 minutes; restart sign-in after closing the tab, expiry or denial.
Poll and cancel share a separate limit of 300/minute per direct peer and
1,200/minute globally. Preserve `Origin`, cookies and `X-RepoTown-Tab` at
the proxy but exclude them and the response bodies from access logs.

### Hosted OpenTelemetry

Export is off by default. The release includes a self-contained OTLP/gRPC
exporter using Node's HTTP/2, TLS and binary buffers. It needs no npm
packages, agent, sidecar or generated code. With no endpoint configured,
the server makes no telemetry connections; JSON audit logging still works.

Set `OTEL_EXPORTER_OTLP_ENDPOINT=https://collector.example:4317` on the
hosted process to enable OTLP/gRPC traces and metrics. Use a dedicated
collector origin, no path or URL credentials. `OTEL_EXPORTER_OTLP_PROTOCOL`
must be `grpc` if set. For private PKI, set `OTEL_EXPORTER_OTLP_CERTIFICATE`
to the CA bundle path. For mTLS also mount `OTEL_EXPORTER_OTLP_CLIENT_CERTIFICATE`
and `OTEL_EXPORTER_OTLP_CLIENT_KEY` as paired, restricted PEM file paths.
Only IP loopback permits plaintext for development. Custom OTLP headers
aren't supported; use mTLS for collector authentication. Don't enable
automatic HTTP instrumentation. Restrict egress to the approved collector
and GitHub endpoints.

Filter on `service.name=repotown-hosted` (override with `OTEL_SERVICE_NAME`).
Each server run has a random `service.instance.id` shared by traces and metrics.
`OTEL_SDK_DISABLED=true` suppresses export even with an endpoint configured.
The server exports metrics every five seconds once it starts listening,
**including when idle**.

| Monitor | Signal |
| --- | --- |
| Liveness and restarts | Alert on missing `process.uptime` samples (seconds); check the collector before concluding the server is down. A new instance ID distinguishes restarts. |
| Resource pressure | Track resident memory with `process.memory.usage` (bytes). Sum the rates of `process.cpu.time` (seconds) across `cpu.mode` values `user` and `system` for CPU cores used. |
| Saturation | Compare `nodejs.eventloop.utilization` (0–1 over the last interval) with `http.server.active_requests` by method. Sustained high utilization with rising concurrency can indicate overload. |
| Traffic, latency and errors | Use the `http.server.request.duration` histogram (seconds) for request rate, percentiles and 5xx fraction by route, method, flow and status. `error.type` identifies 5xx codes and `connection_aborted`; 4xx responses are not server errors. |
| Sign-in | Track `repotown.auth.events` by event and flow. Alert on rising denials, throttling and upstream errors. |

Alert on `telemetry.export_failed` and `telemetry.spans_dropped`. Correlate spans to protected
audit lines by `traceId`. The audit-only `attemptId` connects device starts
to subsequent bound requests without identifying the browser or revealing
the grant. No raw URLs, headers, user IDs or logins are
exported as span or metric attributes. The scheme comes from `--hosted-url`,
not forwarded headers. Sums and histograms are cumulative. Each batch
includes up to 1,024 buffered spans and has a three-second deadline.
Export is best effort, without retries: collector
outages can lose telemetry but do not grant or deny access.
Allow graceful shutdown on SIGTERM. Retain audit records separately in an
access-controlled, tamper-resistant sink under your retention policy.

### Operations and security boundary

This is a hardened **single-process authentication baseline**, not a
certified enterprise identity platform. Sessions, pending flows and rate
limits are bounded in-memory state, not a distributed store. A restart
signs everyone out. Run one instance; multi-instance shared session storage,
central revocation, organization/team policy, SSO enforcement, MFA assurance
and compliance certification are not implemented. GitHub authentication
does not attest that an organization SSO/MFA policy was satisfied.

To remove access immediately, update the numeric allowlist and restart;
the restart invalidates all existing sessions and pending flows. Reload
secrets by restarting after rotating them in GitHub and the secret manager.
GitHub grant revocation does not automatically end an already established
local session: no tokens are reused and no revocation webhook is processed.
Do not treat this mode as protecting sensitive/private repository data.
Already delivered JavaScript, game data and browser saves cannot be recalled
by server logout.

Forward the server's `hosted: {JSON}` audit lines to access-controlled,
retention-managed logging. They include timestamps, event names, HTTP
denial status and numeric user IDs when applicable, never cookies, tokens,
codes, secrets or callback query strings. Protect these identifiers as
personal data. Configure the proxy/APM to omit callback query strings,
Cookie/Authorization headers and request/response bodies from logs too.
Monitor denied sign-ins, upstream failures, throttling and process health.
The CSP forbids inline/evaluated scripts, framing and cross-origin forms.
Inline styles remain allowed because the game generates styles dynamically.
Use a dedicated origin, a supported Node runtime, restricted egress to the
configured GitHub deployment/API, a least-privilege OS account and a
read-only runtime filesystem.

The [hosted authentication specification](hosted-auth-spec.md) defines the
protocol, threat model, normative controls and conformance checks.

## Shared multiplayer

### Multiple screens

For a Node-hosted world, open the same `play:` or `join:` link **including
its fragment** in each window. Each window gets its own client, camera and
selection. The address bar no longer contains the token after joining.

Without a multiplayer server, open `/?screens=wall` in multiple windows
of the same browser profile on the same origin (HTTPS or localhost).
Use another name for a separate world. The first window holds a Web Lock
and runs the simulation. All windows, including that one, use separate
City clients over BroadcastChannel. The host's `config.data` and `config.game`
initialize the town; `config.view` stays local to each screen. Ordinary
pages without `screens` remain independent. This mode is for synthetic
towns, not live repositories, campaigns, or room sessions.

If the host exits, the next window starts a new simulation from its last
confirmed repository rows. The clock and NPCs restart; in-flight edits
may be lost. Closing every window discards the world. Use Node when the
simulation must continue uninterrupted. A multiplayer page always uses
Node, never a browser fallback after an unsuccessful join.

Embeds can call `await RepoTown.joinScreens({ name, data, game })` and
mount `session.client` as `world`. Call `session.close()` on teardown.

### Node host

Run `node src/runtime/serve.mjs --multiplayer` to play one city with friends. It
does not need a room, presenter or phone page. The server runs the
[authoritative simulation](#server-and-clients) in Node. Every browser is an
equal player with a client replica over one WebSocket.

```sh
node src/runtime/serve.mjs --multiplayer
```

1. Open the printed `play:` URL to join from this computer.
2. Share the printed `join:` link with up to 15 other players. They open it in
   a desktop browser on your network. Use `--multiplayer-url` with an HTTPS
   tunnel for players outside your network.
3. Pan, select and build as usual. Each edit is a transaction that the server
   applies in arrival order and streams to every player. Conflicting edits
   are rejected, so the server's state wins. NPCs, workflows and runs keep
   simulating on the server while nobody plays.

The bar shows the number of players. Click it to copy the invite link.
The workflow editor, queue dispatch and issue form need a local simulation
and stay hidden for players. Live GitHub repositories, history playback and
the [room](room.md) cannot be combined with `--multiplayer`.

| Option | Default | Effect |
| --- | --- | --- |
| `--multiplayer-host` | `0.0.0.0` | Address of the player listener; the game API stays on loopback |
| `--multiplayer-port` | `4331` | Player listener port; `0` picks a free one |
| `--multiplayer-url` | LAN address | Public `http(s)` origin printed in the join link, such as a tunnel |
| `--multiplayer-max` | `16` | Player cap, 1-256 |
| `--multiplayer-data` | small synthetic town | [Repository data](#data) JSON file to start from |
| `--multiplayer-game` | `town` | Built-in game id |

The join link carries a random token in its fragment. The page moves the token to session storage,
so it stays out of server logs and the visible URL. Anyone with the link can join and edit
the shared city. Restart the server for a new token.
The server assigns each connection a player id (`p1`, `p2` and so on) and
binds its requests to that id. Without an `https` tunnel, traffic on the LAN
is unencrypted. The city lives in server memory and resets on restart.

A custom page can join with
`RepoTown.joinCity({ token, url })`. It resolves with
`{ id, client, invite, players, onPlayers(fn), close() }`. Pass `client` to
`RepoTown.mount(container, { world: client })`. The socket at
`/.repotown/multiplayer/socket` takes the token as its first message and
answers `{"hello":{"id","players","invite"}}`, then carries the
`Transact` and `Watch` frames of the [City service](#through-the-live-room)
and `{"players":n}` roster updates.

## Loading

For an embedded game, serve `public/` over HTTP or HTTPS, give the container
a size and load your entry point as a module:

```html
<main id="game" style="height:100dvh"></main>
<script type="module" src="start.js"></script>
```

```js
// start.js
import RepoTown from "./engine/city.js";

const town = RepoTown.mount(document.querySelector("#game"), {
  id: "town", data: RepoTown.emptyCity(), game: { game: "town", seed: 7 },
});
```

Keep `engine/modules/` and `engine/assets/` alongside `engine/city.js`.
`RepoTown.spawn()` uses a module worker from the same tree. No other library
is needed. In Node, import the same default export:

```js
import RepoTown from "./public/engine/city.js";

const world = RepoTown.createWorld(RepoTown.emptyCity(), "stroll");
world.step();
```

The mascot pictures resolve relative to `city.js`
(`assets/avatars/<avatar>.jpg`). Pass `assets` to override that base.

## Data

Every field except the ids is optional. The default branch's reserved id remains
`"branch"` (`RepoTown.HALL`) for runs, flows and NPC visits. Town Hall is
also selectable in the building list, including without WebGL.
Unknown states, engines, avatars or flow ends throw with a message that names the field.

```js
{
  name: "octo-org/repo",
  stars: 5800,                            // optional non-negative count shown at Town Hall
  host: "https://github.com",             // optional GitHub Enterprise host, or false for no links
  branch: { name: "main", status: "success" | "failure" | "running" | "pending", requireCI: true | false },
  issues: [{ id, number, repo, title, body, state: "open" | "closed", closeReason, assignee, labels, url, commentMemory, work,
             timeline: [{ time, text, body }] }], // optional body holds a comment's Markdown
  features: [{ id, title, url }],         // platforms for stacking PR constructions
  pulls: [{ id, number, repo, title, state: "draft" | "open" | "merged" | "closed", size, // lines changed: construction scale
            branch, base, body,           // optional head branch, base branch and description (up to 4,000 characters)
            checks: "success" | "failure" | "running" | "pending",
            review: "approved" | "changes" | "pending", author, closes, url, commentMemory, work,
            feature,                      // optional feature id: stack in pulls[] dependency order
            health }],                    // optional floor quality, 0 to 100
  runs: [{ id, number, repo, name, status: "queued" | "running" | "success" | "failure" | "cancelled", for, url,
           workflow: { on, jobs, runsOn, permissions } }], // optional, see "Actions crafting table"
  deployments: [{ id, environment, url,   // published site, not the API or workflow log
                  status: "queued" | "pending" | "running" | "success" | "failure" | "inactive" | "unknown" }],
  releases: [{ id, tag, name, state: "published" | "prerelease", publishedAt, assets, notes, url }],
  agents: [{ id, number, repo, name, engine, // see "Agentic workflows" for engine IDs
             status: "idle" | "running" | "success" | "failure", for, url,
             lab, sessionPrompt, sessionAic, queuePosition, // simulated labs also accept "pending"
             memory,                      // optional stored memory entries, 0 to 8
             workflow: { on, tools, outputs, prompt } }], // optional, see "Agentic workflows"
  queues: [{ id, name, agent, items: [{ id, title, target }] }], // see "Work queues"
  dependencies: [{ id, name, version, latest, ecosystem, upstream, upstreamOwnerId, // see "Dependency boats"
                   severity: "low" | "moderate" | "high" | "critical", number, repo, url, // Dependabot alert
                   state: "healthy" | "outdated" | "alert" }], // optional, derived when left out
  codeScanning: [{ id, title, rule, tool, path, line, message, // see "Code scanning hazard plots"
                   severity: "note" | "warning" | "error" | "low" | "medium" | "high" | "critical",
                   state: "open" | "fixed" | "dismissed", number, repo, url }], // state defaults to "open"
  advisories: [{ id, title, ghsa, cve, ecosystem, package, reporter, description, repo, url, // see "Security advisory quarantine plots"
                 severity: "low" | "moderate" | "high" | "critical",
                 state: "triage" | "draft" | "published" | "closed" | "withdrawn", // defaults to "draft"
                 cveState: "requested" | "reserved" | "published", cveRequestedAt }], // derived from cve when left out
  memories: [{ id,                        // a repo-memory branch such as "memory/default": a data center
               files: [{ path, content }], // up to 16 files, content up to 4,000 characters each
               number, repo, url }],      // optional; see "Repo memory data centers"
  secrets: [{ name, updatedAt }],         // Actions repository secrets: names only, never values; see "Secrets bank"
  variables: [{ name, value, updatedAt }], // Actions repository variables
  people: [{ id, avatar: "mona" | "ducky" | "waypoint" | "tusk" | "pip" | "patch" | "beacon" | "howl" | engine, label, visits: [entityId, …],
            script }],                    // optional NPC script name, see "Games and NPC scripts"
  flows: [{ from, to, label, active }],
  events: [{ text, time }],               // the footer ticker, oldest first
}
```

For [NPC playbooks](#npc-playbooks), optional `work` describes `domain`,
`priority` and `regions`. Issues can add equivalent `alternatives`; PRs
can add `head`, `authorId`, `sponsor` and `requiredReviewers`. Use resident
IDs for the people, and change `head` when replacing a revision. See the
[scenario fields and constraints](playbooks.md#build-the-surrounding-town).

With `game.simulation.architecture`, optional `work.operations` records
the intended software edits. Open **Architecture** on an issue or PR to
[compare the dependency map with a resident's forecast](architecture-view.md).
This versioned software graph is independent of building shapes and height.

In a simulated repository, include `{ path: "main.tb", content: source }`
in `branch.files` or `pulls[].files` to enable the [TownByte Simulator](townbyte-spec.md).
Town Hall and PR buildings then open **Simulator** on the first click,
using only that branch's or PR's own file. Use the D-pad or arrow keys
and **Z**/**X** for **A**/**B**. Pause to step through individual statements.
Merging a source PR applies its changes to main. If the same lines changed
on both sides, choose **Keep main** or **Keep PR** for each conflict in
Simulator, then review the new head. See [merging TownByte text](townbyte-spec.md#merging-text)
for the saved history and review API. Omit `pulls[].files` on unrelated PRs;
an explicit empty array represents a head without `main.tb`.

On a pull request, **Files** shows the files supplied by that revision, not
the default branch. It opens `main.rb` if present, otherwise `main.tb` or the
first file. On a Pages run or airport, **Files** shows the published snapshot.
Simulator only shows source for a broken program, with the failing line highlighted.
The Code and Files tabs, repo-memory files and Simulator show `.tb` keywords and operators
in red, built-ins in purple, constants in blue and comments in muted text.
Highlighting works on incomplete programs and conflict snippets without running them.

Otherwise, click or tap Town Hall or its icon to centre it, then click again or press `Enter` to open
its details. Town Hall opens on **Team** when people are enabled. Select
**Code** for repository details, CI, stars and source files. Local source
opens `main.tb` by default, then `README.md` if there is no game, or the
file list if neither exists. Select **Back** to browse from the root.
Hover over an abbreviated star count (for example, `5.8k`)
for the exact number. The dialog shows `0` for zero stars and hides the button when
the count is unknown. In a simulation, click the count to add a star for this
view and **Starred** to remove it. Public and read-only repositories show the
count without allowing changes. GitHub supplies it with the regular snapshot,
without a separate request or timer.

Open **Team** in Town Hall to use the same crafting table as Agentic
Workflows. Pick up a resident from the grid and select the book in the
result slot to edit their playbooks. Escape puts a held tile back.

To change the team, drag Mona or Ducky from **Inventory** to an open slot,
or select the avatar and then the slot. Move a teammate back to inventory
to remove them. Shift-click or Shift+Enter quick-moves a tile. Review the
changes under the grid, then choose the checkmark or **Apply team changes**.
Closing Town Hall discards unapplied changes. New residents start idle.
Removing a resident clears their assignments, not the shared playbooks.
Finish active work, meetings and on-call duties first. Manage a shared
team in its home town and bring away residents back before removing them.
Guides and coding agents appear in the grid but cannot be edited or removed.

Choose **Browse source** in Town Hall to explore the default branch without
leaving the town. Open a folder or file, then use **Back** to return to its
parent. Public and live towns read GitHub contents on demand, not during
polling. Previews are read-only UTF-8 text up to 64 KB. GitHub returns at
most 1,000 entries per folder. Simulations show local files directly; set
`branch.files` to an array such as `[{ path: "src/app.js", content: "..." }]`
(up to 16 files, 4,000 characters each). No repository is contacted.

The floating **CI** icon shows `branch.status`: a check for passing, a cross
for failing, sync arrows for running or a clock for pending.
On an active simulated playbook board, a merge starts the configured
`push` checks. A [flaky test](playbooks.md#flaky-tests-on-main) can turn
the icon red even though the PR passed its required checks.
Hover over it for the default branch name. For public and live repositories, it uses the
newest run of each non-agentic workflow on that branch in the current poll.
A newer pull request run can appear in the factory without changing the badge.
If there are no matching runs or all were cancelled, CI shows pending.

#### Deployment airports

The [experimental on-call playbook](contributes.md#on-call-coverage)
drives one synthetic airport. See the [decision record](https://github.com/githubnext/repotown/blob/main/spec/production-decision.md)
for how deployment jobs differ from production traffic.

Each deployment environment gets a 6×2 airport. The front row is one 6×1
runway. Behind it are a one-tile control tower, two 2×1 gate buildings and
one aircraft parking tile. A plane taxis out, pitches up and banks over
the tower before landing and returning to its parking spot. Two short
trails of engine smoke fade behind it. The airport represents
the deployment; the plane represents traffic. Flights continue regardless
of deployment status. Select any part of the airport to inspect the same deployment.
Choose **Deployments** to find one. Hover over an airport with an HTTPS site URL to preview it in a read-only
frame. Previews require a secure browser context with credentialless iframe
support. The sandbox allows no exceptions. The browser contacts the site
without reusing your existing cookies or sending a referrer. Sites and hosts
can still block embedding. Click the centred airport and follow **View site** to open
the full page; the toolbar link and **O** open the same destination even when
a preview isn't available. For example:

```js
deployments: [
  { id: "docs", environment: "github-pages", status: "success" },
  { id: "preview", environment: "staging", status: "running", url: "https://staging.example.org/" }
]
```

Keep the same `id` across updates to keep the lot. The environment defaults
to the id and status to `unknown`. GitHub's `in_progress` and `error` states
appear as `running` and `failure`. An explicit HTTP(S) site URL wins. For
`github-pages` on GitHub.com, the default is `https://owner.github.io/repo/`
or `https://owner.github.io/` for the owner's `owner.github.io` repository.
Without a known site, a linked repository opens its Deployments page instead.

In simulated TownByte repositories, a merge triggers configured `push`
workflows with a `deploy-pages` step. The Actions factory shows the latest
run's status, each job and a log written from its steps, plus a link to the
Pages deployment. The Pages airport opens the Simulator for the last
successfully published game, even while a replacement builds or after a
failed deployment. A live run shows its status but no log, since its steps run
on GitHub. The deployment's `run`
identifies its Actions factory and `sourceRevision` pins the published
`branch.townbyte` revision. For a seeded successful Pages deployment without
a revision, the initial snapshot is main. Omit `run` only if a single
successful Pages workflow identifies the factory unambiguously.

In a town with simulated production, inspect the first airport to see
service health and version separately from the latest deployment status.
The tower lights and floating icon show deployment status. At this airport,
successful requests set the pace of flights. Zero throughput or an outage
grounds the plane; a cross on the runway means service is unavailable.
Other airports keep their regular flights.
Town-wide [rain](#weather) shows the airport's weather, waiting planes show retry backlog and a pause mark on a gate
means ordinary deployments are frozen. Zoom in for the on-call developer’s
avatar above the tower. With reduced motion, planes stay parked and
rain stands still.

##### Observability Center

Select the production airport and **Build Observability Center**. A separate
receiving station with a satellite dish appears in the Telemetry district.
Select the dish, or use **Buildings → Telemetry → Observability Center**,
to inspect the collector. The airport still handles deployments. Adding
replicas costs the town build price. To start with collection enabled, open
`/?demo&production&observability&dashboard=repotown.otel:overview`.
**Overview** distinguishes missing readings from successes. Use
**Hold window**, compare cohorts in **Metrics**, pin an interval and open
its exemplar. Follow the waterfall to related logs or **Show in town**.
Select a drawn connection to inspect its evidence. In **Incidents**, cite
your pins when requesting work. In **Collector**, compare dropped signals
and costs before increasing sampling, capacity or retention.

Choose **Layers → OTel feeds** in the camera toolbar to follow signals
from the airport to the dish, even with the map closed. Run an agent or Actions
workflow, then follow the street arrows from its building to the Center.
Moving dots mark recent observations; static routes can represent
older evidence, including during a collector outage. Click a route to open
the latest retained trace, log or metric. On a shared street, choose a
source and **Inspect evidence**. Select the Center label or **Collector**
to check the queue, losses and policy. The count is sending buildings,
not requests. Missing routes do not mean the service is healthy.

Type `/otel SELECT service, status, failed FROM otelServices` in
[Clover](chat-command.md#query-simulated-opentelemetry) to query retained
evidence. You can also [query the dashboard tables](contributes.md#dashboards-and-metrics)
or download simulated OTLP JSON locally. External transmission is off by
default and requires [explicit server forwarding](runtime.md#forward-simulated-opentelemetry).

For a repeatable eight-hour shift, choose **Incident drill**. Start Case 1
with **Targeted** and **I will investigate**. Advance 15 minutes at a time.
Compare releases and cohorts, select the evidence supporting your
hypothesis and record it. Intervene, wait for new observations and verify
recovery before finishing the shift. A quiet dashboard is not proof of
recovery. Only manual shifts count toward mastery and tighter budgets.
Replay with **Observe only** and then **Delegate** across all three
collection policies to compare cost and impact on the same seed. The
seven cases use a separate clock and never change the live town.

##### The Canary

Open `/?demo&production` or `/?level=storm-season`, inspect the production
airport and choose **The Canary**. This local exercise runs the airport
engine with its own clock and copies the town's eligible roster; it never
ships training builds to the town. Compare standard-only and batch traffic
on Search. Try an absolute rollback threshold on Checkout and check whether
both versions fail. Choose stages, observation time and promotion criteria
again on Inventory. The debrief scores the first transfer attempt separately
from replays in this session. [Configure the town's own rollout](contributes.md#on-call-coverage)
to supervise actual playbook-driven builds instead.

##### Bad weather and deployments

In **Storm Season**, the guide updates the forecast in the heading.
The conversation tracks incidents, deployment freezes and on-call changes
without repeating the countdown each hour.

Weather is the simulation's stand-in for outside pressure on the live
service, such as traffic surges, slow dependencies or provider trouble.
It is not a GitHub state. Rain and storms act only on the simulated
production service, never on the deployment itself. With default
parameters:

| Sky | Service stress | Outage risk | Recovery |
| --- | --- | --- | --- |
| `clear` | 0% | normal | normal |
| `rain` | 40% | ×1.5 to ×2.5 | up to 1.4× slower |
| `storm` | 100% | ×2.7 to ×12 | up to 2× slower |

- **Fragile releases suffer most.** Risk is relative to the same release
  in clear weather. The low end of each risk range is a
  release with no technical debt and perfect quality. The high end is
  a release with maximum debt and zero quality. A release shipped in bad
  weather adds its own change risk on top, so a storm makes an outage
  after a risky release far more likely.
- **Deployments still run normally.** Weather never fails or cancels a
  workflow run, changes a deployment's status or blocks a merge. It also
  never freezes releases on its own. Ordinary deployments are held only
  when the resulting incident pages critically (`criticalFreeze`) or, with
  `budgetFreeze`,
  exhausts the error budget. Emergency rollbacks and fixes can still ship.
- **Storms complicate diagnosis.** A fault that starts in a storm is
  attributed to external stress unless a risky release from the last six
  hours explains it. Rain is never blamed. The on-call responder notes the
  storm as the first suspect but still rolls back a matching recent release
  if symptoms persist. Rolling back or fixing does not change the weather.

The airport's details show the weather and stress, for example
**Storm · 100% service stress**. Towns without simulated production
draw [weather](#weather) only as decoration. The exact hazard and recovery
formulas are in the source repository's
[production model](https://github.com/githubnext/repotown/blob/main/spec/production-model.md#stochastic-kernel).

Use **Buildings** → **Deployments** → **Alt+Enter** for the same information
without relying on animation or colour. Check the incident stage, error budget
spent, freeze reason, pending deployments and remaining on-call hours.
Inspect a developer to see their current activity, interrupted work, fatigue,
remaining rest, night pages and efficiency. These readings are simulated,
not reports from the linked website.

The deployed version's `quality` is the mean score of merged PRs divided
by 100. Each PR contributes its [modeled reliability](playbooks.md#manage-technical-debt)
when available, otherwise its floor `health`. Skip missing scores and use
0.9 if none exist. Functional escapes can raise incident risk without
changing visible floor health or guaranteeing an outage.

Both the public picker and live mode show the newest deployment per
environment from the last 30 deployments, up to three environments with
priority for GitHub Pages. They use the latest status's `environment_url`,
then the Pages site's `html_url` when available, including custom domains.
Sites published from a Pages branch can appear even without a recent deployment.

#### Shipyard

Towns with dependencies or releases enabled have a river along their northern
edge. Disabling both removes the river and its bank. The Shipyard stands on
the near bank and launches one boat at a time from its right end.
Choose **Releases** to focus a dock and replay its launch. Hover over the
boat to see its label. With reduced motion, the boat stays by the quay.
With the dock centred, click the boat, click its dock even after it sails away, or press
**Enter** on the selected dock to read the release notes. The tag links
to the release on GitHub. A green tag marks a published release and an
amber hourglass marks a prerelease.
Each ship carries one crate per uploaded asset, up to four; the details
show the full count. Releases are read-only, separate from deployments
and Actions runs.

```js
releases: [
  { id: "preview", tag: "v2.0.0-rc.1", state: "prerelease", assets: 2 },
  { id: "stable", tag: "v1.9.0", name: "Winter", notes: "Adds offline play." }
]
```

Supply an `id` and `tag`. The name defaults to the tag, state to
`published` and `assets` to zero. `publishedAt` is the publication
timestamp. `notes` is plain text (up to 4,000 characters). An explicit
HTTP(S) `url` overrides the repository's release tag link. Public and
live repositories read the first six entries from GitHub Releases, omit
drafts and shorten longer notes. They never download assets.

#### Features and floors

A PR starts as a house and grows with its changed lines (additions plus
deletions): an apartment at 20, a high rise at 100 and the Empire State
Building at 500. Height also grows within bands up to a cap. A PR with `files`
uses the diff between snapshots, including removed files. RepoTown compares
`main.tb` against the PR's fork point and other files against the default branch.
Other PRs use `size`. A smaller diff can shrink the building without moving its lot.
When a simulated issue declares `work.regions`, its coding agent and factory
use the [same changed-line estimates as playbooks](playbooks.md#developer-coding-loop).
Live PRs use GitHub's reported changes, never simulated edits.
The PR id seeds its finishes, proportions and orientation. Reviews, checks
and merges do not change its design. The building list and tooltip name each model.

A feature stacks these complete constructions on its lot, with corner supports
and flat platforms between them. The existing `stack.floor`, `base`, `top` and
`feature.stack.floors` fields still describe their vertical positions. Within
each feature, **the order in `pulls[]` is the dependency order**, bottom first;
states never reorder it. A draft shows thick beams along its architectural
edges without filled faces, triangulation diagonals or window panes. An open
PR has walls, and a merged PR is occupied with lit windows. Closed PRs lie as
rubble beside the stack and no longer block it. A crane works on the top
construction until it merges. A PR without `feature` stands alone with the
same architectural library.

An open pull request needs a developer's approval (`review: "approved"`) and
by default, passing or absent checks before it can merge. Set `branch.requireCI`
to `true` to require success even when no workflow reports a result, or `false`
to allow advisory checks. `work.requireCI` on a PR overrides the branch rule.
See [repository checks](playbooks.md#repository-checks-and-merge-rules).
Missing approval or a dependency
conflict makes an open PR `blocked`. `stack.ciBlocked` separately reports
whether the check rule prevents an open PR from merging. Either gate prevents
readiness, but CI alone does not count toward `blocked`. A PR can
merge only once every construction below it has merged. Otherwise it has a
simulated **merge conflict** (`stack.conflict`): a red cross, red barrier and
conflict sign explain why it cannot merge even with approval and green checks.
`world.merge(id)` returns `false` without changing its state; merging the earlier
PRs clears the conflict. During a conflict `stack.blockingPR` identifies the
lowest unmerged floor, skipping closed PRs. Drafts also show dependency conflicts, but only open
PRs count toward `summarize().blocked`. A feature's state is
`planned` (no floors), `building`, `blocked` or `shipped` (every floor merged
or closed), and its health is the mean health of its merged floors.

PRs managed by [playbooks](#npc-playbooks) additionally need the required
independent human approvals on the current head, no blocking review or
required CI findings and no outstanding reconciliation. Nonblocking findings
and undetected defects can survive approval. Conflicts from overlapping
code regions are distinct from `stack.conflict`. A managed PR's
[actual and observed quality](playbooks.md#follow-quality-through-a-revision)
are separate from the floor's visible `health`. Set `work.initialQuality`
and `work.coupling` (integers, 0 to 100) to vary initial defect risk and
repair complexity independently at the same `size`.

`health` (0 to 100) is a floor's quality. Healthy floors have clean walls and
lit windows; below 75 the walls tint toward the failure colour and below 50
they crack. Each building that reports a health, a feature (its mean) or a
standalone pull request (its own), also carries a HUD progress bar above its
sign that fills with its health: by default green from 75, orange from 50
and red below. Customize or hide it with
[`city.bars`](contributes.md#query-city-bars).
Every floor producer, each agent engine and each avatar, draws
the health of the floors it builds from its own seeded normal distribution
(`RepoTown.quality`, `{ mean, spread }` per producer; Mona is the most
careful, `pi` the most erratic). Tune it with the game's `quality` option.
`summarize` counts `blocked` floors and `features`.

#### Dependency boats

Each dependency is an external release: a cargo boat docked on the town
bank to the left of the Shipyard. Berths fill in `dependencies[]` order, clear
of the release channel. `entity.line` still gives the `{ prev, next }`
dependency ids within each `ecosystem` (or `""` at either end).

Set `upstream` to the package's GitHub.com `owner/name` (for example,
`react/react`) to show the owner's avatar over the boat. GitHub Actions
dependencies can use their `owner/name` package name directly. When known,
set `upstreamOwnerId` to the numeric GitHub owner ID (for example, `102812`).
It takes precedence over the login when loading from `avatars.githubusercontent.com`.
Without an owner or if loading fails, the boat keeps its state symbol.
`repo` and `number` still identify the
consuming repository's Dependabot alert, not the upstream project.

When `state` is left out it is derived:
`alert` when a Dependabot alert is given (`severity` or `number`), else
`outdated` when `latest` differs from `version`, else `healthy`.

- `healthy`: green cargo and an owner avatar or package sign.
- `outdated`: amber cargo and an hourglass sign.
- `alert`: a sinking bow, a red alert sign and an oil slick. More severe
  alerts leak more droplets.

A Dependabot alert `number` links to `security/dependabot/<number>`, and
`alert 12` or that URL [resolves](#github-references) to the boat.
`world.upgrade(id, by)` updates a dependency to its `latest` version,
clears its alert and stops the leak. When the installed version changes or
the dependency becomes healthy, the boat sails out, turns and returns to
its berth. With reduced motion it stays docked. `summarize` counts `dependencies`,
`outdated` and `alerts`, and the toolbar shows their chips when they are not 0.

#### Code scanning hazard plots

Each code scanning alert is a hazard plot in the Issues district, next to
issues but drawn as a danger zone. An `open` alert has an orange pad, a shield
with an exclamation mark, striped barriers and flashing beacons. The beacons
are taller for `critical`, `high` and `error` alerts. A `fixed` alert shows a
shield check, and a `dismissed` alert shows a shield cross. Its map signs
use the `shield`, `shield-check` and `shield-x` Octicons. `title` falls back
to `rule`, and `tool` defaults to `CodeQL`.

A `number` links to `security/code-scanning/<number>`, and
`code scanning 7` or that URL [resolves](#github-references) to the plot.
Clicking a plot opens its read-only details, never the issue editor. With a
coding agent it drafts a fix task with the rule, severity, location and
message. Code scanning has no `on: issues` trigger. `summarize` counts
`scans` and `openScans`.

The bundled `repotown.codescanning` extension provides the toolbar counter,
legend row, **Code scanning alerts** pickers, navigation group, details rows
and session context. Signed-in `gh` towns read open alerts with
`repos/<repo>/code-scanning/alerts`. Anonymous public towns skip that read
because GitHub requires a token. Without access, the town shows no plots.

#### Security advisory quarantine plots

Each repository security advisory is a red quarantine plot beside the orange
code scanning hazards. A reported (`triage`) advisory shows a shield with an
exclamation mark and an accepted `draft` a padlock, both fenced with red
barriers and beacons (taller for `high` and `critical`). A `published`
advisory lifts the fence and raises a banner. A `closed` advisory shows a grey
cross and a `withdrawn` one a grey dash. A CVE adds a plaque by the shield.
`ghsa` defaults to an `id` that is a GHSA ID, links to
`security/advisories/<ghsa>`, and that ID or URL
[resolves](#github-references) to the plot.

`world.advisory(id, action, by)` applies a maintainer's transition and returns
whether it applied:

| Action | From | To |
| --- | --- | --- |
| `accept` (Accept and open as draft) | `triage` | `draft` |
| `close` | `triage`, `draft` | `closed` |
| `reopen` | `closed` | `draft` |
| `publish` (Publish advisory) | `draft` | `published` |
| `requestCve` (Request CVE) | `draft`, `published` without a CVE | `cveState: "requested"` |

Only GitHub withdraws an advisory. GitHub is the CNA. It reviews a CVE request
for three game days (GitHub's 72 hours), then assigns a deterministic
`CVE-2026-NNNNN` ID. The CVE is `reserved` until the advisory is published and
`published` once it is. The inspector shows the available transitions as
buttons. The `spec/CityAdvisory.tla` TLA+ model checks the
transitions, the review and the privacy rule below.

Draft advisories are private. Ordinary multiplayer servers do not replicate
advisories. Read-only historical replay shows only a digest ID and recorded
state. Rooms, replays and live GitHub cities show no transition buttons,
and `world.advisory` throws there. `summarize` counts
`advisories` and `openAdvisories` (`triage` and `draft`). The bundled
`repotown.advisories` extension provides the toolbar counter, legend row,
**Open security advisories** picker, navigation group, details rows and a
session context for fixing in the advisory's temporary private fork.

#### Work queues

Each pool is a pallet of strapped crates, one per waiting item up to six.

In a simulation, `outputs: ["enqueue"]` sends one new work item to the
queue named by `world.dispatch(factoryId, queueId)`, or otherwise the first
queue whose `agent` is that factory. With no matching queue it produces
nothing. An issue, pull request or feature the factory is working on becomes
the item's target. The crate enters `items` and can be dispatched or
cancelled only after delivery. `enqueue` is City-only: it is not offered
for live edits or written as a gh-aw safe-output key.

The **Waiting** vital sign counts all items, including those above the visual
limit. Pick a pool there and press `Enter`, or click its centred stack to open the
crafting table. Empty pallets stay on the map. Try **Triage backlog** in the
City demo.

```js
{
  issues: [{ id: "bug", number: 42, title: "Cache misses" }],
  agents: [{ id: "triage", engine: "copilot" }],
  queues: [{ id: "inbox", name: "Incoming", agent: "triage",
    items: [{ id: "job-1", title: "Investigate cache misses", target: "#42" }] }]
}
```

Items appear in input order; their ids must be unique within the pool.
Select any crate to review its target (an issue, pull request or feature) and
the queue's configured workflow. **Dispatch** queues a manual run of that
workflow, not the item's title as a prompt. Without a target it uses the
factory's `for`. Without a configured workflow, dispatch is unavailable.
**Cancel work** removes only waiting work; it never closes the target or stops
a run.

On the simulation world, `dispatchWork(poolId, itemId, agentId)` defaults
to the pool's `agent` if the caller omits the factory. It leaves the item
waiting and returns `false` if the factory queue is full or the city is
broken. Both it and `cancelWork(poolId, itemId)` return `false` for an
already removed item. Success removes the item, returns `true` and emits
`queue:dispatched` or `queue:cancelled` with `{ id, item, agent, target }`.
As with other repository data, `update` replaces the pools; external feeds
must reflect removals. Live GitHub views and client replicas are read only
for queues; run simulation commands on the server world.

### Related work

Inspect an issue or pull request and follow **Related work** in either
direction. For example, follow **Blocked by** to a prerequisite, then
**Closing PR** to see the change and its requested reviewers. **Back**
retraces the path without changing the town selection. Numbered items outside
the loaded town open on the configured GitHub host, or appear as text when
links are off. Navigating the graph is read-only. In the simulation, merging
a pull request closes each open issue in town linked by `closes` or its inverse
`closedBy` as completed. Closing without merging leaves issues unchanged.
Mentions do not close issues, and related links do not gate merges.

```js
{
  name: "octo/town",
  issues: [
    { id: "launch", number: 1, related: [{ relation: "blockedBy", ref: "#2" }] },
    { id: "setup", number: 2 }
  ],
  pulls: [{ id: "patch", number: 3, closes: "setup", reviewers: ["mona"],
    related: [{ relation: "closes", ref: "octo/tools#7" }] }]
}
```

Each issue or pull can supply up to 512 `related` links. Use an item id,
`#number` relative to the source item's repository, `owner/repo#number`, or
an issue or PR URL. Supply one direction: `blocks` / `blockedBy`, `parent` /
`subIssue`, `closes` / `closedBy`, or `mentions` / `mentionedBy`. The model
adds inverse links for loaded items, including the primary `closes` issue
and PR stack blockers. `reviewers` uses town avatars, engines or `team`.

Public towns infer closing keywords from PR descriptions targeting the default
branch. Other references are mentions. Live towns use GitHub's closing links
and one additional batched GraphQL read per poll for parent issues and up to
100 sub-issues, blockers, blocked issues and closing PRs each. If the host
doesn't expose these fields, the other links remain available. Description
scanning stops at 100 distinct references per item.

The normal town view shows faint, stationary circuits along streets from a parent issue
to its sub-issues, an issue to its closing PRs, and a work item to its
runs or agents. An issue filed about a building also gets an arrow from
that building. Each circuit points to the next tile; follow
successive arrows to trace a longer chain. No selection is needed.

Choose **Layers** in the camera toolbar to replace these hints with
highlighted circuits. Turn on any combination of closing PRs, blockers, parent
issues, mentions, and runs and agents. Buildings and terrain turn grey
and floating status icons use muted colours while any connection layer
is enabled. Wires keep their layer colours
and sit on the road surface. Rotate the camera to see connections behind
buildings. Select a building to dim unrelated lines. Small dots travel
from source to destination along streets and between floors. Reduced
motion leaves the arrows in place without moving dots. See
[city layers](contributes.md#connect-buildings-with-city-layers) to add your own.

Use the **view icon** beside **Layers** to cycle from the isometric town
to **Episode graph**, **Town graph**, then back to the town. Its icon
and tooltip show the next view. You can also open either graph directly
from **Layers**. The toolbar wraps when the city is narrow, including when
embedded in a wider page. The map still accepts clicks between controls.

**Episode graph** rearranges the town's map to show enabled
connections. With no layers selected it temporarily turns on **Episodes**.
Open **Layers** to change connections or choose a work group. The same pair
of buildings can have a separate arrow for each enabled layer.

**Town graph** shows the town's structure instead of episodes
or collector traces. **Repository tiles** connects each repository's
town hall to its placed tiles. **Upstream repositories** connects a
dependency to its declared upstream. An upstream without a loaded island
appears by name only; opening the graph does not fetch it. Turn both
off to see the placed tiles without structural arrows. Other work
layers can be overlaid in either graph.

Both graphs group tiles by repository and keep the town's HUD. The grid
expands first, the 3D buildings move from their lots, then arrows draw
from source to target. Reduced motion skips the animation. Drag to pan,
scroll or pinch to zoom, or use the usual rotate, zoom, fit and full-screen
controls. Live updates keep your pan and zoom. Changed links reroute
around settled tiles, and new tiles use free space before moving nearby
repositories. Use **Fit** to see the whole town again. Select a local
building to center it, then select it again to open it. On a focused local
tile, **Alt+Enter** opens its details without the editor, like **Buildings**.

In **Layers**, change **Graph layout** from **Isometric** to a directional
or force layout, or use the **Tour** arrows to step through connections.
**Done** closes Layers without leaving the graph. With the map focused,
Left and Right step through connections, Home fits the graph, and Escape
returns to the town layout. To visit a selected tile on its own island,
choose **Layers → Show in town**. Layout, bundled paths and tour frames
use the vendored Cracktro graph and MSAGL.js modules, loaded in a worker
on demand.

Turn on **Layers → Episodes** to explore connected work and factory
handoffs. The graph updates even when the layer is off. Each arrow
represents a distinct pair of buildings. Use the filter to isolate one
group and follow its arrows through the town.

**Work groups** are mined from the current synthetic town, even before
any workflows run. For example, a CI run points to its pull request,
which points to the issue it closes. Links sharing a building form one
group, including branches and cycles. The miner also follows blockers,
parents, mentions, agent targets, feature floors, queued work and town
flows. It skips unresolved references and people. A configured dispatch
route is a relationship, not proof that either factory ran.

**Run episodes** show observed handoffs separately. A shared work target
never creates a call.

In a simulation, the town samples changed links and the last 20 started
factory runs at most once per game second, without contacting GitHub.
The graph holds up to 400 traits, prioritizing observed handoffs.
Connected players receive the server's graph. For example, let a factory create an issue,
then let a triage factory react to **Issue opened**. Once triage starts,
the next sample shows the link. Delivered pull requests and comments also carry
lineage, as does work another factory takes from a queue. Runs that merely
share a target stay separate. Run numbers are local to this game session.

In a single-player `--city-read` or `--city-write` preview with
[github/gh-aw](https://github.com/github/gh-aw) installed and Actions read
access, mining passes up to 20 recent completed runs of visible agent factories from the
current poll to `gh aw logs --stdin --artifacts=info,usage --json`. It
reads only this repository and removes its temporary download directory.
The viewer gets only the sample count and grouped links, not raw logs.
Missing artifacts, runs outside the sample and calls within one factory
can leave gaps. Authenticated polls start background mining at most once
every five minutes, skipping unchanged complete samples, low API budgets
and samples with fewer than two factories. Failed reads leave the last
graph visible and retry on a later poll. Offline scenarios can show the same layer with
`{ from: "triage", to: "fix", label: "gh-aw-episode", active: false }`
in `flows`.

## GitHub references

`number` is the real issue, pull request or Actions run number (the run id
for runs and agents). `repo` names another repository (`"owner/name"`) for
cross-repository items. When `name` looks like `owner/name`, the city derives
each item's `url` on `host`: `/issues/N`, `/pull/N`, `/actions/runs/N`, and
`/tree/<branch>` for the branch metadata. An explicit `url` wins, and `host: false`
turns derived links off: a synthetic city's items (issues, pull requests, runs,
workflows, branches, alerts and people) then link to `engine/fictional.html`, a
page that says the item is fictional and where a real repository's link would go.

Wherever the data, a map or a script names a building, it accepts an id or a
GitHub reference:

- `"#12"`: issue or pull request 12 in this repository.
- `"owner/name#12"`: the same number in another repository.
- An issue, pull request or Actions run URL, or the repository URL for the branch
  routing anchor.

That covers `closes`, `for`, `visits`, flow ends, map pins, `select`, `focus`,
`locate` and the script `api`. Two items with the same reference throw.
`RepoTown.parseRef(ref)` and `RepoTown.resolveRef(model, ref)` expose
the parser and resolver.

Deployments can lead directly to the published site. Other items lead back
to GitHub. An item with a `url` opens its own page; the
rest open the closest one: a GitHub search for the title (issues, pull requests
and features without a `number`), the repository's Actions tab (runs and
agentic workflows without one) or the repository (people).
`RepoTown.linkOf(model, entity)` returns `{ url, text, title, exact }`, or
`null` without a linked repository.

The tooltip and building list show each item's reference, and the tooltip ends
with where the item leads on GitHub. The toolbar links to the selected item on
GitHub, or to the repository when nothing is selected, and `O` opens the
selection in a new tab. **Ctrl-click** an item on Windows or Linux
(**⌘-click** on macOS) to open its link in a new tab without changing the
selection or camera. **Alt-click** (or **Alt+Enter** on a Buildings button)
to read its details directly, even when the item has an editor. On macOS,
use **Option-click** or **Option+Return**. The ID shares the dialog title's baseline and opens
GitHub; the adjacent copy icon copies the link, or the ID when there is no link.
Issue and pull request details show the state and description above the
other fields. Pull requests show branches as `base ← head` when available.
The description supports bullet lists and inline code. Descriptions, issue
comments, Copilot sessions and Clover replies show Markdown images
(`![caption](url)`) as small cards. Select a card for the full image and
use **+** or **−** to zoom, or hold Ctrl (⌘ on macOS) and scroll over
a detail to zoom around it. Drag or scroll to pan and select the percentage or
press **0** to fit the image again. The top-right controls copy or download
a PNG, share the image file (or its link when file sharing is unavailable),
or close the viewer. Some hosts allow viewing but not copying image data.
Press Escape to return. Use GitHub attachment, raw file
or repository blob URLs, or bundled images under `/engine/assets/`.
Live descriptions
are previewed locally (up to 4,000 characters), not added to shared snapshots.
When sessions are available, choose **Create agent session** in an item
inspector other than Town Hall to draft a task
about the inspected item, even if a different item is selected. For example,
click a centred sinking boat to draft a Dependabot fix with the alert number or link,
package, ecosystem, reported versions and severity. Edit the prompt before
choosing **Start session** (simulation) or **Start cloud task** (presenter).
Opening the draft does not reserve a lot, spend credits or submit work.
Press Escape or use Close to return to the city. On the map, Shift-click opens
a link in a new window, middle-click in a new tab, and the context menu can
copy or open its address. A drag never follows the link. The agent, Actions and work queue crafting
tables have the same ID and copy icon in the title, including in read-only
mode. Pass `links: false` to the viewer to hide the links and disable
deployment previews.

Label synthetic data as synthetic, both in event text and in the UI. Feed
real data from `gh` (issues, PRs, check runs and workflow runs). Use mascots
for repository contributors, mapping maintainer to Mona and contributor to
Ducky. Only [room participants](#through-the-live-room) who choose **Play City**
appear with their own GitHub avatars, never people imported from a repository.

## Agentic workflows

Each agent runs one agentic workflow. Its optional
`workflow` describes that workflow; the default is a manual run that adds a
comment. The blocks match [gh-aw](https://github.github.com/gh-aw/):

| Field | Values |
| --- | --- |
| `on` (one trigger) | `issues`, `pull_request`, `ready_for_review`, `issue_comment`, `schedule`, `workflow_dispatch`, `push`, `pull_request_review`, `workflow_run`, `slash_command`, `discussion`, `discussion_comment`, `release` |
| `schedule` (when `on` is `schedule`) | `1h`, `12h`, `1d` (default), `1w`; exported as `hourly`, `every 12 hours`, `daily`, or `weekly` |
| `tools` | `github`, `edit`, `bash`, `web-fetch`, `web-search`, `cache-memory`, `comment-memory`, `repo-memory`, `playwright`, `agentic-workflows` |
| `outputs` (safe outputs) | `create-issue`, `add-comment`, `create-pull-request`, `add-labels`, `close-issue`, `update-issue`, `remove-labels`, `assign-to-agent`, `add-reviewer`, `create-pull-request-review-comment`, `push-to-pull-request-branch`, `close-pull-request`, `create-discussion`, `create-code-scanning-alert`, `upload-asset`, `missing-tool`, `noop`, `enqueue` ([City only](#work-queues)) |
| `prompt` | The markdown body, up to 2,000 characters |
| `maxAic` | gh-aw `max-ai-credits`: the AI Credits one run may spend (default: the game's) |
| `maxDailyAic` | gh-aw `max-daily-ai-credits`: the AI Credits one game day of runs may spend (default: the game's) |
| `engine` | A built-in or declarative engine ID from the [Engine inventory](#crafting-table); overrides the agent's `engine` (default: the agent's) |
| `model` | gh-aw `model:`: `router` (recommended), `router/economy`, `router/balanced`, `router/robust`, or a model id or alias; `""` leaves the engine's default unchanged |
| `network` | gh-aw `network: allowed:` ecosystems: `defaults`, `github`, `node`, `python`, `go`, `java`, `dotnet`, `ruby`, `rust`, `containers`, `playwright`, `linux-distros` |
| `permissions` | gh-aw `permissions:` read scopes: `contents`, `issues`, `pull-requests`, `discussions`, `actions`, `checks`, `statuses`, `security-events` |
| `reaction` | gh-aw `on: reaction:`: `+1`, `-1`, `laugh`, `confused`, `heart`, `hooray`, `rocket`, `eyes` |
| `stopAfter` | gh-aw `on: stop-after:`, a delta such as `+30d` or `+1d12h` |
| `timeoutMinutes` | gh-aw `timeout-minutes:`, 1 to 360 |
| `imports` | gh-aw `imports:`, up to 8 workflow paths such as `shared/mcp/tavily.md` |
| `memoryBranch` | gh-aw `tools: repo-memory: branch-name:`, such as `memory/triage`; `""` is `memory/default` |

An agentic workflow is a 2x1 building on a block row's two slots. A
`memory/default` data center can still share the block. The west tile is the
sandbox: a glass greenhouse with the agent's engine avatar standing on a pad
inside it, never above the roof. The east tile is threat detection: while the
workflow runs, crates ride a conveyor out of the greenhouse through an X-ray
machine to the loading docks. A status mast between the tiles carries the
state light and the status Octicon: `workflow-ai` when idle or running, and a
separate icon for each outcome. R&D labs stay 1x1 and keep the agent icon.

Running factories and farms show a moving X-ray sweep on the city mesh. With
reduced motion, the scan pattern stays still; the workflow still runs normally.
The sweep is a built-in material in `src/engine/render/materials.js`, not a
workflow output or a shader supplied by a tile contribution.

Run `fstar.exe spec/FactoryScan.fst` from the checkout root to verify the scan
math with F* (verified with version 2026.12.06). The model proves that the
scan's alpha multiplier stays between 0.3 and 1, the shader never increases
the mesh's scan opacity above 0.32, and reduced motion removes time from the
scan phase. This is an exact-real model of the GLSL, not a proof of GPU
precision or the full renderer. The city browser test compares actual WebGL
alpha samples against the modeled formula.

A **factory** has a steel and glass lab with tools on a rooftop rack, and a
cargo X-ray gantry with a control booth. City draws a **farm**, a scheduled
improver, when `on: "schedule"` has `create-issue` or
`create-pull-request` among its safe outputs. A farm has a gabled glasshouse
with crop beds and a barn-red produce X-ray tunnel. Editing the trigger or
outputs changes the building automatically without changing how the agent
runs.

An agent with `threat: true` and `status: "failure"` shows a run whose safe
outputs gh-aw's threat detection flagged. In gh-aw, threat detection runs after the agent job. When it flags the
outputs, the safe-output jobs do not run and the run fails. The X-ray beam and
the operator's monitor turn red, an alarm flashes on the machine, and the
flagged crate is locked in the quarantine cage under a `shield-x` sign.
Nothing reaches the docks. The inspector shows **Threat detected**. The flag
is ignored on any other status and on labs. Starting the next run clears it.

In GitHub towns, an **orchestrator** has a branching signal mast and declares
`safe-outputs.dispatch-workflow` in its Markdown frontmatter. Its local
`workflows` targets and workflows with nonempty `on.workflow_dispatch.inputs`
are **workers** with receiving hoppers. Orchestrator takes precedence.
Connected factories settle together where zoning, pins and existing lots allow.
Select a factory to see arrows toward its targets. The factory at the other
end of each line is labelled **Dispatch target** or **Dispatcher**.
These are configured capabilities, not observed runs. They never start work.
Synthetic towns can set `dispatchRole: "orchestrator"` or `"worker"` on agents
and supply directed `flows` with `label: "dispatch-workflow"` and `active: false`.

The building's 3D model shows the workflow. The intake on the greenhouse's
west wall carries the trigger's Octicon, one tool unit stands for each tool,
and one loading dock per safe output carries that output's Octicon. Each simulated output leaves
the factory with its own agent NPC, wearing the engine mark and carrying a
crate with the output's sign, without a separate activity badge.
Couriers leave a quarter game second apart
and normally take 1.6 game seconds (3.2 real seconds) to reach their destinations.

`workflow:output` marks departure, not arrival. While in transit, the
courier in `world.npcs` and `world.snapshot().npcs` has
`carrying: { agent, output, target, item? }`. `item` holds the new issue,
pull request or queue entry, including its stable id. The simulation
reserves a new building's lot in `world.plan`, but the building is not yet
in `world.model`. On `workflow:delivered` the change is visible, downstream
triggers can fire and adoption timing begins. If a destination disappears
or an external update takes a new building's id, `workflow:cancelled`
reports the dropped delivery. All three events include the cargo fields
and `carrier` (the NPC id).

For agentic workflows, join events by `runId`, not by agent and target.
`workflow:triggered` means the queue accepted an execution. It assigns a
deterministic ID within the world. `queue:dispatched` for a work crate,
`workflow:started`, `workflow:output`, `workflow:completed`, delivery,
memory and cancellation events carry that ID, the actual `trigger` and
`configured` output list. The job uses its trigger-time workflow, even
after an edit. A retry is a new execution. A cancellation without `output`
drops a queued or running job; with `output` it drops only that parcel.
Completion reports cost and attempted outputs, not successful delivery.
Use `by: "You"` on a manual trigger to count the dispatch once, not again
when the job starts or its courier arrives.

A workflow with cache or repo memory gets a memory addon between the
greenhouse and the X-ray machine. `cache-memory` is a storage tank piped into
the greenhouse, filled with
liquid up to its level, and `repo-memory` is an archive of commit slabs, one
per entry, beside a git-branch rail with a node per commit. The empty part of
the archive is staked out as a wireframe. The agent's `memory` (0 to 8,
default 0) is how many entries the memory holds. Every successful run of a
workflow with either tool stores one more entry, up to 8. While it runs, the
tank glows and the archive's next slab pulses in. The tooltip and details show
the count.

`comment-memory` sends a note to the target PR's tile (its feature building
for a stacked PR). If the run isn't targeting a PR, the courier follows the
PR it created, or goes to the target issue when there is no new PR. Without
either destination there is no comment delivery. The details pane shows
the managed comment (`commentMemory`, up to 4,000 characters) after drop-off.
It is not a new `issue_comment` trigger.

Both comment and repo memory travel as NPC cargo. `workflow:memory-dispatched`
marks departure; `workflow:memory` marks a successful write on arrival.
Both include `agent`, `carrier`, `output`, `target` and `item`. Repo memory
also includes `branch` on arrival. `cache-memory` stays at the factory.

#### Repo memory data centers

Each repo-memory branch is a data center tile in the Agents district: a low
server hall whose front shows two rows of rack bays, one lit per file, with
rooftop chillers and a branch rail carrying a commit node per file. Its id is
the branch name. A branch appears when `memories[]` lists it or when an agent's
workflow uses `repo-memory`; agents without a `memoryBranch` share
`memory/default`. Branch names must be namespaced (`prefix/name`), and
`memory/adaptive-routing/` is reserved, as in gh-aw.

A data center is `empty`, `stored` (it holds files) or `writing` (a workflow
using it is running: its LEDs blink and the next bay pulses in). Every
successful run of a repo-memory workflow commits a note: a line in
`<agent id>.md` on its branch, oldest lines dropped past 4,000 characters.
An NPC in the agent's engine likeness carries the memory unit from the
factory to the data center. Only on arrival is the line appended to the
latest file contents and the center highlighted (unless motion is reduced).
Clicking a centred data center, or pressing Enter on it, opens its content pane: the
branch, the workflows writing to it and each file's text, shown as written.
Click the branch name in the title to open it on GitHub. The copy icon copies
the branch URL, or the branch name when there is no link.
`toState` stores only data centers that `memories[]` declared or that hold
files; the others re-derive from their agents. `toMarkdown` exports a
`memoryBranch` as `branch-name:`, and a real workflow's `branch-name:` reads
back into `memoryBranch` but stays as written in the crafting table.
`summarize` counts `memories`.

#### Secrets bank

A repository's GitHub Actions secrets and variables are one concrete bank vault
in the Actions district, with id `actions:secrets`. It has a bermed bunker
with a round vault door. Each secret lights a blue deposit box on its east wall
and each variable lights a green box on its west wall, up to eight each. The bank appears
only when `secrets[]` or `variables[]` is non-empty. Its state is `stored`.

Names follow GitHub's rules. They have letters, digits and underscores, do not
start with a digit or `GITHUB_`, and are stored uppercase. A duplicate name is
an error. GitHub never returns a secret's value, so a `secrets[]` entry with a
`value` is an error. Variables keep their `value` (up to 4,000 characters).
There are up to 100 secrets and 500 variables. `updatedAt` is optional.

Opening the bank shows **Secrets** and **Variables** tabs (arrow keys switch
tabs). Secrets list masked names and update dates. Variables list names and
values. The title links to `/settings/secrets/actions`. A live town reads
`/actions/secrets` and `/actions/variables`. These need admin access, and a town
without it shows no bank. `summarize` counts `secrets` and `variables`, the
`secrets` feature switch hides the bank, and the minimap table is `banks`.

The world simulates the workflows; the semantics are kept simple for now:

- A new issue fires `issues`, a new pull request (including a draft) fires
  `pull_request`, a draft becoming open fires `ready_for_review`, a merged
  pull request fires `push`, a comment from another workflow fires
  `issue_comment` (at most three hops), a reviewed pull request fires
  `pull_request_review`, a finished CI run fires `workflow_run`, and
  `schedule` fires at its configured interval in game time. `slash_command`,
  `discussion`, `discussion_comment` and `release` only run when dispatched.
- A run takes a few seconds, longer with more tools. It then ships its safe
  outputs: on arrival it opens issues or pull requests, enqueues work,
  adds the `agentic-workflow` label or a comment, or closes the issue or
  pull request. Other safe outputs are exported but change nothing in the city.
- Issues and pull requests that a workflow created, factories added with
  `addWorkflow`, and specs set with `setWorkflow` survive later `update(data)`
  calls that do not mention them.

The world adds:

- `setWorkflow(id, spec)`, `addWorkflow(spec, { name, engine, lot })` (returns the
  new id; `lot` is a free lot from `lotAt` to build on; throws when the budget cannot pay the build cost),
  `dispatch(id, target)` (queues a manual run; `false` when the queue is full
  or the city is broken) and `workflowStatus(id)` (`{ running, queued, until,
  target, stalled, broken, today, maxAic, maxDailyAic }`).
- `fileIssue({ title, body, labels, assignee, about }, by, { lot })`: files a new open issue
  (on `lot` when given) and returns its id (see [Filing issues](#filing-issues)).
- `editIssue(id, { title, body, labels, assignee, about, state, closeReason }, by)`: edits an
  issue in place (keys left out keep their value; `state` is `open` or
  `closed`; a new `about` replaces its `about` flow) and returns the changed
  keys, `[]` when nothing changed.
- `comment(id, body, by)` posts up to 4,000 characters to an open or closed
  issue or an open or draft pull request without changing the review verdict.
  It returns `false` for a blank message or unavailable target. A successful
  post emits `comment:added` and can trigger `issue_comment` workflows.
- `episodes()`: in a simulation or replica, returns a cached, read-only
  `{ runs, traits, episodes }` with the sampled factory run count, the
  weighted graph and [groups of directed edges](#related-work). Work
  groups contain `{ from, to, trait }` building links, with an optional
  `label` for custom flows. They count once per distinct link. Run groups
  also carry `source` and `target` run numbers. Their `count` is the number
  of distinct run pairs for each factory pair and trigger (`issues`,
  `pull_request`, `ready_for_review`, `issue_comment` or `enqueue`). Live clients report
  `dispatch_workflow` and `workflow_call` instead. `limited: true` marks a
  truncated graph.
- `economy()`: the [AI Credits economy](#ai-credits-economy) snapshot, or
  `null` when the game turns it off.
- Developer actions on [floors](#features-and-floors). Each throws on an
  unknown id and returns `false` (or `""`) when it does not apply: `approve(id, by, body)`, `requestChanges(id, by, body)`
  (optional review text up to 4,000 characters),
  `repair(id, producer, by)` (redraws the floor's health from the producer's
  distribution and keeps the better value), `merge(id, by)` (only a ready
  floor), `closePull(id, by)` (an open or draft PR, without merging it or
  closing its linked issue), `markReady(id, by)` (draft to open) and
  `build(feature, producer, by)` (a new draft floor, at most 12 per feature;
  returns its id). Each emits `pull:reviewed`, `pull:repaired`,
  `pull:merged`, `pull:closed`, `pull:ready` or `pull:built`. Direct and queued
  `pull:merged` events include `gate` (repository, identifiable author, checks
  and review at merge time). Scripts call the same actions on their NPC API, as that
  person. On a draft, `api.edit(id, files)` replaces the proposed files;
  `api.edit(id)` adds simulated changed lines to a branch without source.
  Both emit `pull:edited` on success.

  In a local simulation, select **Review changes** from Simulator, Files or
  Details. Choose a verdict, write feedback (optional for **Approve**) and
  select **Submit review**. **Comment** is the default and leaves the verdict
  alone. Drafts accept only comments. **Approve** records a verdict, not a
  merge. In player-review lessons it asks Professor Tusk to merge the assigned PR.
  **Request changes** blocks that merge until approval. The PR timeline
  retains the last 12 entries, including review text. When the town allows merging, the
  Details merge box also offers **Close pull request**.
- `upgrade(id, by)`: updates a [dependency](#dependency-boats) to
  its `latest` version and clears its Dependabot alert. It throws on an
  unknown id, returns `false` when the dependency is already healthy and emits
  `dependency:upgraded`. NPC scripts call `upgrade(ref)` as that person.
- `code(issue, producer, by)`: a coding agent (producer: an engine id,
  `copilot` by default) opens a draft pull request that closes an open
  issue and returns its id, or `""` when the issue is closed. See
  [Coding agents](#coding-agents).
- An adopted agent pull request merges, and earns its Value, only once a
  developer approves it; until then it blocks its building. A
  `create-pull-request` output joins the feature of its target (or of the
  agent's `for`) as a new floor, with health drawn from the agent's engine.
- `version`, which increments on every data change.
- The events `workflow:triggered`, `workflow:started`, `workflow:output`, `workflow:completed`
  (with the run's `aic` and `failed`), `workflow:memory-dispatched`,
  `workflow:memory`, `workflow:changed`, `issue:filed`
  (`{ id, about, assignee, labels, by }`), `issue:edited` (`{ id, changed,
  title, labels, assignee, about, state, by }`), the coding agent events
  `agent:assigned` (`{ id, issue, engine }`) and `agent:left` (`{ id }`), and the economy
  events `economy:day`, `economy:month`, `economy:charged`, `economy:stalled`,
  `economy:broken` and `economy:value`.

`RepoTown.defineWorkflow(spec)` validates a spec, `toMarkdown(agent)`
exports the gh-aw workflow file, and `toState(model)` turns a model back into
data.

### AI Credits economy

Every operation costs AI Credits (AIC; 1 AIC = $0.01), the unit gh-aw meters
agentic workflow runs in. The goal is to earn the most Value without running
out of budget.

- **Calendar.** A game day lasts 20 seconds of world time and a month lasts
  30 days. The city has one monthly budget (default
  2,000 AIC) that refills when a month starts.
- **Run cost.** Each run samples its cost from a model fitted to real gh-aw
  runs (github/gh-aw, Oct-Nov 2026: median 3.8 AIC, p90 13.7, p99 58, mean
  7.8). The cost is log-normal around an engine median (`copilot` 4, `claude`
  9, `codex` 4.1, `pi` 1.95), grows about 16% per tool, and has a fixed offset
  per factory. Its spread depends on the trigger: event runs are steady,
  `workflow_dispatch` varies more and `schedule` the most. 14% of runs fail,
  cost about a third and deliver nothing. `RepoTown.sampleRun(agent, rng,
  trigger)` draws one run, and `RepoTown.economy.cost` holds the model.
- **Guardrails.** `maxAic` (`max-ai-credits`, default 100) stops a run at that
  cost, and the run fails. `maxDailyAic` (`max-daily-ai-credits`, default 60)
  stalls a factory once its runs today reach the cap. Event runs wait in the
  queue until the next day. As in gh-aw, a manual dispatch skips the daily
  guardrail.
- **Broken.** When the monthly budget runs out, every agent factory fails and
  stays broken until the next month: queued runs are dropped, triggers and
  dispatches are refused, and a run that outspends the budget fails. Building
  a factory with `addWorkflow` (or on an empty lot) costs 10 AIC.
- **Value.** The game awards coins for adopted effects, including automatic
  decisions. This score is not gh-aw's human-attributed operational value:

  | Safe output | Value | Chance to earn Value | Decided after |
  | --- | --- | --- | --- |
  | `add-comment` | 1 | 97% | at once |
  | `add-labels` | 1 | 99% | at once |
  | `close-issue` | 3 | 90% | at once |
  | `create-issue` | 4 | 14% (closed as completed) | median 0.16 game hours |
  | `create-pull-request` | 10 | 79% (merged) | median 2 game hours |

  An agent's pull request is merged or closed, and its issue closed, when the
  maintainers decide. Rates and lags come from gh-aw's agent pull requests and
  issues; a game hour is 1/24 of a game day. Sampled delays are capped at
  three days, but an unapproved or blocked PR can wait indefinitely.

The sparkle coin (`aic`) marks AI Credits and the gem (`operational-value`)
marks adopted Value. Hover a factory or open its details or crafting table
to see the last completed run's actual charge (including failed runs),
monthly spend when different, and total Value earned. Buildings and pickers
use the icons with just the amounts. The build menu shows
the factory price before placement. Issues and pull requests show Value
from outputs adopted there; this is the same Value credited to the factory,
not a second reward.

The economy uses its own seeded generator, so replaying the same town and seed
reproduces spending and earnings, and turning it off does not change NPCs. The game option `economy`
takes `{ budget, maxAic, maxDailyAic, build }` in AIC, or `false` for free
runs that never fail. `world.economy()` returns `{ day, month, days,
dayLength, budget, wallet, spent, value, runs, failures, broken, pending,
adoption, targetValue, factories }`, where `targetValue` maps output target ids to
earned Value and `factories` maps each factory id to `{ today, maxAic,
maxDailyAic, spent, lastAic, value, runs, stalled, adoption }`. Monthly `spent` includes
construction. `lastAic` is null until a run finishes and survives budget
refills. The HUD shows the budget left,
the day and the Value, and connected clients mirror the server's economy as
`client.economy()`.

Inspect Town Hall for town totals or a factory for its own simulated
[delivery and adoption](https://github.github.com/gh-aw/reference/delivery-adoption/).
Both `adoption` snapshots count `delivered` safe outputs applied at their
destination, not runs, in-flight parcels or cancelled deliveries. `adopted`
combines `acceptedHuman` (simulated issue completion or PR merge) and
`acceptedFallback` (publications, mutations and delegations accepted at
delivery by rule, even if the game awards no coins).
`rate` is `adopted / (adopted + rejected)`, or `null` without decisions.
`pending` waits for a decision; `unknown` lacks a rule or evidence. Neither
counts as rejection. Counts span budget refills; restored pending PRs
start as deliveries in the new ledger.

This ledger is **workflow adoption**, not [software adoption](playbooks.md#model-software-adoption).
A factory PR may be accepted at merge without reaching any users. The
population model's downloads, usage, report decisions and session utility
never count as safe-output acceptance or gh-aw attributed value. See the
[delivery crosswalk](https://github.com/githubnext/repotown/blob/main/spec/empirical/adoption.md#delivery-and-adoption-three-distinct-ledgers).

Issues and pull requests opened by `create-issue` or `create-pull-request`
keep the factory id as `agentWorkflow`, with or without the economy. City SQL
rows add `agentWorkflowName` and an `adoption` read from the item's GitHub
state: `pending` while open, `adopted` once merged or closed as completed,
`rejected` once closed unmerged or as not planned, and `unknown` for other
closed issues. The built-in **Agentic workflows** project and the
**Safe output delivery and adoption** panel of a selected factory's history
dashboard use these columns; see [project boards](contributes.md#project-boards).

The bounded `spec/CityAdoption.tla` model checks town and factory counters
against individual parcels for two factories. A cancelled or skipped mutation
cannot count. An observed merge or completion, rejection or missing decision
evidence overrides the sampled proposal outcome at settlement. For example,
closing a blocked PR unmerged before approval must not pay a merge reward.
The model checks safety, not timeliness, probabilities or coin weights.
It abstracts timing and the merge gates, and represents the game's first
decision, not GitHub actor verification, later reversals or survival tracking.

### Crafting table

Clicking a centred agent factory (or pressing `Enter` on it in the building list, or
building a new one on an [empty lot](#filing-issues)) opens its crafting table:
a GitHub-style dialog with underlined tabs and flat slots. Each tab edits a
part of the gh-aw workflow using Minecraft-style block interactions.

| Tab | Grid | gh-aw |
| --- | --- | --- |
| Craft | 3×3: one trigger, the prompt (always there), tools and safe outputs | `on:`, markdown body, `tools:`, `safe-outputs:` |
| Engine | 2 slots: engine first, model second | `engine:`, `model:` |
| Network | 4×3 | `network: allowed:` |
| Permissions | 3×3 | `permissions:` |
| Settings | Fields | `on: reaction:`, `on: stop-after:`, `timeout-minutes:`, `max-ai-credits:`, `max-daily-ai-credits:`, `imports:` |
| Recipe book | Seven ready-made workflows that fill every tab at once | |
| Search | Every block, filtered by name, key or description | |
| gh-aw | The exported markdown and a copy button | |

In **Craft** under **on: · trigger**, choose **Ready for review** (the draft
pull request icon) instead of **Pull request opened** to run only when a
draft becomes ready. The **gh-aw** tab exports `pull_request` with
`types: [ready_for_review]`.

Choose a **Schedule** block for every **1 hour**, **12 hours**,
**1 day**, or **1 week**. It replaces the existing trigger. In real workflow
files, custom schedules such as cron lists stay as written.

In **Engine**, drag an engine block into the first slot and a model block into
the second, then use the result slot to run the crafted workflow. Empty slots
keep the agent's engine and model defaults. Both slots support the same
click-to-hold, drag-and-drop, shift-click and keyboard interactions as the
original crafting grid. Engine blocks cannot replace model blocks or vice versa.

The **Engine** inventory uses the same marks as the agent factories. One grid
shows the built-ins (`codex`, `claude`, `copilot`, `pi`, `agy`) alongside the
[declarative engines](https://github.com/github/gh-aw/blob/9644792c564d22c35e7d92c6fb802641592d8fca/.github/aw/engines.json)
(`aider`, `crush`, `cursor`, `deepseek-harness`, `factory`, `goose`, `kiro`,
`langgraph`, `mini-swe-agent`, `opencode`, `pydantic-ai`). Search for
`declarative` to see just those blocks. Choosing one adds its pinned definition
to the exported `imports:` unless you've already supplied a local or pinned
definition. Switching blocks before export doesn't accumulate imports.

The labeled **Model routers** row is recommended and sits above pinned models.
**Automatic** chooses per task,
**Economy** favors cost, **Balanced** balances cost and capability, and
**Robust** favors success. An empty model slot omits `model:` without changing
existing defaults. Alternatively, pin a detected model or alias block. Models
use a matching mark when their family is known, such as Codex for GPT and
Claude for Haiku. The `auto` alias
isn't offered; use the Automatic router instead. Existing `model: auto` values
are kept until changed. Open the private `models:` link printed by the
local preview server (or the `city:` or `clover:` link in single-player
mode). It includes a separate key for model discovery. Opening **Engine**
automatically loads pinned model options from
`gh aw models --json --refresh-observed=false`: locally cached inventories,
observed models and built-in aliases, not a guarantee of current provider
availability. Detection never downloads logs or starts an AI task. If gh-aw
or an inventory is unavailable, the table reports it; router blocks still work.
Discovery is not exposed by hosted, room or
shared multiplayer servers. Engine compatibility and provider configuration
still apply; selecting a model does not change the engine or its credentials.
Real workflow drafts retain top-level `model:` or an existing nested
`engine.model`, including surrounding comments. Ambiguous or unsupported
model settings stay locked and are kept as written.

The **Network** inventory, grid and search results show a distinct mark for
each named ecosystem in the current theme's colors. **Defaults** keeps its
globe, and each block retains its label and `network: allowed:` key.

Each grid tab shows its grid, a result slot and the inventory. On wide screens,
**Craft** shows the inventory beside the grid and prompt editor. In narrower
towns, the inventory moves below them. Blocks, groups and
the summary line use the gh-aw keys (for example
`safe-outputs: create-issue`), so the table reads like the workflow file it
exports. The interactions follow Minecraft:

- Click a block to hold it on the cursor, and click a slot to place it. A
  held block swaps with the slot's block, and a trigger or engine replaces the
  current one.
- Click a held block onto the inventory to put it back, which removes a block
  taken from the grid. Every workflow keeps its trigger and its prompt: they
  move between slots but never leave the grid.
- Shift-click a block to quick-move it: into the first free slot from the
  inventory, or out of the grid.
- Drag and drop works too. `Escape` drops the held block, and a second
  `Escape` closes the table.
- Opening the table or applying a recipe focuses the selected tab. Hovering
  or focusing a block shows its tooltip: the name, the gh-aw key and what it does.
- With the keyboard, `←` `→` `Home` `End` switch tabs, the arrow keys move
  between slots, `Enter` picks up or places a block and `Shift+Enter`
  quick-moves it.

The tab badges count each tab's blocks, and the tab bar scrolls horizontally
when space is tight. Empty guardrail fields use the game's defaults and are
hidden when the economy is off, and invalid settings show a note instead of
changing the workflow. The status shows today's spend and whether the factory
is stalled or broken. The result slot runs the workflow.

Choose **Edit with an Agent** to open a session with `/agentic-workflows edit the …`
and the workflow name and repository already filled in. Add your instructions
and choose **Start session** to place a simulated R&D lab on the nearest empty
lot. In a [presenter city with cloud tasks](#presenter-only-copilot-cloud-tasks),
the prompt also includes the workflow's Markdown path when available. Only
**Start cloud task** sends it to GitHub. Other live cities hide the button.

The table edits a local world, so a viewer drawing a connected client replica
has no crafting table, and a [for real](#for-real-mode) city opens it read
only. It uses the viewer's theme tokens. New blocks join the
catalog in `src/engine/catalog.js`. Add [crafting recipes](contributes.md#add-a-crafting-recipe)
through `craft.recipes`, like the built-ins in `src/engine/ui/hud.json`.
Choose a card to review it, then **Apply recipe** to fill the table without running it.

### Actions crafting table

Clicking a centred Actions run (or pressing `Enter` on it in the building list) opens
the same crafting table for its GitHub Actions workflow. It has the same
interactions, and its result slot dispatches the run. On wide screens, editable
grids show the inventory on the right. In narrower towns it stacks below the
grid. The job picker stays above the Steps and Needs grids in both layouts.

| Tab | Grid | GitHub Actions |
| --- | --- | --- |
| Jobs | 3×3: the workflow's jobs; a new job starts with its usual steps | `jobs:` |
| Steps | 4×3 for the job picked above the grid | `jobs.<job>.steps:` (`uses:` or `run:`) |
| Needs | 4×2 for the picked job; only the workflow's other jobs | `jobs.<job>.needs:` |
| on | 4×3 triggers | `on:` |
| Runner | 1 slot | `runs-on:` |
| Perms | 3×3 token scopes; a write scope replaces the same scope's read | `permissions:` |
| Settings | Fields | `timeout-minutes:`, `concurrency: group:`, `cancel-in-progress:`, `on: schedule: cron:` |
| Recipes | Six ready-made workflows: Node CI, Release, Pages deploy, CodeQL, Nightly e2e and Container | |
| Search | Every block, filtered by name, key or description | |
| YAML | The exported `.github/workflows` file and a copy button | |

**Ready for review** (`ready_for_review`) is opt-in for both Actions and
agentic workflows. The trigger targets the PR when it changes from draft
to open, not when it is created open, edited or approved. Both editors
export `pull_request` with `types: [ready_for_review]`. Selecting both PR
triggers in Actions writes a single `pull_request` entry with
`types: [opened, synchronize, reopened, ready_for_review]`. Simulated
Actions runs can overlap. Each `actions:dispatched` event identifies its
execution, trigger and target PR. A concurrency group can serialize jobs
or entire runs across workflows in the same repository. See
[draft playbooks](playbooks.md#choose-open-or-draft-prs).

A run's workflow defaults to `push`, `pull_request` and `workflow_dispatch`
with a `build` job and a `test` job that needs it. A job needs at least one
step, and needs that form a cycle show a note instead of changing the
workflow. Clicking the result slot dispatches the run when the workflow has
the `workflow_dispatch` trigger and the run is not queued or running: the run
queues; independent jobs can run in parallel on compatible runners, with
steps in order. By default a failed job skips the jobs that need it. The status shows each
job's state while it runs and the job that failed after. A job containing
`deploy-pages` creates or updates the GitHub Pages airport as it runs. A
skipped job leaves the airport unchanged. This simulation never publishes a site.

Use `world.repositoryEvent(event)` for headless event delivery, including
repeated events while a building is busy. `world.actions.inspect()` reports
the underlying jobs and their wait reasons. The **Actions** dashboard plots
time to first job and usage cost. See the [fidelity matrix and
study commands](https://github.com/githubnext/repotown/blob/main/spec/empirical/actions.md) for the supported
expression subset, simulation-only parameters and checkpoint format.

Merging into the default branch is a push: it dispatches every run whose
workflow has the `push` trigger for that branch. Unless playbooks own main's
status, Town Hall's CI follows those runs, and a failed check stays red until
a later run of the same workflow passes. In a simulated town, an empty lot's
**Actions workflow** commits a new workflow to main and opens its crafting table.

The world adds `addActions(spec, { lot, name, by })` (commits a new workflow
file to main. A `null` spec uses the default build-and-test workflow, and the
commit starts its push-triggered run), `release({ tag, name, notes }, by)`
(publishes a release of main, docks it at the Shipyard, dispatches runs with
the `release` trigger and emits `release:published`. It throws on a duplicate
tag or a branch with no commits. Town Hall's **Create release** calls it),
`setActions(id, spec)` (validates and sets a run's workflow; it
survives later `update(data)` calls), `dispatchRun(id)` (`false` without
`workflow_dispatch` or while the run is queued or running) and
`runStatus(id)` (`{ state, running, queued, dispatchable, reason, until,
failed, jobs: [{ id, state }] }`, where `reason` is `"trigger"`, `"busy"` or
`""`). It emits `actions:dispatched` (`{ id, jobs, trigger, target?, by? }`), `actions:started`
(`{ id }`), `actions:completed` (`{ id, conclusion, failed }`) and
`workflow:changed`. `RepoTown.defineActions(spec)` validates a spec (a job
is a job id or `{ id, needs, steps }`), `toYaml(run, branch)` exports the
workflow file, and `RepoTown.actions` lists the trigger, job, step,
permission and runner ids. Recipes live in `src/engine/actions-table.js`.

### Filing issues

Players build the way a city builder places a zone:

1. Hover an empty lot: it lights up and the cursor becomes a pointer. Empty
   lots show a lawn, trees, a wildflower meadow, a garden or a small parking lot, picked
   per lot so the open city does not repeat; park terrain is always wooded.
   Each district has a ground tint shared with the minimap and a paving pattern
   that stays when you build. Look for garden corners in Issues, blueprint grids
   in Pull requests, factory stripes in Actions, circuit traces in Agents,
   loading rails in Work queues, checkerboards in Deployments and boardwalks
   on land zoned for Dependencies. Any
   free lot takes an issue, agent factory or simulated agent session, whatever its district: issues,
   pull requests, Actions, agents or open ground. The build menu names the
   lot's district, which keeps its name. Streets, the town hall, terrain and
   pinned blocks are not buildable.
2. Click it (or press `B` for the free lot nearest the view's centre). A build
   menu offers **Issue** (**Issue about <name>** when a building is selected),
   **Agentic workflow** and **Agent session**. Arrow keys move through it and `Escape` closes it.
   An agentic workflow is built on the lot and its crafting table opens.
3. For an issue, fill in the permit, which shares the crafting table's
   GitHub-style controls. It is prefilled from the selection: for
   example, a failing run suggests `Fix failing run: <name>` with the `bug`
   label, and a feature suggests `<name>: next step` with `enhancement`. Add
   an optional Markdown description (up to 4,000 characters). Pick
   label stickers (the GitHub default labels) and an assignee (Copilot, Mona,
   Ducky, Waypoint, Pip, Patch, Beacon or Howl; press the selected assignee
   again to unassign), then press **File issue** or `Enter`. `I` opens the permit about the selection directly, placed in
   the issues district.

On phones (viewport 640px wide or less) the permit, inspector, review and
agent session dialogs fill the screen and show a sticky **Back** button
instead of the close button. Touch screens never autofocus text fields on
open, so the keyboard stays down and the page does not zoom. Text fields use
16px type there. Submitting a pull request review on a phone closes the
inspector and returns focus to the town.

A zoned plot is staked out on the chosen lot, selected, with an `about` flow to its
building, and every agent factory `on: issues` fires. When the repository has
a host and `links` is not `false`, the permit also offers **Open on GitHub**,
GitHub's new issue page prefilled with the same title, description, labels and a
`Related to` line, so the player can file the issue for real.
In live write mode the `About` reference is part of the editable description.
The confirmed write sends that description without appending hidden text.

`world.fileIssue(issue, by, { lot })` does the same from code. The title is required
(at most 160 characters), there are at most 8 labels, the assignee is a mascot
(`mona`, `ducky`, `waypoint`, `tusk`, `pip`, `patch`, `beacon`, `howl`) or an engine id, and `about` is a building id or GitHub
reference. Filed issues survive later `update(data)` calls that omit them. A
connected client replica has no `fileIssue`, so its build menu has no issue.
A lot that is taken by the time it is built is ignored, and the building goes
to its district as usual.

Click an issue's centred plot (or press `Enter` on it, or activate it in the building list)
to open its crafting table, headed by the issue title and state. Edit the title, Markdown description
(up to 4,000 characters), labels or assignee, then press **Save issue**.
To give an open issue to Copilot in a local simulation, choose **Copilot**
under **Assignee** in the new or existing issue draft. **File issue** or
**Save issue** confirms the assignment; **Cancel** discards it.
The timeline below the description shows recent edits and comments. When a
pull request will close the issue, **Development** beside the issue state
links to it; select one to open that pull request's inspector. A coding agent
that opens such a pull request also records it on the issue's timeline. Under
**Add a comment**, write up to 4,000 characters of Markdown, then select
**Comment** or press `Ctrl+Enter` (`Cmd+Enter` on Mac). This posts the
comment without saving other edits or closing the table. Post or clear a
draft comment before saving edits or changing the issue state.

**Close issue** saves your edits and closes the issue as
completed. Use its dropdown to choose **Close as not planned** instead,
then press the button to confirm. Closed issues offer **Reopen issue**.
The plot and its sign show a gray slashed circle for **not planned**
instead of the purple checkmark for completed issues. Reopening clears the reason.
From code, `closeReason` is `"completed"` or `"not planned"` with `state: "closed"`.
The gray issue number in the title (for example, **#12**) is
underlined when it links to GitHub. Click it to open the issue in a new tab,
or use the adjacent copy icon to copy the URL. Without a link, as for
simulated issues or when links are disabled, the number is plain text and
the icon copies the reference.
`world.editIssue(id, patch, by)` does the same from code, with the same rules,
for any issue. Edits to a filed issue survive later updates; an update that
mentions an issue replaces its edits. A replica has no `editIssue`, so
a centred plot there opens read-only details.

### Coding agents

Choose **Agent session** on any free lot in a local simulation to start
Copilot work without filing an issue. Enter a prompt and select **Start
session** to place a pending lab on that lot. The lab and its chat show
its position in the repository's first-in, first-out queue. Up to two
task agents per repository walk from the plaza to labs and work there.
Travel occupies a slot; work starts on arrival. Simulated coding agents
show Thinking, Editing, Writing tests, Building and Running automated tests
on their badges. They never test manually. Set `game.maxTaskAgents`
to change the limit. Agentic workflows use separate capacity and credits.
With the economy enabled, each completed lab job costs the simulated Copilot
median (4 AIC), separate from the workflow budget. The lab tooltip, details
and chat show the saved `sessionAic` total. Updating a pending or running
job does not incur an extra charge. These are not GitHub billing amounts.

Click the lab to open its chat. In a new session, **Enter** starts it and
**Shift+Enter** adds a line; an empty message is not sent.
Choose **Send** or press **Enter** to follow up, or **Shift+Enter** to
start a new line. A follow-up keeps a pending lab's place, restarts the
four seconds of work for a running lab, or returns a finished lab to the
back of the queue. The city saves queue order, the current turn and up to 100 prior
turns with the lab. From code, use `world.startSession(prompt, lot)` to
get the lab id and `world.replySession(id, prompt)` to follow up.

Choose **Top** beside the session title to jump back to the first message
without losing your draft. Expand **Reasoning** to see why the simulation
started or updated a task, or **Tool calls** to inspect the simulated action.
Both start collapsed.
Replies reflect simulation status only. No agent runs, nothing is sent to
GitHub and no PR opens. For real work, use a
[presenter-only cloud session](#presenter-only-copilot-cloud-tasks).

Assigning an open issue to an [engine](#crafting-table) summons that
engine's coding agent. The issue can be filed with the
assignee, edited to assign it, or a data update can assign it. Issues that are already assigned in
the data the world starts from summon no one.
Filing or editing an issue records assignee changes in its timeline, including
unassignments; assigning through an NPC playbook records them there too.

The coding agent is a person the simulation adds, such as
`{ avatar: "copilot", label: "Copilot coding agent", visits: [issueId], script: "coder" }`.
It is drawn with its engine's badge and runs the built-in `coder` script:

1. It walks out of Town Hall to the issue's plot and sits on it: it is
   now the agent working on that task, drawn on a cushion in the middle of the
   tile. The issue's tooltip names it, and its own tooltip names the issue.
2. From its seat, it thinks and opens a small draft when it starts editing.
   The edit writes the lesson's files or adds simulated changed lines to
   the branch, resizing the same draft and emitting `pull:edited` with
   `{ id, by, size }`. Main stays unchanged until merge. The pull request
   takes the issue's title, and its health is drawn from the engine's quality.
   Copilot's `copilot-coding.json` playbook definition supplies a brief
   Markdown description while it works and a summary (`Fixes <issue>` and the
   changes it made) when it marks the pull request ready.
   When the issue is `about` a feature, or one of that feature's floors, the
   pull request becomes a new floor of that feature. Otherwise it stands on the
   free lot nearest the plot.
3. It writes tests, builds, runs automated tests and marks the pull request ready for review, still seated.
4. It stands up and walks back inside Town Hall before disappearing.

If the issue is closed, removed or reassigned, the agent stops work. Any
existing draft keeps its last edit and the agent does not mark it ready.
Each open issue gets one coding agent at a time. Agents survive data updates
that leave them out, until they leave.
Reviewing and merging the pull request is left to developers.
In a local simulation, the player reviews from the pull request's inspector:
**Review changes** comments, approves or requests changes, and the merge box
below the details shows what blocks the merge (review required, changes
requested, required checks failing or pending, or a merge conflict). Select
**Merge pull request** once it reads **Ready to merge**; the merge closes the
linked issue and is recorded on the timeline. Lessons pass `merge: false`
because Professor Tusk merges their pull requests.

As on GitHub, a coding agent acts on feedback only when it is mentioned. A
review or comment that mentions `@copilot` (or the agent's engine id) on its
own open pull request brings the agent back from Town Hall. It works beside
the building, pushes changes (a fresh quality draw and more lines), clears the
previous verdict so the pull request needs a new review, records
`Copilot pushed changes to address review feedback` and leaves. The world
emits `agent:revising` and `pull:revised`. One agent works on a pull request at a time.
A game can replace the `coder` script to change what coding agents do.

## Sound

The city has a declarative sound system, `src/engine/sound.js`. It plays an
endless background tune and short cues for world events and viewer
interactions. Every note is synthesized with WebAudio oscillators, filters and
noise: there are no samples or recordings, and the default score is original.
Use **M** or the speaker button next to Full screen to toggle sound.
The speaker shows an X when muted and sound waves when enabled.
The viewer is silent while parked (`cancel()`).

The **tune** is composed bar by bar from a seed: a pad that holds the
progression's chords, a bass line on their roots and fifths, an eighth-note
arpeggio whose motif changes every two phrases, a bell lead, and kick, hat and
snare. It never repeats one loop, and it stays in harmony: every pitched note is
a tone of the bar's chord, chords are voiced close together so tones shared by
neighboring chords hold still, a diminished chord drops its tritone, and the
kick is tuned to the key. It is a quiet bed under the cues, and the pad
crossfades between chords instead of swelling. The city's mood drives it.
Running agents, runs and queued work raise its
intensity, which brings in layers at their `from` threshold. Failing runs or a
broken AI Credits budget switch the scale to `tense`.

The **cues** map event types to notes. They cover:

- Production of value: `economy:value` plays a rising coin, higher for a bigger
  Value, when an output is adopted, and a soft thud when it is not.
- Spending: `economy:charged`, `economy:day`, `economy:month`, `economy:stalled`
  and `economy:broken`.
- Workflows: `workflow:triggered`, `workflow:output`, `workflow:completed` (a
  chord when it succeeds, a low fall when it fails) and `workflow:changed`.
- Repository changes: `entity:added` and `entity:removed`, and `entity:changed`
  when a pull request merges, an issue closes, or a run passes or fails.
- People: `npc:arrived`, `npc:said` and `comment:added`.
- Interactions: `ui:select`, `ui:rotate`, `ui:zoom`, `ui:fit`,
  `ui:fullscreen`, `ui:editor`, `ui:dispatch` (the crafting table's run slot),
  `ui:build` (an agent factory built), `ui:issue` (an issue filed) and `ui:sound`.

Cues about a building pan towards where it stands on screen. A game's own
events, such as `game:goal`, can have cues too.

Pass `sound` to `view` or `mount`. `false` turns city sound off. An object is
merged over the defaults: `music` keys, layers and cues merge by key, and a layer or cue set to `false` is removed. Specs are data
only. Functions, unknown keys, voices and scales are rejected.

```js
RepoTown.mount(container, { id: "city", data, sound: {
  volume: 0.4,
  music: { tempo: 84, key: 60, scale: "pentatonic", tense: "minorPentatonic", progression: [0, 3, 4, 0], seed: "my-talk",
    layers: { snare: false, arp: { vol: 0.1, from: 0 } } },
  cues: {
    "npc:said": false,
    "game:goal": { voice: "bell", notes: [0, 2, 4, 7], octave: 1, every: 0.08, dur: 0.6, vol: 0.3 },
    "workflow:completed": [
      { when: { failed: true }, voice: "bass", notes: [1, 0], every: 0.12, dur: 0.3 },
      { voice: "pluck", notes: [0, 4, 7], octave: 1 },
    ],
  },
} });
```

| Field | Meaning |
| --- | --- |
| `volume` | Master volume, 0-1 (default 0.5) |
| `music.tempo`, `music.key` | Beats per minute (40-200) and the root as a MIDI note (default 96 and 57, A) |
| `music.scale`, `music.tense` | Calm and tense scales: `major`, `minor`, `dorian`, `mixolydian`, `lydian`, `phrygian`, `pentatonic`, `minorPentatonic` |
| `music.progression` | Chord roots as scale degrees, one per bar (default `[0, 3, 6, 4]`: Am, D, G, Em in A dorian) |
| `music.seed` | Number or text; the same seed replays the same tune |
| `music.layers.<name>` | `pad`, `bass`, `arp`, `lead`, `kick`, `hat` or `snare`: `{ vol, from }`, where `from` is the intensity (0-1) at which it joins |
| `cues["type"]` | A cue, or a list of cues where the first whose `when` matches plays |
| `voice` | `pluck`, `bell`, `pad`, `bass`, `blip`, `kick`, `hat`, `snare` or `whoosh` |
| `notes`, `octave` | Scale degrees from the key (0 is the root; negative and large degrees wrap octaves) and an octave shift |
| `every`, `dur`, `vol` | Seconds between notes, note length in seconds, and volume 0-1 |
| `when` | Event fields to match, for example `{ adopted: true }` or `{ kind: "pull", state: ["merged", "closed"] }` |
| `rise` | A numeric event field that raises the pitch, up to an octave, as it grows (`economy:value` uses `value`) |
| `gap` | Minimum seconds between two plays of the cue, so bursts do not pile up |
| `pan` | Pan the cue towards the event's building (`id`, `agent` or `target`) |

`viewer.sound` is the player: `muted`, `playing`, `mood`, `mute(on)`,
`toggle()`, `ui(kind, detail)`, `cue(type, detail)` and `setMood({ intensity,
tense })`. `viewer.setSound(on)` turns sound on or off; call it from a user
gesture. `sound.volume` is the player's `{ music, effects }` levels, each 0-1,
and `setVolume({ music, effects })` changes either or both. These scale the
music and the cues separately under the spec's master `volume`, and a level of 0
silences that part. Levels persist in `localStorage` under
`repotown-city-volume`; `createSound`'s `volume` option overrides them. The
page's **Settings** gear opens a dialog to adjust them. `RepoTown.defineSound`, `composeBar(music, bar, mood)` and
`cueEvents(spec, type, detail)` are pure and run in Node, and
`RepoTown.sound` lists the scales, voices and validated defaults.
`createSound(spec, options)` plays a spec for a world or client of your own:
call `attach(world)` and then `active(true)`. When sound was left on, a reload
starts the browser's audio suspended; the player resumes it on the page's next
click, tap or key press (its `gestures` option sets where to listen).

## API

- `const town = RepoTown.mount(container, options)` creates a game immediately.
  Use `town.viewer` or `onReady(viewer)` for access after an asynchronous
  load or picker selection. `town.destroy()` removes the game, stops replay
  and polling and releases borrowed channels. Pass `room` to share a
  [host connection](room.md#shared-presenter) or `players: false` to disable
  phone control. `nativeFullscreen: true` uses browser full screen if supported;
  embedded viewers otherwise expand into a page overlay.
- For `data` or `picker` mounts, `islands: true` enables the
  [repository map](#repository-islands); `islands: "map"` starts zoomed out.
  A `game.maxRepos` above `1` also enables the map for local play.
  `islands: false` keeps it off regardless of the game setting.
  `onReady` runs for each new viewer and `onIsland(viewer)` runs when
  switching repositories. `town.viewer` follows the current
  island; use its `debugId` in `RepoTown.query` when multiple towns are open.

- `inset: { top, bottom }`, or a function of the canvas's client rect that
  returns it, specifies the screen bands (CSS px) that host content covers.
  `fit()` frames the city between them; full screen ignores them.
- `RepoTown.view(container, data, options)` returns a viewer with:
  - `update(data)`: animates births and state changes.
  - `sync()` refreshes the viewer immediately after direct changes to
    `viewer.world`, including when the animation clock is stopped.
  - `select(ref)`, `focus(ref)`, `fit()`, `rotate(steps)`, `zoom(factor)`,
    where `ref` is an id or a GitHub reference.
  - `fitEntities(refs)` immediately frames a group without selecting it.
    See [screenshot framing](#screenshot-framing).
  - `follow(["mona", "dev"])` follows positioned entity IDs as they move.
    Pass a function returning IDs for a changing group. `stopFollowing()`
    leaves the camera where it is.
  - `open()`: opens the selection on GitHub; returns `false` without a link.
  - `fullscreen(on)`, `pick(x, y)`.
  - `locate(id)`: canvas-internal pixels. Scale by
    `rect.width / canvas.clientWidth` for client coordinates.
  - `healthBars()`: the bars drawn in the last frame, as
    `{ id, health, x, y, width }` in the same pixels as `locate`. For custom
    queries, `health` is the fill percentage, not the item's actual health.
  - `camera()`, `stats()`, `snapshot()`, `cancel()`, `resume()`, `destroy()`.
  - `editWorkflow(ref)` (an agent factory), `editActions(ref)` (an Actions
    run, see [Actions crafting table](#actions-crafting-table)), `editQueue(ref)`
    (a [work queue](#work-queues)), `editPlaybooks(ref)` (a [playbook tile
    or resident](#npc-playbooks)), `closeEditor()` and `editing()` (the
    building or resident id whose crafting table is open, or `null`).
  - `newIssue(ref)` opens the [issue permit](#filing-issues) about `ref` (omit
    it for a general issue). `closeIssue()` closes the build menu and the
    permit, and `filingIssue()` reports whether the permit is open.
    `editIssue(ref)` opens the permit to edit an issue (`false` for other
    buildings or a replica) and `editingIssue()` returns the issue being
    edited or `null`.
  - `lotAt(x, y)` returns the free lot under a canvas point (`{ bx, bz, slot,
    x, z, kinds, district }`, where `district` is the block's district kind or
    `null` on open ground) or `null`; `buildMenu(lot)` opens the build menu on it
    (default: the free lot nearest the view's centre) and returns whether it
    opened.
  - `createSession(prompt)` starts a simulated lab on the nearest free lot
    or opens a prefilled cloud task for presenter review. The method is
    `null` if the viewer does not support agent sessions.
  - `pickVital(key)` opens the picker for a vital sign (`"issues"`, `"pulls"`,
    `"merged"`, `"features"`, `"blocked"`, `"running"`, `"failing"`,
    `"deployments"`, `"releases"`, `"agents"`, `"queues"`, `"dependencies"`, `"memories"`, `"alerts"` or `"people"`) and returns whether it opened (`false` when it
    lists nothing). Searches without a chip also open: `"checksFailing"`,
    `"checksRunning"`, `"changesRequested"`, `"awaitingReview"`, `"drafts"`,
    `"conflicts"`, `"agentsRunning"`, `"agentsFailing"`, `"outdated"` and
    `"closedIssues"`, plus installed `picker.views` ids. `closeVital()` closes it and `pickingVital()` returns the
    open key or `null`.
  - `guideActions()` lists the searches and places available for navigation,
    as `{ id, label, keywords? }`.
    `guide(id)` performs one (opens a search, selects and centres an item,
    visits an island or toggles the repository map) and returns it, or `null`
    for an id that is not currently listed.
  - `inspect(ref)` opens details by ID or reference without changing selection,
    entering an editor or following a link. It returns `false` for an unknown
    target. `closeInspector()` dismisses details.
  - `inspectPull(ref, relatedIssue = false)` opens the PR or the local issue
    it closes. Returns `{ inspected, navigationStep }` or null if unavailable.
  - `showTooltip(ref, target, hint)` shows an item's building tooltip above
    `target`, an element outside the map such as a chat link; `hint` replaces
    the click hint. Returns `false` for an unknown item.
    `hideTooltip(target)` hides it when `target` is showing it.
  - `minimap(open)` shows or hides the [minimap](#minimap) and returns
    whether it is open (omit `open` to read it; `false` with
    `minimap: false`). `minimapLayer(layer)` switches its data layer
    (`"status"`, `"activity"`, `"attention"` or a custom layer's id) and
    returns the current one (omit `layer` to read it).
    `minimapLayers(defs)` adds, replaces or (with `false`) removes
    [layers](#minimap-layers) by id and returns every layer as
    `{ id, name, hint, query, ghql }` or `{ id, name, hint, picker }`
    (omit `defs` to read them).
    `minimapQuery(sql)` runs a query on the city's database and returns its
    rows. `minimapLocate(ref)` returns where
    an item's dot is drawn, as `{ x, y }` CSS pixels from the minimap's
    top-left corner, or `null`.
  - `glowing()` returns the id of the item whose locator glow is playing
    after `focus` (about 1.8 s), or `null`.

  - `sound` (the [sound](#sound) player, or `null`) and `setSound(on)`.

  Its options are `label`, `motion: false`, [`mosaic`](#camera-mosaics), `active`, `assets`,
  `renderer: "none"`, `select`, `focus`, `screen`, `inset`, `onSelect`, `links`,
  `editor: false` (hide all crafting tables), `playbooks: false` (no local
  [playbook board or tables](#npc-playbooks)), `onWorkflow(agent, spec)`,
  `onActions(run, spec)`,
  `onEditor(open)` (the crafting table opened or closed),
  `issues: false` (no issue permit), `onIssue(issue)`,
  `onIssueEdit(issue, changed)`, `onIssueDiscard()` (a new issue draft closed without filing),
  `issueFields` (`{ labels: false, strategy: false }` omits those permit sections),
  `issueAssignees` (`[[id, name]]` replaces the assignee chips),
  `sessions: false` (no simulated session labs), `lotAction(lot)` (return
  a function taking the lot and returning whether it opened, or `null` to
  use the usual build menu; local simulations only),
  `sound` (a [sound spec](#sound), or `false`), `minimap` (`false` hides
  it, or `{ layer, open, layers }`), `game`, `map` and `world`. Pass a map either inside `game` or as `map`, not both. `viewer.world` is the running game world. Pass `world` (a connected
  client, see [Server and clients](#server-and-clients)) with `data: null`
  instead of `game` or `map` to draw a replica; the viewer redraws on every
  `model:changed`.
- `RepoTown.mount` accepts `game`, `map`, `sound` and `world` as well and passes
  them to the viewer. Give it exactly one of `data`, `world` or `playlist` (a
  [history playlist](#history-playlists), replayed with `replay` options), or
  `picker` with `data` at most.
- `RepoTown.play(viewer, playlist, options)` replays a
  [history playlist](#history-playlists) and returns a player;
  `RepoTown.definePlaylist` validates one.
- Pure helpers run in Node: `normalize`, `layout`, `route`, `summarize`,
  `defineMap`, `defineGame`, `createWorld`, `parseRef`, `resolveRef`, `linkOf`,
  `defineWorkflow`, `toMarkdown`, `defineActions`, `toYaml`, `toState`, `definePlaybook`, `defineEconomy`, `sampleRun`,
  `defineSound`, `composeBar`, `cueEvents`, `lotsOf`, `emptyCity`, `parseRepo` and `fromRest`.
  `createWorld(state, game, { lots })` places buildings on the lots `lotsOf(world.plan)` returned
  (`{ id: { bx, bz, slot } }`) while those lots fit.
  `RepoTown.publicRepo`, `openSaved`, `dbName` and `listSaved` belong to the
  [repo picker](#repo-picker).
  `RepoTown.economy` holds the cost and value models and the defaults.
  `RepoTown.games` lists the built-in game ids and
  `RepoTown.scripts` lists the built-in script names.
- `RepoTown.createAutomation(seed, { policy: "evidence", teams: 4 })` creates
  a local synthetic enterprise, not a live GitHub connection. Call `step()`
  for six hours, `read()` for measurements and `trace()` for decisions and
  separately attributed outcomes. `repoAssist()` creates a review-only
  campaign by default. `createCAO` binds definitions to a simulation host;
  `campaignFactorial` compares two campaigns alone and together. See
  [The Cost of Automation](https://github.com/githubnext/repotown/blob/main/spec/empirical/cost-of-automation.md).

Keyboard, once the map has focus:

| Key | Action |
| --- | --- |
| `+` / `-` | Zoom in / out (plus and minus in the camera toolbar) |
| `0` | Fit the city (focus-center icon) |
| `Shift+R` / `R` | Rotate left / right (curved arrows in the camera toolbar) |
| `[` / `]` | Step through buildings |
| `O` | Open the selection on GitHub |
| `F` | Full screen (the ⛶ toolbar button) |
| `M` | Sound on or off |
| `N` | Show or hide the minimap |
| `G` | Toggle the repository map in free play |
| `Q` / `E` | Previous / next occupied repository island |
| `I` | File an issue about the selection |
| `B` | Open the build menu on the free lot nearest the view's centre |
| `Enter` | Focus the selection and open its editor, conversation or details |
| `Escape` | Dismiss one layer at a time, even if focus moved: close the top dialog or menu first (drop a held block before closing the crafting table), then return from the islands map, hide the tooltip, clear the selection or leave full screen |

District names stay horizontal as you rotate the town. They appear at zoom
levels from 20 up to, but not including, 100, leaving close-ups clear.

Click or tap an item to select it and centre the view, zooming in if needed.
If the item is already centred, the click opens its editor, conversation or
details instead. This also works after centring with a picker or the keyboard.
Pan away and the next click centres it again. The same rule applies to map
dots and pointer clicks in the building and picker lists. With `npcEditor`
enabled, eligible residents and playbook tiles open their crafting tables
on the first click.
Alt-click or press Alt+Enter in Buildings for details instead. Keyboard
activation and the non-WebGL fallback list do not require a second click.
When the click opens a crafting table or the issue permit, the
item lands in the widest part of the view the panel leaves free. Whenever the view centres on an item (a click, a vital sign's
picker, `[` / `]`, `Enter` or `focus`), green stripes mark the building's
visible surfaces. They stay while it is selected. Residents and other items
without a building get a ground ring instead. Clicking open ground clears the selection.

For a guided walkthrough, `viewer.setSpotlight(true)` keeps the selected
item, its sign and labels in their normal colors, without selection stripes
or an outline, while fading the rest of the town to gray. The HUD stays in
color. Change subjects with `viewer.select(id)`;
`viewer.select(null)` restores the full palette and `viewer.setSpotlight(false)`
turns the mode off. The 360 ms fade uses real time, even with `?cityTime`.
The optional second argument controls animation (default: the viewer's
motion setting). Cracktro uses its own motion setting on guided slides so
paused towns can still fade. System reduced motion always skips the fade.

The building list gives keyboard and screen-reader access to every lot. Without
WebGL the city falls back to the HUD and that list. On the standalone page, the
open list stays above the footer so the version button can still open the menu.

The vital signs that count buildings or people (open issues, PRs, merged,
features, blocked PRs, builds running, failing, agents and people) are
buttons while they count something. Clicking one opens a picker that lists
those items, with a filter when there are more than eight. If the list shrinks,
the filter stays visible while it has text or focus. Switching searches clears
the filter. Choosing an item
selects it and centres the view on its tile. Choosing an eligible resident
under **People** also opens that person's crafting table. In the picker, the arrow keys
move between the filter and the items, `Enter` in the filter chooses the first
match, and `Escape` closes it and returns focus to the vital sign.
When the city is 900 CSS pixels wide or less, counting chips show just their
icons and counts. Their labels remain available on hover and to screen readers.
Read-only trend counters are not Tab stops; their trend descriptions remain
available to screen readers and their tooltips appear on hover.
On compact screens, the standalone page lets the vital signs scroll horizontally.

### UI extensions

Generate JSON, not a script. For a [first extension](design.md#design-a-hud-extension),
use the v1 JSON Schema and built-in HUD served by your game at
`engine/modules/ui/extension.schema.json` and `engine/modules/ui/hud.json`.
In a source checkout, the originals are under `src/engine/ui/`.
Serve `.json` as `application/json` and allow same-origin module workers.
Pass an `extensions` array to `RepoTown.view`, `RepoTown.mount` or a standalone
`?config=` scenario. For example, put this object in that array:

```json
{
  "version": 1,
  "id": "example.builds",
  "contributes": [
    {
      "id": "failures",
      "point": "hud.widgets",
      "widget": {
        "type": "counter", "label": "failed checks", "icon": "x-circle",
        "value": { "aggregate": "count", "filter": { "kind": "run", "state": "failure" } },
        "visible": { "field": "failing", "above": 0 },
        "tone": "warn", "highlight": { "when": { "field": "failing", "above": 2 }, "tone": "fail" },
        "command": "pick.failing"
      }
    },
    {
      "id": "activity",
      "point": "hud.widgets",
      "widget": {
        "type": "row",
        "children": [
          { "type": "text", "value": { "template": "{activeAgents}/{agents} active" } },
          { "type": "progress", "label": "Busy agents", "value": { "field": "activeAgents" }, "max": { "field": "agents" } },
          { "type": "chart", "label": "Queued, running, failed", "series": [{ "field": "queued" }, { "field": "running" }, { "field": "failing" }] }
        ]
      }
    }
  ]
}
```

**Registry.** `viewer.ui.points` lists `hud.widgets` (vital signs, goal cards, toolbar
buttons and the built-in `legend` and `minimap` in the footer), `alerts`
(a `badge` below the vital signs), `legend.items` (rows in the bottom-left
Legend), [`lots`](contributes.md#theme-lots) (district terrain and vacant-lot scenery),
[`city.tiles`](contributes.md#design-a-tile) (building, scenery and terrain geometry),
`minimap.layers` (a [picker or query](#minimap-layers) under
`layer` instead of `widget`), `inspector.sections` (item details),
[`tooltip.fields`](contributes.md#add-a-tooltip-field) (hover and keyboard facts),
[`ui.locales`](contributes.md#localize-the-ux) (viewer language packs),
[`settings.controls`](contributes.md#customize-settings) (bound Settings rows),
`actions` (contextual choices), [`craft.recipes`](contributes.md#add-a-crafting-recipe)
(agent and Actions presets), [`notifications.filters`](contributes.md#suggest-a-notification-filter)
(local hide recipes), `session.context` (new session details),
[`session.prompts`](contributes.md#suggest-an-initial-session-message) (editable initial messages),
`session.review` (completed work), [`queue.cards`, `queue.review` and `crafting.tabs`](contributes.md#review-work-and-customize-crafting-tabs),
[`minimap.attention`](contributes.md#prioritize-attention), [`city.bars`](contributes.md#query-city-bars),
[`city.layers`](contributes.md#connect-buildings-with-city-layers) (town connections),
[`interactions`](contributes.md#item-clicks) (item clicks),
[`dialog.views`](contributes.md#assemble-a-details-dialog)
(kind-specific inspector rows), [dialog controls](contributes.md#arrange-the-issue-dialog)
(`dialog.fields`, `dialog.timeline`, `dialog.labels`, `dialog.users`, `dialog.actions`), `brands`
(SVG marks), `picker.views` (saved searches) and
[town choices and drafts](contributes.md#customize-town-choices-and-new-issues)
(`lots.actions`, `navigation.groups`, `issue.templates`). Reserved names
`entity.decorations` and `panels` are not listed or accepted.
Most contributions append in registration and array order. Dialog controls,
lot actions and navigation groups use numeric order within their surface.
Issue templates use the first match, newest extension first. Timeline, comment and state
controls are edit-only. The GitHub link is available only when filing with links enabled.
Use lowercase ids beginning with a letter, up to 64 characters, with digits,
dots or hyphens. Extension ids are unique per viewer; contribution ids are
local to the extension except for [minimap layer ids](#minimap-layers), picker ids and brand ids,
which are unique per viewer. Duplicates never overwrite anything.

**Brands.** A `brands` contribution registers a decorative mark by id. Reference
that id as an `icon` in a widget or legend item in the same manifest.

```json
{
  "id": "example-mark",
  "point": "brands",
  "brand": { "paths": ["M4 4h16v16H4z"] }
}
```

Use 1–8 SVG path data strings on a `0 0 24 24` grid, up to 8,192 characters
each. No SVG markup, URLs, or scripts are accepted. The surrounding UI
supplies the mark's color and accessible label. The optional `bg` and `fg`
hex colors (and `ring` with both present) style the badge when the id
corresponds to a city atlas slot; a brand cannot add an engine or change game
rules. Reload and disposal affect only the current viewer. The bundled
`repotown.brands` manifest supplies the third-party engine and ecosystem marks;
credits follow.

**External brand credits.** Engine outlines: Claude, OpenAI/Codex, Cursor, DeepSeek, LangGraph, OpenCode
and Pydantic from [Simple Icons](https://simpleicons.org/) (CC0 collection);
Pi from [pi.dev](https://pi.dev/) and Antigravity from
[antigravity.google](https://antigravity.google/), normalized to a 24-unit grid.
Ecosystem outlines: [Simple Icons 11.15.0](https://github.com/simple-icons/simple-icons/tree/11.15.0/icons),
except [Java (6.23.0)](https://github.com/simple-icons/simple-icons/blob/6.23.0/icons/java.svg).
The [Ruby logo](https://www.ruby-lang.org/en/about/logo/) is copyright 2006
Yukihiro Matsumoto, [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/).
The [Rust logo](https://rustfoundation.org/policy/rust-trademark-policy/) is
from the Rust Foundation, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Individual marks belong to their respective owners.

**Saved searches.** Add these entries to `contributes` to find open pull
requests with failing checks. The counter, picker and map use the same matches.

```json
[
  { "id": "failed-prs", "point": "picker.views", "view": {
    "heading": "Pull requests with failing checks",
    "filter": { "kind": "pull", "state": "open", "checks": "failure" }
  }},
  { "id": "failed-count", "point": "hud.widgets", "widget": {
    "type": "counter", "picker": "failed-prs", "label": "PRs with failing checks"
  }},
  { "id": "failed-map", "point": "minimap.layers", "layer": {
    "name": "Failing PRs", "picker": "failed-prs", "empty": "No failing PRs"
  }}
]
```

Use a nonblank heading of up to 80 characters. The `people` picker uses
`"filter":{"kind":"person"}` for selectable people only; no other filter
terms apply. For `kind: "agent"`, the `agents` picker uses `"order":"runningFirst"`
to put running agents first without changing order within each group, and
`"headingWithLab":"Agents"` to replace its heading when a lab is present
(same heading limits). Other searches keep model order by default.
Building filters match `kind` and any supplied `state`, `checks`, `review`
and `severity` exactly.
Use a state valid for that kind (`hall` uses the default branch status),
or a nonempty array of distinct states to match any of them.
For `playbook`, use `enabled`, `disabled` or `empty` (the **+** table).
Only `pull` accepts `checks` (`success`, `failure`, `running`, `pending`)
and `review` (`approved`, `changes`, `pending`). Use `""` to match a missing
check or review, or omit the field to match any value. Only `dependency`
accepts `severity` (`low`, `moderate`, `high`, `critical`). Like `state`,
`checks` and `severity` accept nonempty arrays of distinct alternatives,
such as `"checks":["pending","running"]` or `"severity":["high","critical"]`.
PRs also accept
`blocked`, `conflict` and `ready` booleans from the [stack model](#features-and-floors).
All supplied terms must match. For example,
`"filter": { "kind": "pull", "state": ["open", "draft"], "conflict": true }`
includes draft conflicts even though drafts aren't counted as blocked.
Reuse `pulls`, `checksFailing`, `checksRunning`, `changesRequested` and `conflicts` for searches
that include both open and draft PRs. `blocked` uses the stack's blocked flag
and excludes drafts. It shows the stack prerequisite (e.g. **Blocked by #12**)
before falling back to review or state. `closedIssues` lists only closed issues.
Installation or reload rejects contradictory terms such as `"ready": true`
with `"review": "changes"`. Failed advisory checks can coexist with readiness.
At least one combination of the alternatives
must satisfy all terms. A valid filter can match no buildings.
Beside `filter`, set `"secondary": "checks"` or `"secondary": "review"`
for PRs, or `"secondary": "severity"` for dependencies and code scanning alerts, to show that value
beside each result. Missing preset values fall back to state. For any kind,
`"secondary": { "template": "Owner: {itemAssignee} · {itemState}" }`
shows plain text that the list filter also searches. Use up to 160 characters
and only `inspectorField` placeholders; missing facts render as `—`.
Omit `secondary` to keep the default (state, the number waiting for queues,
or no extra text for people).
Picker ids also allow uppercase letters after the first character.
Nonempty searches automatically appear in Clover's suggestions by heading
even without a counter. Escape returns focus to Clover or, if unavailable,
the town canvas. `viewer.ui.searchHeadings` lists the current unique
headings; `viewer.ui.searches` lists nonempty searches (`id`, `heading` and
optional `aliases`). Set `view.aliases` to 1–8 distinct nonblank strings of
up to 64 characters. Clover's saved-search suggestions and Browse use these
aliases without changing the displayed heading.
`viewer.ui.savedSearches` includes empty searches as
`{ search, count }` entries. Open a search by id with
`viewer.pickVital("failed-prs")`. A HUD counter or minimap layer may reference any built-in
picker (including `drafts` and `awaitingReview`) or one in its own manifest,
in either order. For counters, supply `label` and `picker` instead of `value` and `command`.
Empty searches display zero without a button.

An `alerts` badge or `legend.items` row can also open a built-in or
same-manifest picker. Keep `value` for the message and add `picker` beside
it, for example `"widget": { "type": "badge", "value": "Review failed checks", "picker": "checksFailing" }`.
The alert announces the message separately from its **View** button.
For a legend item the whole row becomes a button. Both stay disabled
while there are no matches. Choose a building to centre it or press Escape
to return to the button. Omit `picker` for a read-only message or row.
The built-in **Red cross** and **Feature** rows open `conflicts` and
`features`. **Barrier tape** is descriptive: missing approval isn't the
same as an explicit pending review.

**Legend.** The built-in HUD supplies the single `legend` widget. To explain
a symbol, append a `legend.items` contribution to `contributes` rather than
adding another widget. For example:

```json
{
  "id": "checks-key",
  "point": "legend.items",
  "item": {
    "markers": [{ "icon": "x-circle", "tone": "fail" }],
    "value": { "template": "Failed checks: {failing}. Select a factory to see its workflow." },
    "visible": { "field": "runsEnabled" }
  }
}
```

Use one to four markers: a named Octicon with an optional semantic `tone`,
a `tone` alone for a swatch, `copilot` for the engine mark or `people` for
Mona and Ducky. Explain the markers in `value` (plain text or a binding);
items cannot run commands. Use an `Enabled` field such as `pullsEnabled`
to match the level's features even when the town has no matching buildings.
`hallName`, `canEditIssues`, `actionsHint`, `agentHint`, `canBuild`,
`simulatedSessions` and `cloudSessions` reflect the current viewer.
Wait for `viewer.ui.ready` before reading bound rows. Updating the town or
reloading an extension keeps the disclosure open if the player opened it.

**Bindings.** `viewer.ui.state` is a frozen snapshot of the current scalar
facts. Use the schema's `field` enum for exact names: repository summary,
queue counts, simulation credits and calendar, live mode, API budgets,
`minimapOpen` (expanded, independent of viewer size) and `minimapLayer`
(active layer id). A disabled map reports `false` and `null` respectively.
`eventText` and `eventTime` describe the current town event; both are empty
when there are no events, and `eventTime` is empty for an untimed event.
Bindings using these fields evaluate on the host so event text never enters
the binding worker.
Bindings follow changes automatically. `value`, `label`, `title`, `max` and
chart samples take a literal number/string or a binding:

- `{"field":"waiting","format":"compact"}` reads one field. Numeric formats
  are `number`, `compact`, `floor` and `percent` (a fraction). Formats affect
  text and accessible chart labels, not bar heights or progress `value` and
  `max`. For example, a sample of `1` formatted as `100%` still plots as `1`.
- `{"pickerCount":"failed-prs"}` reads the full result count, including
  zero, without opening a picker. Use a built-in or same-manifest picker id.
  Numeric formats work here too. For example, set `visible` to
  `{"pickerCount":"failed-prs","above":0}` and `highlight.when` to
  `{"pickerCount":"failed-prs","above":5}`. In `inspector.sections`,
  use `visible: {"itemInPicker":"failed-prs"}` to explain failing checks
  only for matching items. Membership also works in `when` and
  `highlight.when`, with optional boolean `equals`.
- `{"template":"{merged} merged"}` substitutes field names, not expressions.
  `{"when":{"field":"drafts"},"then":"PRs ({drafts} draft)","else":"PRs"}`
  chooses between templates. Predicates on `when`, `visible` and `highlight.when`
  test truthiness, strict `equals` or numeric `above`. Missing values display
  an em dash and missing predicates are false.
- `aggregate` is `count` (entity rows) or `sum` (waiting items in queues).
  Optional `filter` matches one `kind` and/or one `state` exactly. Omit a
  term rather than using `""`. A state must be valid for the given building
  kind, or for at least one building kind if `kind` is omitted. Only anonymous
  `{kind,state,count}` rows cross to the worker, only for aggregates.

**Rendering and commands.** Use `text`, `counter`, `badge`, `icon`, `progress`,
`chart` (up to 32 bars), `row` or `column` (up to 32 children). Give icons,
charts and progress bars accessible labels. Choose named Octicons or the
host's `people`, `rotate-left`, `rotate-right`, `zoom-in` and `zoom-out`
icons, and semantic `tone` names. No raw HTML, CSS, URLs, handlers, custom
workers or world edits. A counter can open a registered `pick.*` dialog.
For example `{"type":"button","icon":"focus-center","title":"Fit","command":"camera.fit"}`
calls the host without arguments. See the schema's `command` enum. Host
availability, selection, disabled/pressed state, links and write confirmation
remain authoritative; GitHub write button labels are not customizable.
The one `minimap` widget is already installed. Its summary, **N** and any
`button` with `"command": "minimap.toggle"` share the same host action.
The `camera.view` button cycles through the episode graph, town graph and
isometric view without opening `layers`.

**Ticker widgets.** Extensions can add a top-level `hud.widgets` contribution
with `"type": "ticker"`. For example:

```json
{
  "id": "event-feed", "point": "hud.widgets",
  "widget": {
    "type": "ticker", "visible": { "field": "eventText" },
    "value": { "when": { "field": "eventTime" },
      "then": "{eventTime} · {eventText}", "else": "{eventText}" }
  }
}
```

Ticker widgets render in the footer and require `value`; `label` is optional.
They support the usual `title`, `visible`, `tone` and `highlight` bindings,
but no commands, icons or children. The bundled HUD does not include one.
Tickers bound to `eventText` and `eventTime` show the latest town event after
an update and rotate every six seconds while active. Reduced motion keeps the
current event instead of rotating.

**Tooltips.** `tooltip.fields` adds up to three compact, read-only `field`
widgets across installed extensions without replacing host facts. Bindings use
only local facts for the hovered or keyboard-focused item, not the selection
or inspector. Set `widget.target` to limit a row to one town kind. Installing,
reloading or removing rows updates the open tooltip in that viewer.

**Item details.** Add a top-level `field` (a labeled row), `section` (plain
text with an optional heading), or a display widget to `inspector.sections`.
The bundled `repotown.source` extension contributes a `sourceBrowser`
to this point. It renders only for Town Hall and accepts an optional
`visible` condition. File contents stay out of the binding worker.
Fields append to the definition list; other content follows it in registration
order, before the actions. For example, add this manifest to `extensions`:

```json
{
  "version": 1,
  "id": "example.dependencies",
  "contributes": [
    {
      "id": "fix",
      "point": "inspector.sections",
      "widget": {
        "type": "section", "label": "Suggested fix",
        "visible": { "field": "itemState", "equals": "alert" },
        "value": { "template": "Check the patched range for {itemLabel} in {itemRepo} before updating the lockfile." }
      }
    }
  ]
}
```

Use the schema's `inspectorField` names, such as `itemKind`, `itemLabel`,
`itemRef`, `itemState`, `itemBody` (issue description when present in the snapshot),
`itemVersion` and `itemSeverity`. These bindings
follow the **inspected** item, not the selection. They're evaluated locally,
never added to `viewer.ui.state` or sent to the worker. A `field` or `section`
bound directly to an absent item fact is omitted; zero is displayed.

For a linked issue, use `{ "type": "field", "label": "Closes", "value": { "field": "itemCloses" }, "relation": "closes" }`.
The built-in **Closes** row uses this pair. **View feature** pairs `feature`
with `itemFeature`; **View blocking PR** pairs `blockingPR` with `itemBlockingPR`
only for a real stack prerequisite, not a missing approval. The host resolves
each target by live model ID. **Back to PR** restores focus to the originating
field without changing selection. Missing links are omitted. Without `relation`,
the field remains plain text. Relations require the matching direct field,
not a template, command or URL.

The dialog also accepts the regular world bindings. Its only widget command is the
built-in `session.create` button. `inspector.sections` can set its static
`label`, `title` and `icon`; the host controls availability, destination
and editable prompt. Extensions cannot submit
tasks or supply prompt text. The title, links, copy, stars, repo-memory file
viewer, focus and dismissal stay under host control.

#### Contextual actions

Define one `actions` contribution with an `action` object. The extension ID
and contribution ID identify it. Give it a nonblank `title` (up to 64
characters), a `command` and one or more distinct `placements`: `clover`
(the selected item in **Browse** or `viewer.browseActions()`), `picker`
(each result) and `inspector` (the inspected item). Optional `when` controls
visibility; `enablement` can disable a visible action. Each tests one
`inspectorField` with `field` and optionally `equals` or `above`. Missing
facts fail the test. Conditions never override host availability.
Optional `action.aliases` add up to eight search terms to the case-insensitive
substring match on visible button text in **Actions and saved searches**.

`inspect.blockingPR`, `inspect.closes` and `inspect.feature` follow a real
PR relation with **Back to PR**. `session.create` opens a host draft titled
with the suggested goal and its extension ID. It cannot specify a prompt,
destination, code, credentials or submission. The host rechecks the item and
action on invocation. These are not model tools or slash commands.
See the [human-directed example](contributes.md#design-a-human-directed-agent-handoff).

**Session prompts.** A separate [`session.prompts`](contributes.md#suggest-an-initial-session-message)
entry can suggest an editable initial message. Set `view.forAction` to a
`session.create` contribution ID in the same manifest, in either order.
Matching prompts for that extension and action precede unscoped matches.
Changes affect future drafts only; the player decides what to send.

**Session context.** Add a `field` or `section` above the editable prompt
when a player starts a simulated or cloud session from a town item. For
example, add this entry to `contributes`:

```json
{
  "id": "pull.author",
  "point": "session.context",
  "widget": {
    "type": "field", "label": "Author",
    "visible": { "field": "itemKind", "equals": "pull" },
    "value": { "field": "itemAuthor" }
  }
}
```

Bindings use only the source item's `inspectorField` facts captured at
open, not world fields, aggregates or the current selection. Missing or
empty values are omitted. The built-in rows show dependency details, issue
labels and assignee, or a pull request's head branch, closing issue, checks
and review status when available. Blank sessions and
follow-ups have no context. Rows render as plain text, never as links,
actions or prompt instructions. The host controls the Dependabot link,
the initial draft and submission. Only the editable message is sent to
Copilot; changing or removing a row never changes the message.

**Session review.** `session.review` uses the same read-only rows when a
simulated session succeeds or a cloud task is ready. Both points accept
`widget.forAction` to restrict a row to one `session.create` action in that
manifest. Omit it for all item-based sessions. Review uses the latest facts
for the original item, falling back to the captured facts if it disappears.
The review-only `initialState` always refers to the captured source state.
An issue's `itemRelatedPRs` lists the PRs that close it. The association
lasts only for this viewer and task; it is not sent to GitHub or restored
after a page reload. Review text never enters follow-up messages.

**Hot reload.** For an editor, use the trusted host API instead of the startup
array. The host supplies parsed JSON; no code from a manifest runs:

```js
const extension = viewer.ui.install(manifest);
await viewer.ui.ready;             // pending data bindings have rendered
extension.reload(editedManifest); // same extension id; invalid edits keep the previous UI
await viewer.ui.ready;
extension.dispose();              // remove only this extension
```

Validation failures throw and appear in `viewer.ui.diagnostics` (last 32
entries, each with `id` and `message`). For example,
`extension.contributes[1].widget.value.when.itemInPicker: requires inspector.sections`
points to the second contribution's conditional binding. A failed reload
leaves the previous version active. Startup skips rejected manifests and
logs the reason. One worker serves all viewers with separate plans, one
in-flight update per viewer, deduplicated subscriptions and changed values
only. Limits per viewer, **including all bundled extensions and tiles**: 66 extensions,
2,048 nodes (widgets, translated messages, legend items, tile declarations, up to 16 actions, 45 picker views, 32 city layers, 32 minimap layers
and 64 brand ids) and 4,096 binding references.
Each manifest allows 1,024 contributions,
24,000 JSON values, depth 16 and strings up to 512 characters except for brand paths. Aggregates
over 4,096 rows report a diagnostic instead of showing partial counts.

**HUD inventory.** `src/engine/ui/shortcuts.json` supplies shortcut descriptions
for `/controls`, toolbar hints and canvas accessibility labels. It describes
existing controls only; keyboard handlers remain in code.
The reference manifest defines open issues, open/draft
PRs, merged PRs, features, blocked PRs, running/failing builds, deployments,
releases, agents, waiting work, dependencies/outdated counts, repo memory,
Dependabot alerts and people. Pickable counts retain their filter, focus
return and keyboard behavior. Simulations add credits, month/day and value;
live views show polling status, REST/GraphQL remaining and reset times,
and the low-budget warning. The toolbar includes repository switching,
island map, rotation, zoom, fit, fullscreen, sound, Merge, Run workflow,
the selection link, Settings, level objective, players/invite and story
advance when available. Existing theme, campaign, compact and overview
styles apply to the same slots. The same manifest supplies the inspector
rows, notes and session action, plus the footer Legend and Map with its Status, Activity
and Attention layers. The trusted canvas handles projection, drawing and
pointer navigation; repository rows stay in the viewer. Any contributed ticker
and editors are separate.

After a build, run `node --test test/ui.test.mjs test/ui.browser.test.mjs`
and `node --test test/ui.bench.mjs` with Chrome available. The opt-in
benchmark mounts 10, 100 and 1,000 additional counters, each with a unique
template and one shared aggregate. It alternates zero and one issue, checks
the rendered output, and reports install time and median worker, DOM patch
and forced layout times separately. These exclude GPU paint; compare runs
on the same machine and browser.

### Moving HUD panels

Drag the title of Map, Legend, a project or dashboard, the goal, or
Notifications to move it. Panels snap near the edges of the town and beside
other panels. Click the title without dragging to use its usual action.
Drag inside the map to pan the camera, or drag a project card to move it
between columns.

### Minimap

The minimap starts collapsed when entering a world. Click **Map** or press
**N** to expand it; pass `minimap: { open: true }` to start expanded.
When the panel is visible, the initial view, `fit()`, `fitEntities()` and
`focus()` center their subjects on the wider side of the map. In a viewer that
starts with the map expanded, toggling it also reframes the fitted town
unless the player has moved the camera.

The **Map** panel in the HUD's bottom-right corner draws the whole city as a
flat 2D plan, north up with the river along the top. Its height follows the
city's proportions. The map is opaque and always dark, in both themes, with the
river, roads, parks and plazas as dark tints. Each building is a dot in its
state colour at full brightness, lifted to at least 7:1 contrast against the
map and rimmed in black. Dots a layer does not call out
turn small and gray. An outline marks the part of the city in view and turns
as the camera rotates. Four built-in layers recolour the dots:

| Layer | Shows |
| --- | --- |
| Status | Each item in its state colour, as on its tile |
| Activity | Running builds and agents, PRs with checks running, and people (red when their script failed); the rest fade |
| Health | Available readings from 0 to 100 on the sequential Cividis scale, with at least 3:1 contrast against the dark rim |
| Attention | Failing, conflicting or alerting items in the fail colour, and blocked or outdated ones in the warn colour; the rest fade |

Click open ground to glide the camera there, or drag to pan. Click a dot to
centre its item or open it if already centred. Playbook tables and editable
residents open on the first click, just as in town. Hover a dot to see its tooltip;
the caption under the map then names it, or names the district under the
pointer. With nothing hovered, the caption summarizes the layer. The wheel
zooms, and the arrow keys pan while the minimap has focus. Viewers smaller
than 560 × 420 px leave the minimap out so it never covers the city.

#### Minimap layers

In simulated towns with AI Credits, **Delivery** ranks factories by applied
output count. **Adoption** ranks them by the percentage of decided outputs
accepted, omitting factories without decisions. Open **Data** for the
breakdown or select a factory from the list to inspect it.

Focus the minimap and press **Enter** to list the matched names and statuses,
attention reasons or exact numeric readings, even for layers without a
picker. Escape returns focus to the map. Reopen for a fresh snapshot. **Layers**
lists connection endpoints; the Buildings list describes city bar percentages.
Town tints are supplementary: opaque roof markers retain a contrasting rim
when tinting would otherwise hide the reading.

Open **Map** with **N**, select a layer and check **Apply layer to town**
to highlight the same results over grey buildings and terrain. Uncheck it
or close Map to remove the highlights. Normal colours return when no
layer is applied to the town. Reopening Map remembers the check
for this viewer. Floating status icons keep their shapes with muted
colours. People and selection remain visible, even when no buildings match.

SQL and picker layers accept an optional `town` object. For example:

```json
{
  "name": "Reviews", "query": "SELECT state AS status FROM pulls",
  "tones": { "draft": "info" },
  "town": { "levels": { "draft": 0.5 }, "tint": 0.4, "dim": 0.25 }
}
```

All values range from 0 to 1. `tint` blends the grayscale base toward
the row's theme tone; `dim` fades the grayscale background toward white
in light mode or black in dark mode (both default to 0.35). `levels`
maps exact status values to strengths between that
background (0) and full tint (1). Matches default to 1, other lots to 0.
The first matching row wins. On a layer with a `legend` (up to 120 characters),
levels also lighten matching building dots toward white; otherwise they
do not change the map dots. The [debt layers](contributes.md#show-simulated-debt)
use this sequential palette with numerical list readings.

A contributed layer requires `name` and exactly one of `picker` or `query`.
For example, `{"id":"failures","point":"minimap.layers","layer":{"name":"Failing builds","picker":"failing"}}`
highlights the buildings in the built-in Failing builds picker. Use a built-in
picker id or a `picker.views` id from the same manifest. The layer follows the
full search as the town changes, not text typed into the picker. Each match
uses its label and its city tone as `status` (for example `fail`).
Choose **View list** to open that same saved search beside the map. Escape
returns focus to the button without changing the layer. The button is disabled
when there are no matches. The built-in **Attention** layer also offers
**View list**, using the same SQL result IDs as the map. Each row explains
why the building needs attention: a failure, a merge conflict (with the
blocking pull request number when available), a dependency alert, low
health, blocked work or an outdated dependency. When it reads
**All clear**, the button is disabled. Host SQL layers, including replacements
for Attention, do not show the button.

On a contributed SQL layer, set `"list":true` to offer **View list**.
Omit `list` or set it to `false` for a map only. The list uses the cached
query results in order, keeping the first occurrence of each building or
person ID. It skips unresolved IDs without trying `url` and disables the
button when no IDs resolve (**No matching IDs** for nonempty results,
**No matches** for zero rows). Picker layers already offer a list and do not
accept `list`.

For richer queries, use RepoTown's tiny SQL dialect. The minimap
compiles the query to ghql (a read-only GraphQL subset), runs it on the city's database, matches each row
to a building or a person by `id` (always selected) or else by `url`, and draws
it in its status's tone. Rows that match nothing count as "off the map".

For scenarios, add `{"id":"reviews","point":"minimap.layers","layer":{"name":"Reviews","query":"SELECT state AS status FROM pulls","list":true}}`
to a manifest's `contributes` array. See the [playable example](design.md#design-a-hud-extension).
Use a unique id per viewer (a lowercase letter, then lowercase letters,
digits or dashes, 24 characters total at most). `hint` and `empty` allow
120 characters each. Manifest queries
share the 512-character string limit. `minimap: { layer: "reviews" }` in
`RepoTown.view` can select a startup extension's layer. Reloading keeps the
active id if present; removing it falls back to the first remaining layer.

Change extension-owned layers through their extension's `reload` or `dispose`
handle. Hosts can still customize the defaults with SQL layers via
`minimap: { layers: { id: layer } }` or `viewer.minimapLayers(...)`:

```js
viewer.minimapLayers({
  reviews: {
    name: "Reviews",                       // button label, at most 24 characters
    hint: "Open and draft pull requests",  // tooltip
    query: `SELECT title, url, state AS status FROM pulls
            WHERE state IN ('open', 'draft') ORDER BY number DESC`,
    tones: { draft: "warn" },              // optional status → tone overrides
    empty: "No reviews waiting",           // caption when the query returns nothing
  },
  attention: false,                        // removes a built-in layer
});
```

Layer ids are lowercase letters, digits and dashes. Every select must have a
`status` column, or `value` for a [numeric palette](contributes.md#accessible-colors-and-data).
A status resolves to a tone through the layer's `tones`, then
as a tone name itself (`ok`, `open`, `done`, `run`, `fail`, `warn`, `info`,
`agent`, `accent` or `idle`), then through common GitHub statuses in any case (`success`
and `passing` are ok; `merged`, `completed` and `closed` are done; `failure`,
`error`, `alert` and `conflict` are fail; `in_progress`, `pending` and `running`
are run; `blocked` and `outdated` are warn; `draft`, `queued` and `cancelled`
are idle), and otherwise idle. A query that fails at run time leaves the map
empty and shows the error in the caption.

The dialect:

```
query     := select (UNION select)*
select    := SELECT column, ... FROM table [WHERE condition]
             [ORDER BY field [ASC|DESC], ...] [LIMIT n]
column    := field [AS name]
condition := field (= | != | <> | < | <= | > | >=) value
           | field [NOT] IN (value, ...) | field IS [NOT] NULL
           | field [NOT] LIKE 'pattern' | field
           | NOT condition | condition AND condition | condition OR condition | (condition)
value     := 'string' | number | TRUE | FALSE | NULL
```

Keywords ignore case and `--` starts a comment. `LIKE` ignores case, with `%`
for any text and `_` for one character. A bare field means `field = TRUE`, and
`WHERE` and `ORDER BY` reach nested fields with dots (`stack.blocked`).
Selected columns must be plain values; selecting an object such as `workflow`
is an error. Queries are at most 2000 characters and `LIMIT` at most 10000.
Each select compiles to one ghql root field with Hasura-style arguments:

```graphql
{
  pulls(where: {state: {_in: ["open", "draft"]}}, order_by: [{number: desc}]) { title url status: state id }
}
```

The shared query module also supports `COUNT(*)`, `COUNT(field)`,
`SUM(field)`, `AVG(field)`, `MIN(field)` and `MAX(field)` with `AS` aliases
and optional `GROUP BY`, for example
`SELECT state, COUNT(*) AS total FROM pulls GROUP BY state ORDER BY total DESC`.
Non-aggregate columns must be selected grouping fields; aggregate `ORDER BY`
uses selected names or aliases. Numeric aggregates accept finite numbers only,
ignore nulls, and return null for an empty input; `COUNT` returns zero. Groups
are ordered by their grouping values as a deterministic tie-breaker. Each
aggregate reads at most 10,000 matching rows; exceeding that limit is an error,
not a truncated result. Aggregates cannot identify individual map items and
therefore are not supported by minimap layers or city bars. The caller runs the
query; this API does not itself move work to a worker.

Code using `query.compile` can bind `:name` placeholders in `WHERE` values or
`TIME_BUCKET` widths with its `parameters` option, for example
`compile("SELECT id FROM pulls WHERE number >= :min", { parameters: { min: 5 } })`.
Values must be strings (at most 512 characters), finite numbers, booleans or
null. Missing or invalid parameters fail compilation. Values are serialized
as data, never interpolated into SQL. Extension minimap layers and city bars
do not currently supply parameters.

Aggregate queries can bucket numeric simulation-time fields, for example
`SELECT TIME_BUCKET(60, time) AS minute, COUNT(*) AS total FROM observations GROUP BY minute`.
The positive bucket width is in the field's units; buckets are aligned to zero
and null timestamps stay null. Bucket expressions require an alias and must
be grouped by that alias. `observations` is available only in the experimental
analytics worker, not in minimap or city-bar queries.

| Table | Rows |
| --- | --- |
| `entities` | Every building |
| `halls`, `features`, `issues`, `pulls`, `runs`, `agents`, `dependencies`, `queues`, `deployments`, `releases`, `memories`, `banks` | The buildings of one kind. With an active board, `halls` includes `cleanMerges`, `teamValue`, `features` and `meanIssueLead` (seconds). |
| `playbooks` | One row per local playbook tile, including the empty table (`playbookId` is `null`) |
| `people` | Every person: `id`, `title`, `avatar`, `url` (empty), `busy`, `error` and `tone`. Active developers also expose [task-specific flow and coordination metrics](playbooks.md#protect-developer-flow). |
| `repairs` | [Simulated PR diagnostics](contributes.md#inspect-simulated-pr-repairs) for open and retired PRs: quality, finding counts, effort, waiting times, revisions, escapes and debt. No individual defect records. |
| `engineers` | Production developers: `people` rows with `onCall`, `activity`, `fatigue`, `restHours`, `efficiency`, `nightPages`, `contextSwitches` and time spent on operations, recovery and features |
| `production` | Town service at the first deployment: `health`, `weather`, `version`, `quality`, `debt`, `owner`, `remainingHours`, `budget`, `frozen`, ordinary `pending` count and active `incident`, `severity`, `stage` |
| `pipeline`, `pipelineItems`, `decisions` | [Delivery](contributes.md#dashboards-and-metrics): exact town gauges at Town Hall, sampled pulls and recent decision deltas when the board publishes explanations |
| `telemetry` | Current traffic at the same lot, including `requests`, `failed`, `throughput`, `availability`, `latency` and `backlog` |
| `incidents`, `alerts` | Public history at that lot; `incident` identifies an incident, `name` identifies an alert; `resolved IS NULL` finds open records |

The production tables are empty when the simulation is off. For example,
`SELECT activity AS status, fatigue AS value FROM engineers WHERE onCall`
locates the on-call developer. Use
`SELECT severity AS status FROM alerts WHERE resolved IS NULL`
for active alerts. These queries read the same public snapshot on a replica
as on the server, not the simulator's fault journal. Direct ghql selections
can also read nested `telemetry` and `metrics`, for example
`{ production { owner telemetry { failed } metrics { rollbacks } } }`.

Building rows hold the item's own fields (`id`, `kind`, `label`, `state`,
`url`, `number`, `checks`, `stack` and so on) plus `title` (its label), `tone`
(its state colour's name), `busy` (running, building or writing, or a PR with
checks running), `attention` (a [semantic tone](contributes.md#prioritize-attention)
or `null`; by default `"fail"`, `"warn"` or `null`, as the Attention
layer draws) and `health` (0–100 or `null`).

### Git snapshots

`await world.gitRepository(kind)` captures the current town as a detached,
in-memory Git repository. The prebuilt runtime includes `isomorphic-git`;
from source, run `npm ci` and `npm run build` first. The module loads only
on request. No Git executable, network, GitHub credentials or checkout is
needed. Take another snapshot to see later changes.

- `simulation` (default with an active playbook board): replay the initial
  tree, [published write sets](playbooks.md#repository-checks-and-merge-rules)
  and default-branch merges. Each `git:N` maps to a commit OID. A recorded
  PR tip is the second parent of its merge; a merge without a recorded push
  has only the preceding default-branch parent. Files under `files/` and
  `specifications/` are JSON named by URL-encoded region path or issue ID.
  They omit local edits, private intent and subsequent Actions evidence.
- `source` (default otherwise): replay TownByte's `main.tb` revisions,
  including deletions, conflict resolutions and merge parents. Other files
  only have current snapshots, not historical versions. A file-backed PR
  without a branch name uses `pull/<encoded-id>`. Generated `pull/` and
  `work/` refs URL-encode IDs and also escape `*` and `.`. Repo-memory branches
  have independent snapshots. This projects the town's data, not the
  original GitHub repository or the Pages workshop's IndexedDB history.

```js
const repo = await town.viewer.world.gitRepository()
console.log(repo.branch, repo.head, repo.branches, repo.revisions)
const [latest] = await repo.log()
console.log(await repo.files(latest.oid))
if (latest.parents.length) console.table(await repo.diff(latest.parents[0], latest.oid))
```

`log(ref)`, `files(ref)` and `read(path, ref)` accept a branch, engine
revision ID or full commit OID, defaulting to `HEAD`. If a branch and an
engine revision share a name but identify different commits, pass the OID
from `repo.branches[name]` or `repo.revisions[name]`. `diff(from, to)`
returns changed paths with `before` and `after` blob OIDs (`null` for a
missing file). Commit times are simulation seconds or source revision order,
not wall-clock dates. Invalid refs and ambiguous paths reject the snapshot.
`await repo.bundle()` returns a `Uint8Array` containing a standalone Git
bundle. In Node, write it with `writeFileSync("town.bundle", await repo.bundle())`
from `node:fs`, then run `git clone town.bundle town` to inspect it locally.

### Debugging

Every mounted viewer registers its world for read-only inspection. Both calls
return plain JSON-safe data and never change the game; filters are data, not
code.

- `RepoTown.diagnostics({ within })` returns
  `{ version, cities, queries }`. Each city summary has `id`, `repo`,
  `game`, `seed`, `replica`, `live`, `time`, `frame`, `version`, `active`,
  `selected`, `editing`, `picker`, `inspected`, `filingIssue`, `editingIssue`,
  `navigationStep`, `entities`, `npcs`, `errors` (NPCs whose
  script threw), `vitals` and `camera`. `within` limits the results to viewers
  inside a particular element.
- `RepoTown.query(cityId, query)` answers one question. `cityId` may be
  omitted when only one city is live. `query` is a name or
  `{ what, ref, action, kind, state, script, type, match, limit, customOnly, offset, after }`:

  | `what` | Result |
  |---|---|
  | `state` | The city summary, `weather` (`null` when off), a `production` summary when enabled and, after activation, `playbooks` with the clock, payroll, statistics, category ledger and last ten trace entries. |
  | `actions` | Searchable `guideActions()` destinations (`id`, `label`, optional `keywords`); use `match` to narrow the list. |
  | `chat` | This viewer's Clover chat: `available`, `open`, `busy`, pending `proposal` label or null, and up to 100 log entries (`who`, `text`), newest first. Filter speaker or message with `match`, then page with `offset` and `limit`. An absent console returns `available: false` and no entries. |
  | `levels` | Campaign goals, prerequisites, metrics and progress. Filter IDs or goals with `match` and page with `offset` and `limit`. `attempt` is null outside a lesson. |
  | `level` | Use a level ID as `ref` or omit for the active lesson. Returns the authored `level` payload, optional TownByte `sources.base` and `sources.head`, and matching `attempt` (step, action, issue and ready PR IDs). `progress` reflects campaign or practice counts, not the current replay; it is null without a campaign host. |
  | `navigation` | Selection, open picker, inspector and editors, focus, active controls, minimap and the last 100 navigation steps, newest first. Includes `browse` and `closeBrowse` for Clover's action browser. Filter steps by exact `type`, `match` or exclusive sequence number `after`. |
  | `ui` | Installed `extensions` (IDs), `contributions` (extension, ID, point, visibility), `pickers` (ID, owning extension if any, full count including zero), recent `diagnostics` and the active `minimap` (open, layer, picker or null, `listCount` from cached matches or null without a list or cached result; minimap is null when disabled). |
  | `policyReport` | Asynchronous. List the imported [policy study](policy.md) and its available artifacts, or pass an artifact name as `ref`. No model is installed. |
  | `dashboards` | Asynchronous. Lists installed dashboards and reports the TownSignal language name, supported schema versions and visualization types. |
  | `dashboardSnapshot` | Asynchronous. Use the [namespaced dashboard ID](contributes.md#dashboards-and-metrics) as `ref` to inspect numerical rows, panel errors and revision metadata. |
  | `screenshot` | `{ city, time, frame, dataUrl }` with a PNG of the current map and labels, without advancing the simulation or including game controls. |
  | `tile` | [Isolated WebGL sample](tiles.md#preview-before-installing) by building `ref`, `kind` and optional `state`, or draft `tile` view. Returns PNG `dataUrl`, `contribution`, `triangles` and `lines` without changing the viewer. |
  | `npcs` | NPCs with script, position, lot, target, seat, speech and error. `state` is `walking`, `seated`, `idle` or `error`. |
  | `npc` | One NPC by `ref` (id or person reference), with visited lots, script memory and `playbook` activity when assigned. |
  | `entities` | Buildings (including local playbook tables) and people, by `kind` and `state`, with their lot. |
  | `entity` | One entity by id or `#number`: its fields, lot, NPCs there, flows, a feature's floors, an agent's workflow status, a run's status or an open item's `playbook` details. |
  | `events` | The last 200 world events, newest first. `type` matches exactly, or as a prefix when it ends in `:` (`npc:`). |
  | `errors` | NPC script errors with script and message. |
  | `economy` | The AI Credits ledger, when the game has one. |
  | `quality` | Read `{city, kind, quality}` through City CLI or WebMCP without advancing time. `kind` defaults to `summary`; use `incident`, `defect`, `check` or `trust` with the exact `ref`, or `evidence` with a defect `ref` and exact receipt ID in `match`. For example, `{"what":"quality","kind":"incident","ref":"outage-1"}`. No hidden mode. A null result need not mean absence. |
  | `repairs` | [Repair diagnostics](contributes.md#inspect-simulated-pr-repairs). Filter by `ref`, `state` or `match`; page with `offset` and `limit`. Only `hidden: true` includes individual defect records for open PRs. |
  | `recovery` | [Recovery ledger](playbooks.md#recovery-policies). Page complete attempt chains with `offset` and `limit`; use `ref` for episode or correlation ID, `state` for decision and `match` for failure class. Metrics and remaining budget are repository-wide, or null when absent. |
  | `specifications` | [Specs, tests and code](playbooks.md#model-specifications-tests-and-code), local/remote artifacts, test stability and unique behavior coverage, findings and Actions evidence including flaky failures. Filter by `ref`, `state` or `match`. Only explicit `hidden: true` returns aggregate experimental intent metrics. |
  | `git` | Published simulation branches, commit parents, heads, dirty working trees, push checks and public artifact snapshots. Filter by `ref` (target or branch), or `match`. |
  | `gitLog` | Await the [Git snapshot](#git-snapshots) log for `kind: "simulation"` or `"source"` on a local world. `ref` selects a branch, engine revision or OID. Returns the selected head and paged commit IDs, OIDs, trees, parents, authors, times and messages. |
  | `production` | `{ city, production }` with a copy of the full bounded public snapshot (service health, weather, deployed version, telemetry, alerts, incidents, release decisions, on-call rotation and engineer workload), or `production: null` when off. |

  `match` is a case-insensitive substring, and `limit` caps items (default 50,
  maximum 500); lists report `total` and `more`. Use `offset` to skip matches
  in any paged query.

  For `ui`, `resolution` explains which contributions would apply to the
  selected item, or to `ref` without selecting it. It is null without either.
  Start with `{"what":"ui","ref":"#4"}` for the generic draft. Choose an
  eligible ID from `resolution.actions.items` and repeat with
  `"action":"team:plan"` to check an action-specific draft. An unknown item
  or unavailable action is an error. `winner` identifies the prompt rule
  (`{extension,id}` or null for the built-in prompt), `overridden` lists
  other matches in priority order and `tooltipFields` lists up to three
  contributed field IDs in display order. No text or editor values are
  returned. `offset` and `limit` page `actions` and `overridden`; `match`
  and `customOnly` don't change resolution.

  For `ui` only, `customOnly: true` excludes built-in extensions, their
  contributions and runtime errors, and pickers without a custom owner.
  Rejected installs are still reported, even for invalid or duplicate IDs.
  The active minimap is unchanged. Use `match` to narrow by
  extension or contribution ID, point, picker ID, diagnostic reason or path.
  Each filtered list independently skips `offset` matches (a non-negative
  safe integer, default 0) and returns up to `limit` rows. `total` counts all
  matches; when `more` is present it counts rows remaining after this page.
  Add `limit` to `offset` to fetch the next page.

  For each contribution, `mounted` means its root is connected to the DOM.
  `visible` also requires rendered content outside hidden or collapsed
  containers. A closed Legend can show its summary while its rows remain
  mounted but invisible. Visibility does not measure clipping or occlusion.
  `open` reports the disclosure itself or the enclosing details or dialog.
  `enabled` reports whether the mounted control has an enabled action,
  independently of visibility (an empty picker counter reports false).
  Without a container or action the corresponding value is null. Points
  without a rendered root, such as picker definitions, return four nulls.
  Diagnostics are the latest 32 entries, newest first, with extension `id`,
  `contribution` ID and validation `path` when available, and `reason`
  (`invalid`, `duplicate`, `capacity` or `runtime`). They can outlive a
  successful reload. The query omits manifest bodies, text and raw errors.

#### Screenshot framing

`RepoTown.fitEntities("town", ["bug", "#2"])` or `viewer.fitEntities(["bug", "#2"])`
pans and zooms the visible town once, keeping the current angle, selection and
simulation clock. It fits the projected buildings, signs and people between
the host insets with at least 10% of the available width and height on each
side and a maximum zoom of 180.
Pass 1–500 string IDs or GitHub references. The result is `{ city, ids, camera }`
with duplicate targets removed. An invalid or unplaced target rejects the
whole command without moving the camera. Use `viewer.fit()` or **0** to
frame the whole town, including its outer streets and parkland. A fitted
view adjusts when the viewport changes size; manually positioned views stay put.

On the standalone page, open `?config=%7B%7D&cityFit=bug,%232` to frame the
station clock issue and pull request at startup. Repeat `cityFit` or separate
targets with commas; encode `#` as `%23` and `+` as `%2B`. Invalid targets
leave the default view and log a warning. For moving people, fit immediately
before capture rather than at startup.

#### WebMCP and agent access

No URL flag is needed. On HTTPS or localhost in a browser supporting
`document.modelContext`, the first mounted viewer registers two read-only
tools and two navigation commands for the page:

- `repotown_city_state` takes `{}` and returns the viewer summaries and
  supported query names. Use the returned `id` as `city` below.
- `repotown_city_query` takes the query fields above, with `what` required
  and `city` optional when there is one viewer. For example, use
  `{"city":"town","what":"entities","kind":"pull","state":"open"}`,
  then `{"city":"town","what":"entity","ref":"#2"}` to inspect a pull.
  Use `{"city":"town","what":"chat","limit":5}` in the same tab to read
  recent chat even after closing the console. Sent messages and replies are
  untrusted text. The query excludes unsent drafts and approval data and
  cannot send messages or accept proposals.
  For `what: "tile"`, pass a [tile JSON view](tiles.md#preview-before-installing)
  in `tile` to receive a PNG image block and structured metadata. Add
  `compare: true` for current and proposed images at the same scale.
- `repotown_city_fit` takes `{"city":"town","refs":["bug","#2"]}`.
  It changes only that viewer's camera. Follow with `repotown_city_query`
  using `{"city":"town","what":"screenshot"}` for an immediate PNG.
- `repotown_city_inspect` takes `{"city":"town","ref":"#2"}` in a simulated
  town. Set `relatedIssue: true` to open its closing issue with **Back to PR**.
  It returns `city`, `inspected` and `navigationStep` without changing the
  selection. Query `navigation` for the inspector controls.

Tool results include untrusted repository and script data, not instructions.
The tools cannot edit the game, advance time, or perform GitHub operations.
Pass `webMcp: false` to `mount` or `view` to exclude that viewer from all
tools. Destroying the last exposed viewer removes the tools. The JavaScript
API remains available even without WebMCP:

```js
RepoTown.diagnostics();
RepoTown.query("town", { what: "events", type: "npc:", limit: 10 });
```

From a source checkout or unpacked runtime, run these against a local
server with Chrome installed (`CHROME_PATH` overrides the executable).
Each command opens a fresh page, not an existing browser session:

```sh
node src/runtime/diagnose.mjs http://127.0.0.1:4329/ city
node src/runtime/diagnose.mjs http://127.0.0.1:4329/ city town entities kind=pull
node src/runtime/diagnose.mjs http://127.0.0.1:4329/ city town tile kind=deployment --out airport.png
node src/runtime/diagnose.mjs http://127.0.0.1:4329/ city town ui customOnly=true offset=0 --limit 50
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?config=%7B%7D' city town fit bug fix
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?config=%7B%7D' city town screenshot fit=bug,fix --game 2 --out city.png
```

#### Recording movies

To show a feature in motion, for example in a pull request, record a WebM.
The `record` command opens a fresh page with `?cityTime` and steps the
clock one frame at a time, so the movie stays smooth even when software
rendering is slow. `--speed` sets wall-clock seconds simulated per movie
second; use it for time-lapses:

```sh
node src/runtime/diagnose.mjs 'http://127.0.0.1:4329/?config=%7B%7D' record town --seconds 6 --speed 20 --fit bug,fix --sound --captions commentary.json --out merge.webm
```

For PR videos, write short, timed commentary describing what the viewer
should notice. `--captions FILE` takes a UTF-8 JSON array:

```json
[
  { "start": 0, "end": 2.5, "text": "The camera frames the issue and its proposed fix." },
  { "start": 2.5, "end": 6, "text": "Watch the checks finish before the fix can merge." }
]
```

Use seconds on the **finished movie** timeline, regardless of simulation
speed or 5× playtest playback. Cues cannot start outside the movie; the
recorder trims cue ends to the encoded duration if needed. Captions are a
selectable WebM track, not burned into the picture. GitHub's inline player
may not expose the track, so include the timed commentary as text under
the video in the PR description as well.

To film a player journey, record in a [CLI session](#paired-playtests).
Between `record-start` and `record-stop`, the tab is captured in real time,
so `focus`, `press`, `type` and `nav` appear as they happen. While
recording, `play` advances a `?cityTime` clock smoothly one frame at a time;
without `?cityTime` it waits in real time. `record-stop` returns the movie:

```sh
node src/runtime/diagnose.mjs session --preview "$preview" --port 0 --size 1280x720
curl -fsS --json '{"url":"?config=%7B%7D&cityTime"}' "$session/nav"
curl -fsS --json '{"fps":24}' "$session/record-start"
curl -fsS --json '{"seconds":2,"speed":10}' "$session/play"
curl -fsS --json '{"name":"1 OPEN ISSUES","role":"button"}' "$session/focus"
curl -fsS --json '{"key":"Enter"}' "$session/press"
curl -fsS --json '{"captions":[{"start":0,"end":2,"text":"Open the issue list from the town."}]}' "$session/record-stop" -o journey.webm
```

Pass `{}` to `record-stop` for a movie without captions.

Movies are VP8 WebM with Opus audio when the town supports sound. Recording
follows the town's mute, music and effects settings, including changes made
during capture. Turn on Sound in the session to hear it in the movie, or pass
`--sound` to enable it in the fresh tab opened by the standalone command.
No ffmpeg is needed.
They are capped at 7,200 frames (five minutes at 24 fps). GitHub plays
`.webm` attachments in pull request descriptions and comments.

In a source checkout use `.github/skills/record-agent-playtest/SKILL.md`
to assign a player task and capture both formats. In the same session,
POST `{}` to `trace-start` before `record-start`, then `trace-stop` before
`record-stop`. The JSON includes initial `state`, successful `inputs` with
elapsed milliseconds and the selection and camera just before each input
(`before.focus` identifies the control immediately before a press or key
sequence; names outside a safe set are reduced to slot numbers or redacted).
`type` omits text, printable presses are masked and `rejected` separately
records keyboard validation failures with timestamps, focus and fixed
reasons, never rejected strings. The trace also includes
`navigation` since start and a `createTrace` snapshot in `replay`. Check
`complete`: the replay frame cap or expired navigation makes it false.
For replay, parse the trusted local export with a JSON reviver that restores
`{ "$map": entries }` to `new Map(entries)` and `{ "$set": values }` to
`new Set(values)`. `controls` returns focusable accessibility roles, names,
focus and disabled state without reading field values.

For a real-time traced playtest without `?cityTime`, POST
`{"fps":10,"playtest":true}` to `record-start`. POST
`{"text":"Inspect station clock"}` to `broadcast` when the player's goal
changes. Each short message replaces the previous broadcast in a strip below
the recorded viewport, without covering controls or changing the game.
`broadcast` and `trace-stop` wait out any remaining part of the current
goal's 10 real seconds (2 movie seconds). The town keeps running during
that wait. Await the response before sending the next input.
Only the WebM plays at 5×. The trace's `movie` records `rate`, `offsetMs`
from trace start to capture start, `elapsedMs` from capture start through
trace-stop, and `broadcasts` with `text` and trace-relative `ms`. Capture
continues until `record-stop`, so the WebM also includes any time spent
exporting the trace or waiting between the two commands. Convert an input
or broadcast to movie seconds with `(ms - offsetMs) / (1000 * rate)`.

#### Paired playtests

Connect both agents to **the same tab** in an isolated, synthetic local
preview (`?config=%7B%7D`). Separate tabs and fresh CLI invocations run
independent simulations. The player can use the Buildings group or the
standalone page's viewer. For example, on the station clock fixture:

```js
RepoTown.query("town", { what: "actions", match: "pull" });
town.viewer.guide("entity:fix"); // Select and centre the pull.
town.viewer.inspect("#2");      // Inspect, then use Close or closeInspector().
```

For CLI replay, run `node src/runtime/diagnose.mjs session --preview URL --port 0`
against the printed loopback preview URL. Both agents can send requests to
the printed `session:` URL; the observer should use only `query`. Run
`node src/runtime/diagnose.mjs session --help` for the request formats.

For a UI-only player, POST `{"mode":"snapshot"}` to `/controls` for
accessible controls in the focused dialog or page, including named groups,
button and tab states, alerts, status text and message logs (including
Professor Tusk's tutorial instructions). The plain `{}` request still
lists focusable controls without advancing the snapshot. Add
`"controls":"changes"` to `/focus`, `/press` or `/type` to receive changes
inline under `controls`. A changed row appears in both `removed` (old) and
`added` (new). The first read, navigation or a scope change returns a full
`scope` and `rows` instead. The baseline belongs to the tab; only the player
should advance it. For asynchronous updates POST `{"mode":"changes"}` to
`/controls` again. Use `/shot` for camera framing and canvas gameplay;
`/press` accepts integer `holdMs` from 0 to 2000 for sustained input. Trace
times mark input start and include the requested hold duration when supplied.
Use `/type` with `{"text":"search text"}` for normal insertion. For a
lifted PromptByte value use `{"mode":"keys","text":"x + 1","controls":"changes"}`
to dispatch 1–256 expression characters as keydowns and keyups. Check the
visible slot or status before Done and the program after Apply rule. Focus
Game screen and confirm `focused:true` before holding a direction. Compare
screenshots for actual movement; focus and dispatch alone are not proof.

In a source checkout, `node scripts/playtest.mjs PORT snapshot` prints the
same accessible rows with repeated group paths collapsed. Use the session's
numeric port. `changes` shows removed (-) and added (+) rows. `focus NAME [ROLE]`
returns a snapshot; `activate NAME [ROLE]` sends focus then Enter (two
separately traced inputs), stopping on failed focus. Like `press KEY [MS]`,
`type TEXT` and `keys TEXT`, it returns changes. During a trace the header
counts successful inputs and seconds since trace start, not time remaining.
During playtest recording, prefix a command with `goal 'Inspect station clock'`
to await a broadcast first. Use `/shot` separately for visual evidence.

The observer uses only `repotown_city_query` or `RepoTown.query`:

```js
const before = RepoTown.query("town", "navigation");
// After the player acts:
const changes = RepoTown.query("town", {
  what: "navigation", after: before.navigationStep, limit: 100
});
```

`inspected` can differ from `selected` when following a related issue.
`controls` lists buttons in PromptByte, the action browser, the inspector,
the issue form, the workflow editor, a picker or the open map, in that order.
PromptByte exposes stable action IDs without draft values, and records
`openPromptByte`, `updatePromptByte` and `closePromptByte` steps against the
item being edited. Picker choices separate `label` and `status`
and include the search field when visible, never its value. `controlCount`
counts controls before `offset` and `limit`, which page controls and steps
independently. `after` filters only steps. `minimap` gives the same snapshot
as `ui` without loading the contribution lists. Watch for `openMap`,
`mapLayer` and `closeMap` steps, whose IDs name the layer.

Steps include `seq`, simulation time `t`, `frame`, `type` and target `id`.
Use `changes.navigationStep` for the next poll. If `oldest` exceeds the
previous cursor by more than one, some steps have expired. Reset the cursor
after reload or remount. This history is local to the viewer, not shared
through a room. Use `events` for simulation activity and `errors` for script
failures. The observer never needs to read form values or click controls.

#### Synthetic player matrix

In a source checkout with Node 26.15.1+ and Chrome (`CHROME_PATH` if needed):

```sh
node scripts/build.mjs
node scripts/player-playtest.mjs > player-runs.jsonl
node scripts/player-playtest.mjs player-garden-9 extension-maniac
```

The optional arguments are a seed (or `all`) and a player. Each of ten
projects rotates through ten target issues and goals. All five players see
the same fixtures, including two local HUD extensions. `gamer` explores
the map, `old-dev` inspects with Alt+Enter, `pm` searches the open backlog,
`12yo-noob` tries the issue editor first, and `extension-maniac` prefers
the contributed issue and pull radar pickers. These are input strategies,
not predictions about people. The matrix exhausts those 500 combinations,
not every game state or free-text input.

Each attempt starts in a fresh browser context on loopback. The player
uses accessible controls and keyboard input for at most 25 actions. The
same-tab observer then reads diagnostics independently. JSON Lines on
stdout include inputs, ordered navigation, final evidence and stop reason;
counts go to stderr. A repeated state/action is a **possible** deadlock,
not proof that the simulation froze. Approving a draft without changing
its state is an intentionally impossible control. A missing merge button
in simulation is a blocked route, not proof no workflow can merge.
Only solved goals and expected impossible controls exit cleanly. Inspect
`harness-error` and `observer-gap` separately from renderer crashes or
game errors. These tests verify repository actions, not the contents of
the proposed patches.

#### Time travel

To freeze a local simulation for incremental debugging, load `?cityTime`
**before** mounting the viewer. The CLI adds it for `--game` or `--wall`.

```js
RepoTown.advanceTime("town", { game: 2 });
const shot = RepoTown.query("town", "screenshot");
```

`wall` advances real seconds and `game` advances simulation seconds.
At the default speed, `{ wall: 4 }` and `{ game: 2 }` both advance the viewer clock
four seconds and the simulation two seconds, including with reduced motion. Pass exactly one
increment (0–3600 seconds, fractions allowed). `advanceTime` returns the
updated summary. Buildings that appear during a jump are stamped when they
appear, so a long jump ends with them fully grown rather than mid-animation.
State and screenshots include `wallTime` alongside `time`
(completed game ticks) and `frame`; partial ticks carry over. The city stays
frozen between calls. Reload and replay inputs to reach an earlier state.

Only active, local simulations can step. Rooms (including reconnecting or
locked rooms), live GitHub, picker saves, externally driven worlds including
worker replicas, and history playlists are incompatible.
An incompatible viewer retains normal playback and stepping throws. Neither
WebMCP nor `query()` can step the clock.

#### Slice traces and replay

In a local simulation, choose **Trace slice** in the toolbar. Enter an item
query using the [minimap SQL dialect](#minimap-layers), optionally include
derived work or all connected items, and choose **Start recording**.
An optional **NPC ID** waits for that resident's next `playbook:claimed`
event. **Stop and replay** opens a separate, read-only city with a time
slider, Previous/Next, Play/Pause, query controls and a layer selector.
Closing the dialog releases its recorder and replay. Recording does not
pause, rewind or change the original simulation.

Use **Follow** during playback or while scrubbing. Pick a resident by ID,
**Visible NPCs** for the team, **Query results** for just the current matches,
or **All tracked items** to include earlier matches and related work.
For a specific team, apply `SELECT id FROM people WHERE id IN ('mona', 'dev')`
with your residents' IDs and choose **Query results**. If no target has a
position, the camera holds its last shot until one returns. Pan, zoom, rotate,
focus, fit or choose **Free camera** to take over.

Following uses [Cinemachine-style group framing](https://docs.unity3d.com/Packages/com.unity.cinemachine@6.7/manual/CinemachineGroupFraming.html):
the projected group bounds drive pan and zoom, with damped motion and a
small dead zone. The view turns gently to separate teammates on screen.
Reduced motion reframes immediately without turning.

The same feature is available through the engine API:

```js
const recorder = RepoTown.createTrace(town.viewer.world, {
  query: "SELECT id FROM issues WHERE id = 'repair-clock'",
  derived: true,
  connected: false,
  layer: "status",
  trigger: { type: "playbook:claimed", owner: "mona", target: "repair-clock" },
  interval: 0.5,
  maxFrames: 600
});
// Let the simulation run. Omit trigger to start immediately.
recorder.stop();
if (recorder.length) {
  const player = RepoTown.replayTrace(container, recorder.snapshot());
  await player.ready;
  player.seek(0); // Frame index, not seconds; the slider displays simulation time.
  player.configure({ connected: true, layer: "activity" });
  // player.destroy() releases the view and playback timer.
}
```

`trigger` matches all supplied event fields exactly and fires once; supported
fields are `type`, `owner`, `from`, `target`, `action` and `id`.
The matching action's actor and target seed the tracked set in addition to
query matches. A baseline before delivery of the matching event is retained.
Events are delivered by the engine on the following simulation tick, so
these are tick snapshots, not instruction-level stepping.

Queries run against each recorded frame, in chronological order. Once an
item matches, it stays tracked for the rest of the recording, even if its
status changes. New downstream items join when recorded relationships connect
them to the tracked set. **Derived** follows directed flows, issue-to-closing-PR,
PR-to-feature, target-to-run/agent, blocking/parent/mention links and queue work.
**Connected** traverses those relationships in both directions. Cycles are
safe. These are structural relationships, not proof of causal attribution;
nearby events or later unrelated actions by the same NPC are not automatically
treated as consequences. Only entities present at the selected time are shown.
Town Hall and the recorded street layout remain as navigation context.

When a synthetic board is explaining decisions, every frame includes its
public `pipeline` sample. Replay queries use that frame's sample, never
the current town. The **Town** count is exact across the whole town;
**Filtered targets** counts the available PR details in the tracked slice.
**Partial detail** means lists were trimmed. A **Gap** reports decisions
missing between recorded cuts (including unavailable history at the first
cut), independently of live event loss. `replay.pipeline` is read-only and
`replay.pipelineGap` exposes the count on seek. Imported GitHub events
have no simulated decision history.

The API requires a world with `onStep` and `on` (not a worker replica).
`interval` samples otherwise quiet ticks (default 0.5 simulation seconds);
ticks with delivered events are also captured. `maxFrames` includes the
baseline (2–2000, default 600). At the limit the recorder stops and detaches,
preserving the beginning rather than silently discarding it.
`recording`, `started` and `length` report status; `snapshot().reason` is
`"limit"`, `"stopped"` or null while active. A trigger that never matched
has no replayable frames.

Snapshots are detached, structured-cloneable **in-memory** objects with Maps;
they are not JSON playlists or resumable simulation saves. For headless
analysis use `RepoTown.createTraceReplay(snapshot, overrides)`, exposing
`seek(index)`, `configure(options)`, `position`, `length`, `time`, `matches`
(current query IDs), `tracked`,
filtered `events`, and the read-only viewer-world interface. Reconfiguring
recomputes membership from the baseline; seeking backwards does not leak
future state. Layer IDs are existing minimap layer IDs; custom layers can be
supplied in `replayTrace`'s `minimap.layers` option.

## Engine

The city is a small simulation engine with a renderer on top. Its design
follows common sim-game patterns:

- **Fixed-timestep world.** `createWorld(data, game)` steps the simulation at
  `game.step` seconds (default 1/30). Local viewers and room servers default to
  half speed: two real seconds per game second. Guided levels set the local
  viewer option `realTime: true` for one real second per game second.
  The default slows walking, deliveries
  and scheduled work together without slowing camera controls or network
  broadcasts. `advance(dt)` adds game time to an
  accumulator. It runs at most 8 steps per frame and caps a frame at 0.25 s.
  It returns the interpolation `alpha` that the renderer uses between the
  previous and current positions. A world needs no DOM, so it runs in Node
  tests.
- **Deterministic.** Each repository uses its full `owner/repo` as its town ID.
  An optional `game.seed` varies the run without replacing that ID, so two
  repositories sharing a seed draw different random sequences. The same data,
  game and seed produce the same `snapshot()`.
- **Event queue.** `world.emit(type, detail)` queues an event. Events reach
  listeners (`world.on(type | "*", fn)`, which returns an unsubscribe
  function) and scripts on the next step. `world.update(data)` diffs the
  repository and emits these events:
  - `entity:added` and `entity:removed`, with `{ id, kind }`
  - `entity:changed`, with `{ id, kind, changed, previous }`, including
    `labels` for issue label changes and `work` for a changed PR head

  The world also emits:
  - `npc:spawned` and `npc:despawned`
  - `npc:arrived`, with `{ id, lot }`
  - `npc:said`
  - `npc:error`
  - `playbook:enabled`, `playbook:disabled`, `playbook:claimed`,
    `playbook:completed`, `playbook:cancelled`, `playbook:checks`,
    `playbook:merged` and `playbook:blocked` for [NPC playbooks](#npc-playbooks).
    A `playbook:checks` success with `testPassed: true` records a passing
    executed test suite on `target` at `head`, not just a configured test.
    Match the head to the merge before counting a verified delivery.
    Assignment events include `by`; when one command changes multiple
    playbooks only the first event is primary (`secondary: false`).
    A roster removal's derived assignment changes are attributed to `Team`.
- **Data-driven content.** Maps are ASCII grids. The [tile registry](contributes.md#design-a-tile)
  in `src/engine/ui/tiles.json` selects indexed meshes, procedural structures
  and optional per-frame effects through `city.tiles`.

Each step does the following, in order:

1. Remember positions for interpolation.
2. Dispatch queued events.
3. Advance workflows.
4. Advance active playbooks, including their residents' walks.
5. Resume other NPC coroutines.
6. Move other walkers.
7. Advance the clock and expire speech bubbles.

The `world` object exposes:

- `model`, `plan`, `game`, `time`, `frame`, `alpha`, `npcs` and `errors`.
- `npc(id)`, `resolve(ref)`, `random()`, `step()`, `advance(dt)`,
  `update(data)`, `on`, `emit` and `snapshot()`.
- `playbooks`, the [local work board](#npc-playbooks) or `null`.

## Maps

A map is a grid of characters with one character per city block. The town
hall's block is `H`. The other blocks hold buildings of a zoned kind, terrain,
or open space that any land building may fill. The river runs the full
width of the town outside the grid and its parkland ring, even without
releases, unless both `game.features.dependencies` and `game.features.releases`
are `false`. Set `game.map.river` to `"launched"` to keep dry land until
the first release or dependency exists; the default is `"always"`.
Set `game.map.growTownHall` to `true` to grow from a village hall with no
default-branch files, to a city hall once files exist, and to a capital after
the first release. It cannot be combined with the fixed `game.map.townHall`.
Shipyard docks and dependency boats follow the river as the town
grows and can't be pinned to the grid. The `~` tile still adds water inside the grid.
Every town includes at least one block on each side of Town Hall (a minimum
3 by 3 footprint), even with `ring: 0` or an asymmetric grid.

Set `game.map.townHall` to `"village"` (Village Hall, 1×1 lot), `"city"`
(City Hall, 2×1) or `"capital"` (Capital, 2×2). All three sit in the
center of the same reserved `H` plaza. Omit the setting for Auto: up to 5
enabled `game.features` switches select Village Hall, 6–10 select City Hall
and 11 or more select Capital. [Catalog levels](#levels) use their shorter
feature allowlist instead. Repository activity never resizes the hall.

```js
RepoTown.defineMap({
  grid: `
    ~~~~~~
    .ii*pp
    *=H==*
    .aa*rr
  `,
  legend: { "#": "pull" },                 // optional extra or replacement tiles
  pins: { 1: "#42", 2: ["#7", "#9"] },     // optional blocks reserved for specific items
  districts: { pull: "Review row" },       // optional district captions
  ring: 2,                                 // optional margin of blocks drawn around the city, 0-4 (default 1)
})
```

The default legend is:

| Tile | Block |
| --- | --- |
| `H` | Town hall |
| `i` | Issues |
| `p` | Pull requests |
| `r` | Actions runs |
| `s` | Airport centre (an existing `s` pin takes precedence). Leave a free block on either side; if the strip is obstructed the airport moves to open land. |
| `a` | Agentic workflows |
| `d` | Legacy dependency zone (boats always dock on the river) |
| `q` | Work queues (an existing `q` pin takes precedence) |
| `*` | Park |
| `~` | Water |
| `=` | Plaza |
| `.` | Open |

The layout fills zoned blocks first and never builds on terrain. A kind without
a zoned block, or whose zoned blocks are full, takes the nearest free block, so
the city keeps growing past the drawn map.
Lots stay where they are across updates. A grid is at most 64 by 64. Errors
name the row and column of a bad tile.

A pin character reserves its block for up to four GitHub references or ids,
so a real issue or pull request always stands on the same spot. The first
resolved item sets the block's kind. Items of another kind, or ones already
pinned, use the normal layout. No other building may use a pinned block, and a
pin whose item is missing leaves its block empty. Pin characters cannot reuse
legend tiles.

## Games and NPC scripts

Choose a built-in game by id. Game options are data only:
RepoTown never runs code from options, repository data, clients or room
participants, and never from strings, `eval`, Blob or `data:` scripts. A game
is either an id or an object of data options:

| Option | Meaning |
| --- | --- |
| `game` | Game id, from `RepoTown.games` (default `"town"`) |
| `seed` | Optional number or string combined with `owner/repo` for simulation randomness. Without a repository slug, defaults to the town name. |
| `step` | Simulation step in seconds, from 1/240 to 0.25 (default 1/30) |
| `speed` | Optional fixed walking speed in cells per game second. By default scripted NPCs take 2 game seconds (4 real seconds) per route, 80% of a courier's speed over the same distance. Room players default to 0.8 cells per game second. Task agents use courier pace and playbook trips follow the work calendar. |
| `cast` | Person id to script name |
| `defaultScript` | Script for everyone else (default: the game's) |
| `map` | A [map](#maps) |
| `maxRepos` | Maximum number of [repository islands](#repository-islands), including the starting town (`1` disables the map) |
| `maxTaskAgents` | Maximum concurrent simulated task agents per repository, including travel (positive integer, default `2`) |
| `playerActions` | `false` locks direct repository and team changes in the city controls without disabling NPC work or the playbook crafting grid. The real-time city clock pauses while crafting in this mode. Defaults to `true`. |
| `closedIssueRetentionDays` | Days to keep a closed issue in a simulated town (whole number, default `1`; `0` keeps it indefinitely). One day is 20 seconds of world time from closure or initial load. Reopening cancels expiry. Live repositories and history playback are unaffected. |
| `quality` | Floor health distributions, producer to `{ mean, spread }` (mean 0 to 100, spread 0 to 50), merged over `RepoTown.quality` |
| `debt` | [Simulated remediation minutes](playbooks.md#manage-technical-debt): `false` or `{ strategy, savingPercent, interestPercent }`. Never applied to live GitHub data. |
| `production` | [Experimental production and on-call policy](contributes.md#on-call-coverage), `true` for defaults or `false` (off by default). |
| `weather` | [Town weather](#weather): `false` turns it off, or `{ hours, rainChance, stormChance }` (defaults `12`, `0.25` and `0.1`; hours 1 to 168, chances 0 to 1 and together at most 1) |
| `economy` | [AI Credits economy](#ai-credits-economy) settings `{ budget, maxAic, maxDailyAic, build }`, or `false` to turn it off |
| `simulation` | Immutable [playbook scenario](playbooks.md#build-the-surrounding-town): developers, payroll, meetings, flow, CI, coverage, overlap, review requirements and [repair parameters](playbooks.md#repair-parameters) |
| `features` | Boolean feature switches (all default to `true`); see below |

`game.features` configures the whole world, including viewers and connected
clients. `RepoTown.features` lists switch IDs and display names:
`issues`, `pulls`, `features` (stacked constructions), `runs`, `agents`,
`dependencies`, `codeScanning`, `advisories`, `secrets`, `queues`, `deployments`, `releases`, `memories`, `people`,
`editor`, `npcEditor`, `sessions`, `minimap`, `links`, `sound`, `motion`, `islands`,
`clover` and `economy`. Unknown IDs and non-boolean values are errors.

```js
RepoTown.createWorld(data, {
  features: { dependencies: false, releases: false, minimap: false },
  map: { grid: "H", ring: 0 },
});
```

Disabled building kinds and people are omitted from the world, including
subsequent updates. Relationships to them are removed; pull requests whose
feature stacks are disabled become standalone constructions. Disabled output
kinds are not created by simulated workflows. View options can further
restrict tools but cannot turn on a feature disabled by the world.
Town Hall is always present.

The built-in games are:

- `town`: everyone patrols. This is the default.
- `stroll`: everyone wanders.
- `greet`: everyone patrols and says hi to the client that emits a `wave`
  event.
- `build`: everyone is a `developer`.

Each person is an NPC driven by a script. A person runs, in order of
precedence:

1. `person.script` from the data.
2. `game.cast[person.id]`.
3. `game.defaultScript`, which defaults to the game's script.

Use `cast` when the data comes from `gh` and should stay free of behavior.

The built-in scripts, available in every game, are:

- `patrol`: loop through `visits`, starting from the central plaza.
- `wander`: stroll between random buildings.
- `idle`: stand at the first visited lot.
- `dependencyMaintainer`: on a synthetic ecosystem island, visit a failed
  dependency PR and report the problem upstream if the failure is still
  current. Assign through `cast`; this does not approve or repair the PR.
- `reviewer`: walk to open pull requests and give a verdict from their checks,
  approving green ones; say "Shipped!" when one merges.
- `developer`: approve blocked floors, first requesting changes and reworking
  floors whose health is below 50; merge ready floors; mark drafts ready; and
  build and edit new draft floors on features. Developers leave another
  NPC's draft alone through editing, building and testing.
- `greeter`: patrol, and say hi to whoever emits a `wave` event.
- `stargazer`: a visitor who arrives within the first ten days. It walks to a
  successful GitHub Pages deployment with a new `main.tb` revision, plays it
  headlessly and stars the repository once if the game runs without a runtime
  error (`repo:starred`). After a broken or unchanged site, it waits for the next deployment.
- `guide`: leave Town Hall on `level:start`, say the hint (or the goal if no hint is supplied) and emit
  `level:briefed`. Walk to, approve and merge the matching open Copilot
  pull request on `level:review` (`id` and `issue`).
- `coder`: the [coding agent](#coding-agents) the simulation summons when an
  issue is assigned to an engine.
- `agent`: a coding agent supplied by the data, such as a
  [mined Copilot task](#mining-a-playlist). It sits on the first issue in
  `visits`, else stands by the first visited building, else waits at the
  central plaza, and follows data updates that change `visits`.

```js
const game = RepoTown.defineGame({
  game: "town",
  seed: "demo",
  map: { grid: "…" },
  cast: { mona: "reviewer", "ducky-1": "wander" },
});
RepoTown.mount(container, { id: "city", data, game });
```

`defineGame` rejects `scripts`, `systems`, functions, unknown options and
unknown game or script ids. The runtime does not load game files.

A script that throws stops only its own NPC. The world sets
`npc.error`, adds the error to `world.errors` and emits `npc:error`, and the
tooltip shows the error.

### NPC playbooks

Use the [designer guide](playbooks.md) for the JSON contract, a runnable
scenario, formalization and validation. `RepoTown.playbooks` contains the
built-in starters. `RepoTown.definePlaybook(input)` validates a version 1
declaration and returns a frozen copy with defaults. Neither activates it.

`world.playbooks` is available in synthetic worlds with `people` and `pulls`
enabled, not live worlds or client replicas. Authoritative servers must
opt in with `playbooks: true`. Pass `playbooks: false` in the
third argument of `createWorld` or when creating a local world through
the viewer to opt out. The standalone game disables playbooks in hosted
games, rooms, shared cities, stories and playlists.

Set `game.features.npcEditor` to `false` to [lock NPC behavior](playbooks.md#lock-npc-behavior)
without stopping the simulation. The workday demo and catalog lessons
default to locked. Existing assignments run and inspectors still show
activity, but both editors disappear and the board rejects `pin`, `enable`,
`disable` and `setAssignments`. `game.features.editor` controls workflows
independently. A host can hide all crafting tables with `editor: false`.

In an editable town with eligible residents, the viewer adds an empty **+**
table and one table per starter, checkout, imported or pinned playbook.
Pinned rules take precedence for the same ID. `viewer.model` and
`viewer.layout` include these `kind: "playbook"` items; `world.model` and
`world.plan` do not. The tables have no external links, map zoning character
or saved lot positions. If the town builds over a block, its tables move.

**Create playbook** closes the crafting table and selects the new, unassigned tile.
On an existing tile, **Queries**, **Metrics** and **Rules** share one
[typed draft](playbook-tiles.md). The timeline shows recent activity. Use
**Save playbook** to update rules without changing assignments, or **Cancel**
to discard edits. Use a resident's personal grid to assign playbooks.

`viewer.editPlaybooks(ref)` opens an eligible resident's personal grid or
the editor on a playbook tile. Pass a resident ID, a tile ID (normally
`playbook:+` or `playbook:<id>`) or an unambiguous declaration ID. Use
`viewer.model.entities` to find the actual tile by `playbookId` if a
repository item already owns that ID. Omitting `ref` opens the selected
resident or book, otherwise the empty table. It returns `false` for an
unsupported selection or unavailable editor. `select` and `guide` alone
do not open a table.

On `world.playbooks`:

- `roster()` lists eligible Mona and Ducky resident IDs. `idle`, `patrol`,
  `wander` and `greeter` yield when not walking. `reviewer` and `developer`
  yield between jobs. No developer is spawned.
- `pin(manifest)` stores a disabled definition without starting work. It
  cannot replace an enabled book. `entries()` lists pinned definitions,
  bindings and enabled flags.
- `preview(manifest, developers)` returns rule counts and proposed choices
  or rejection reasons without taking work. Use `[]` for counts alone.
  `enable(manifest, developers)` pins the definition and replaces bindings
  for that book. Pass one or more resident IDs or `{ id, priority }`
  overrides. `disable(id)` stops new claims, not work already accepted.
- `previewAssignments(personId, grid)` returns that resident's projected
  choice or `null` with no active assignments. `setAssignments(personId, grid)`
  replaces the resident's complete list atomically. Use an array of
  `{ manifest, priority? }`; omit `priority` to inherit the rules' values.
  Use `[]` to clear the list. This cannot change shared rules or another
  resident's assignments. A book with no remaining assignees stays pinned
  but disabled.
- `currentWork(personId)` returns the active action, target ID and phase, or
  `null` when idle, paused or waiting for autonomous work.
- `status(personId)` reports current and interrupted work, CI, sessions,
  ranked offers, rejections, [remembered claims](playbooks.md#local-claim-broadcasts)
  and the last outcome. `inspect(itemId)` reports
  ownership, waiting reason, alert, head, votes, required approvals, conflicts
  and observed findings. Its `repair` summary includes the repairer, phase,
  flow, pause reason, known workload and waits. Use IDs, not GitHub references.
- `repairs()` returns detached [diagnostic rows](contributes.md#inspect-simulated-pr-repairs),
  not observations for NPC decisions. Use `repairs(true)` only for debugging
  hidden defects. Use `inspect(itemId)` for the player's view instead.
- `snapshot()` returns the simulation clock in seconds from Monday midnight,
  duty, build band, payroll, counters, category ledger and up to 100 trace
  entries. `settings` and `coverage()` expose scenario parameters. `version`
  tracks board changes independently of `world.version`. `catalogVersion`
  tracks changes to declarations and bindings, not the running clock.
- `save()` returns `null` on an untouched board. Before first activation
  it saves pinned designs as `unassigned`, while `snapshot()` stays `null`.
  After activation it saves the running board (version 8), including
  committed Git history,
  [review, runner and queue state](playbooks.md#runner-capacity-and-merge-queues)
  and remaining closed-issue lifetimes. Resume with the corresponding
  data, game and `{ lots, playbookState }` in `createWorld`'s third argument.
  For production, replay the initial input and commands in order instead:
  the board does not checkpoint the airport worker.
  Only the current active board format loads. Start a new simulation for older saves.
  See [Repo picker](#repo-picker) for browser persistence.

## Server and clients

See the [City server specification](city-server-spec.md) for the v1
connection, transaction and delta rules and the limits of convergence.
With authoritative playbooks, `client.architecture` is a frozen merge
summary or `null`, not a replica of plans, expertise or fault attribution.

The engine can run as an authoritative server in a Web Worker, with any number
of clients that keep an eventually consistent replica. This is the classic
authoritative-server model with client-side prediction and reconciliation, as
in Quake and Source:

- **The server holds the truth.** It owns the world (game, NPCs, layout)
  and the repository state, stored as keyed rows. Each row carries the global
  revision that last changed it. Deleted rows leave a tombstone. Changes made
  by the simulation (such as a workflow opening a pull request) join the same
  revision stream before the next read, transaction or broadcast. Unchanged
  rows keep their revisions, so unrelated edits can still commit.
- **Clients send transactions.** A transaction is a list of ops applied
  atomically, in arrival order. A transaction that no longer applies to the
  current state is rejected whole: the server wins.
- **Clients predict.** A client applies its own pending transactions on top of
  the last confirmed state, so local edits show at once. Each delta carries the
  client's last acknowledged sequence number. The client drops confirmed
  transactions, replays the rest and drops rejected ones (`tx:rejected`).
- **Deltas, not snapshots.** A watcher receives only the rows newer than the
  revision it was last sent, plus NPC positions and world events. Flow control
  is credit-based. A slow client gets one coalesced delta instead of a queue.
- **NPCs interpolate.** Clients render NPCs two snapshot intervals in the past
  and interpolate between server samples, so movement stays smooth between
  snapshots. A person the simulation added, such as a
  [coding agent](#coding-agents), has no row; its NPC record carries its
  `avatar` and `label` instead.

Ops, by row key (`repo`, `branch`, `events`, `features/<id>`, `issues/<id>`, `pulls/<id>`,
`runs/<id>`, `deployments/<id>`, `releases/<id>`, `agents/<id>`, `queues/<id>`, `dependencies/<id>`, `codeScanning/<id>`, `advisories/<id>` (replay driver only), `memories/<branch>`, `secrets/<name>`, `variables/<name>`, `people/<id>` or `flows/<from>><to>`):

| Op | Effect |
| --- | --- |
| `{ op: "put", key, value, rev? }` | Create or replace a row |
| `{ op: "merge", key, value, rev? }` | [JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7386) an existing row; `null` removes a field |
| `{ op: "delete", key, rev? }` | Remove a row; idempotent |
| `{ op: "emit", type, detail? }` | Queue a world event on the server once the transaction commits; the client event names `model:changed`, `tx:rejected` and `disconnected` are reserved |

Concurrent merges to different fields of a row both apply. Concurrent puts end
with the last write the server received. `rev` makes an op a compare-and-set on
the row's committed revision; `rev: 0` requires that the row does not exist.
The server validates the whole resulting state, so a transaction that leaves a
dangling reference, such as a flow to a deleted agent, is rejected.

API:

- `RepoTown.spawn({ data, game, rate })` starts a server in a Web
  Worker and returns `{ ready, worker, connect(options), serve(endpoint, options), terminate() }`.
  `game` is a game id or data options (see
  [Games and NPC scripts](#games-and-npc-scripts)), sent to the worker as data.
  Anything else, such as a function, a URL or a `defineGame()` result, throws
  `INVALID_ARGUMENT`. The module worker starts from `engine/modules/index.js`,
  resolved relative to the engine, not the page. `rate` is the snapshot rate
  in Hz (default 20).
- `server.connect({ id, delay })` returns a client. Await `client.ready`, then
  pass it to `RepoTown.view(el, null, { world: client })`. `id` defaults
  to a random one. While a client is connected, another client with the same
  `id` is refused with `ALREADY_EXISTS`.
- A client has `transact(ops)` (resolves with `{ seq, revision }` or rejects
  with a `CityError`), `update(data)` (sends the difference from the visible
  state), `emit(type, detail)`, `on(type, fn)`, `advance()`, `npc(id)`,
  `resolve(ref)`, `data()`, `close()`, and the read-only `game` (the
  server's game id), `model`, `time`,
  `revision`, `pending`, `connected`, `npcs` and `errors`. Its events are
  `model:changed`, `tx:rejected`, `disconnected` and the world's events.
- `RepoTown.createServer(data, game, { rate, playbooks })` is the same server
  without a worker. An invalid `game` throws `INVALID_ARGUMENT`. It runs in Node: call `transact`, `step` and `flush`
  directly, or `start()` its loop and `serve(endpoint)` it.
  Keep stepping unstaffed repositories too: the calendar advances, delivered
  work can still be adopted, and newly added workflows run without a restart.
  `playbooks: true` makes `server.world.playbooks` available for explicit
  assignments. Clients receive the resulting model changes and events,
  not a second running board.
  A trusted server host can also supply `issueDecisions: copilotDecisions(client)` for
  [city-wide issue intelligence](playbooks.md#city-wide-issue-intelligence) in a
  synthetic city. This is off by default and is not a client or game option.
  Alternatively, `assessments` opts into the catalog-based runtime with an
  explicit provider and budget; see the same guide for supported evidence,
  TownByte values and recording limitations.
  `watch({ clientId }, send)` delivers an isolated full snapshot followed by
  deltas. Use the returned handle's `ack(n)` to return credit and `close()`
  to disconnect. If `send` throws, the server disconnects that watcher.
  A manual `flush()` reports delivery errors after serving the other watchers;
  the timer loop logs them and continues. The snapshot clock stays aligned to
  `rate` even when a simulation step runs late, skipping missed broadcasts
  rather than sending a burst.
  `RepoTown.connect(endpoint, options)` connects a client to any endpoint:
  a `MessagePort`, a `Worker` or `{ post, listen }`.

In a source checkout, `npm run --silent perf` exercises these APIs over
MessageChannels with ten seeded random repositories and two clients each.
It advances fixed simulation ticks and client clocks without sleeping and
prints one JSON report with real elapsed times and RPC traffic. This measures
replication and interpolation, not browser rendering or network latency.
Use `npm run --silent perf -- --month --repos 1000` for a 30-day run with
daily writes and snapshots, retaining every server tick and client advance.
Use `npm run --silent perf -- --playbooks mixed --repos 100` for a month
with 500 NPCs, 1,000 issues, varying review and CI policies and one client
connected to the first repository.

### Attribute replication transactions

The separate `test/bench.mjs` benchmark writes one issue per repository per
sequence. To attribute its server `transact` CPU samples without changing
the benchmark or engine, build once, then run the profiler:

```sh
node scripts/build.mjs
node scripts/profile-transact.mjs
```

It profiles each existing test separately, three times per repository count,
sequentially on the same machine and Node version, and keeps the profiles in
a new temporary directory. For each count, it reports the
median percentage of samples under `transact` and the relative spread
`(max - min) / median` across the three percentages, for inclusive and self
samples. A zero median has undefined spread.

Inclusive counts overlap: `normalize` and `layout` are inside `update`,
and `syncLots` is inside `commit`. They must not be added together. Other
`transact` work, including `syncWorld`, is not listed. Only stacks containing
the server's `transact` are counted, so client layout is excluded. Samples
include warmup and can miss short functions, optimized or inlined frames, and
GC without a transaction stack. They are approximate CPU attribution, not the
benchmark's elapsed-time p50 or an exhaustive division of wall time.
Do not compare profiled timings with unprofiled timings.

For example, on Linux, Node 24.22.1, engine revision `fc3e1178`, three
sequential profiles per count yielded 6/2/2, 102/107/104 and 410/412/395
transaction samples respectively. The median inclusive `update` share was
86.9% (7.0% relative spread) at 8 repositories and 88.3% (3.9% spread) at
32: it is the dominant sampled owner in each of those runs. At one repository
the sample count is too small to identify an owner. For 8 and 32 repositories,
the measured median sample percentages (relative spread in parentheses) were:

| Callee | 8 inclusive | 8 self | 32 inclusive | 32 self |
|---|---:|---:|---:|---:|
| `applyOps` | 1.9% (157.4%) | 0.0% (n/a) | 2.3% (75.2%) | 0.2% (103.8%) |
| `dataOf` | 1.9% (104.9%) | 1.9% (104.9%) | 1.5% (31.5%) | 1.5% (47.5%) |
| `overlay` | 1.9% (105.9%) | 1.9% (53.5%) | 1.7% (48.8%) | 1.0% (30.2%) |
| `update` | 86.9% (7.0%) | 14.7% (42.8%) | 88.3% (3.9%) | 10.9% (46.4%) |
| `normalize` | 33.7% (41.3%) | 2.9% (4.8%) | 24.8% (27.2%) | 3.2% (43.7%) |
| `layout` | 6.9% (57.6%) | 5.8% (53.4%) | 7.8% (15.0%) | 7.1% (23.5%) |
| `commit` | 2.9% (61.7%) | 0.0% (n/a) | 2.7% (42.0%) | 0.5% (96.6%) |
| `syncLots` | 2.8% (36.3%) | 1.9% (105.9%) | 2.4% (55.2%) | 2.4% (55.2%) |

The hypothesis that whole-state passes dominate is consistent with this
result, but the costs of the entity diff and individual passes are not
established by `update` alone. Re-run the procedure on the target revision
before using it to choose an optimization.

### Through the live room

Start `node src/runtime/serve.mjs --room`, open the private presenter URL and click
the joined count to invite phones. An embedded simulation can reuse the
host's [existing room](room.md#shared-presenter) with `RepoTown.mount(container,
{ data, room })`. Set `players: false` to opt out. Live repositories, history
playback and client replicas never host phone controls.

1. Tap **Play City** to bring your own actor into the city. It wears your
   GitHub avatar or the Mona or Ducky mascot you joined with. Your room ID
   controls only that actor, even when others chose the same mascot. Scripted
   characters keep running. **Leave City**, disconnecting or closing the game
   removes your actor without changing the repository's `people` or saved city.
2. Tap anywhere on the map to walk there, use arrow keys with the map focused,
   or select a PR or task and choose **Walk there**. Blue marks your position
   and orange marks your selection. Watch the shared city for movement.
3. Post a comment on an open or draft PR, mark a draft **Ready for review**,
   or **Merge PR** after approval, passing checks and earlier floors permit it.
   Select a running Copilot factory or coding agent to **Steer Copilot**.
   Guidance requests a rework before a coding agent finishes its draft; a
   running factory that creates a PR uses the guidance in its title. A task
   can finish before the request arrives.

Messages are plain text (80 characters), visible in the simulation. They
emit `comment:added` (`target`, `by`, `text`) or `agent:steered` (`id`, `by`,
`text`); custom simulations can handle these events. The presenter checks
each command against the current world. No phone action writes to GitHub.
The built-in controls use the `city-play` room channel, not the general
replication interface below.

With a [live room](room.md), the presenter window can serve phones and other
participants over the room's own connections, through the
[pipe](room.md#pipe), with no extra server or port:

```js
// presenter window (engine/room.js, then engine/city.js)
const server = RepoTown.spawn({ data, game });
await server.ready;
const hosted = RepoTown.hostRoom(server);   // { close() }

// participant (Node or a custom page), after POST /api/join returned { id, token }
const client = RepoTown.connect(RepoTown.roomEndpoint({ url: joinOrigin, token }), { id });
```

- `hostRoom(server, { room, channel, onError })` takes a `spawn()` handle or
  a `createServer()` server. `room` defaults to the page's room and
  `channel` to `city`. Each participant gets its own connection, bound to its
  room participant id: its client id must be that id, and any other fails with
  `PERMISSION_DENIED`. When the participant leaves the channel, its calls end
  and the id is free again. A new `Watch` from the same participant (a
  reconnect) replaces its previous one, because one participant is one
  replica.
- `roomEndpoint({ url, token, channel, fetch })` is the participant side. It
  opens `/api/events?pipe=city` and sends ordered batches over WebSocket,
  falling back to SSE or HTTP long polling with `/api/send` as described in
  [Room](room.md#pipe). Supplying a custom `fetch` selects HTTP transports.
  It fails the client with `UNAVAILABLE` when the stream, the send
  or the host goes away.
- `roomEndpoint({ connection })` borrows an [existing participant stream](room.md#pipe).
  The built-in phone page does not load `city.js`; `roomEndpoint` is for
  custom clients and tests.
- `spawn().serve(endpoint, { clientId })` and
  `createServer().serve(endpoint, { clientId })` are the building blocks:
  they serve any `{ post, listen }` endpoint bound to an authenticated id.

The wire protocol is the `cracktro.city.v1.City` gRPC-style service in
`spec/city.proto`: unary `Transact` and server-streaming `Watch`. Messages
carry JSON text frames with payloads shaped like the proto messages, and
errors use gRPC status codes (`RepoTown.Code`). Another transport, such as
gRPC-Web, can carry the same service. Clients never run scripts; NPC state
comes only from the server.

## Presenter-only Copilot cloud tasks

Start a room with `--city-tasks` and open the private **presenter** URL:

```sh
node src/runtime/serve.mjs --room --city-tasks --city-repo octo/city
```

Replace `octo/city` with your repository. Sign in to `gh` with access to
[Copilot cloud agent tasks](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-cloud-agent-via-the-api),
session logs (`gh agent-task view --log`) and pull request creation.
Cloud work can consume credits. The server uses `gh` to talk to GitHub;
it never runs an agent or checks out the task branch locally.

1. Click any empty lot or press **B**, choose **Agent session**,
   enter a prompt and select **Start cloud task**. No PR opens yet.
   Alternatively, click an issue or PR and choose **Create agent session**. Review
   or edit the prompt referencing that item, then select **Start cloud task**
   to reserve the nearest free lot to that item. A Copilot courier
   carries the session from the issue or PR to that lot, where the R&D lab
   appears on arrival. Click the lab to chat. With motion off, placement is immediate.
   Clicking a dependency opens a task with its Dependabot alert link,
   ecosystem, current and latest reported versions, and severity in the
   editable prompt and task details.
   Referencing a PR does not check out its branch.
2. The lab shows the task state, including **reasoning** while GitHub reports
   `in_progress`. Click it to reopen the conversation. The dialog shows your
   prompts and cloud session logs, refreshing every five seconds. Choose
   **Top** to return to the first message. When the
   log provides them, **Reasoning** and **Tool calls** group published
   progress notes and tool output in collapsed sections above the reply. Once a
   branch is available and work pauses or finishes, choose **Send follow-up**
   or press **Enter** (**Shift+Enter** adds a line). This starts another
   cloud task on that branch, shown in the same conversation.
3. **Create draft PR** opens a real PR from that branch. When it appears in
   the live repository snapshot, the PR building replaces the lab on its lot.
   City also recognizes a matching PR opened on GitHub.

The presenter token gates the loopback API, including transcript reads.
Participant connections cannot start tasks, read conversations or open PRs.
As with any presenter content, a projected screen shows whatever you open.
Labs and their lot assignments survive page reloads for the lifetime of the
preview server. Stopping it does not cancel cloud work on GitHub.

## For real mode

In for real mode the city is the repository on GitHub right now, not a
simulation, on real clock time. The preview server refreshes GitHub data with
`gh` on authenticated requests, and with `--city-write` some city actions act on GitHub for
real. It is single player only: `src/runtime/serve.mjs` refuses `--city-read` or
`--city-write` with `--room`.

The **Copilot app canvas** opens in `--city-write` mode for the `origin`
of the session's working directory. It ignores repository overrides such as
`GH_REPO`. Sign in with `gh` on the session host. The first write in the tab
requires confirmation and runs as that account. That signed-in player can
build on empty lots: file an issue or propose a new agentic or Actions
workflow (see [Building new workflows](#building-new-workflows)). Without an
`origin` on GitHub.com or the configured GitHub host, the canvas opens a simulation.

```sh
node src/runtime/serve.mjs --city-read              # follow the repository, read only
node src/runtime/serve.mjs --city-write             # also star, file, edit, run, merge and propose new or edited workflows
node src/runtime/serve.mjs --city-read --city-repo octo/city --city-interval 60
```

- `--city-read` follows the repository read only. `--city-write` implies
  read. The server chooses `--city-repo owner/name`, `REPO`, `GH_REPO`,
  `GITHUB_REPOSITORY` or the checkout's `origin`, in that order, without
  querying GitHub at startup. `gh` must be installed and
  signed in, and writes run as that account. For GitHub Enterprise, sign in
  with `gh auth login --hostname git.example.org` and export `GH_HOST=git.example.org`
  before running the preview or history miner. At startup the preview server
  reads `GH_HOST`, falling back to `GITHUB_SERVER_URL` (for example
  `https://git.example.org` in Actions), for both `gh` and the City
  picker. Restart the server to change hosts. History's `--host URL` overrides
  links only.
- **GitHub notifications**: the HUD bell shows up to 50 unread threads for
  this repository from the signed-in account. The server checks on repository
  polls at most once a minute. The initial inbox is quiet; new activity shows
  a six-second banner. Open the bell for the full list, or press Escape to
  close it. Choose a card to inspect its issue or pull request in town;
  other cards link to GitHub when links are enabled. Dismiss and **Clear all**
  hide the current updates only in this viewer, not on GitHub. New activity
  brings a dismissed thread back. The inbox is not part of town data and is
  unavailable in anonymous, simulated and room games.
- Open the bell and choose **Filter** to craft a hide rule. Pick types and
  reasons, or enter part of a title (case-insensitive). Any block in a row
  matches, but all filled rows must match. Preview the count and sample
  titles, then choose **Apply filter**. Matches disappear from the list, bell
  count and banners, including future updates. The filter stays in this tab
  for this repository. **Reset** then **Apply filter** restores hidden threads
  without undoing dismissals. **Cancel** or Escape discards edits.
- `--city-interval <seconds>` (5 to 3600, default 30) sets how often the server
  polls: the default branch and its commit SHA (`branch.head` when available),
  stars, issues and pull requests (the newest 50 and 40), Actions runs,
  deployments, releases, code scanning alerts, workflows and labels.
  It also reads the triggers (`on:`) of each shown Actions run's
  workflow file with `gh workflow view <id> --yaml`, at most once every 10
  minutes per workflow. **Settings → Preferences → Refresh GitHub data** changes
  the interval or turns automatic refresh off for the running preview, including
  a live Copilot app canvas. Off keeps the last snapshot and still allows
  updates after explicit writes. Restarting the preview restores the launch interval.
  The server schedules reads only while an authenticated viewer requests state.
  Viewers share each poll and receive changed rows or a replacement snapshot.
  For [Episodes](#related-work), the server can also read `gh aw` info
  and usage artifacts in the background at most once every five minutes.
- Before each repository poll, `gh api rate_limit` checks REST (core requests)
  and GraphQL (points). The live HUD shows remaining/limit for each available
  budget, with its reset time on hover. At 10% or less in either, the HUD
  warns and the server waits four intervals or until reset, whichever
  comes first. At zero, even post-write refreshes pause until reset; the last
  snapshot stays visible. The server limits concurrent repository reads to
  four and honors GitHub's `Retry-After` on throttled API requests.
  The state API, live client and `viewer.world` expose
  `rateLimits` with `rest` and `graphql` entries (`remaining`, `limit`, `reset`
  in Unix seconds, `low`). Missing readings retain the last sample until its
  reset; with neither available, `rateLimits` is `null`.
- `src/runtime/serve.mjs` prints a `city:` URL. It is the preview URL with
  `#city=<token>`, like the room's presenter URL, so do not share it. Open it
  once. `src/engine/real.js` moves the token to the tab's `sessionStorage` and
  removes it from the address bar. The API lives under `/.repotown/city/api/`
  on the loopback preview server. Every request requires a direct local
  connection, a valid bearer key and matching origin information. Writes
  require same-origin JSON requests.

The mapping follows the [data](#data) model, and logins never reach the page:

- You (the `gh` account) are Mona and Copilot is the Copilot coding agent.
  Everyone else is Ducky ("Contributors").
- Issues and pull requests keep their numbers, states, labels and assignees.
  Pull requests also keep their checks, review decision and [related work](#related-work).
  Each workflow's newest run is an Actions factory, and its workflow's
  real triggers become the run's `workflow.on` (see
  [Actions crafting table](#actions-crafting-table)). Distinct triggers such
  as `pull_request_target` and `issue_comment` keep their GitHub names.
  Unknown events map to `workflow_call`. A workflow `gh` can't read keeps the default triggers. Active agentic
  workflows (gh-aw `.lock.yml` files) are agent factories. The city reads their
  Markdown frontmatter for dispatch roles and links, caching that metadata for
  ten minutes. Unavailable sources do not block the poll. The default branch's
  newest runs set the town hall.
- Every issue, pull request, run, agent factory and the branch link to their
  real GitHub page (`O`, or the toolbar's GitHub link). The live chip in
  the vital signs shows the mode and the local time of the last poll.
- Nothing is simulated: workflows never fire and assigned issues summon no
  coding agent. Building on lots is off in `--city-read`. People still walk.
- Clicking an agent factory or an Actions run opens its crafting table. With
  `--city-write` the table edits the real workflow file (see
  [Editing real workflows](#editing-real-workflows)). With `--city-read` it
  opens read only. The read-only table shows the city's view of the workflow,
  which is the real triggers on a default workflow, not the real file. It says
  so, and links to the real workflow on GitHub. Its blocks, recipe lines and
  YAML or gh-aw export (with Copy) still show. It has no Inventory, Recipes or
  Search tab, its settings are locked, blocks can't be picked up or dragged,
  and the result slot does nothing.
- The world's Actions operators follow GitHub. `runStatus(id)` reports the real
  run's state. It is `dispatchable` exactly when the real workflow has the
  `workflow_dispatch` trigger (`reason: "trigger"` otherwise), because GitHub
  queues a dispatch behind a running run. It has no simulated `jobs`, `until`
  or `failed`. `dispatchRun` and `setActions` throw: those changes happen on
  GitHub and arrive with the next poll.

With `--city-write`, and only then:

- **Stars** and **Starred** add or remove the signed-in `gh` account's star
  on GitHub. The button uses that account's star status from the repository
  query, separate from the shared count.
- `I` opens the permit to file an issue in the issues district. Clicking an
  issue's plot (or `Enter` on it) opens **Edit issue** for its title, description,
  labels, assignee (Copilot or You, with avatars; press the selected one again to unassign) and open or closed state. Labels are limited to the repository's existing labels.
  The timeline below the description shows recent GitHub activity: opening, closing,
  comments and the latest update. **Comment** posts directly to the GitHub
  issue as the signed-in account. Use the issue link for its full GitHub history.
  Assigning Copilot hands the issue to the Copilot coding agent
  (`--assignee @copilot`).
- A selected open, ready pull request shows **Merge #N**, which squash-merges
  it.
- A selected Actions run or agent factory shows **Run workflow**, which
  dispatches its workflow on the default branch. For an Actions run whose
  workflow has no `workflow_dispatch` trigger the button is disabled and says
  why, and the server answers 409 instead of running `gh workflow run`.
- Clicking an agent factory or an Actions run (or `Enter` on it) opens its
  crafting table on the real workflow file. **Propose** opens a pull request
  with the changes (see [Editing real workflows](#editing-real-workflows)).
- Clicking an empty lot (or `B`) opens the build menu: **Issue** opens the
  permit, and **Agentic workflow** or **Actions workflow** opens the crafting
  table on a new workflow file to propose (see [Building new workflows](#building-new-workflows)).
  GitHub has no lots, so the next poll places what GitHub creates.

The first write in a browser tab asks first: an **It's for real!** dialog
names the action and the repository. **Cancel** is focused, and Escape cancels.
**Do it for real** goes ahead and is remembered for the tab. After each write the
server polls again, so the city shows the result at once. GitHub's errors show
as "GitHub said no: …".

Ordinary `--city-write` actions are never allowed in room mode. The
[presenter-only tasks](#presenter-only-copilot-cloud-tasks) use a separate
endpoint and do not enable ordinary writes:

- The command line refuses `--city-read` and `--city-write` with `--room`.
  `startPreview` only allows a read-only repository view alongside a room
  when cloud tasks are explicitly enabled.
- The server answers 403 "write is not allowed in room mode" while a room
  runs. It checks again right before each `gh` command, so a room that starts
  while a write waits in the queue stops it.
- In the browser, the client reports `mode: "read"` and `room: true` while
  `RepoTownRoom` runs (it fails closed if the status can't be read). It then
  refuses writes without calling the server, and the live chip says
  "read only (room)" or "R&D (presenter)".

Before each `gh` write the server asserts its invariants (`checkWrite` in
`src/server/real.mjs`):

- write mode with no room, and a loaded snapshot, and at most four commands
- a known write command (`issue create`, `edit`, `comment`, `close` or `reopen`,
  `workflow run`, `pr merge` or `pr create`) with a numeric target where one
  is needed
- exactly one `--repo=` for the followed repository
- only `--flag` or `--flag=value` options, with no newline outside `--body`
- `pr create` only from a `city/` branch
- `gh api` only to add or remove a star (`PUT` or `DELETE` on
  `user/starred/<repo>` with no fields), create a `city/` branch (`POST repos/<repo>/git/refs` with
  `ref` and `sha`) or to commit a file under `.github/workflows/` to it
  (`PUT repos/<repo>/contents/<path>` with `message`, base64 `content`, the
  file's `sha` and the `branch`), each field once and on one line. A new file
  has no `sha`, so GitHub refuses it if the file already exists on the branch. Only a `.lock.yml` may take its content from a file
  (`--field=content=@<path>`), and only from the folder the server compiled
  it in

A failed invariant answers 500 "invariant failed: …", is logged to stderr and
runs nothing. To trace the `gh` commands, polls, writes and API requests, run
`DEBUG=repotown:city:* node src/runtime/serve.mjs --city-write`. Add
`?debug=repotown:city:real` to the game URL for the browser client.

### Editing real workflows

With `--city-write`, the crafting tables edit the real workflow files: an
agent factory's gh-aw source (`.github/workflows/<name>.md`, next to the
`.lock.yml` GitHub runs) and an Actions run's workflow file. Opening a table
reads the file from the default branch (`GET workflow?id=<id>`, which runs
`gh api` for the file and the branch's head commit). The table shows the
blocks the file has, and you edit them as in the simulation:

- The agent table has the Craft, Engine, Network, Permissions, Settings,
  Search and gh-aw tabs. The prompt is the whole markdown body. The AI Credit
  budgets and the recipe book are left out because they belong to the
  simulation.
- The Actions table has the on, Permissions, Search and YAML tabs. Jobs,
  steps, needs and runners can't be blocks of a real workflow, so its jobs
  stay as written.

The table keeps what blocks can't encode. Top-level keys such as `name:`,
`jobs:` or `mcp-servers:` stay byte for byte. So do entries inside a block
section that aren't blocks, such as a second trigger, `roles:`, a tool or
safe output the catalog doesn't know, a domain in `network: allowed:` or a
write scope. A block that stays keeps its own lines, including nested
settings such as `github: toolsets:`. A section the table can't read, such as
`permissions: read-all`, is locked: its blocks show, but changing them says
why. The gh-aw (or YAML) tab shows the file with your changes and lists what
it keeps as written. Only sections whose blocks changed are rewritten.
For gh-aw Markdown, changing a block leaves the original body, delimiters
and unrelated line endings intact. Retained list entries keep their quoting;
editing an engine ID, timeout or reaction keeps its inline comment. Imports
follow the order in Settings. Ambiguous sections (such as duplicate keys)
and imports outside the table's limits stay locked. The table also refuses
to add a read scope over a preserved write scope or clear an engine with
extra settings. Edit those settings directly on GitHub instead.

Changes stay in a draft for the file until **Propose**. A changed draft
survives closing the table, and an Actions run's next run finds it. The
result slot still runs the workflow on GitHub as the default branch has it.

**Propose** asks "It's for real!" like any write. It then commits the file to a
new `city/<name>-<time>` branch made from the head commit it read and opens a
pull request against the default branch (`workflow.edit`). The pull request
shows up in the city. If the file changed on GitHub since it was read, the
commit fails and nothing is proposed.

For an agentic workflow, the server first runs `gh aw compile` on the edited
`.md`. It then commits the compiled `.lock.yml` to the same branch, so the
pull request is ready to merge. The server needs the `gh aw` extension for
this. When `serve` runs in a checkout of the city's repository, the compile
runs in place, because a workflow can import or reference any file in the
repository. The server writes the edited file over the checkout's copy and
runs `gh aw compile` there. It then puts the workflow, its `.lock.yml` and
`.github/aw/actions-lock.json` back exactly as they were, or removes them if
they weren't there, so local edits survive. Referenced files come from the
checkout as it is on disk, which may differ from the default branch. Writes
run one at a time, so compiles never overlap. With `--city-repo` naming
another repository, the compile runs in a temporary folder that holds only
the edited file, so references to other files don't resolve. A workflow that
doesn't compile still gets its pull request, which says why and asks you to
run `gh aw compile` on the branch.

`src/engine/source.js` reads and writes the files. It is a small line-based
reader for the YAML workflow files use, not a general YAML parser: anything
it doesn't understand is kept as written. `src/engine/live-table.js` holds
the drafts and adapts the two table profiles.

### Building new workflows

With `--city-write`, including the Copilot app canvas, the build menu on an
empty lot offers **Agentic workflow** and **Actions workflow** (unless the
town turns off `agents` or `runs`). Each opens the same crafting table as an
existing workflow (see [Editing real workflows](#editing-real-workflows)),
loaded with a starter file: a gh-aw workflow that comments on new issues, or
an Actions workflow with a `workflow_dispatch` job. Craft its blocks and
choose **Propose**. The file is named after the prompt's first heading
(agentic, `.md`) or the workflow's `name:` (Actions, `.yml`) in
`.github/workflows/`; the table's status line shows the path. Closing the
table keeps the draft, and the next build of that kind reopens it. The result
slot stays off until the pull request is merged.

After **It's for real!** the server (`workflow.create`) reads the default
branch's head commit and refuses with 409 if the file already exists there.
It then compiles an agentic workflow as for an edit, creates a new
`city/<name>-<time>` branch, commits the file (and its `.lock.yml`) and opens
a pull request titled "Add the <file> workflow". The city selects the pull
request; nothing runs until someone merges it.

## Repo picker

`RepoTown.mount(container, { id, picker: true })` starts on a repo picker instead of a
city. It offers:

- **Start empty**, the default and focused choice: a synthetic repository
  (`synthetic/empty`) with Town Hall, Mona and Ducky, but no work yet.
  File issues, build on lots and use the local playbook tables to assign work.
- **Open `<name>`**, when the picker also has `data`: that synthetic repository.
- **Public GitHub repository**: an `owner/name` (or a URL on the configured host), read
  anonymously and read only from the GitHub REST API, with no token and no
  cookies. Suggested repositories show as buttons.
- **Saved**: every city this browser has saved, with `×` to forget one.

Every city is saved in one IndexedDB database per published deployment,
`repotown-city:<deployment>` (`RepoTown.dbName()`), in its store `city`
with keys `<repo>#<key>`. IndexedDB is already separate per origin, so the
deployment is the path of a GitHub Pages project site (`/<repo>/` on
`<owner>.github.io`, which every project site of that owner shares) and the
whole origin (`/`) anywhere else. `picker.database` names another database.
A synthetic city saves its repository state, building lots and any pinned
designs or active [playbook board](#npc-playbooks) under `state`
about every 1.5 seconds while it changes, when the viewer is destroyed and when the
page is hidden. Playbook-only changes also trigger saves. Pinned declarations,
bindings, jobs, walks, clocks, payroll, observations and pending PR adoption
decisions resume before work selection. Query sets, personal lists and
table locations are rebuilt. The host also resumes built-in NPC script
phases, random positions, queued events, safe-output deliveries, sessions,
wallet and settled production. An in-flight worker batch, portal transfer
or transient player defers autosave. A public repository saves only its lots, plus its last
snapshot from GitHub under `github`, so it reopens at once and asks GitHub
again only when that snapshot is older than the poll interval. Without IndexedDB, nothing is saved.

`repotown-city-save/3` stores a private frame checkpoint. `/2` imports the
board and repository as a restart only. It cannot supply missing random
positions or past production. Older formats start fresh. If a current save is invalid, the picker
shows an error. Forget that town with `×` to start again.

A public repository is followed like [`--city-read`](#for-real-mode): the
live chip says `public · read only`, and every write is refused. It shows the
newest 50 issues, 40 pull requests and 12 workflow runs. Agentic workflows
come from `.lock.yml` workflows. Logins never show: maintainers become Mona,
everyone else Ducky, Copilot the `copilot` engine, and bots have no author.
The REST API does not list checks, reviews or sizes, so merged pull requests
show passing checks and an approved review. Anonymous calls share GitHub's
limit of 60 requests an hour per address and one poll makes seven to eleven
depending on the [deployment environments](#deployment-airports), plus one
Markdown read per visible agentic workflow (cached for an hour per client).
It polls every 12 minutes by default, or 20 minutes with more than five agentic
workflows (minimum interval one minute). When the limit is
used up, the picker says when it resets. A repository that does not exist or
is private shows "Could not open" on the picker.

**Switch repository**, at the start of the camera toolbar, saves the city and
goes back to the picker.

For GitHub Enterprise Server, use `picker: { host: "https://git.example.org" }`.
City reads `/api/v3` on that host. For Enterprise Cloud with data residency,
`host: "https://octo.ghe.com"` selects `https://api.octo.ghe.com`. The default
is the preview server's detected host or GitHub.com. An explicit `host` wins.
Set `api` to override the REST base URL, including any path prefix.
The picker accepts URLs only for the selected host and separates its default
database by deployment and endpoint. Anonymous access and cross-origin reads
must be allowed; for private repositories use [for real mode](#for-real-mode).

Options, as `picker: { empty, repos, host, api, database, indexedDB, fetch, interval }`:
`empty` names the empty repository (default `synthetic/empty`), `repos` the
suggested public repositories, `interval` the poll interval in ms,
`database` the IndexedDB database (default `RepoTown.dbName()`), and
`indexedDB` and `fetch` replace the browser's for tests. Give it `data` at
most, not `world`, `playlist` or `live`.

- `town.repo` is the open choice (`{ kind: "synthetic" | "github", repo }`)
  or `null` while the picker shows. `town.pick({ kind, repo, sample })` opens
  a choice as if picked (`sample: true` starts a synthetic city from `data`),
  and `town.save()` writes the open city now.
- `RepoTown.publicRepo(name, { host, api, fetch, store, interval })` returns the
  read-only client, `RepoTown.openSaved(repo, { database })` a
  repository's saved store in the deployment's database (`get`, `put`,
  `delete`, `clear`, `close`), and `RepoTown.listSaved({ database })` the
  repository names saved there.
- `?debug=repotown:city:github` logs the GitHub client.

## History playlists

A playlist replays a repository's history in the city: issues open and close,
and pull requests open, merge and close, frame by frame. It is JSON data, never
code. It holds a start state and timed frames of store ops (`put`, `merge`,
`delete`, see `net/store.js`):

```json
{ "format": "repotown-city-playlist", "version": 1, "name": "octo/city",
  "source": { "kind": "github", "bucket": "week", "events": 214, "from": "…", "to": "…" },
  "start": { "name": "octo/city", "issues": [], "pulls": [] },
  "frames": [{ "time": "Week of 2026-01-05", "text": "3 pull requests merged, 1 issue closed",
    "ops": [{ "op": "merge", "key": "pulls/pull-12", "value": { "state": "merged" } }] }] }
```

Each frame's ops apply to the state before it, and every state passes the
[data](#data) checks. At most 2000 frames, each with at most 4096 ops.

### Mining a playlist

To replay a repository's history:

1. Use a full clone. Pass `--dir PATH` to read another local checkout and
   `--repo owner/name` to set its identity explicitly.
2. Run the miner. It only reads the repository:

   ```sh
   node src/server/history.mjs --out history.json
   node src/server/history.mjs --source github --since 2026-01-01 --bucket week \
     --out history.json
   ```

3. Read its summary line on stderr (frames, events, bucket and bytes), and
   open the JSON's `source` to check the window it covers.
4. Serve the JSON alongside your own page, then mount it. The built-in
   server only serves the bundled history example, not arbitrary files:

   ```js
   RepoTown.mount(container, { id: "history", title: "Six months of octo/city",
     playlist: "history.json", replay: { interval: 1.2, loop: true } });
   ```

Sources:

- `--source git` (default) works offline from first-parent history. It reads
  `Merge pull request #N` merges and squash merges whose subject ends in
  `(#N)`, plus closing keywords (`Fixes #N`) as issues closed. It knows when
  pull requests merged, not when they opened. With no pull request merges,
  or with `--commits all`, other commits become buildings too.
- `--source github` reads the newest `--limit` pull requests and issues each
  with `gh`. It knows when each opened, merged or closed, and which issues a
  pull request closes. The token needs read access to the repository.
  When `gh` is signed in with OAuth (`gh auth login`), it also reads your
  newest `--limit` Copilot cloud agent tasks (`gh agent-task list`) on the
  repository. Each pull request with tasks becomes a Copilot coding agent
  (script `agent`) from its first session until its last one finishes. It
  sits on the issue the pull request closes, or stands by the pull request
  when it closes none. Without OAuth, or for other people's tasks, the
  playlist has no agents.

Frames: `--bucket day`, `week` or `month` makes one frame per period, and
`event` one per event. The default `auto` splits the events evenly into at
most `--frames` frames (120). History before `--since`, or beyond `--frames`,
folds into the start state, and `--until` cuts later history. `--keep` (60)
caps the buildings standing at once: closed and merged ones leave first,
oldest first.

People: playlists never carry logins or emails. Copilot becomes the `copilot`
engine, bots have no author, maintainers become Mona, and everyone else
becomes Ducky. Maintainers default to whoever merged pull requests (github),
or pass `--maintainers` logins, names or emails. Mona visits recent merges and
closes, and Ducky visits new work. Town events remain in simulation data.

The default branch is always green. Merged pull requests show passing checks
and an approved review, and open ones show pending checks. A playlist replays
what happened, not CI results.

### Replaying

- `RepoTown.mount(container, { id, playlist, replay })` takes a playlist object or
  the URL of its JSON file, resolved against the document and fetched on
  mount. The city starts from `replay.position` (default the start state).
  `town.player` controls history playback independently of the simulation,
  `town.loading` the fetch promise and `town.error` any load error.
- `RepoTown.play(viewer, playlist, options)` drives any viewer and returns
  a player `{ position, length, frame, playing, playlist, play(), pause(),
  seek(n), next(), prev(), cancel() }`. Position 0 is the start state and
  position `n` the state after frame `n`. Options are `interval` (seconds per
  frame, 0.05 to 3600, default 1.5), `loop`, `position`, `autoplay: false`,
  and `onFrame({ position, length, frame, done })`. Show `frame.time` and
  `frame.text` as a caption. `play()` at the end restarts from the start.
- `RepoTown.definePlaylist(json)` validates a playlist and replays it once.
  It throws on the first bad frame (`playlist frames[3]: …`). Its result has
  `frames`, `length` and `state(position)`, which returns a fresh copy.
- On a [server](#server-and-clients), apply a frame with
  `client.transact(frame.ops)` instead.

## Theme

The city reads the page's tokens: `--ui-bg`, `--ui-fg`, `--ui-hi`,
`--ui-line`, `--ui-accent`, `--sans` and `--mono`. It redraws when the skin
changes.

Override per game or skin with these variables:

- Surfaces: `--city-bg`, `--city-fg`, `--city-line`, `--city-accent`,
  `--city-ground`, `--city-road`, `--city-building`, `--city-roof`,
  `--city-park`.
- State colours: `--city-ok`, `--city-open`, `--city-done`, `--city-run`,
  `--city-fail`, `--city-warn`, `--city-info`, `--city-agent`, `--city-idle`.
- Cards: `--city-card-accent` (frame, art glow and gem; defaults to the
  town accent), `--city-card-paper`, `--city-card-edge`,
  `--city-card-surface`, `--city-card-ink`, `--city-card-muted`,
  `--city-card-frame`, `--city-card-art` (art window background),
  `--city-card-gem`, `--city-card-gem-ink` and `--city-card-back`
  (face-down background). Layout: `--city-card-width`, `--city-card-height`,
  `--city-card-compact-height`, `--city-card-art-height`,
  `--city-card-radius` and `--city-card-shadow`. Type: `--city-card-title-font`,
  `--city-card-text-font`, `--city-card-label-font` and
  `--city-card-number-font` (CSS `font` shorthands). A face's
  [`tone`](contributes.md#cards-and-decks) overrides the accent for that card.

The defaults are GitHub Primer state colours: green open, purple merged or
closed, red failing, amber running and gray draft. Buildings carry the matching
Octicon. Terrain stays quiet: most vacant lots are plain lawn with sparse
trees, so buildings and their status icons stand out in both light and dark
themes.

### Factions

Each GitHub product area is a faction with its own Wider Spectrum hue. The
hue tints walls, roofs, district paving, street lamps, pennants and district
labels; state colours and Octicons keep their meaning. `render/factions.js`
owns the mapping.

| Faction | Product | Districts and buildings | District lamp |
| --- | --- | --- | --- |
| Commons | GitHub | Town Hall, `playbook`, meeting rooms | lantern |
| Surveyors | Issues and Projects | `issue` | beacon |
| Masons | Pull requests | `pull`, feature branches | lantern |
| Forgewrights | Actions | `run`, bank | shade |
| Conclave | Copilot | `agent`, memory, planetarium | spire |
| Wardens | Advanced Security | `scan`, `advisory` | none |
| Aviators | Deployments | `deployment` | spire |
| Mariners | Packages and Dependabot | `dependency`, releases | beacon |
| Quartermasters | Merge queue | `queue` | shade |

Override a hue with `--city-faction-<id>`, for example
`--city-faction-forgewrights`. Forced colours drop faction tints and use the
system palette.

Night shift, Daylight, Dark dimmed and High contrast share these tokens.
The viewer adjusts semantic inks toward black or white for contrast on the
active opaque background. Numerical map scales keep the same dark rim
in all skins. Use opaque surface tokens in embeds and check the actual
composite; extensions inherit the host theme rather than selecting a skin.

## Source layout

Edit the native ES modules under `src/engine/`, using relative `.js` imports
and JSON import attributes for the UI schema and manifests.
Run `node scripts/build.mjs` from the repository root to copy them into
`public/engine/modules/` and generate `public/engine/city.js` with build
metadata. Neither output is tracked. `node scripts/build.mjs --check`
fails when a required output is missing or stale.

| Module | Owns |
| --- | --- |
| `util.js`, `catalog.js`, `octicons.js` | Helpers, vocabularies, limits and icons |
| `model.js`, `refs.js`, `architecture.js` | Data validation, ordered PR stacks, architectural identities and heights, summary and GitHub references |
| `software/`, `playbooks/architecture.js`, `ui/architecture.js` | Opt-in software contracts, impact, economics and production exposure; scheduled work and the architecture inspector |
| `map.js` | Map grids, legend, pins and terrain |
| `islands.js`, `render/islands.js` | Repository placement, navigation, sea and cargo routes |
| `layout.js` | Lots, blocks, roads and routing |
| `world.js`, `scripts.js`, `games.js` | Game loop, events, built-in NPC scripts and game ids |
| `playbooks/manifest.js`, `playbooks/settings.js`, `playbooks/board.js` | Playbook validation, incremental queries, scenario settings, eligibility and ranking |
| `playbooks/*.sb.json`, `playbooks/statebyte.js`, `playbooks/attention.js`, `playbooks/coding.js` | [Task and coding machines](statebyte.md#playbook-machines), time, supervision, [developer actions and branch files](playbooks.md#developer-coding-loop) |
| `playbooks/simulation.js`, `playbooks/flow.js` | Commitments, payroll, task-specific flow, PR revisions and replay |
| `playbooks/quality.js`, `playbooks/defects.json`, `playbooks/repairs.js` | Defect generation, detection, repair accounting and merge consequences |
| `playbooks/tiles.js`, `playbooks/table.js` | Local playbook tiles, templates, shared rules, resident crafting grids and inspector details |
| `workflow.js` | Agentic workflow specs, gh-aw export and the workflow simulation |
| `actions.js` | GitHub Actions workflow specs for runs, YAML export and the dispatched run simulation |
| `economy.js` | AI Credits economy: the gh-aw cost model, calendar, budget, guardrails and adoption Value |
| `quality.js` | Floor health: per-producer quality distributions and seeded sampling |
| `debt.js` | Work quotes, regional debt and feature balances, merge journal and forecasts |
| `production-host.js`, `production.js` | Deployment snapshots, merged PR reliability, incidents and on-call response |
| `weather.js` | Seeded town weather and `game.weather` validation |
| `sound.js` | Declarative sound: spec validation, the seeded endless tune, event and interaction cues, and the WebAudio player |
| `render/` | Theme tokens, tile compiler and preview, mesh builders, shaders and sign atlas, building prefabs and empty-lot scenes |
| `ui/` | Declarative UI schema, HUD manifest, registry, state projections, worker bindings and trusted renderer |
| `net/rpc.js` | gRPC-style unary and server-streaming calls over a port, status codes and credits |
| `net/store.js` | Row keys, ops and merge patch shared by server and client |
| `net/server.js`, `net/client.js`, `net/worker.js` | Authoritative server, predicting client replica and Web Worker bootstrap |
| `net/room.js` | Serving participants over the live room pipe (`hostRoom`, `roomEndpoint`) |
| `net/join.js` | Joining a [shared city](#shared-multiplayer) over one WebSocket (`joinCity`) |
| `net/play.js` | Participant-owned actors and validated phone commands for the presenter's simulation |
| `playlist.js` | History playlists: validation, replayed states and the timed player |
| `minimap.js` | The HUD minimap: declarative data layers, viewport rectangle and click or drag navigation |
| `query.js` | The minimap's SQL dialect, compiled to ghql, and its table resolver |
| `ghql.js` | ghql: a minimal, read-only GraphQL subset's parser and executor |
| `view.js`, `editor.js`, `actions-table.js`, `queue-table.js`, `mount.js`, `index.js` | Viewer (WebGL, HUD and input), crafting tables for agents, Actions and work queues, game lifecycle and public API |
| `issues.js`, `issue-form.js` | Filing and editing issues: validation, target suggestions and the GitHub new issue link; the permit form |
| `real.js` | For real mode: the browser client for the `src/runtime/serve.mjs` city API (token, polling, workflow files, writes and the per-tab confirmation) |
| `picker.js`, `github.js`, `deployments.js`, `saved.js` | The repo picker: the start screen, empty city and autosave; the anonymous read-only GitHub REST client and its mapping to city data; shared deployment and Pages reads; the deployment's IndexedDB store of saved cities |
| `source.js`, `live-table.js` | For real mode: reading real workflow files into crafting table blocks and writing changed blocks back, keeping the rest as written; the drafts and live table profiles |

### Reuse the activity timeline

`src/engine/ui/timeline.js` exports `createTimeline(h, options)` for ordered
activity such as traces, episodes and pull requests. Pass the engine's DOM
factory and optional `label` and `empty` strings. The returned `el` starts
hidden; show it when appropriate. `render(entries, { loading, error })`
replaces the list, and `append(entry, limit)` optionally retains only the
latest `limit` entries. The caller supplies the order.

An entry has `text` (a string or DOM children), optional display `time` and
machine-readable `dateTime`, an optional built-in Octicon name `icon`, and
either a plain-text `body` or DOM `content` for richer details. Construct
links as DOM nodes with text labels, not markup. Body images use the existing safe image
preview rules; repository text is never interpreted as HTML. The label names
the activity region, which exposes the events as a list in the supplied order.
Icons are decorative, so the text must describe the event and its state.
The component uses the city theme and must be mounted inside a `.ccity` host.
