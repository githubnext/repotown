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
| `/testing [question]` · `/testing inspect <defect-id>` · `/testing check <check-id>` · `/testing trust <actor-id>` · `/testing quality` | Player (level 0+) | Diagnose observable testing coverage, ROI, maintenance, flakiness, and exploratory value, or inspect confirmed defect provenance, check runs, actor quality beliefs, and repository quality metrics without exposing latent unconfirmed defects. |
| `/testing incident <incident-id>` | Player (level 0+) | Read the current diagnosis, earlier hypotheses, investigation and evidence IDs, realized charges and previously modeled exposure. A suspected component is not a confirmed cause. |
| `/testing evidence <defect-id> <evidence-id>` | Player (level 0+) | Copy the exact receipt ID from `/testing inspect`. Check whether a confirmation was processed and whether detail remains. Missing or unconfirmed is not proof of non-delivery. Shared sources and missing provenance in `inspect` limit independence claims. |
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

Clover treats Studies as a first-class workflow in both browser-local play
(no server or MCP required) and server-backed previews (where runs persist in
`.repotown/runs/` and share authoritative IDs with `./repotown studies` and
`./repotown mcp`). Running a study never mutates the active simulated town.

Use `/studies workshop` for a synthetic, isolated turn. Preview the fixed
product test workflow with `/studies workshop tests prTests` or an issue
workflow with `/studies workshop notes actions`. Neither installs anything.
`/studies workshop {"week":3,"decisions":[{"week":2,"task":"notes","action":"actions"}]}`
replays those choices and opens the [Automation Workshop](design.md#author-an-enterprise-game).
The short commands start a human session. JSON traces default to `llm` unless
they specify `policy`, and the link preserves that attribution. Keep participant
evidence out of chat and links.

The Workshop result includes `checkpoint`. To continue, send `/studies
workshop` followed by JSON with that **object** and an absolute `week`.
Add `"branch":{"task":"notes","action":"actions"}` to apply a legal
decision before advancing. Omit seed, settings and policy when resuming.
Use `/studies run deterministic-continuation` for paired examples; only
the synthetic Study runs, not the active city.

Supported `/studies` slash commands (with Tab completion on subcommands and study IDs):

```text
/studies
/studies list
/studies search security
/studies describe campaign-portfolio
/studies create my-study campaign-portfolio 7,19 4
/studies plan my-study
/studies run my-study
/studies runs
/studies status RUN_ID
/studies watch RUN_ID
/studies cancel RUN_ID
/studies resume RUN_ID
/studies results RUN_ID
/studies compare RUN_A RUN_B
/studies explain RUN_ID
/studies diagnose RUN_ID
/studies replay RUN_ID
/studies dashboard RUN_ID
/studies forecast
/studies optimize
/studies research
/studies twin
```

Use `/studies diagnose RUN_ID`, `./repotown studies diagnose RUN_ID --json`,
MCP `study_diagnose`, or **Inspect evidence** on the run dashboard to read
qualification dimensions, graph identity, limitations and remaining work
without starting trials. Browser-local snapshots are editable, not authenticated.
Unknown historical dependencies are not reconstructed from the current catalog.

Results, comparisons and explanations include applicable declared study and
measurement limitations. Measurement limitations follow only explicitly
declared dependencies; their source, scope and applicability remain visible
in the reply and the card's **Study setup & assumptions**. Comparisons and
explanations label limitations on guardrails evaluated alongside selected
metrics and on implicit decision inputs. Server-backed runs use their recorded
metric graph. Older or imported manifests without a supported graph-provenance
version show a warning; only recorded edges are used, without inferring missing
dependencies. Missing recorded limitation
declarations are reported separately from an explicitly empty list.

In connected Clover chat (`--copilot-sdk`), you can also ask in natural
language — for example: *"What studies can I run about automation costs?"*,
*"Run the campaign portfolio study"*, *"Use ten seeds and stop after five
minutes"*, *"Compare this with my previous run"*, or *"Explain why the model
abstained"*. Clover uses registered study tools, maintains lightweight
conversation context (current study, draft, active and previous runs,
reference arm, selected metrics, remaining budget), and renders interactive
study cards in place with **Run**, **Stop**, **Resume**, **Compare**,
**Inspect**, **Explain**, **Open dashboard**, **Replay**, and **Export**
actions while you continue playing and chatting.

When an advanced operation requires a checkout CLI environment, Clover
explains the boundary and provides a reproducible `./repotown studies ...`
command (for example `./repotown studies forecast review --optimize`).
See `spec/empirical/studies.md` for CLI/MCP equivalence, scientific decision
states (`supported`, `rejected`, `inconclusive`, `insufficient-evidence`,
`abstain`), and provenance limits.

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
