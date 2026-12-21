### Action extensions suggest the next step; the player still decides and sends {#ext-actions}

#### Notes

illustrative

#### Summary

A synthetic town, demo/ship-desk, on a paused clock holds three open issues, two pull requests that close two of them (#11 failing checks with floor health 48, #12 passing), a failing CI run #301, an Issue triage agent factory and a Triage inbox work queue with three crates (two with a target, one without), and two residents. Two variants share data and seed. Without shows RepoTown's built-in next steps, clicks, issue drafts, session drafts, queue and crafting tables; With extension adds one manifest, chosen by one of seven tabs. Deck buttons drive the town the way a player would and print what appears.

actions adds Show the issue it fixes (inspect.closes, inspector and search results), which follows PR #11 to issue #4 with Back to PR and also appears on each row of the pull requests list, and Draft session: Diagnose without editing (session.create, Clover and inspector), visible on every pull request but disabled where checks pass; in Clover the alias "why" finds it. interactions makes a click centre a building without opening it and Ctrl+click inspect instead of opening a link; the tooltip hint changes from Alt-click to Ctrl-click. issue.templates prefills new-issue drafts: Repair CI on main with steps-to-reproduce body, bug and help wanted labels and Copilot as assignee for the failing run; Harden … for the low-health pull request; Pair with Ada for a resident. Once the run passes the built-in Investigate run draft returns. session.prompts, session.context and session.review turn issue #4 into a human-directed handoff: Plan a fix before coding opens a draft with the goal, a Limits row and a Fixed by row above the editable message "Investigate Login fails on Safari 17 in demo/ship-desk (#4). Propose a plan and wait for my approval before changing files."; the built-in Create agent session gets the unscoped message instead. Nothing is sent until the player presses Start session; the session is simulated, and when it completes the lab shows Before approving with the issue's original state. queue.cards rewrites crate subtitles to name the target (or say the factory default applies) and queue.review adds a Before dispatch row and the position; dispatch and cancel stay with the host. craft.recipes adds an agentic recipe (Ask for details) and an Actions recipe (Manual checks); crafting.tabs renames Recipes to Team and moves it first and renames Network to Access after Craft. Applying the recipe changes the factory without starting a run. clover.projections asks Clover's reviewer for developer-level, detailed summaries of future extension proposals; the summary itself needs the Copilot SDK, so the deck only reads the setting.

Gaps:
- No viewer API opens a simulated lab or performs an item click; the deck activates the town's keyboard Buildings list rows instead.
- Clover's extension summary (clover.projections) needs live Copilot SDK mode and is not shown.

#### Keywords

extensions, contributes, actions, next steps, inspect.closes, session.create, placements, when, enablement, aliases, Clover, inspector, interactions, itemClick, ctrlClick, centerOnly, inspect, issue.templates, issue draft, healthBelow, session.prompts, session.context, session.review, forAction, human-directed, simulated session, queue.cards, queue.review, work queue, crate, craft.recipes, recipe, crafting.tabs, crafting table, clover.projections

#### Captions

- An extension can suggest what to do next. Does that mean it can start work on its own?
- No. It adds choices: a step that follows PR #11 to the issue it fixes, or a session draft that is disabled while checks pass. Clicks can stay calm too, centring without opening.
- What does a session draft look like?
- For issue #4 it shows the goal, a Limits row and the linked PR, above a message you can edit. Only that message is sent, and only when you press Start. When the simulated work is done, the lab shows what to check before approving.
- And the rest of the workshop?
- Issue drafts arrive pre-written for a failing run, crates say what they are for, the crafting table gains team recipes and renamed stations, and Clover can review proposals in more detail. Every step still waits for the player.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/ship-desk (paused clock): issues #4 (bug, assigned), #5, #6; PRs #11 (failing checks, health 48, closes #4) and #12 (passing, closes #5); CI run #301 failing; agent factory Issue triage; work queue Triage inbox with crates for #4, #5 and one without target; residents Ada and Bo. Variants: Without and With extension (one manifest per tab)."},
  {"type":"table","caption":"Contribution points shown on this slide","columns":["Point","What the With town adds","Interaction","Status"],"rows":[
    ["actions","Show the issue it fixes (inspector, results); Draft session: Diagnose without editing (Clover, inspector; disabled when checks pass; alias why)","Inspect PR #11 and #12; follow the relation; open Clover; filter; open the PR list","implemented"],
    ["interactions","Click centres only; Ctrl+click inspects","Click PR #12 twice; Ctrl+click; read hint","implemented"],
    ["issue.templates","Drafts for failing run, low-health PR, person","Draft about run #301, PR #11, Ada; fix the run","implemented"],
    ["session.prompts","Plan-scoped and general editable first messages","Open Plan a fix and Create agent session drafts","implemented"],
    ["session.context","Limits and Fixed by rows above the message","Open the drafts","implemented"],
    ["session.review","Before approving checklist with the original state","Start session, let it run, review","implemented, simulated session"],
    ["queue.cards","Subtitle names the target or the default","Open Triage inbox","implemented"],
    ["queue.review","Before dispatch and Position rows","Select crates 1 and 3","implemented"],
    ["craft.recipes","Ask for details (agent) and Manual checks (Actions)","Show recipes; apply","implemented"],
    ["crafting.tabs","Team recipes first; Network renamed Access after Craft","Open Issue triage table","implemented"],
    ["clover.projections","Developer audience, detailed summaries","Read Clover review style","implemented; summary needs live SDK"]]},
  {"type":"table","caption":"Issue #4 session draft","columns":["Variant / button","Context rows","Editable message"],"rows":[
    ["Without, Create agent session","Labels, Assignee","Work on issue demo/ship-desk#4."],
    ["With, Create agent session","Labels, Assignee, Fixed by","Work on Login fails on Safari 17 (#4) in demo/ship-desk. Keep the change small."],
    ["With, Plan a fix before coding","Goal, Labels, Assignee, Limits, Fixed by","Investigate Login fails on Safari 17 in demo/ship-desk (#4). Propose a plan and wait for my approval before changing files."]]},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.plan-first\",\"contributes\":[{\"id\":\"plan\",\"point\":\"actions\",\"action\":{\"title\":\"Plan a fix before coding\",\"command\":\"session.create\",\"placements\":[\"inspector\"]}},{\"id\":\"plan-draft\",\"point\":\"session.prompts\",\"view\":{\"kind\":\"issue\",\"state\":\"open\",\"forAction\":\"plan\",\"template\":\"Investigate {label} in {repo} (#{number}). Propose a plan and wait for my approval before changing files.\"}}]}"}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/view.js
code: src/engine/task-dialog.js
code: src/engine/queue-table.js
code: src/engine/editor.js
code: src/engine/ui/hud.json
code: src/engine/ui/registry.js
code: src/engine/ui/manifest.js
code: src/engine/ui/action-browser.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 66.7
scores: thesis 3, arc 1, focus 1, encoding 2, evidence 3, voice 2, memorability 2
fingerprint: 6a58d98194fd
rubric: 1
ranked: 2026-12-18
why: The editable draft makes player control concrete, but seven tabs bury that moment.
fix: Staged reveal: open the draft, edit its limits, then press Start; move other capabilities to a disclosure. Title: The extension drafts the handoff. You decide when to start.

