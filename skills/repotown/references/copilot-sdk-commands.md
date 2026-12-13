# Copilot SDK built-in slash commands

This reference covers 18 built-ins and three aliases reported by
`@github/copilot-sdk` 1.0.34 in RepoTown's isolated session configuration.
It excludes configuration, memory, workspace and permission commands.

**Only `/review` and `/plan` are enabled by default in the
[Clover console](city.md#clover-console).** Pass `--copilot-sdk-research`
with `--copilot-sdk` to enable the built-in `/research` command. Clover
adapts these commands to her read-only tools. Research uses repository
evidence rather than the open web. Clover reviews changes herself instead
of starting a subagent. Plans appear in the console for approval instead of
being written to disk. Local console commands and skills, including the
bundled `/research` skill, are separate. Unknown commands are rejected
before starting a Copilot session.

The tables describe the SDK's default behavior, not Clover's adaptations.
**While busy** means the SDK allows the command during an active agent
turn. Aliases appear after the primary name. The SDK marks the topic for
`/research` as required.

## Code and research

| Command | Purpose and input | While busy |
| --- | --- | --- |
| `/blame` | Trace the history of a piece of text, pull request or commit using Git blame and linked Copilot sessions. | No |
| `/init` | Initialize repository instructions with optional guidance. `suppress` stops suggestions to initialize this folder. | No |
| `/plan` | Describe a task to get an implementation plan before coding. | Yes |
| `/research` | Investigate a required topic using GitHub search and web sources. | No |
| `/review` | Ask the code review agent to analyze changes, optionally with extra instructions. | No |
| `/security-review` | Review staged and unstaged changes for security issues, or the branch diff if the working tree is clean. Accepts additional instructions. | No |

## Automation

| Command | Purpose and input | While busy |
| --- | --- | --- |
| `/after` | **Experimental.** Schedule a prompt or skill once in this session. Supply a delay followed by the prompt. | Yes |
| `/autopilot`, `/goal` | Toggle autopilot, choose `on` or `off`, or give an objective. `--max-ai-credits <N>` sets an optional credit limit. | Yes |
| `/every`, `/loop` | **Experimental.** Repeat a prompt or skill in this session. Supply an interval followed by the prompt. | Yes |
| `/fleet` | Give a prompt to run work in parallel across subagents. | No |

Of the commands listed here, `/blame`, `/chronicle`, `/plan`, `/research`,
`/review` and `/security-review` are eligible targets for `/after` and
`/every`. The SDK resolves the command each time the schedule fires.

## Sessions and context

| Command | Purpose and input | While busy |
| --- | --- | --- |
| `/chronicle` | Explore session history with `standup`, `search`, `tips` or `cost-tips`. `improve` suggests instruction changes; `reindex` rebuilds the history index. | No |
| `/compact` | Summarize conversation history to free context space. Optionally describe what to preserve. | No |
| `/context` | Show tokens used by instructions, tools and messages, plus remaining space and the buffer for replies and compaction. | Yes |
| `/remote` | Show or change remote control from GitHub web and mobile: `show`, `on` or `off`. | No |
| `/rename` | Give the current session a new name. | Yes |
| `/session`, `/sessions` | Inspect or manage the session: `info`, `checkpoints`, `files`, `plan` or `rename`. | Yes |
| `/share` | `link` shares the session through GitHub and returns a link. `off` stops sharing with repository readers. | Yes |
| `/usage` | Show session usage metrics and statistics. | Yes |

## Checking another SDK version

Read the full catalog from an initialized SDK session. Listing commands
does not execute them. Filter on `kind` to exclude skills and client commands:

```js
const { commands } = await session.rpc.commands.list();
const builtins = commands.filter(command => command.kind === "builtin");
```
