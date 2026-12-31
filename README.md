# <img src="public/engine/assets/avatars/clover.jpg" alt="Clover" width="48" height="48" align="top"> RepoTown

**[Play RepoTown now on GitHub Pages](https://githubnext.github.io/repotown/)** · No install or sign-in needed.
You can also [play in the GitHub Copilot app](#play-in-the-github-copilot-app).

What if you could see your backlog from the top of town hall?
In RepoTown, GitHub issues get plots of land, pull requests rise into
buildings, and GitHub Actions keeps the factories humming. Merge a pull
request and watch the windows light up. Select a deployment airport to
visit the published site, or a Shipyard dock to read release notes and
watch a cargo boat sail downriver. Along the same bank, docked boats carry
dependencies. A sinking boat leaking oil marks a Dependabot alert.

[![Explore RepoTown, an isometric city of pull requests, issue lots, factories, a river dock and an airport](screenshots/repotown.png)](https://githubnext.github.io/repotown/)

RepoTown is also a **learning environment** for software delivery. Use the
city to make the relationships in GitHub visible: work, review, automation,
deployment, dependencies and team capacity.

| Learn by doing | What becomes visible |
| --- | --- |
| Triage and implement issues | Backlogs, ownership, pull requests and merge readiness |
| Review and rerun checks | Feedback, CI failures, reruns and maintainer decisions |
| Configure agent workflows | Human-directed handoffs, automation and review gates |
| Model team capacity | Queues, runners, stalled work and delivery tradeoffs |
| Trace a repository ecosystem | Dependencies, releases and changes across connected towns |

### A short workshop: follow work to production

1. Start the [guided bug story](https://githubnext.github.io/repotown/?story)
   and watch an issue become a pull request.
2. Open the pull request, inspect its checks and explain what is blocked.
3. Review the proposed change in TownByte, then approve the merge.
4. Follow the deployed result to the airport and connect it back to the
   original issue.

## Start with a guided learning path

The title screen tours a simulated town while you choose a mode. Use **Pause
tour** to hold a shot; the town continues running.

Choose **[Pages workshop](https://githubnext.github.io/repotown/pages.html)**
to build a visitor counter from three empty files. Each challenge checks
your work, from the first HTML document to real visits in a styled preview.
Ask Clover for a hint when needed, debug and retest, then commit locally
and deploy to the town's simulated Pages airport. Nothing is pushed to GitHub.

Select the sticker icon beside **Studies** for [printables](https://githubnext.github.io/repotown/printables.html): sticker sheets, a 3D-printable mark and a physical board game (PDF board, cards and 3MF models, each piece downloadable on its own or as one ZIP).
Each 3MF includes a Bambu preset for [printing from the command line](skills/repotown/references/tiles.md#print-from-the-command-line) without opening Studio.
Drop one transparent PNG at a time into [BrenCut](https://brencut.brennan.computer/) for a 4 × 7 inch sheet.

Choose **Tutorial** to start Level 1 of 8 and build **Three in a Row**, a
TownByte mini-game about catching drops. Professor Tusk walks you through
each step. Pick an outlined tile to draft an issue, choose **Copilot** under
**Assignee**, then choose **File issue**. Copilot's pull request rises on the
lot as a building.

<img src="screenshots/tutorial-issue.png" alt="Professor Tusk guides the player while they file a Draw a paddle issue assigned to Copilot" width="100%">

Open the pull request and play it in the **Simulator** before you approve.
Professor Tusk merges it. Open Town Hall to play `main`. Later levels publish
the game with a GitHub Pages Action, add an agentic workflow, then ask
Copilot for falling drops, arrow-key controls and scoring. The last two levels
propose triage and audit agents that leave decisions to a maintainer. This
browser remembers completed levels.

<table>
  <tr>
    <td width="37%"><img src="screenshots/townbyte-pull-request.png" alt="A Draw a paddle pull request running in the TownByte simulator with a paddle at the bottom of the screen"></td>
    <td width="63%"><img src="screenshots/promptbyte.png" alt="The PromptByte crafting table with When and Do blocks, a game loop and a live preview"></td>
  </tr>
  <tr>
    <td><sub>Play a pull request before you approve it.</sub></td>
    <td><sub>Craft rules for the game loop at the PromptByte table.</sub></td>
  </tr>
</table>

Open the [PromptByte crafting table](skills/repotown/references/townbyte-spec.md#promptbyte-crafting-table)
below the Simulator. Place **When** and **Do** blocks in the grid, then
take the result to add a rule to the game loop. Play your local draft and
download `main.tb` without changing the PR.

Drag to explore, scroll to zoom, and select a building to see what's happening
inside. Choose **Creative** for the full town with all tools and no level
goals, **All levels** to jump ahead, or **Random town** to generate a new one.
In standalone play, choose **Card games** and pick a game in the Planetarium
to play against an NPC.
Pick an empty lot to build. The starting town is a simulation. Nothing you do
there changes GitHub.

For a guided tour, [follow a dark mode bug from report to merge](https://githubnext.github.io/repotown/?story).
Click **Next step** to see Copilot pick up the issue and watch the factory
run checks on the fix.

## Choose a learning challenge

Try the [organization map](https://githubnext.github.io/repotown/portfolio.html).
Three towns share four developers and two runners. Can you handle an outage
without delaying a platform migration? [Configure a portfolio](spec/portfolio.md)
or compare matched organizations in [The Coordination Tax](https://githubnext.github.io/repotown/studies.html#coordination-tax).

<table>
  <tr>
    <td width="62%"><img src="screenshots/islands.png" alt="A repository island with cargo boats along the river, an airport and empty water lots for more towns"></td>
    <td width="38%"><img src="screenshots/pull-request-review.png" alt="A pull request dialog by Ducky with running checks, a pending review, related work and a Review changes button"></td>
  </tr>
  <tr>
    <td><sub>Add repository islands and follow cargo between them.</sub></td>
    <td><sub>Review pull requests with familiar GitHub controls.</sub></td>
  </tr>
</table>

- [Design NPC behavior](skills/repotown/references/playbooks.md) · In Creative, start a playbook at the **+** crafting table. Select Ducky or Mona to assign it, then inspect their work.
- **Study how teams ship.** Try [runner limits and merge queues](skills/repotown/references/playbooks.md#runner-capacity-and-merge-queues), [developer focus](skills/repotown/references/playbooks.md#protect-developer-flow), [simulated technical debt](skills/repotown/references/playbooks.md#manage-technical-debt) or an [outside community](skills/repotown/references/playbooks.md#model-an-outside-community), then follow waiting pull requests on the [Delivery dashboard](skills/repotown/references/contributes.md#dashboards-and-metrics).
- **Trace related work.** Open **Layers** in the camera toolbar to follow connections along town streets, or inspect an issue or PR to follow its links. [Episodes](skills/repotown/references/city.md#related-work) groups connected work in synthetic towns and tracks factory handoffs in simulations and live previews. [Add a custom layer](skills/repotown/references/contributes.md#connect-buildings-with-city-layers).
- [Explore repository islands](https://githubnext.github.io/repotown/?islands) · Drop a GitHub URL on an empty tile or add a simulated town. Follow cargo boats between islands, press **Q** / **E** to switch towns, or **G** to see the map.
- [Build a skyline](https://githubnext.github.io/repotown/?build) · Stack pull requests into feature towers, one floor at a time.
- [Join Ducky's code review](https://githubnext.github.io/repotown/?review) · Step through Copilot's feedback and Mona's final review.
- [Bring your own repository](https://githubnext.github.io/repotown/?picker) · Explore a public repo read-only, start an empty town, or reopen a save.
- [Watch a workday](https://githubnext.github.io/repotown/?demo) or [replay repository history](https://githubnext.github.io/repotown/?history) · Sit back and watch the city change.
- [Try the experimental airport](https://githubnext.github.io/repotown/?demo&production) · Inspect **Deployments** to follow traffic, incidents and the developer on call. [Research notes](spec/production-decision.md).

Click the **RepoTown** version at the bottom right to switch levels or
themes. Use the **Settings** gear in the toolbar to adjust music and sound effects.
The town keeps running while menus are open.
Press **B** to build, **M** for sound, **F** for full screen,
or **0** to fit the whole town on screen.

## Generate a research town from GitHub activity

For offline research, see the [empirical calibration benchmark](spec/empirical/README.md).
It compares study recipes against held-out repository windows without changing gameplay.
Open [RepoTown studies](https://githubnext.github.io/repotown/studies.html) to compare arms, inspect individual trials and share a reproducible design.
In [Going Viral](https://githubnext.github.io/repotown/going-viral.html), test product changes by hand or propose a GitHub Actions workflow. If `main` fails, the whole team pauses feature work until a repair PR passes. [Compare policies](spec/empirical/going-viral.md) for 1, 2 or 4 developers at weeks 16 and 52 by service uptime and working features delivered per week.
Try [The Cost of Automation](spec/empirical/cost-of-automation.md) to compare local automation with centrally routed Repo Assist under shared runner and AI Credit limits.
In Clover, try `/studies create my-review review-gates 7,19` then `/studies run my-review`, or ask Clover in plain English (for example, *"Run the campaign portfolio study"*).
From a checkout, use `./repotown studies list`, `./repotown mcp`, or [register and run a study](spec/empirical/studies.md).

From a source checkout with Node.js 26.15.1+ and authenticated `gh`, run:

```sh
npm run scan -- --days 14 --seed 42 -o town.json owner/repo-a owner/repo-b
```

In **Random town**, select the JSON file under **Town recipe** and choose
**Open town from file**. The read-only scan pools up to 30 days of human
openings and samples PR sizes and response times. The dated recipe contains
aggregate statistics and synthetic settings, not source names or content.
Review the aggregates before sharing the file or town URL.
See [sampling and role estimates](skills/repotown/references/city.md#scan-a-town-recipe).

To simulate a repository's actual open backlog instead, run
`node scripts/import-town.mjs OWNER/REPO -o town.json`.
See [GitHub backlog import](skills/repotown/references/city.md#import-a-github-backlog-for-simulation)
for local work classification and optional Copilot enrichment. `--decisions`
falls back to GPT-6 Luna chat at Copilot chat rates when Decisions is disabled.

Type `/soc2` in Clover to check local evidence against selected RepoTown
policies related to SOC 2. Use `/soc2 on` to add a tile that checks every
six town hours and links to policy exceptions and evidence gaps.
For a saved town, trace or episode report, run
`npm run --silent soc2 -- town.json`. The [research and checker
guide](spec/Soc2.md) explains how to investigate exceptions, distinguish missing
evidence and replay the exported observations in Lean. This is not a live
GitHub settings scan or a SOC 2 opinion.

To offer a recipe under **Random town → Built-in recipes**, save it in
[`recipes/`](recipes/) and run `npm run build`. The filename without `.json`
becomes the public menu label. Use a synthetic name, for example
`-o "recipes/Busy harbor.json"`. Keep private recipes outside that folder.

## Turn GitHub history into a replay

For a dated reconstruction instead of pooled estimates, use Node.js 26.15.1+
and authenticated `gh` in a source checkout:

```sh
npm run build
npm run replay -- mine --since 2026-01-01 --until 2026-01-08 -o week.sqlite owner/one owner/two
npm run replay -- serve week.sqlite --rate 1
```

Open a printed link to start the shared clock. Each repository has a read-only
town. NPCs attempt the work using playbooks, then the server reconciles
their results to the log. Replay offline, or add `--from 2026-01-05` to study a later point.
Mining waits and retries when GitHub throttles requests. The database keeps
titles, first sentences, digests and essential properties, not GitHub objects.
Opening an item dialog in the private preview fetches current GitHub text
with `gh` without changing the replay. Keep the database and launch links private.
See [coverage, clock and limits](skills/repotown/references/city.md#replay-a-github-window).

## Build a teaching scenario

Give Copilot the [RepoTown skill](skills/repotown/SKILL.md) to design a map,
cast the townsfolk, and set up a challenge. Install it with the GitHub CLI
in the project where you want to build:

```sh
gh skills install githubnext/repotown repotown --pin main
```

Then try this prompt:

> Use the RepoTown skill to build a seaside level called Midnight Harbor.
> The lighthouse has gone dark. Give Ducky an issue to fix it and Mona a
> pull request to review. Use fictional data and give me a link to play.

Prefer to draw the map yourself? Start with the [level design guide](skills/repotown/references/design.md#design-a-scenario).
For offline play, see the [runtime guide](skills/repotown/references/runtime.md#start-a-local-game).
To host a multiplayer town or change the game, see the [contributor guide](CONTRIBUTING.md).

## Play in the GitHub Copilot app

The RepoTown plugin opens a **live, writable town** for the session's GitHub
repository beside your chat. You need Node.js 26.15.1+ and a signed-in GitHub CLI
(`gh`), but don't need to run `npm install` or start a server.

1. **In a RepoTown checkout**, open the repository in the app and trust it to
   enable the local plugin automatically. **In any other project**, open
   **Customize › Plugins**, add `githubnext/repotown` as a marketplace, and
   install **repotown**.
2. Start a new session in the project so Copilot picks up the plugin.
3. Send this prompt:

   > Open the RepoTown canvas.

The town follows the checkout's `origin`. Before the first change in the tab,
RepoTown asks you to confirm that **actions affect GitHub** using your `gh`
account. Outside a GitHub checkout, the canvas opens a simulation instead.

On first open, RepoTown scans 14 days of activity and [fits NPCs and playbooks](skills/repotown/references/policy.md#first-open-in-the-copilot-canvas)
in the background. It saves the results in `.repotown/playbooks/` at the
checkout root. Existing playbooks are preserved. Fitting doesn't change
GitHub or put NPCs to work in the live repository.

Once the town appears, try asking Copilot: **Which pull requests are blocked
in this town?** Copilot can inspect the running town through the
plugin's `repotown` MCP tools. Clover also answers questions in the game
using your app's Copilot connection. The plugin includes the
[RepoTown skill](skills/repotown/SKILL.md) for designing levels.

If you prefer the Copilot CLI, you can install the plugin for all projects
from a terminal instead, then follow steps 2 and 3 in the app:

```sh
copilot plugin marketplace add githubnext/repotown
copilot plugin install repotown@repotown
```

If the canvas stays blank after an extension reload, close its tab and ask
Copilot to open it again. See the [contributor guide](CONTRIBUTING.md#play-github)
for startup diagnostics.

### Install a prebuilt plugin

To use a specific version without a checkout, choose a [release](https://github.com/githubnext/repotown/releases)
that includes `repotown-copilot-plugin-<tag>.tar.gz`. Download that archive
and `SHA256SUMS` into the same directory. Verify the archive before extracting
it. Replace `vX.Y.Z` with the release tag:

```sh
tag=vX.Y.Z
archive="repotown-copilot-plugin-$tag.tar.gz"
grep -F "  $archive" SHA256SUMS | shasum -a 256 -c - &&
  mkdir repotown-plugin &&
  tar -xzf "$archive" -C repotown-plugin &&
  copilot plugin marketplace add "$PWD/repotown-plugin" &&
  copilot plugin install repotown@repotown
```

Use this **instead of** the GitHub marketplace above. Keep the extracted
directory in place: Copilot loads the plugin directly from it. Start a new
session in the app and ask Copilot to open the RepoTown canvas.

## Credits

RepoTown started from the MIT-licensed City engine in
[githubnext/cracktro](https://github.com/githubnext/cracktro/tree/96048f87f2f3be1d0ea5dd39d6ae5b8c26d4cdcb/skills/cracktro).
The original idea for RepoTown came from Alexandra Savelieva's
[Dagstuhl Seminar 26492](https://www.dagstuhl.de/seminars/seminar-calendar/seminar-details/26492).
See [LICENSE](LICENSE).
