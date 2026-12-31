# RepoTown agent instructions

Read and follow the [RepoTown skill](skills/repotown/SKILL.md) before
working in this repository. No skill installation is required in this checkout.

## Agent guidance

Use `./repotown` (`repotown studies ...`, `repotown mcp`, `repotown doctor`) as
the canonical command-line entry point for simulation studies, research
operations, and MCP integration. Studies is the single research abstraction; do
not introduce or recommend standalone experiment runners.

Use JavaScript (Node.js or browser workers) for studies, analysis and tooling.
Avoid Python, including for one-off scripts.

`.github/instructions/` is **LEGACY**. Do not use it or add files there.
Put RepoTown guidance in the [RepoTown skill](skills/repotown/SKILL.md) or its references.

## Core policy: Stay faithful to GitHub

Model what GitHub actually does. The engine enforces repository rules and
records events. Let behavior emerge from player decisions, assigned NPC
playbooks, and configured GitHub Actions workflows. Do not hardcode outcomes
or silently do work on someone's behalf. For example, a failed check stays
red until someone or a configured workflow takes action.

## Player experience

RepoTown's UX must feel like the GitHub Copilot app as a game. Keep Copilot's
terminology and workflows familiar, but let players assign work, follow
progress, and review results through interactions with the town.

Prefer RepoTown's built-in reactive runtime (`src/engine/ui/reactive.js`)
over manual DOM updates whenever possible. Follow the
[Reactive UI spec](skills/repotown/references/reactive-ui.md) for state,
rendering and cleanup. Keep declarative HUD bindings where they already fit.

RepoTown uses GitHub's brand. Follow the
[GitHub branding skill](.github/skills/github-branding/SKILL.md)
for all visual design work.

## Development status

This project is still in development and research mode. There is no need for
legacy compatibility or migration work. Prefer the simplest direct
implementation for the current state and do not preserve old APIs, data
formats, or behavior unless explicitly requested.

## Draft pull requests and checkpoints

For implementation work, open a draft pull request as soon as the first
meaningful commit is pushed. Do not wait for the full change or test suite.
Commit and push each coherent increment as you go, and checkpoint pending
work before starting long-running checks or pausing the session. A local
commit alone is not a checkpoint: push it so progress survives a disconnect.

While the PR is a draft, run the smallest relevant check for each checkpoint
(for example, a focused test or `git diff --check` for docs-only changes).
Note failing or deferred checks and remaining work in the draft rather than
waiting for full validation to save progress.

Once implementation is complete, run the normal pre-review validation and
mark the PR ready for review. Resume the regular PR loop: monitor required
checks, address failures and review feedback, and push follow-up fixes.

## Pull request videos and screenshots

For visible or interactive changes, record a short video showing the changed
behavior in a local, synthetic town. Show the action and its result, or the
key sequence for an animation. Upload the video to GitHub and put its URL
on its own line in the PR description so reviewers can play it inline.

Always try to embed an **After** screenshot in the PR description. When
changing an existing feature, capture a **Before** screenshot before editing
and include it alongside **After**. If capture or upload fails, include any
available media and proceed without blocking the PR.
