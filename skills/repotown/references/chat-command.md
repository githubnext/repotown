# Clover chat command reference

Type `/help` for examples, `/controls` for keyboard shortcuts or `/skills`
to list enabled Copilot SDK commands and additional local skills. Without
arguments, these commands reply in the browser, even while Clover is
thinking. They send nothing to Copilot and use no credits. Adding text,
such as `/help with failing checks`, asks Clover through Fusion instead.

Typing `/` at the start of a message lists every available command and skill
with its description and kind. Skill descriptions come from the `description`
field in each `SKILL.md` frontmatter.

`/pages` is a local command, not a Copilot SDK skill. Clover lists it only
when the Pages workshop is available. In a source checkout, run `npm ci`
before `npm run build` to include the workshop.

## Local commands

| Command | Permission | Purpose |
| --- | --- | --- |
| `/help` | Player (level 0+) | Show chat help and examples. |
| `/controls` | Player (level 0+) | Show keyboard shortcuts. |
| `/skills` | Player (level 0+) | List enabled SDK commands and local skills. |
| `/list` | Player (level 0+) | Show the residents in town. |
| `/cursor`, `/cursor tile` | Local player | Read the keyboard cursor's map position or inspect the tile's world coordinates, item and available build options. |
| `/cursor move <left\|right\|up\|down> [steps]` | Local player | Move by 1–999 arrow-key steps (default 1), stopping at the map edge. For example, `/cursor move right 3` moves three steps without clicking. |
| `/clear` | Player (level 0+) | Clear the conversation log, pending proposal, command history and chat session. Accepts no arguments. |
| `/levels [search]`, `/level [id]` | Local player | Browse campaign goals or inspect a goal and its review criteria. Runs locally without a model and never starts or completes work. |
| `/pages` | Local player, when the workshop is available | Get a link to the [Pages workshop](city.md#pages-workshop). Choose **Open Pages workshop** to learn HTML, CSS and JavaScript in a separate tab. |
| `/mastery profile [skill]` · `/mastery evidence [skill]` | Local campaign operator | Inspect stages and separate system outcomes, or the last ten observations. Try `community-management`. Use **Player mastery** in the campaign menu to export, import or reset. Practice and diagnostic runs use only current-attempt data. |
| `/mastery organization` · `/mastery dashboard` | Local operator, Orchestrator, The Automation Dividend and The Growing Organization | Inspect player operations, queues, costs and obligations. Compare dispatched intake with hands-off delivery, and unresolved failures with verified fixes and full recoveries. Compare current totals with up to three previous day ends. Reading these reports is free. |
| `/director [off\|shadow\|advisory\|adaptive\|fixed]` | Local operator, The Growing Organization | Inspect phase, mastery and bottleneck. Stop, log only, advise or offer contracts. `fixed` locks the baseline for the attempt. Mode changes cancel unpublished offers, never published work. |
| `/director history` · `/director explain` · `/director dashboard` · `/director export` | Local operator, The Growing Organization | Inspect adjustments and receipts, ranking and safety reasons, chart pressure and capacity, or download the current attempt’s decision trace as JSON. |
| `/difficulty [relaxed\|balanced\|challenging\|expert] [skill]` · `/difficulty custom 65 delegation` | Local operator, The Growing Organization | Set the next ranking preference, not repository rules. `custom` takes 0–100. The optional focus is a catalog skill, e.g. `ci-cd` or `automation`. |
| `/contracts [accept\|decline\|postpone\|request]` | Local operator, The Growing Organization | Read objective, risk, reward and recovery first. Accept for tomorrow subject to capacity, decline, pause through tomorrow or ask once per day for a different safe offer. `/mastery hint` helps with intake. `/mastery audit` and `/mastery runner` each cost one operation. |
| `/mastery [hint\|audit\|runner\|shadow\|history\|off]` | Local operator, The Automation Dividend | `hint` explains setup. `audit` records supervision of demonstrated work; `runner` adds one CI slot up to four. Each audit or expansion costs one operation. `shadow` logs suggestions without changing play, `history` reads them and `off` stops logging. |
| `/mastery [hint\|on\|lighter\|balanced\|stretch\|shadow\|off\|history\|install]` | Local operator, From Contributor to Orchestrator only | Show evidence and outstanding work. Repeat `hint` for more detail. `on` suggests a daily focus; choose `lighter`, `balanced` or `stretch` for more support, a new objective or extra challenges. `shadow` only records advice, `history` inspects decisions and `off` stops suggestions (default). On a cleared replay, `install` buys the intake workflow after the manual handoff. |
| `/studies` | Local player | List, create, run and share synthetic studies and inspect dashboards. |
| `/soc2`, `/soc2 on`, `/soc2 off` | Local player | Check the current town, set the [SOC 2 goal](city.md#soc-2-goal) and add its monitoring tile, or stop monitoring. Select a finding to inspect the affected building. |
| `/otel`, `/otel tables`, `/otel SELECT …` | Local player | List examples and tables or query retained simulated OpenTelemetry in this town. |
| `/lab`, `/lab draft JSON` | Local player | Open the Lab control center or review a synthetic swarm or scenario draft. |
| `/weather <clear\|rain\|storm\|auto>` | Operator (level 2+) | In a local simulated town, override the [weather](city.md#weather) or return control to the simulation. With simulated production, this also sets the airport's external stress. |

Enable **Settings → Preferences → Keyboard cursor** before using `/cursor`.
These commands run locally, leave focus in chat and never select items or start work.

Like Minecraft, commands have a minimum permission level. NPCs are regular
players (level 0): assigned chat templates can run `/list`, `/help`,
`/controls` and `/skills` locally. Commands that change the world require
operator level 2 or higher. Only the local player has operator privileges
(level 4). NPC commands never reach Copilot, local model downloads or checkout
skills.

In the Pages workshop, choose **Chat with Clover**. Use `/pages` for a hint
about the current challenge. Ask again for a more specific hint, up to
three levels per challenge. `/pages checks` identifies the first JavaScript
problem and `/pages publish` explains the local Git or simulated Pages status. Workshop
chat uses local hints, not Copilot. It never sends files, edits code, runs
the draft, commits or deploys.

## Query simulated OpenTelemetry

Build the [Observability Center](city.md#observability-center) or open
`/?demo&production&observability`. Press **T** and try:

```text
/otel SELECT service, status, failed FROM otelServices
/otel SELECT cohort, SUM(requests) AS served, SUM(failed) AS failures FROM otelMetrics WHERE service = 'airport' AND complete GROUP BY cohort
/otel SELECT at, service, gen_ai_request_model, traceId FROM otelLogs WHERE gen_ai_agent_name IS NOT NULL ORDER BY at DESC LIMIT 5
/otel SELECT offline, queued, dropped FROM otelCollector
```

`/otel tables` lists the [TownSignal OTel tables](contributes.md#dashboards-and-metrics).
Use one read-only RepoTown SQL `SELECT` with named columns. Clover shows
up to ten rows, truncating long lines. Filter with `WHERE` and order with
`ORDER BY` before limiting. Times are simulated production hours. Missing
or expired observations are not evidence of zero failures. Use complete
metric intervals for population counts, not the number of sampled spans.
Queries run in the browser without sending the SQL or results to Copilot.

## Studies

`/studies forecast` links to **Forecast study outcomes**. Choose a synthetic
projection, run it locally and inspect a matched path before replaying the
base or counterfactual town. **Download specification** saves the inputs;
**Download forecast** saves the block archive and estimates. From a built
checkout use `node scripts/study.mjs forecast review --optimize` for
independent evaluation. See `spec/empirical/forecast/README.md` for the
contract, correlation domains, stopping rules and evidence limits.

Use `/studies` to list templates and saved entries. Try these in order:

```text
/studies create my-review review-gates 7,19 4
/studies run my-review
/studies dashboard my-review
/studies share my-review
```

`create ID TEMPLATE [SEEDS] [STEPS]` registers a local comparison. Omit
the comma-separated seeds or step count to keep the template defaults.
`/studies show ID` links to the inputs. To select a subset of arms, use
`/studies register {"id":"quick","template":"dummy","seeds":[7],"arms":["One review per day"]}`.
Use a new ID for each design. Only `run` starts workers. It opens the
[TownSignal dashboard](contributes.md#dashboards-and-metrics) in the current
town. Pick a metric to compare mean bars and individual trials. Thin
whiskers show each mean's 95% bootstrap confidence interval when samples
vary. Open **View data** for sample counts and interval limits.
`/studies dashboard ID` reopens saved results without running again.
Use **Study details and downloads** to export the entry or results.
The share link includes the design, not your results, town or chat. A recipient
can inspect, register and run it independently. The browser registry is local
to this origin and separate from the CLI project registry. No Copilot connection
is required.

## Lab control center

Open **Lab** in the town footer or type `/lab`. Select a built-in or saved
study, choose **Run study**, then **View study results** to open its TownSignal
dashboard. Use `/studies create` to add a custom comparison to the picker.

In connected chat, ask Clover to draft a swarm with two agents and a task
dependency, or a scenario with a few issues and a failing pull request. Select
**Review Lab draft** to see the inputs. With no Copilot connection, use an
example in the Lab or paste a design with `/lab draft`:

```text
/lab draft {"kind":"swarm","id":"clockwork","title":"Clockwork","agents":2,"tasks":[{"id":"clock","title":"Repair the clock"},{"id":"board","title":"Update the board","after":["clock"]}]}
/lab draft {"kind":"scenario","id":"station","title":"Station review","issues":["Document the reset"],"pulls":[{"title":"Repair the clock","checks":"failure"}]}
```

Saving or replacing a draft only stores its design in this browser. **Launch
swarm** runs an isolated NPC simulation and reports task states and whether the
objective merged by the cutoff. **Open scenario** opens a separate synthetic
practice town with the configured starting state. Neither action uses real
coding agents, writes to GitHub, or changes the current town.

## Card skill

In connected Clover chat (Copilot canvas or SDK preview), use `/cards`
to propose [cards and decks](contributes.md#cards-and-decks). For example:
`/cards Create a Night sky deck with two Comets and one Moon` or
`/cards Add a Meteor card to Night sky`. Review the copy counts and
approve the proposal, then open the Planetarium to draw.

For [turn-based games](contributes.md#turn-based-card-games), try
`/cards Design a two-seat race with greedy and random opponents. Playtest it.`
Leave the proposal open and ask `Make it shorter and compare the same seeds.`
Only **Install extension** or **Reload extension** applies the revision.

## Cut scene skills

Type `/scene-` in connected Clover chat, either in the Copilot canvas or
the SDK preview. These skills help author [cut scenes](contributes.md#cut-scenes);
they don't install changes or start playback.

| Example | Purpose |
| --- | --- |
| `/scene-design Follow a PR from developer to reviewer and PM` | Plan a sequence with reusable roles and timing. |
| `/scene-layout Keep the PR and reviewer visible even when close` | Choose fixed or automatic splits, pane layouts and transitions. |
| `/scene-graphics Introduce both reviewers with a byline in each pane` | Author [broadcast graphics](contributes.md#broadcast-graphics), customize templates and check the compiler's reading budget. |
| `/scene-repair My middle shot only shows one person` | Diagnose the selected Planetarium or a supplied scene and suggest a correction. |

## Copilot SDK commands

`/review` and `/plan` are the only [Copilot SDK commands](copilot-sdk-commands.md)
enabled by default. Add `--copilot-sdk-research` alongside `--copilot-sdk`
to enable the SDK's built-in `/research` command. Clover handles these with
her existing read-only tools, without web browsing, subagents or file writes.
Other SDK commands and aliases are unavailable.
