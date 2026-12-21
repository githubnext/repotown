# Clover chat command reference

Type `/help` for examples, `/controls` for keyboard shortcuts or `/skills`
to list enabled Copilot SDK commands and additional local skills. Without
arguments, these commands reply in the browser, even while Clover is
thinking. They send nothing to Copilot and use no credits. Adding text,
such as `/help with failing checks`, asks Clover through Fusion instead.

Typing `/` at the start of a message lists every available command and skill
with its description and kind. Skill descriptions come from the `description`
field in each `SKILL.md` frontmatter.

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
| `/studies` | Local player | List, create, run and share synthetic studies and inspect dashboards. |
| `/weather <clear\|rain\|storm\|auto>` | Operator (level 2+) | In a local simulated town, override the [weather](city.md#weather) or return control to the simulation. With simulated production, this also sets the airport's external stress. |

Enable **Settings → Preferences → Keyboard cursor** before using `/cursor`.
These commands run locally, leave focus in chat and never select items or start work.

Like Minecraft, commands have a minimum permission level. NPCs are regular
players (level 0): assigned chat templates can run `/list`, `/help`,
`/controls` and `/skills` locally. Commands that change the world require
operator level 2 or higher. Only the local player has operator privileges
(level 4). NPC commands never reach Copilot, local model downloads or checkout
skills.

## Studies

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
town. Pick a metric to compare arm means and individual observations.
`/studies dashboard ID` reopens saved results without running again.
Use **Study details and downloads** to export the entry or results.
The share link includes the design, not your results, town or chat. A recipient
can inspect, register and run it independently. The browser registry is local
to this origin and separate from the CLI project registry. No Copilot connection
is required.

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
