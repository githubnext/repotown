# RepoTown: Play GitHub

A playable field guide to synthetic towns, programmable inhabitants and community experiments.

### RepoTown {#title}

#### Notes

illustrative

#### Summary

RepoTown turns a repository into a living town: a game for playing GitHub, a programmable software world and a research environment for developer communities. Watch the residents at work in the live zen-mode preview, where the camera follows each story, or select Play to open the full game.

#### Keywords

isometric town, repository visualization, playbooks, NPC developers, simulation, pull requests, issues, checks, zen mode, story camera, play, full game

#### Captions

- So what are we actually looking at here, a dashboard with buildings?
- It's a real, playable town. Every issue, pull request and check in this made-up repository becomes a place, and the residents walk around doing the work.
- And nobody is steering them right now?
- Right, each resident runs a starter playbook, so they investigate failing changes, review, code and repair on their own while we talk.
- And when I want to try it myself?
- Hit the big green Play button. It opens the full game right here, no setup.

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/manifest.js
code: src/engine/debug.js
docs: README.md
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 63.2
scores: thesis 2, arc 1, focus 2, encoding 2, evidence -, voice 2, memorability 3
fingerprint: e3d641738769
rubric: 1
ranked: 2026-12-18
why: The live town makes PR review tangible, but three equal promises leave no single reveal before Play; narration does not point to the review.
fix: Spotlight Cy reviewing PR #104 before cueing Play. Title: Watch a town resident review a pull request.

### A game to play GitHub {#band-play}

#### Summary

Pick a place, assign an issue and decide what to do with the result.

#### Keywords

A game to play GitHub, RepoTown, chapter

#### Captions

- How do you play a repository?
- Pick a place, assign an issue and decide what to do with the result.

#### Rank

total: 57.9
scores: thesis 2, arc 2, focus 1, encoding 2, evidence -, voice 2, memorability 1
fingerprint: f1c49cc86301
rubric: 1
ranked: 2026-12-18
why: The full agenda buries the chapter's first move.
fix: Mute global navigation and foreground find, assign and review. Title: Pick an issue plot and choose who builds it.

### A repository becomes a town you can explore, select and inspect {#play-github}

#### Notes

illustrative

#### Summary

RepoTown maps each GitHub object to a place in a town, so players explore the map, select an item to centre it and inspect it for details.

#### Keywords

isometric city, camera controls, pan, zoom, rotate, keyboard shortcuts, Town Hall, zoned plot, construction, resident, details dialog, building list

#### Captions

- So where does someone start when they open their repository as a town?
- With the map itself. The repository is the plaza and Town Hall, open issues are plots marked out for future work, and pull requests are buildings going up.
- And the people who work on it?
- They walk around as residents, heading to whatever they're touching. You drag and scroll to look around, click something to centre on it, and click again to read its details.

#### Reading


[
  {"type":"text","text":"A small synthetic town with three issues, two pull requests, one CI run and two residents. Each card selects and centres its item; Inspect opens the item's details."},
  {"type":"table","caption":"GitHub concept to town object","columns":["GitHub","Town"],"rows":[["Repository and default branch","Town Hall (icon shows default-branch CI)"],["Issue","Zoned plot"],["Pull request","Construction scaled by lines changed"],["Person","Resident who walks to their work"],["Actions run","Factory"],["Deployment","Airport"],["Release","Cargo boat"],["Agentic workflow","Farm or agent factory"]]},
  {"type":"table","caption":"How to play","columns":["Action","Controls"],"rows":[["Explore","Drag or arrow keys to pan; scroll or + and - to zoom; R and Shift+R to rotate; 0 fits the town"],["Select","Click an item to centre it; [ and ] step through buildings; Esc clears"],["Inspect","Click the centred item again, or press Enter"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/shortcuts.json
code: src/engine/view.js
docs: skills/repotown/references/city.md
docs: README.md

#### Rank

total: 74.2
scores: thesis 3, arc 2, focus 1, encoding 3, evidence 2, voice 2, memorability 2
fingerprint: dd4dded5a33b
rubric: 1
ranked: 2026-12-18
why: The full legend and shortcut list compete with the first click.
fix: Highlight one issue plot before showing the legend. Title: Click an empty plot to see what needs building.

### People, Copilot agents and automation share one town, and people stay in charge {#play-residents}

#### Notes

illustrative

#### Summary

Human residents, Copilot agent sessions and automated workflows work side by side in one town, and only human reviews let agent pull requests merge.

#### Keywords

NPC residents, playbooks, delegation, coding agent, R&D lab, task agent, agentic workflow farm, Actions factory, safe outputs, human oversight, sponsor, simulated clock

#### Captions

- So who actually lives in this town: people, bots, or both?
- Both. Residents pick up issues and reviews on their own, one of them hands issues to Copilot, and a scheduled workflow farms new issues in the background.
- If Copilot is writing pull requests, who decides what ships?
- The people do. Every agent pull request has a human sponsor who briefs and verifies it, and it only merges after residents approve it.
- And I can watch that happen without waiting all week?
- Run the clock or jump a day, and you can see the labs, the farm and the reviews move in step.

#### Reading


[
  {"type":"text","text":"A synthetic town with three residents on starter playbooks, one queued simulated Copilot session lab, a scheduled agentic workflow farm, an issue-labeling workflow and a running CI factory. Run the clock or advance an hour or a day to watch the work move."},
  {"type":"table","caption":"Who does what","columns":["Actor","In town","Role"],"rows":[["Human resident","Walking resident running playbooks","Codes, reviews; approvals merge pull requests"],["Supervisor resident","Resident with the delegate playbook","Briefs Copilot on an issue, steers and verifies the result"],["Copilot agent session","R&D lab with a walking task agent","Opens pull requests a resident sponsors; never reviews or merges"],["Automation","Farm (scheduled agentic workflow) and factory (Actions run)","Reacts to triggers and ships only declared safe outputs"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/model.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 69.7
scores: thesis 2, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 5a995b577bae
rubric: 1
ranked: 2026-12-18
why: The PR counter moves before the human approval point lands.
fix: Show a before and after from Copilot's draft to a resident's approval; define playbook when needed. Title: Copilot opens the PR; a resident decides if it ships.

### One issue becomes a merged pull request through stages you can watch and steer {#play-loop}

#### Notes

illustrative

#### Summary

The player assigns an issue to Copilot or lets a resident claim it, then chooses who reviews the pull request. By default, the town merges after approval if checks pass or none are reported.

#### Keywords

gameplay loop, issue to merge, assign to Copilot, coding agent, draft pull request, CI checks, code review, approval, auto-merge, Code an open issue, Review open PRs, Repair findings, edit issue, paused clock, step through

#### Captions

- Walk me through one piece of work, start to finish. Where does it begin?
- With an issue staked out as an empty plot. You hand it to Copilot, or let a resident's playbook claim it, and someone walks over to start.
- Then the pull request starts going up as a building?
- Yes. Copilot opens a draft and marks it ready, or Ada edits simulated files on a branch and opens a pull request. This town has no pull request workflow, so a resident can review without waiting for CI.
- And who presses merge?
- Nobody has to. By default, checks must pass if present. Once a resident approves here, the pull request merges, the issue closes and the building lights up.

#### Reading


[
  {"type":"text","text":"A synthetic town with one open issue and two residents on a paused clock. Each step runs simulated time until the next stage of the loop and selects the item involved. Two variants: the player assigns the issue to Copilot, or a resident's Code playbook claims it."},
  {"type":"table","caption":"Stages of the loop and the player's move","columns":["Stage","What the town shows","Player's move"],"rows":[["Issue","A zoned plot: planned work","File issues with I or a free lot's build menu"],["Assign","Copilot's coding agent, or a resident, walks to the plot","Edit issue and set the assignee to Copilot, or give a resident the Code an open issue playbook"],["Build","Copilot opens a draft, or Ada edits simulated files on a branch and opens a pull request linked to #7","Select it to follow progress; comment on the issue"],["Checks","The PR is open for review. By default, checks must pass if present. This town has no PR workflow.","On failure, enable Investigate failing PRs or Repair findings"],["Review","A resident arrives at the construction to review the PR","Choose reviewers with the Review open PRs playbook"],["Merge","After approval the PR merges, closes #7 and lights up the building","Automatic in this synthetic town; a Merge button exists only for a live repository"]]},
  {"type":"text","text":"In this synthetic town, merging closes linked issue #7 as completed but does not ship a release."}
]

#### Evidence

verified: 3b008ec48f019377230ba559a3e97340ac3dcc0a 2026-12-13
code: src/engine/actions.js
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/manifest.js
code: src/engine/issue-form.js
code: src/engine/view.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 95.5
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: f5e64131162a
rubric: 1
ranked: 2026-12-18
why: The lit building pays off the loop; narration explains why this town merges without CI.
fix: Spotlight one player decision per stage in the process diagram. Title: Assign an issue and watch it become a building.

### Every town here is simulated; your repositories change only after you opt in {#play-modes}

#### Notes

illustrative

#### Summary

Every start in the deck is a simulation in the browser that makes no GitHub repository changes, and Zen only watches. Sharing a simulated city, a separate signed-in hosted simulation, reading a public repository and following your own through a local server are opt-in modes. Ordinary writes need single-player --city-write, whose first write in each tab asks "It's for real!"; separately, a room presenter with --city-tasks can start a Copilot cloud task, which opens no pull request, then choose Create draft PR once its branch is ready.

#### Keywords

ways to play, zen mode, story camera, watch only, simulated town, levels, creative mode, config URL, synthetic repository, public repository picker, read-only, city-read, for real mode, city-write, It's for real, multiplayer, room, presenter, city-tasks, hosted sign-in, GitHub App OAuth

#### Captions

- If I open a town here and merge a pull request, does anything change on GitHub?
- No. Every start here is a simulation in your browser. Zen only watches, like a camera crew, and nothing it films is saved or written to a repository.
- Then how does my real repository, or my friends, get into a town?
- You opt in. Friends can share a simulated city, the picker reads a public repository and a local server follows yours. Ordinary writes need --city-write, and the first in each tab asks "It's for real!"
- And nothing else can write?
- One separate path: with --room --city-tasks, the presenter can start a Copilot cloud task, then choose Create draft PR once its branch is ready. Phones in the room can do neither.
- So where do I start?
- Right here. Zen replays its opening shot: Team 1 triaging issue #5. Select Zen any time to see it again; nothing on this page changes a repository.

#### Steps

- Server simulations stay unchanged: --multiplayer shares a simulated city (synthetic by default), --room lets phones join the presenter city and --hosted is a separate signed-in simulation.
- Read column: the repository picker reads a public repository anonymously; --city-read follows your repository through the server's gh. A static page cannot write.
- Written column: --city-write makes ordinary writes, and the first in each tab asks "It's for real!". Separately, with --room --city-tasks only the presenter can start a Copilot cloud task, then choose Create draft PR once its branch is ready.
- Release: back to Zen. Its story camera replays the opening shot, Team 1 triaging issue #5; select Zen any time to replay it. Nothing here changes GitHub.

#### Reading

deck

#### Visualization

slide-type: diagram
techniques: table, illustration
composition: juxtaposed
animation: progressive-reveal
devices: highlight, direct-labels
continuity: From the loop a player steers in one simulated town to who may change a real repository, then to what agents may send, merge and spend.

#### Evidence

verified: 5811f29db8b90866ce77181f53bc9b60ce93a10a 2026-12-18
code: src/runtime/serve.mjs
code: public/play.js
code: public/levels.js
code: public/examples/index.js
docs: README.md
docs: skills/repotown/references/city.md
docs: skills/repotown/references/room.md
docs: skills/repotown/references/hosted-auth-spec.md
docs: skills/repotown/references/city-server-spec.md

#### Rank

total: 75.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: a219f33440c8
rubric: 1
ranked: 2026-12-18
why: Recorded and live Zen shots make simulated triage tangible and captions explain the opt-in boundary, but the peak is a small badge in a dense matrix.
fix: Show one simulated action stopping at the GitHub boundary, separate Start cloud task from Create draft PR, and move the flag inventory to Reading.

### Agents propose; you decide what is sent, what merges and what it may spend {#play-oversight}

#### Notes

illustrative

#### Summary

A paused synthetic town with five pending decisions opens the real dialogs where the player briefs Copilot, assigns work, sees an agent pull request wait for human approval, caps workflow spending and sets residents' playbooks.

#### Keywords

human in the loop, oversight, agent session, task dialog, editable prompt, assign to Copilot, sponsor, human approval, AI Credits, max-ai-credits, max-daily-ai-credits, budget, playbooks, paused clock, It's for real

#### Captions

- If agents can write code here, where do I actually get a say?
- At every decision. Brief Copilot opens a draft prompt you can rewrite, and nothing runs until you press Start session.
- And Copilot's pull request just merges itself?
- No. It stays blocked until a developer approves, and Ada sponsored it, so she can't. Jump a day and Bo reviews and approves it.
- What stops a workflow from burning through credits?
- Its limits. Each run and each day has an AI Credits cap, the town has a monthly budget, and on a real repository your first write still asks "It's for real!"

#### Reading


[
  {"type":"text","text":"Synthetic town demo/ferry on a paused clock with a Copilot pull request sponsored by Ada, two open issues, a scheduled agentic workflow capped at 20 AI Credits a day and two residents on the review playbook. Each card opens the real dialog for one decision; advancing a day lets Bo approve the pull request."},
  {"type":"table","caption":"Agents may / Only you decide","columns":["Agents may","Only you decide"],"rows":[["Suggest a session prompt you edit","What is sent and who works on it"],["Open pull requests from work you start, assign or schedule","What merges: a human approves, never the sponsor"],["Spend AI Credits within your caps","Budgets, caps and residents' playbooks"],["Write only through declared safe outputs","When time runs, and each live write (asks \"It's for real!\", live mode only)"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/task-dialog.js
code: src/engine/view.js
code: src/engine/issue-form.js
code: src/engine/workflow.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 62.1
scores: thesis 3, arc 1, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: 8b7f4c9e575f
rubric: 1
ranked: 2026-12-18
why: Five cards and two lists compete, and the build ends on inventory instead of the promised approval.
fix: Show the sponsor unable to review, then advance to the other reviewer's approval. Title: Copilot opens the PR, but its sponsor can't approve it.

### Pin one pull request and a 48-resident crowd becomes one story you can follow {#play-big}

#### Notes

illustrative

#### Summary

One generator and one seed build the synthetic town demo/metro at 6, 20 or 48 residents on a paused clock, and the backlog and agent options grow with it. The point is finding one thing in the crowd: select paging, a pull request Copilot opened with passing checks, and a ring, leader line and camera framing keep it in sight while every resident talks at once. A second pin marks the resident who walks over to review it, and the pin is still on paging when the review is received. In recorded runs with the same 7.2-minute clock steps, the review was first observed at the 14:02 step at every size; that is one run of one pull request, not a throughput result.

#### Keywords

busy town, crowd, find one thing, pin, leader line, residents, select, follow one pull request, camera framing, Copilot pull request, review playbook, reviewer, approved, merge, paused clock, same seed, recorded runs, synthetic town, simulated

#### Captions

- Forty-eight residents are about to start on twenty-three issues. Once they all get talking, where am I supposed to look?
- At one thing you choose. Select paging, a pull request Copilot opened, before the day starts. A ring pins it and the camera holds it.
- Then the whole crowd comes out talking. Can I still find it?
- Look for the ring and the leader line: they stay on paging, and a second pin marks the resident who walked over to review it at 10:40.
- And it is still pinned when the review comes in?
- Yes. By the 14:02 step the review was received, approved, and paging merged. Our six- and twenty-resident runs showed the same times, one run each, not a throughput result.

#### Steps

- The clock runs to 10:40: the crowd is out and talking, the ring and leader line still find paging, and a second pin labels the resident who came to review it.
- Peak: the clock runs to 14:02 and paging is still pinned when its review is received, approved; a footnote records the 6- and 20-resident runs.

#### Reading

[
  {"type":"text","text":"Synthetic town demo/metro, generated with seed play-big at three sizes on a paused clock that starts Monday 09:00. Each step runs simulated time in fixed 7.2-minute slices until the followed pull request, paging (opened by Copilot, checks passing), reaches its next moment. Times are the first slice boundary at which each event was observed in the town's event log (npc:arrived at paging, pull:reviewed), not exact event times. Every count comes from the simulation, not from GitHub."},
  {"type":"table","caption":"Following paging (recorded runs, same seed and clock steps; first observed)","columns":["Residents","Reviewer (pull:reviewed)","Reviewer at paging","Review received (approved), paging merged"],"rows":[["6","d3","Mon 10:40","Mon 14:02"],["20","d3","Mon 10:40","Mon 14:02"],["48","d27","Mon 10:40","Mon 14:02"]]},
  {"type":"text","text":"One run of one pull request per size. It shows that you can find and follow a single pull request in a busy town; it is not a measure of how size affects review time or throughput."},
  {"type":"table","caption":"Generated town per size at 09:00","columns":["Residents","Issues (open)","Pull requests (open)","Agentic workflows","Copilot session labs","Deployments","Releases"],"rows":[["6","5 (5)","3 (3)","2","1","2","2"],["20","12 (11)","8 (7)","3","2","2","2"],["48","26 (23)","17 (14)","3","2","2","2"]]}
]

#### Visualization

slide-type: data
techniques: map, timeline
composition: juxtaposed
animation: staged-transition
analytical-intent: temporal
narrative-pattern: overview-to-detail
devices: highlight, annotation, direct-labels
continuity: From who decides what agents send and merge to finding and following one of those pull requests in a crowded town; next, the field guide to everything else on screen.

#### Evidence

verified: 81999c5d0a548bd064a63d1f607a7a88c4dc02b2 2026-12-18
code: src/engine/playbooks/simulation.js
code: src/engine/view.js
code: src/engine/debug.js
code: public/play.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 87.9
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 2, voice 2, memorability 3
fingerprint: c410a5e5f12c
rubric: 1
ranked: 2026-12-18
why: The empty-to-busy map makes the pin's value clear before the merge, distinguishing this slide from play-loop's issue-to-merge walkthrough.
fix: Label times as first seen at clock steps, avoid implying all 48 residents work on the issues, and enlarge the timing caveat.

### The world of RepoTown {#band-world}

#### Summary

Select a building, follow its streets and check the details against the field guide.

#### Keywords

The world of RepoTown, RepoTown, chapter

#### Captions

- What does each lot stand for?
- Select a building, follow its streets and check the details against the field guide.

#### Rank

total: 66.7
scores: thesis 1, arc 2, focus 2, encoding 3, evidence -, voice 3, memorability 1
fingerprint: b806d9505858
rubric: 1
ranked: 2026-12-18
why: The numbered cards orient readers but the heading names a section, several cards clip, and there is no standout invitation.
fix: Use visual hierarchy to feature one entry card. Title: Start with an issue plot, then follow its pull request.

### Explore the repository one district at a time {#world-guide}

#### Notes

illustrative

#### Summary

Explore issues, pull requests, automation, shipping and residents in five focused views of the same repository.

#### Keywords

field guide, legend, building catalog, issue plot, construction, feature stack, factory, agent factory, farm, R&D lab, data center, crate stack, work queue, airport, deployment, Shipyard, release, prerelease, dependency boat, Dependabot alert, code scanning hazard, Town Hall, crafting table, playbook, resident

#### Captions

- So if I open a repository as a town, what am I actually looking at?
- Every piece of the repository gets a building. Issues are zoned plots, pull requests are constructions, and Actions runs are factories with smoke when they're busy.
- And the automation and shipping side?
- Agentic workflows run factories or farms, Copilot sessions work in labs, releases launch from the Shipyard and dependencies dock as cargo boats on the river.
- How do I learn which shape means what?
- Pick any card in the guide and the town centres on the real building, with its config field alongside, so the legend and the world are the same thing.

#### Reading


[
  {"type":"text","text":"Each tab shows one district. Pick a card to centre its example on the paused map."},
  {"type":"table","caption":"Field guide","columns":["Building","Represents","Config"],"rows":[
    ["Zoned plot","Issue (open, completed, not planned)","data.issues[].state, closeReason"],
    ["Hazard plot","Code scanning alert (open, fixed, dismissed)","data.codeScanning[]"],
    ["Construction","Pull request (draft wireframe, approval barrier, conflict, merged, low health, rubble)","data.pulls[]"],
    ["Construction stack","Feature: PRs stacked in dependency order","data.features[] + pulls[].feature"],
    ["Town Hall","Default branch and CI","data.branch"],
    ["Factory","Actions run","data.runs[]"],
    ["Agent factory / farm / R&D lab","Agentic workflow / scheduled issue-filing workflow / Copilot agent session","data.agents[] (lab: true for labs)"],
    ["Data center","Repo memory branch","data.memories[]"],
    ["Crate stack","Work queue","data.queues[]"],
    ["Airport","Deployment environment","data.deployments[]"],
    ["Shipyard dock","Release or prerelease","data.releases[]"],
    ["Cargo boat","Dependency (healthy, outdated, alert)","data.dependencies[]"],
    ["Residents and walkers","People and coding agents","data.people[]"],
    ["Crafting table","Playbook","config.playbooks[]"]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/catalog.js
code: src/engine/model.js
code: src/engine/layout.js
code: src/engine/playbooks/tiles.js
code: src/engine/ui/hud.json
code: src/engine/ui/planetariums.js
docs: skills/repotown/references/city.md

#### Rank

total: 71.2
scores: thesis 3, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: d4805d0d8831
rubric: 1
ranked: 2026-12-18
why: Five district tabs, a card grid, config and a Clover caveat compete with the first click.
fix: Use progressive disclosure with one issue card centering its real plot. Title: Pick an issue card to find its plot in town.

### Every state of a work item has a look you can read from across town {#world-work}

#### Notes

illustrative

#### Summary

Issues, pull requests, features and code scanning alerts each draw their state into the building, so a state ladder of cards selects the real entity in a synthetic town, and a second town steps one pull request from draft to merged.

#### Keywords

issue plot, assigned, not planned, code scanning hazard, draft wireframe, approval tape, checks running, checks failing, merge conflict, merged lit windows, low health cracks, rubble, PR size, feature stack, planned, building, blocked, shipped, closes, related work, state ladder

#### Captions

- How can I tell what state a pull request is in without opening it?
- The building shows it. Drafts are wireframes, open work has a crane, amber tape means it's waiting on approval and a red cross means a conflict.
- What about issues and security alerts?
- Issues are zoned plots: stakes when open, cones and a trailer once assigned, a check when completed. Code scanning alerts are hazard pads with barriers until they're fixed or dismissed.
- And when one pull request moves along?
- Step it through and watch: the walls go up when it's ready, a red light flags failing checks, the tape comes off on approval and the windows light up when it merges.

#### Reading


[
  {"type":"text","text":"Each tab isolates one kind of work. Pick a state card to centre its example on the paused map."},
  {"type":"table","caption":"Work item states","columns":["Kind","State","Drawn as","Config"],"rows":[
    ["Issue","Open","Survey stakes on a zoned plot","issues[].state"],
    ["Issue","Assigned","Cones and a site trailer","issues[].assignees"],
    ["Issue","Completed / not planned","Purple check / grey slash","issues[].closeReason"],
    ["Pull request","Draft","Wireframe of its design","pulls[].state: draft"],
    ["Pull request","Awaiting approval","Amber tape band","pulls[].approved: false"],
    ["Pull request","Checks running / failing","Roof light; failing adds ! to the sign","pulls[].checks"],
    ["Pull request","Conflict","Red band and cross","unmerged floor below in a feature"],
    ["Pull request","Merged","Lit windows, crane gone","pulls[].state: merged"],
    ["Pull request","Low health","Tinted walls, cracks below 50","pulls[].health"],
    ["Pull request","Closed in a feature","Rubble beside the stack","pulls[].state: closed"],
    ["Pull request","Size","Taller building for more lines","pulls[].size"],
    ["Feature","Planned / building / blocked / shipped","Empty lot / crane on top floor / blocked floor / all merged","features[] + pulls[].feature"],
    ["Code scanning","Open (by severity)","Red pad, barriers, beacons (taller for critical/high)","codeScanning[].severity"],
    ["Code scanning","Fixed / dismissed","Shield check / shield x","codeScanning[].state"]
  ]},
  {"type":"text","text":"The Watch one PR variant steps #61 through draft, ready for review, checks running, checks failing, checks passing, approved and merged. Checks change by a data update, as CI results arrive; ready, approve and merge are world actions. Pull requests link to issues through closes, and to other work through related links."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/render/buildings.js
code: src/engine/render/architecture.js
code: src/engine/architecture.js
code: src/engine/model.js
code: src/engine/render/atlas.js
code: src/engine/view.js
code: src/engine/workflow.js
docs: skills/repotown/references/city.md

#### Rank

total: 74.2
scores: thesis 2, arc 2, focus 1, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: 97b6548c8d39
rubric: 1
ranked: 2026-12-18
why: The wireframe-to-lit metaphor works, but eleven alternatives compete for attention and the frame ends on draft.
fix: Use a staged reveal of one PR through checks, approval and merge. Title: Watch one pull request go from wireframe to lit windows.

### Every inhabitant is a script or a playbook you can watch live {#world-people}

#### Notes

illustrative

#### Summary

Residents with Mona or Ducky avatars run scripts or take paid work from playbooks. Coding agents wear their engine's badge. Stationary residents show a clock when idle or paused and an action icon while working. Only parcel and error badges remain visible in transit. Pick a card to follow an inhabitant live, even while they walk.

#### Keywords

resident, Mona, Ducky, Maintainer, Contributor, coding agent, engine avatar, NPC script, patrol, wander, idle, reviewer, developer, greeter, guide, coder, agent, visits, playbook, town.code, town.review, walking, seated, standing, error, preparing, traveling, working, validating, off shift, stand-up meeting, speech bubble, buddies, team, author, sponsor, room player

#### Captions

- Who are all these little people walking around town?
- Residents and agents. Residents wear one of two avatars and default to Maintainer or Contributor; coding agents wear their engine's badge, like Copilot or Claude.
- What decides where they go?
- Either a built-in script, like a reviewer that walks to open pull requests and says the checks are red, or a playbook that offers a resident paid work such as coding an issue or reviewing a teammate's pull request.
- And how do I see what one is doing?
- Pick a card. The live readout follows that person’s movement, speech, playbook phase and shift. When they stop, a clock means idle or paused. An action icon means work. Hover over or select the worker to see the action and target.
- What about when they walk?
- They don't announce their destination. Routine hints disappear, but you can still see a parcel for a delivery or an X for an error.

#### Reading


[
  {"type":"text","text":"One synthetic town, demo/people, with six inhabitants. Each card selects one; the readout polls RepoTown.query npc for that person while the slide is shown. All activity is simulated."},
  {"type":"table","caption":"Inhabitants in the demo","columns":["Inhabitant","Avatar","Driven by","What you see"],"rows":[
    ["Ada","Mona","script reviewer","Walks to open PRs, approves green ones, says Checks are red or Shipped!"],
    ["Contributor (unnamed)","Ducky","default patrol script","Loops Town Hall and its visits #1 and #12"],
    ["Cy","Mona","playbooks town.code and town.review","Codes an issue, reviews PRs; author of #11; team search"],
    ["Dee","Ducky","playbook town.review","Reviews PRs; buddy of Cy; sponsor of Copilot PR #14"],
    ["Copilot coding agent","Copilot","script agent","Sits on its assigned issue #3"],
    ["Claude coding agent","Claude","script agent","Stands beside its draft PR #13"]
  ]},
  {"type":"table","caption":"States and indicators","columns":["Layer","Values"],"rows":[
    ["NPC state","walking, seated, standing (idle), error"],
    ["Playbook phase","preparing, traveling, working, validating; delegation adds brief, autonomous, redirect, ci, verify"],
    ["Paused","Off shift (outside weekdays 09:00 to 17:00), In a meeting (daily stand-up, 10:00 by default)"],
    ["Indicators","Speech bubbles, Heading to and Off to review lines, name tag on selection, seat cushion for seated agents"]
  ]},
  {"type":"text","text":"Also in the product: coder agents summoned when an issue is assigned to an engine, the guide script in lessons, and room players with their GitHub photos, which need live mode."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/scripts.js
code: src/engine/model.js
code: src/engine/catalog.js
code: src/engine/world.js
code: src/engine/debug.js
code: src/engine/view.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/table.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 43a8afdab879
rubric: 1
ranked: 2026-12-18
why: Six people, phase terminology and a query label compete with the live-inspection idea.
fix: Use a guided walkthrough of one resident taking and then working on a review. Title: Follow Cy from picking up a review to doing it.

### A green run is the start; the issue opens on arrival {#world-industry}

#### Notes

illustrative

#### Summary

Follow one synthetic farm, a scheduled agentic workflow, through a delivery. Its run turns green while the repository still has two open issues. A courier carries the create-issue output down the street, and the third issue opens only when it arrives, 1.6 game seconds later. A green run log says the job ran; to know what changed, check where the output lands.

#### Keywords

farm, scheduled workflow, agentic workflow, workflow run, safe outputs, create-issue, courier, delivery, open issues, paused clock

#### Captions

- The automation buildings hum while residents work. What does the farm actually produce?
- Issues, on a schedule. This run just went green, yet the repository still has two open issues.
- So a green check doesn't mean anything changed?
- Not yet. The issue is a crate on that courier. Follow it down the street; the count stays at two.
- And when it reaches the empty lot?
- The issue opens right there, and the count reads three, a gap of 1.6 game seconds when anything listing issues still saw two. So check where outputs land. Once automation hands off a change, is the service it reaches actually healthy?

#### Steps

- The farm's run succeeds and a courier leaves; still two open issues.
- The courier walks toward the empty lot; the count hasn't moved.
- The courier arrives and a third issue opens at its stop.
- The traced route shows the gap between a green run and a landed output, when readers still see two issues.

#### Reading

[
  {"type":"text","text":"SYNTHETIC recorded run, demo/industrial-district, seed industry, paused clock advanced in 0.05 game-second ticks. Replay the slide to recompute every value live."},
  {"type":"table","caption":"Recorded run · game seconds","columns":["Time","Farm run","Courier","Open issues"],"rows":[
    ["0","Not run yet","None","2"],
    ["20.4","Run 1 failed","None","2"],
    ["40.4","Run 2 failed","None","2"],
    ["60.4","Run 3 succeeded","Leaves carrying create-issue","2"],
    ["62.0","Still succeeded","Arrived; gone","3: Daily docs scout: report"]
  ]},
  {"type":"text","text":"A courier walks for 1.6 game seconds; its target lot is reserved but holds nothing until delivery. On GitHub, an agentic workflow's agent job finishes before a separate safe-outputs job creates the issue; the courier models that handoff. Later activity, such as triage of the new issue, is outside this slide."},
  {"type":"table","caption":"Optional field guide · other industry buildings","columns":["Building","Represents"],"rows":[
    ["Actions factory","GitHub Actions workflow run"],
    ["Agent factory","Agentic workflow: trigger, tools and safe outputs"],
    ["Farm","Scheduled workflow with create-issue or create-pull-request"],
    ["R&D lab","Copilot coding agent session"],
    ["Data center","Repo-memory branch; notes land when a courier arrives"],
    ["Crate stack","Work queue fed by enqueue outputs"],
    ["Dispatch mast","Orchestrator and worker roles"]
  ]}
]

#### Visualization

slide-type: diagram
techniques: map, timeline, big-number
composition: juxtaposed
animation: progressive-reveal
continuity: Move from residents at work to the automation that ships outputs, then to the service those outputs reach.

#### Evidence

verified: 59399e6d6004c22fc2675d586d4b73ccaca88677 2026-12-18
code: src/engine/world.js
code: src/engine/workflow.js
code: src/engine/view.js
docs: skills/repotown/references/city.md

#### Rank

total: 95.5
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: dde4144abc17
rubric: 1
ranked: 2026-12-18
why: The dual timeline and live courier establish that a green run does not open the issue until the crate arrives. The synthetic timing is labelled; busy map icons and repeated PDF text compete slightly with the reveal.
fix: Mute non-actor icons and label game-time units consistently. Title: A green run dispatches; the issue opens when the courier arrives.

### A green deploy can still leave an outage for the next shift {#world-airport}

#### Notes

illustrative

#### Summary

Step through a synthetic outage at a RepoTown airport. The tower keeps reporting a successful deployment while the runway closes, and the incoming on-call developer inherits the same open incident. Traffic and releases recover at different times.

#### Keywords

runway, control tower, successful deployment, service health, request traffic, on-call handoff, incident, release freeze, emergency fix, recovery

#### Captions

- The deployment went green. Would you call the service healthy and hand over the keys?
- Not before looking at the runway. The tower records what shipped; requests are now failing. The responder sees the outage one batch later.
- The shift just ended. Does the next responder get a fresh incident?
- Watch the number: it’s still incident one. The new responder inherits it and can send an emergency fix even while regular releases are paused.
- Traffic is back. Is that the all-clear to ship?
- Not yet. In this simulation, the incident closes before the freeze lifts. The release policy waits for four healthy readings instead of trusting the first one.

#### Steps

- The runway closes while the deployment still shows success.
- Aria gets paged and ordinary releases pause.
- Aria acknowledges incident #1.
- Ben takes over the same incident.
- An emergency fix ships while the service is still unavailable.
- Traffic returns before on-call sees a healthy reading.
- Incident #1 closes while the release freeze remains.
- Ordinary releases resume after four healthy readings.

#### Reading

[
  {"type":"text","text":"SYNTHETIC recorded run, demo/airfield, seed 29274. The fixed storm is pressure in the simulation, not real GitHub weather. The tower reports deployment status; the runway reflects request traffic. Replay the checkpoints in the slide or inspect the airport for live detail."},
  {"type":"table","caption":"Recorded run · simulated hours since the airport opened","columns":["Hour","Deployment and service","Incident #1"],"rows":[
    ["167","Deployment succeeded; service healthy.","Aria on call; no incident."],
    ["167.25","Deployment still succeeded; 900 of 900 requests failed.","On-call has not seen the failed batch yet."],
    ["167.5","Service unavailable.","Aria gets paged; ordinary releases pause."],
    ["167.75","Service unavailable.","Aria acknowledges #1."],
    ["168","Service unavailable.","Ben inherits #1 and investigates."],
    ["168.5","One emergency fix ships; service still unavailable.","Ben works #1 while ordinary releases stay paused."],
    ["169","Service healthy; the on-call view still shows the previous failed batch.","#1 remains open; releases stay paused."],
    ["169.25","Service healthy.","#1 resolves; releases stay paused."],
    ["170","Service healthy; 6,300 failed requests since the start.","Four healthy readings lift the freeze."]
  ]},
  {"type":"text","text":"The 6,300 failures are cumulative for this run, not the latest batch or a production benchmark. Deployment success, incident resolution and permission to resume releases answer three different questions."}
]

#### Visualization

slide-type: diagram
techniques: timeline, map
composition: juxtaposed
animation: progressive-reveal
continuity: Move from the automation that ships work to the service users receive, then to the links between work and releases.

#### Evidence

verified: 6ac53d56e09927b08c0efd62de0d246d293a3204 2026-12-18
code: src/engine/world.js
code: src/engine/production.js
code: src/engine/production-host.js
code: src/engine/playbooks/on-call.js
docs: spec/production-model.md

#### Rank

total: 89.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: 06b484118f87
rubric: 1
ranked: 2026-12-18
why: The live handoff swaps avatars but leaves incident continuity to text; the PDF shows the transfer but loses the tower and runway.
fix: Direct-label the airport in both versions: pin Incident #1 to the closed runway and move its ownership tag from Aria to Ben while the tower stays green. Title: The deploy stays green as the next shift inherits the outage.

### Related work runs along the streets, and releases sail between repositories {#world-links}

#### Notes

illustrative

#### Summary

RepoTown shows how work connects: Layers draw closing PRs, blockers, parent issues, mentions and run or agent targets as wires along the streets, the river carries dependency boats and Shipyard releases, and each repository becomes an island that boats sail between.

#### Keywords

related work, Layers, city layers, closing pull request, closes, blocked by, blocks, sub-issue, parent issue, mentions, feature stack, stacked PR, runs and agents, streets, walking routes, patrol, river, cargo boat, dependency, outdated, Dependabot alert, Shipyard, release, deployment airport, flows, extension, repository islands, repository map, world recipe URL, upstream, minimap, districts

#### Captions

- When one issue is waiting on another, how would I even notice that in a town?
- Turn on a layer. The blocker gets a wire running along the roads to the work it holds up, and sub-issues wire up to their parent.
- And pull requests that close issues?
- They get their own layer. Pick any building and its wires stay bright while the rest dim, so you can trace one chain without the noise.
- What about the code you depend on?
- That arrives by water. Dependencies are cargo boats on the river, releases leave from the Shipyard, and each repository is an island, so a release can sail across to the towns that use it.

#### Reading


[
  {"type":"text","text":"One live RepoTown with three synthetic variants. Every value is simulated."},
  {"type":"table","caption":"Variants","columns":["Variant","Town","What connects"],"rows":[
    ["Related work","demo/offline-mode","Epic #10 with sub-issues #11 and #12; #12 blocked by #13; PRs #21 and #22 close issues; #14 mentions #21; feature stack #23–#25 where #25 waits on #24; a CI run and a triage agent with targets. Slide toggles switch the built-in Layers: Closing PRs (3 wires), Blockers (2), Parent issues (2), Mentions (1), Runs and agents (2)."],
    ["Streets & river","demo/harbor","Two residents patrol fixed routes; healthy, outdated and alert dependency boats; Shipyard docks for a release and a prerelease; two deployment airports; an extension from the URL config adds layers that draw the deploy and publish flows."],
    ["Islands","demo/harbor on the repository map","The slide adds a simulated neighbour island that depends on demo/harbor; a boat carries release v2.3.0 to it. Keys: G map, E or Q next or previous island, Escape back to town."]
  ]},
  {"type":"text","text":"Use a world recipe to preload up to eight generated islands per map. This custom harbour uses the map to add a neighbour instead. Related work supports closes, blocks, parent and mentions, but not duplicate-of."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/related.js
code: src/engine/render/layers.js
code: src/engine/ui/layers.js
code: src/engine/islands.js
code: public/random-world.js
code: src/engine/mount.js
code: public/engine/modules/ui/hud.json
docs: skills/repotown/references/city.md
docs: skills/repotown/references/contributes.md

#### Rank

total: 78.8
scores: thesis 2, arc 2, focus 2, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: d8a4e2cc5677
rubric: 1
ranked: 2026-12-18
why: Selected wires and boats distinguish local and cross-repo links, but the last frame only tees up a crossing.
fix: Use semantic zoom from one blocker to a cross-island release delivery. Title: Trace a blocker by road and a release by river.

### Move a developer without moving their work {#world-portal}

#### Notes

illustrative

#### Summary

The repository portal lets simulated towns share developers while work and playbook assignments stay local.

#### Keywords

teleport, travel, island, patrol, route, visits, random world, seed, practice

#### Captions

- If I switch to the next island, does my team follow me?
- No, you’re just looking at a different repository. Try sending one person through the portal instead.
- I still recognize the developer, but where did their usual stop go?
- That stop belongs to the first town. Send the developer home and you’ll see it on their route again.

#### Reading

[
  {"type":"text","text":"Inspect either developer in demo/coast, open the portal to add a simulated neighbour, then choose Teleport to. Inspect the same ID again: the patrol script remains, but the route drops from one stop to none. Returning home restores the stop."},
  {"type":"text","text":"Active playbook work, meetings and on-call duties block travel. Coding agents and public GitHub towns do not participate. The separate Seed 42 world starts with six developers on each island and no portal; switching islands only changes the view."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/islands.js
code: src/engine/world.js
code: public/random-world.js
docs: skills/repotown/references/city.md

#### Rank

total: 78.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 701f977e273b
rubric: 1
ranked: 2026-12-18
why: Moving the camera versus moving a developer is clear, but the no-portal ending displaces the route comparison.
fix: Use before-and-after route juxtaposition and a return trip. Title: Send Ada to another island and leave her assignments behind.

### A playbook's Preview shows who would act before anything changes {#world-workshop}

#### Notes

illustrative

#### Summary

Workshops are the crafting tables where players program the town. The slide opens one of them, the starter playbook Review open PRs shared by two residents, and reads its Preview, the board's dry run of the residents' own choice. Its rule matches both open pull requests. Mona would review #4 for 2 coins, her best offer. Ducky's row reads Work slot occupied, and only inside the preview: nothing in town is reserved. The payoff is on the board itself: its activity still shows one entry, Enabled at 09:00, and the clock and #4 are unchanged. Opening Preview claimed no work, moved no coins and saved no edits; Save applies playbook edits. The other workshops (the + table, Town Hall, resident grids, factory tables, empty lots and Planetariums) are listed in Reading.

#### Keywords

workshops, crafting table, playbook board, Review open PRs, town.review, Preview, matching targets, would review, Work slot occupied, review slot, changes requested, coins, dry run, nothing claimed, playbook trace, paused clock, assignees, Save playbook, New playbook, Town Hall, resident grid, npcEditor, workflow table, empty lot, Planetarium, synthetic town, simulated

#### Captions

- Two residents share the Review open PRs playbook. Before I change anything, can I see who would pick up a pull request?
- Its crafting table has a Preview that runs the residents' own choice and reserves nothing. Mona would take number four, her best offer.
- So why not Ducky?
- Ducky's row says Work slot occupied. That's only inside the preview; out in the town, nobody has reserved anything.
- Did opening the board start any of that?
- No. Same clock, same single activity entry, and number four is still waiting for a review.
- That's the point of a workshop: tune a playbook, check who it would send, and only then save your edits. Nothing in town moves while you think.

#### Steps

- Ducky's row reads Work slot occupied, labelled as occupied in the preview only; nothing in town is reserved.
- Peak: Mona's and Ducky's rows stay lit beside the strip, whose board-open column fills in and matches before on every row (clock, the board's single Enabled entry, #4 still unreviewed), so opening the board changed nothing.

#### Reading

[
  {"type":"text","text":"One synthetic town, demo/workshop, on a paused clock that starts Monday 09:00. Mona (dev01) and Ducky (dev02) are assigned the starter playbook Review open PRs (town.review); a third resident runs a custom team.docs book. The slide opens the real crafting table with the viewer's own editPlaybooks and reads the board's Preview. Its own view of the frame zooms onto Preview and the board's activity, a slide-owned scrim, underline and label mark the rows being read, a slide-owned cover hides the raw rule id, coins and score after Mona's #4 (listed below), and a slide-owned strip under the board compares the town state before and after opening it; nothing inside the game is changed for the picture. Play shows the whole board."},
  {"type":"table","caption":"Review open PRs Preview (board open, nothing saved)","columns":["Row","Board text","Meaning"],"rows":[
    ["Rule","town.review/review: 2 matching targets","The open pull requests query matches #3 Fix login timeout and #4 Cache search results"],
    ["Mona (dev01)","review #4 · town.review/review · 2 coins · score 10.08","Mona's best offer: a review pays 2 coins, reserved only if she accepts it, and the score ranks her offers (priority, fit and urgency, minus risk, plus pay per expected minute). #3 is rejected for her because changes were requested"],
    ["Ducky (dev02)","Work slot occupied","The board's reason, inside the preview only; nothing in town is reserved. #3 is rejected for changes requested"]
  ]},
  {"type":"table","caption":"Town state before and after opening the board","columns":["Field","Before","Board open"],"rows":[
    ["Clock","Mon 09:00","Mon 09:00"],["Review open PRs activity (playbook trace)","1 entry: Enabled for Mona and Ducky at 09:00","same"],["#4 Cache search results","open · no review","open · no review"]
  ]},
  {"type":"text","text":"Preview arbitrates over the same cut of the board as a real decision but reserves nothing, so its rows predict choices; they are not claims, charges or saves. All work and coins are simulated."},
  {"type":"table","caption":"Other workshops in the same town","columns":["Workshop","What it programs","How to open"],"rows":[
    ["New playbook (+)","A new resident behavior; creates an unassigned tile","Click the + table or New playbook in Buildings"],
    ["team.docs, Repair findings","A custom JSON book; a starter on offer but disabled","Same board; Enable with assignees"],
    ["Town Hall and resident grids","Who is on the team; each resident's books and priorities (-100 to 100)","Town Hall's Team tab; Apply team changes, then Apply changes"],
    ["Workflow table","An agent factory's agentic workflow as blocks","Click the factory; locked by features.editor"],
    ["Empty lot","What to build: an issue (renamed Plan work here), an agentic workflow or an agent session","Click a lot or press B"],
    ["Planetarium","One UI extension, here a Triage picker","Click it for its summary and JSON; Clover edits need the local Copilot SDK preview"]
  ]},
  {"type":"text","text":"Setting game.features.npcEditor to false hides playbook tables and personal grids and makes the board refuse changes; saved assignments keep running. The URL cannot seed assignments into a locked town."}
]

#### Visualization

slide-type: guide
techniques: illustration, table
composition: juxtaposed
animation: staged-transition
devices: highlight, annotation, direct-labels
continuity: From moving a developer without moving their work to reading a playbook's preview before saving it; next, every signal in town has a shape.

#### Evidence

verified: 65924984da273b5553da8524ec3abe0db0014134 2026-12-18
code: src/engine/playbooks/table.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/tiles.js
code: src/engine/view.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 86.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 2, memorability 3
fingerprint: 1a4cf21cbed5
rubric: 1
ranked: 2026-12-18
why: Mona's predicted review, Ducky's occupied slot and the unchanged town-state table build to a memorable dry-run payoff, though beat two's wording is ambiguous and the matching-target count is faint.
fix: Reset to the seeded town when the guided beats resume after a Play edit, scope the no-claim line to the town, and keep the matching-target count readable.

### Every signal has a shape, so the town reads without colour or motion {#world-signals}

#### Notes

illustrative

#### Summary

RepoTown shows the state of a repository at a glance: an Octicon state badge floats over every building, and shapes add meaning on top of colour: cranes on open pull requests, a tape band on ones awaiting approval, a cross on a merge conflict, cracks and dark windows on low-health merges, rubble for closed pull requests, factory smoke for running workflows, a sinking boat and oil slick for dependency alerts, barriers for code scanning alerts, and the Advisor ticker in words. The in-game Legend explains each, and the same signals survive four themes and motion off.

#### Keywords

legend, state badge, Octicons, CI badge, Town Hall, crane, barrier tape, awaiting approval, merge conflict, health bar, cracks, rubble, smoke, Actions run, Dependabot alert, oil slick, outdated dependency, code scanning, Advisor ticker, theme, night, daylight, dimmed, high contrast, reduced motion, view.motion, sound, accessibility, non-colour encoding

#### Captions

- How do I know what's going on without clicking every building?
- Look up. Every building carries a GitHub state badge: a check, a cross, a spinning sync, a slashed circle, an hourglass. They're the same icons you know from GitHub.
- And if I can't tell red from green?
- The badge shape still says it, and the building adds its own: a crane while a pull request is open, a tape band until someone approves, a cross over a conflicting floor, cracks and dark windows on a shoddy merge, rubble when it's closed.
- What about motion, if animation bothers me?
- Turn it off. Smoke freezes into two puffs, pulses hold steady and the Advisor keeps the newest event. Every badge and shape stays, in any of the four themes.

#### Reading


[
  {"type":"text","text":"One synthetic town, demo/signals, on a paused clock, with the in-game Legend opened. Cards select an example of each signal. Variants reload the same town with theme night, daylight, dimmed or contrast, and with view.motion false."},
  {"type":"table","caption":"Signals and their non-colour encodings","columns":["Signal","Example","Badge","In town","Without colour or motion"],"rows":[
    ["CI badge","Town Hall","check-circle, sync, clock, x-circle","Octicon over the Hall for the default branch","each state is its own icon"],
    ["Running workflow","CI run","sync","smoke from the factory stack","motion off: two still puffs"],
    ["Failed run","Lint run","x-circle","stack glows in the failure colour","cross badge"],
    ["Open PR","Faster startup","git-pull-request","crane over the construction","crane and beams are shapes"],
    ["Awaiting approval","Add a dark theme","circle-slash","tape band around the base","slashed circle and band"],
    ["Merge conflict","Search results page floor","x-circle","a cross over the floor's walls","X shape and cross badge"],
    ["Low health","Quick cache hack (health 28)","git-merge + health bar","walls crack, windows go dark below 50","bar length and cracks"],
    ["Closed PR","Abandoned redesign","git-pull-request-closed","rubble beside the lot","rubble shape"],
    ["Dependency alert","tiny-parser (critical)","zap","boat sinks and leaks oil","sinking shape, oil pool"],
    ["Outdated dependency","left-pad","hourglass","docked boat","hourglass icon"],
    ["Code scanning alert","Reflected XSS","shield","barriers and beacons","shield icon"],
    ["Advisor ticker","HUD","text","latest town events in words","motion off: holds the newest event"]
  ]},
  {"type":"text","text":"All states are simulated. Sound cues exist for town events but the deck mutes them."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/catalog.js
code: src/engine/render/atlas.js
code: src/engine/render/buildings.js
code: src/engine/model.js
code: src/engine/view.js
code: src/engine/ui/hud.json
code: src/engine/ui/render.js
code: src/engine/sound.js
code: public/examples/index.js
code: public/play.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/design.md

#### Rank

total: 77.3
scores: thesis 3, arc 2, focus 2, encoding 3, evidence 1, voice 3, memorability 2
fingerprint: 72014849d02f
rubric: 1
ranked: 2026-12-18
why: Tape plus a badge is convincing, but the final frame doesn't establish equivalent cues in all four themes.
fix: Use matched small multiples for the same approval tape and workflow smoke in color, grayscale and motion off. Title: Spot the approval hold with color and motion off.

### Metrics, currencies and the economy {#band-economy}

#### Summary

Compare credits, value, defects and remediation minutes before choosing a strategy.

#### Keywords

Metrics, currencies and the economy, RepoTown, chapter

#### Captions

- What does a busy town cost?
- Compare credits, value, defects and remediation minutes before choosing a strategy.

#### Rank

total: 53
scores: thesis 1, arc 2, focus 2, encoding 2, evidence 1, voice 2, memorability 1
fingerprint: 61aa45068be2
rubric: 1
ranked: 2026-12-18
why: The cards orient readers but share equal emphasis, and the 8× teaser lacks its simulated baseline.
fix: Use a chapter roadmap with one highlighted demo. Title: Spend, ship, and see what a week buys.

### Every agentic workflow run spends AI Credits from one monthly town budget {#eco-aic}

#### Notes

illustrative

#### Summary

A paused synthetic town with an 80 AI Credit monthly budget and three agent factories. Run buttons dispatch real simulated workflow runs, and +1 day lets a scheduled run and the event run it triggers fire. A live ledger from the town's economy query and a chart of credits left show the wallet falling, guardrails capping runs, and the town breaking when the budget runs out.

#### Keywords

AI Credits, AIC, budget, wallet, monthly budget, max-ai-credits, max-daily-ai-credits, guardrails, broken, stalled, workflow_dispatch, schedule, gh-aw, cost model, log-normal, HUD, economy query, paused clock

#### Captions

- What actually costs money in a town full of agents?
- Every agentic workflow run. It spends AI Credits, where one credit is a cent of model inference, from a single monthly town budget.
- So if I hit Run on the bug fixer a few times?
- Each run draws a cost from a model fitted to real gh-aw runs. The Claude fixer with three tools costs more than the Copilot triage, and one unlucky run hits its 30 credit cap and fails.
- And if I just let time pass?
- The daily docs scout files an issue and triage picks it up, so a quiet day still spends a little. Keep dispatching and the wallet hits zero: every factory breaks until next month, and the HUD says so.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/credit-desk on a paused clock with an 80 AIC monthly budget: Bug fixer (Claude, three tools, 30 AIC per-run cap, manual dispatch), Issue triage (Copilot, on issues, 10 AIC daily cap) and Daily docs scout (Pi, on schedule, files issues). Costs are simulated from RepoTown's cost model, not GitHub billing."},
  {"type":"table","caption":"AI Credits economy rules","columns":["Rule","Setting","Effect"],"rows":[["Unit","1 AIC = $0.01","Model inference metered per agentic workflow run"],["Monthly budget","game.economy.budget (default 2,000)","Refills on day 1 of each 30-day month; a game day is 20 game seconds"],["Per-run cap","max-ai-credits / maxAic (default 100)","A run that would cost more stops at the cap and fails"],["Daily cap","max-daily-ai-credits / maxDailyAic (default 60)","Event runs stall until tomorrow; manual dispatch skips it"],["Broken","wallet reaches 0","Every factory fails; queued runs dropped, triggers and dispatches refused until next month"],["Build cost","game.economy.build (default 10)","Building a new agent factory"]]},
  {"type":"text","text":"Cost model: log-normal around an engine median (copilot 4, claude 9, codex 4.1, pi 1.95 AIC), about 16% more per tool, a fixed per-factory offset and a trigger-dependent spread; 14% of runs fail at about a third of the cost. Fitted to github/gh-aw runs (median 3.8, p90 13.7, p99 58 AIC)."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/economy.js
code: src/engine/workflow.js
code: src/engine/ui/hud.json
code: src/engine/ui/state.js
code: src/engine/debug.js
docs: skills/repotown/references/city.md

#### Rank

total: 84.8
scores: thesis 3, arc 2, focus 2, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: b9107f629b5c
rubric: 1
ranked: 2026-12-18
why: The falling wallet makes shutdown tangible, but three guardrails compete and the refill is told rather than shown.
fix: Use progressive disclosure and show the run that takes the wallet to zero. Title: Run enough workflows and the whole town runs out of credits.

### Value is earned only when people adopt an output {#eco-value}

#### Notes

illustrative

#### Summary

A paused synthetic town with four manually dispatched agent factories whose safe outputs differ: a labeler, a duplicate closer that comments and closes, a docs scout that files issues and a bug fixer that opens pull requests. Run buttons dispatch real simulated runs; Advance steps time until people decide on created issues and pull requests. A live readout from the town's economy query shows AI Credits and Value per workflow, Value per target issue or pull request, the HUD gem counter, and a value-against-AIC chart with a value-per-AIC ratio for each workflow.

#### Keywords

Value, operational value, gems, adoption, adoption rate, safe outputs, add-labels, add-comment, close-issue, create-issue, create-pull-request, approval, merge, targetValue, value per AIC, AI Credits, gh-aw, economy query, HUD, paused clock

#### Captions

- Spending credits is easy. How does the town know a run was worth it?
- Value only counts when a person adopts what the agent produced. Labels, comments and closes are accepted on delivery; created issues and pull requests wait for a decision.
- So the bug fixer's pull request pays nothing right away?
- It pays ten gems, but only after the developer approves it and it merges, which happens to about four in five agent PRs. The docs scout's issues are completed only one time in seven, so it often earns nothing.
- Which numbers are real and which are game design?
- The adoption rates and delays are fitted to gh-aw data. The gem weights are game choices. The value-per-credit ratios you see here are simulated outcomes, not measurements.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/value-desk on a paused clock: eight open issues, one developer resident (Ada) who approves pull requests, a 400 AIC budget and four workflow_dispatch factories: Labeler (Pi, add-labels), Dup closer (Copilot, add-comment + close-issue), Docs scout (Copilot, create-issue) and Bug fixer (Claude, three tools, create-pull-request). All runs, costs and adoption outcomes are simulated."},
  {"type":"table","caption":"Operational value of safe outputs in RepoTown","columns":["Safe output","Adoption rate (fitted to gh-aw data)","Decided after","Value weight in gems (game choice)"],"rows":[["add-comment","97%","at once","1"],["add-labels","99%","at once","1"],["close-issue","90%","at once","3"],["create-issue","14% completed","median 0.16 game hours","4"],["create-pull-request","79% merged, after a developer approves","median 2 game hours","10"]]},
  {"type":"text","text":"Value is credited to the workflow that produced the output (per-factory value) and to its target issue or pull request (targetValue); the HUD's gem counter shows the town total. The slide's chart plots each workflow's simulated Value against AI Credits spent, labelled with its Value per AIC."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/economy.js
code: src/engine/workflow.js
code: src/engine/model.js
code: src/engine/scripts.js
code: src/engine/ui/hud.json
docs: skills/repotown/references/city.md

#### Rank

total: 78.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 13269b4c8605
rubric: 1
ranked: 2026-12-18
why: Four workflows and the efficiency chart compete with the PR-to-gems reveal; fitted adoption rates lack a sample and period.
fix: Use a before-and-after view of one PR before offering the workflow comparison. Title: Opening the PR spends credits; merging it earns gems.

### The same workload costs about 8× more on a heavy engine with five tools {#eco-engines}

#### Notes

illustrative

#### Summary

Two synthetic towns side by side, identical in repository, seed and workflow except the triage factory's engine and tools: Lean runs Pi with one tool, Heavy runs Claude with five. One button dispatches five manual triage runs in both and advances both paused clocks equally. A readout compares AI Credits spent, runs, failures, Value earned and Value per AIC, and a chart shows RepoTown's per-engine cost model. All outcomes are simulated.

#### Keywords

AI Credits, AIC, engine, Copilot, Claude, Codex, Pi, Antigravity, tools, cost model, log-normal, median, max-ai-credits, Value, value per AIC, A/B comparison, seed, simulated, gh-aw, workflow_dispatch

#### Captions

- Does it matter which engine and how many tools an agentic workflow uses?
- To the bill, a lot. These two towns are identical: same issues, same seed, same triage workflow. Only the engine and tool list differ.
- So when I run five triage runs in both?
- Both towns draw the same luck, so they fail and get adopted together and earn the same Value. Pi with one tool spends about 12 credits; Claude with five spends about 100.
- Where does that ratio come from?
- From the cost model: each engine has a median run cost fitted to measured gh-aw runs, and every tool multiplies it by e to the 0.15. Claude's 9 times e to the 0.75 is about 19, against about 2.3 for Pi with one tool, so roughly 8 times more.

#### Reading


[
  {"type":"text","text":"Two synthetic towns, both demo/triage-bench with five open issues, seed eco-engines and one Issue triage factory (manual dispatch; outputs add-labels and add-comment). Lean: Pi engine, 1 tool (github). Heavy: Claude engine, 5 tools (github, edit, bash, web-fetch, web-search). All outcomes are simulated, not GitHub billing."},
  {"type":"table","caption":"Cost model per run (fitted to measured gh-aw runs)","columns":["Configuration","Median AIC","10th–90th percentile of manual runs"],"rows":[["Pi engine","1.95","0.62–6.2"],["Copilot engine","4.00","1.3–12.7"],["Antigravity engine","4.00","1.3–12.7"],["Codex engine","4.10","1.3–13.0"],["Claude engine","9.00","2.8–28.5"],["Lean: Pi + 1 tool","2.27","0.72–7.2"],["Heavy: Claude + 5 tools","19.1","6.0–60.4"]]},
  {"type":"text","text":"Model rules: run cost is log-normal around the engine median times e^0.15 per tool, times a fixed per-factory offset; manual runs spread with log sigma 0.9; 14% of runs fail at about a third of the cost; a run over max-ai-credits (default 100) stops at the cap and fails; no run exceeds 250 AIC."},
  {"type":"table","caption":"Example simulated readout after five runs in each town","columns":["Metric","Lean: Pi, 1 tool","Heavy: Claude, 5 tools"],"rows":[["Runs","5","5"],["Failures","0","0"],["AIC spent","12.30","103.51"],["Value earned","10","10"],["Value per AIC","0.81","0.10"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/economy.js
code: src/engine/workflow.js
code: src/engine/catalog.js
code: src/engine/world.js
docs: skills/repotown/references/city.md

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 1b6534bc218d
rubric: 1
ranked: 2026-12-18
why: Engine and tool count both change, and the log-scale model and engine list crowd out the equal-value, different-bill reveal.
fix: Use aligned zero-baseline bars and move the model behind Show evidence. Title: Same triage value, about eight times the credits in this simulation.

### One factory drops a burst; three factories absorb it {#eco-congestion}

#### Notes

illustrative

#### Summary

One synthetic town with nine open issues and three identical Issue triage factories on manual dispatch. One button reloads the town and fires nine runs at once at a single factory: it runs one job at a time and queues at most three, so six triggers are dropped. The other reloads the same town and spreads the same nine runs over all three factories: nothing is dropped and throughput triples. An SVG dispatch board shows one tile per trigger, queued, running, finished or refused as the engine reports it. The city highlights running factories with their X-ray scanners. The slide steps the paused clock and plots runs waiting in the queues over game time, with accepted, dropped, finished, drain time and throughput readouts. All outcomes are simulated.

#### Keywords

queue, congestion, waiting work, dropped triggers, queue full, concurrency, capacity, throughput, agent factory, workflow_dispatch, burst, run queue, simulated, gh-aw, dispatch board

#### Captions

- What happens when nine pieces of work hit one agentic workflow at once?
- In this town a factory runs one job at a time and holds at most three more. The burst puts three in the queue, and the other six are refused. They aren't late; they're gone.
- So how do you add capacity?
- Build more factories and spread the work. Same town, same nine runs, round-robin over three factories: every run is accepted, and they finish in the same twelve game hours one factory needed for three.
- Does that work for event triggers too?
- No. An event fires every factory that listens to it, so extra factories duplicate an event burst rather than share it. The queue size and one-run concurrency are fixed, which is a gap.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/queue-yard, seed eco-congestion: nine open issues and three Issue triage factories (A, B, C), each Copilot engine, manual dispatch, one tool (github), output add-labels. Each experiment reloads the town, dispatches nine runs at once, then steps the paused clock in quarter game seconds until every factory is idle. A factory runs one job at a time and queues at most three pending runs; a trigger that finds its queue full is refused. A run lasts 2 + 1.2 game seconds per tool; 20 game seconds are one day. All outcomes are simulated."},
  {"type":"table","caption":"Simulated readout, nine runs fired at once","columns":["Metric","1 factory","3 factories"],"rows":[["Accepted","3","9"],["Dropped (queue full)","6","0"],["Runs finished","3","9"],["Time to drain","12.0 h","12.0 h"],["Throughput","6.0 runs/day","18.0 runs/day"]]},
  {"type":"table","caption":"Runs waiting in factory queues over game time (queue limit 3 per factory)","columns":["Game time after the burst","1 factory","3 factories"],"rows":[["0.0 h","3","9"],["0.3 h","2","6"],["4.2 h","1","3"],["8.1 h","0","0"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/workflow.js
code: src/engine/editor.js
code: src/engine/economy.js
docs: skills/repotown/references/city.md

#### Rank

total: 71.2
scores: thesis 2, arc 3, focus 2, encoding 2, evidence 1, voice 2, memorability 3
fingerprint: 81ccafa0df0e
rubric: 1
ranked: 2026-12-18
why: One active position plus three waiting slots does not explain six drops out of nine; the per-factory line can be misread as aggregate.
fix: Use a unit chart that reconciles running, waiting and dropped jobs. Title: Split one manual burst across three factories to keep all nine jobs.

### Weaker tests ship more hidden defects {#eco-quality}

#### Notes

illustrative

#### Summary

One synthetic town with twelve open agent pull requests (Codex and Pi, visible floor health 38 to 84) and four residents on the review and repair starter playbooks. Three variants reload the same town and change only test coverage: thin (10% reach and assertion), RepoTown's default per-category table, and thorough (95%). Advancing the paused clock day by day reads the playbook defect ledger: defects introduced, caught by tests or review, fixed by repair, shipped by merged PRs and still open. A chart plots defects shipped per day for each variant. In this seeded run thin tests shipped 5 of 17 defects, default 3 and thorough 0; across six seeds thin shipped 2 to 5, default 1 to 5 and thorough 0 to 2. RepoTown also shows floor health, check states, failing runs and dependency and code scanning alerts. Technical debt is a separate simulated model of remediation minutes, covered on the next slide; it does not change this ledger. Staleness, utilization and capacity are not measured. All outcomes are simulated.

#### Keywords

quality, defects, technical debt, test coverage, code review, escaped defects, floor health, PR health, defect ledger, playbooks, review, repair, checks, staleness, utilization, capacity, gap, simulated

#### Captions

- How does RepoTown measure quality?
- Two ways. Every pull request floor has a visible health from 0 to 100; low floors crack. Underneath, the playbook simulation keeps a hidden defect ledger: what each PR introduced, who caught it, and what shipped.
- What changes between the three buttons on the town?
- Only test coverage. Same twelve agent PRs, same four reviewers, same seed. Thin tests catch almost nothing, so reviewers find some defects and merges ship the rest.
- And thorough tests?
- They catch nearly everything before review, and repairs fix it. In this run that is zero shipped against five with thin tests. Across six seeds the order holds, but the numbers vary, and they are all simulated.
- So shipped defects become technical debt?
- No, debt is its own model: simulated remediation minutes per code region, independent of defects and health. That's the next slide. A shipped defect never comes back as a bug, and there's no staleness, utilization or capacity metric. Those are gaps.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/quality-yard, seed quality-4, paused clock. Twelve open pull requests by the codex and pi agents with green checks, floor health 38 to 84 and 5 to 8 code regions each, and four residents bound to the town.review and town.repair playbooks. For an agent-authored PR the hidden quality starts from its floor health, and each region independently hides a defect with probability (100 - quality) / 200. Tests catch a defect when they reach the behavior and assert on it; reviewers in proportion to skill; known findings block approval until a repair; merging ships whatever is still hidden. Variants change only game.simulation.coverage. Residents work weekdays only. All outcomes are simulated."},
  {"type":"table","caption":"Simulated defect ledger at day 14, seed quality-4","columns":["Metric","Thin tests","Default tests","Thorough tests"],"rows":[["Defects introduced","17","17","17"],["Caught by tests","1","5","16"],["Caught by review","10","9","1"],["Fixed by repair","11","12","16"],["Shipped (escaped)","5","3","0"],["Still in open PRs","1","2","1"],["PRs merged of 12","10","9","11"],["Reviews, repairs","19, 12","18, 13","12, 13"]]},
  {"type":"table","caption":"Simulated defects shipped by end of day (seed quality-4)","columns":["Day","Thin tests","Default tests","Thorough tests"],"rows":[["2","0","0","0"],["3","0","1","0"],["8","1","1","0"],["9","3","2","0"],["11","5","2","0"],["12","5","3","0"],["14","5","3","0"]]},
  {"type":"table","caption":"Simulated defects shipped by day 14 across six seeds","columns":["Variant","Range"],"rows":[["Thin tests","2 to 5"],["Default tests","1 to 5"],["Thorough tests","0 to 2"]]},
  {"type":"table","caption":"What RepoTown measures about quality","columns":["Measure","Status"],"rows":[["Floor health 0 to 100 per PR, feature mean","implemented"],["CI check state, failing runs, dependency and code scanning alerts","implemented"],["Playbook defect ledger by category","simulated"],["Technical debt as remediation minutes per region (next slide)","simulated"],["Shipped defects returning as bugs","gap"],["Issue age or staleness","gap"],["Utilization or capacity","gap"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/quality.js
code: src/engine/playbooks/quality.js
code: src/engine/playbooks/defects.json
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/model.js
code: src/engine/debt.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 62.1
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: d8b7329ba154
rubric: 1
ranked: 2026-12-18
why: The ledger, floor health and debt bury the shipped-defect reveal; the overlapping seed ranges do not establish the narrated ordering.
fix: Use paired dot plots by seed after showing one matched run. Title: In this run, thin tests let five defects ship; thorough tests let none.

### Shortcuts ship sooner, then every later change in that code pays interest {#eco-debt}

#### Notes

illustrative

#### Summary

Two synthetic towns, both demo/checkout-debt with the same seed, data and three residents, differing only in the Code playbook's Implementation strategy (and the matching game.debt default used by agent factories): Rapid delivery or Refactor. All work touches the same three code regions (cart, checkout, payment), and merge collisions are off so only debt differs. A past rapid hotfix leaves both owing 90 remediation minutes. Run 1 day and Run 1 week advance both paused clocks by the same game time; Dispatch factory sends the same agentic workflow to the same issue in both, showing how the debt quote scales run time and AI Credits. A table reads each debt journal (balance, borrowed and repaid, interest paid, last merge's signed change), an Inspect list opens a merged PR in both inspectors to show its Simulated debt change, and each minimap opens on the Debt layer. Debt is simulated remediation minutes, not a repository measurement; live GitHub repositories get no debt estimates. After Ward Cunningham (1992) and Martin Fowler.

#### Keywords

technical debt, debt, interest, principal, remediation minutes, Implementation strategy, rapid delivery, refactor, standard, game.debt, interestPercent, savingPercent, code regions, Code playbook, agent factory, agentic workflow, AI Credits, AIC, run time, minimap, Debt layer, inspector, Simulated debt change, conflictPercent, seed, Ward Cunningham, Martin Fowler, simulated

#### Captions

- Technical debt is the one cost here that grows on its own. How does the town model it?
- As remediation minutes per code region. A shortcut saves time now and leaves minutes owed; every later change in that region pays interest on the balance.
- And these two towns?
- Identical: same backlog, residents and seed, every change touching cart, checkout and payment. The only setting that differs is the Code playbook's Implementation strategy, rapid delivery on the left, refactor on the right.
- So refactoring is just slower?
- At first, yes. Dispatch the factory now and the refactor town's run takes more than twice as long and costs more AI Credits, because it pays down the hotfix's debt.
- And after a week?
- The rapid town owes hundreds of minutes and has paid hundreds in interest. The same factory job now costs it about 1.7 times the time and more credits, while the refactor town is debt-free.
- Can I see that per pull request?
- Pick a merge in the Inspect list: both inspectors open, and Simulated debt change shows the signed minutes. The minimap's Debt layer colours each building by what it owes.
- Is any of this measured from real code?
- No. It is a simulation. Live GitHub repositories get no debt estimates. The metaphor is Ward Cunningham's, as Martin Fowler describes it.

#### Reading


[
  {"type":"text","text":"Two synthetic towns, both demo/checkout-debt: 14 open maintenance issues and 3 factory issues, all with work.regions cart, checkout and payment; 3 residents (Ada, Bo, Cy) bound to a Code playbook, town.review and town.repair; seed debt-2; game.simulation.conflictPercent 0; paused clock (one game day is 20 game seconds). A pre-merged rapid hotfix leaves both at 90 debt minutes. The only difference is the strategy: rapid or refactor."},
  {"type":"code","language":"json","text":"// Code playbook team.ship: rule action\n{ \"id\": \"code\", \"targets\": \"backlog\", \"strategy\": \"rapid\" }\n// Town default, also used by agent factories\n\"game\": { \"debt\": { \"strategy\": \"rapid\" },\n  \"simulation\": { \"conflictPercent\": 0 } }\n// defaults: interestPercent 20, savingPercent 30"},
  {"type":"text","text":"Rapid delivery saves 30 percent of up to 60 minutes per region now and borrows 30 minutes per region on merge. Refactor adds the planned repayment to the work and repays up to 30 minutes per region. Each indebted region adds ceil(balance × 20%) minutes, capped at 30, to every later change there. Agent factory run time and AI Credits scale by 1 + debt minutes / 60."},
  {"type":"table","caption":"Example simulated readout","columns":["Moment","Rapid delivery","Refactor"],"rows":[["Start","90 min owed","90 min owed"],["First factory run","×1.00 time, 5.05 AIC, PR +90 min","×2.30 time, 11.61 AIC, PR −60 min"],["After about a week: balance · interest paid","540 · 324 min","0 · 90 min"],["Second factory run","×1.70 time, 2.75 AIC, PR +90 min","×1.00 time, 1.62 AIC, PR 0 min"]]},
  {"type":"text","text":"Chart: debt balance in minutes by game day, one line per strategy (Rapid delivery: circles, solid; Refactor: squares, dashed), directly labelled with the latest value. All numbers are simulated remediation minutes, not repository measurements; a reload can differ slightly."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/debt.js
code: src/engine/workflow.js
code: src/engine/playbooks/board.js
code: src/engine/minimap.js
code: src/engine/ui/hud.json
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md
docs: skills/repotown/references/contributes.md
docs: release-notes.md

#### Rank

total: 87.9
scores: thesis 3, arc 3, focus 1, encoding 3, evidence 3, voice 2, memorability 3
fingerprint: 79b6a8ec0dba
rubric: 1
ranked: 2026-12-18
why: Configuration, formulas and journals compete with the first-cheaper, then-costlier payoff; edits rather than time incur interest.
fix: Use an annotated slopegraph of matched dispatches. Title: The shortcut wins today; the same job costs more a week later.

### The HUD sums the town; the map and each tile show where the problems sit {#eco-instruments}

#### Notes

illustrative

#### Summary

A synthetic town, demo/metrics-desk, runs on a paused clock with the HUD visible and the minimap open on the Attention layer. Deck buttons switch between the built-in Status, Activity, Health, Attention and Debt layers and a PR checks layer added by a small extension. They use the viewer API and tick the map's real "Apply layer to town" checkbox to paint the 3D town. Six cards select and focus real buildings: PR #21, PR #24, the failing CI run, the left-pad dependency, a CodeQL alert and the Daily triage agent factory. For each selection, a table compares tile-level metrics (attention reason, floor health, checks, review, the signed simulated debt change on merge, run state, alert, run cost in AIC) with the town-wide HUD aggregate, including the simulated debt counter (8 minutes, borrowed by the merged PR). Repairing PR #21, upgrading left-pad or advancing a day changes both sides live. A bar chart counts Attention tiles per town block to show where trouble clusters: Pull requests holds 3 of 8. A second tab lists every metric RepoTown shows, with its unit, attribution and where it appears. Each is labelled measured (read from GitHub in live towns), simulated, experimental or gap.

Gaps:
- No town-wide health score and no item age or staleness metric exist. Debt now has a HUD counter, but it is simulated only; live towns get no estimates.
- No built-in geographic concentration metric exists; this slide computes one itself.
- PR check failures have no HUD counter.
- Session AIC is never charged to the wallet.
- Painting a layer onto the town has no API or URL option.
- No metric is estimated from a model for a real repository.

#### Keywords

metrics, instruments, HUD, counters, minimap, map layers, attention, status, activity, health layer, technical debt, remediation minutes, interest, PR checks, tile metrics, aggregate, floor health, AI Credits, AIC, wallet, value, geographic concentration, inventory, measured, simulated, experimental, gap

#### Captions

- Where do I read the numbers in RepoTown?
- In two places. The HUD across the top sums the whole town: open issues, blocked PRs, failing builds, alerts, the AI Credits wallet. Each building carries its own metrics: floor health, checks, the last run's cost.
- And the minimap?
- It colours every tile by a layer: status, activity, health, attention, simulated debt, or a custom one like PR checks. Paint it onto the town and you can see the trouble clusters. Here the pull request block holds three of the eight attention tiles.
- Is there a single health score for the whole town?
- No. Health exists per PR and per feature, and it's simulated. Debt does get a town-wide counter, in simulated minutes. There's no town-wide health or concentration number, so this slide computes concentration itself. The inventory tab labels each metric honestly.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/metrics-desk on a paused clock with the HUD visible and the minimap open on the Attention layer. Six PRs (health 38 to 91, one with failing checks and changes requested; the merged one leaves 8 simulated debt minutes), a failing and a running Actions run, a Daily triage agent factory, two dependencies (left-pad with a high Dependabot alert, lodash outdated), one CodeQL alert and two people. Deck buttons switch the built-in Status, Activity, Health, Attention and Debt layers; an extension adds a PR checks minimap layer. Selecting a building compares its tile metrics with the town-wide HUD aggregate. All values are synthetic; health, debt, AIC and value are simulated."},
  {"type":"table","caption":"Attention tiles per town block at start (computed on this slide)","columns":["Block","Attention tiles"],"rows":[["Pull requests","3"],["Dependencies","2"],["Town hall","1"],["Actions","1"],["Issues","1"],["Total","8"]]},
  {"type":"table","caption":"RepoTown metrics inventory","columns":["Metric · unit","Attributed to","Where shown","Label"],"rows":[
    ["Open issues · PRs · drafts · merged","repository","HUD counters; issue trend sparkline","measured"],
    ["Blocked PRs","pull request","HUD, barrier tape, Attention layer","measured"],
    ["Builds · failing · CI · agents active","Actions run, agent factory","HUD, Town Hall CI badge, layers","measured"],
    ["Deployments · releases","environment · tag","HUD counters","measured"],
    ["Dependencies · outdated · alerts","dependency boat","HUD counters, Attention layer","measured"],
    ["Code scanning alerts","hazard plot","HUD counter, Attention layer","measured"],
    ["People · repo memory · stars","repository","HUD counters, Town Hall","measured"],
    ["REST · GraphQL quota left","signed-in session","HUD (live towns only)","measured"],
    ["Waiting work items · crates","work queue","HUD counter","experimental"],
    ["AIC wallet / budget · game day","town, per month","HUD counter, day/night chip","simulated"],
    ["Run cost: last run · month · AIC","agent factory","tile sign, inspector, picker","simulated"],
    ["Value (gems)","adopted output · target","HUD counter, target tile sign","experimental"],
    ["Session AIC","agent lab","tile only; not charged to wallet","simulated, gap"],
    ["Floor health · 0–100","PR; feature = mean","tile bar, cracks, Health and Attention layers","simulated"],
    ["Debt · interest · PR change (remediation minutes)","domain region; feature or standalone PR","HUD counter with trend, Debt and Interest layers, PR inspector","simulated"],
    ["Status · Activity · Attention","tile, person","minimap layers, View list","measured"],
    ["Coins · token cost · reviews · retries","resident, playbook","crafting table, inspector, state query","simulated"],
    ["Defect ledger","defect category","state query only","experimental"],
    ["Town health score · staleness","none","no aggregate or age metric","gap"],
    ["Failing PR checks","pull request","no HUD counter; the layer here is an extension","gap"],
    ["Geographic concentration","block","computed on this slide only","gap"],
    ["Estimated metrics","none","none; live towns get no debt","gap"]]},
  {"type":"table","caption":"Live changes in the demo","columns":["Action","Tile","HUD aggregate"],"rows":[["Repair PR #21","health 38 to 89","PRs under 75 drop by one"],["Select PR #21","debt change +10 min on merge","8 min simulated debt"],["Upgrade left-pad","boat healthy","Dependabot alerts 1 to 0; attention tiles 8 to 7"],["Next day (Daily triage runs)","7.4 AIC last run","wallet 1992.6 / 2000 AIC; value 0"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/hud.json
code: src/engine/minimap.js
code: src/engine/model.js
code: src/engine/view.js
code: src/engine/debt.js
code: src/engine/economy.js
code: src/engine/quality.js
code: src/engine/workflow.js
code: src/engine/playbooks/table.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 77.3
scores: thesis 3, arc 2, focus 1, encoding 3, evidence 2, voice 3, memorability 2
fingerprint: 097bb7c5db27
rubric: 1
ranked: 2026-12-18
why: Six layers and targets dilute the counter-to-tile diagnostic path; the cluster count is slide-computed, not built in.
fix: Use overview-to-detail zoom and show the effect of repairing PR #21. Title: Follow the town's warning to the PR you can fix.

### Same backlog, same seed: the strategy you pick decides what a week buys {#eco-strategies}

#### Notes

illustrative

#### Summary

Three synthetic towns with the same 12 open issues, 3 residents, seed and 300 AIC budget, differing only in strategy: Hand-code (residents bound to the town.code and town.review playbooks), Delegate (town.delegate and town.review: residents brief and supervise simulated Copilot sessions) and Automate (three scheduled agentic workflows that open a PR each day while residents only review). Run 1 day and Run 1 week advance all three paused clocks by the same game time. A table compares merged PRs, issues addressed, payroll coins, agent tokens, AI Credits spent and left, workflow Value and PRs closed unmerged, and a line chart plots merged PRs by day with a distinct marker and dash per strategy. All outcomes are simulated. The slide closes the economy band: player decisions shape the town's economy.

#### Keywords

strategy, economy, playbooks, town.code, town.delegate, town.review, scheduled workflow, agentic workflows, Copilot sessions, delegation, payroll, coins, agent tokens, AI Credits, AIC, budget, Value, merged pull requests, issues addressed, A/B/C comparison, seed, simulated

#### Captions

- Last question for the economy: if I start three towns exactly the same, how much does my strategy matter?
- That is this slide. Same twelve issues, same three residents, same seed, same 300 credit budget. Only the playbooks and workflows differ.
- Walk me through the three.
- Hand-code binds the residents to code and review. Delegate has them brief and supervise Copilot sessions, then review. Automate adds three scheduled workflows that open a pull request every day, and the residents only review.
- And Run 1 week moves all three together?
- Yes, the same game time in each. After a week, delegating has typically merged the most and addressed the most issues, hand-coding has spent the most payroll, and automation has spent most of its AI Credits on PRs that address no issue, with some closed unmerged.
- So a second week just extends the lead?
- Not necessarily. Hand-coding can catch up, and automation runs its budget dry, so its factories break until next month. Each strategy pays in a different currency: coins, agent tokens or AI Credits.
- Which makes the point of the whole band.
- The seed is the same; the decisions are not. The player's choices shape the town's economy.

#### Reading


[
  {"type":"text","text":"Three synthetic towns, all demo/backlog-12: 12 open issues, 3 residents (Ada, Bo, Cy), seed eco-strategies, 300 AIC monthly budget, paused clock (one game day is 20 game seconds). Hand-code: residents bound to town.code and town.review. Delegate: residents bound to town.delegate and town.review. Automate: three scheduled Copilot workflows (tools github and edit, output create-pull-request) and residents bound to town.review only. All outcomes are simulated by RepoTown's models, not measurements of real teams; a reload can give slightly different numbers."},
  {"type":"table","caption":"Example simulated readout after 7 game days","columns":["Metric","Hand-code","Delegate","Automate"],"rows":[["Merged PRs","1","11","6"],["Issues addressed","1 / 12","11 / 12","0 / 12"],["Payroll coins paid","63","30","16"],["Agent tokens (normalized)","0","162k","0"],["AIC spent · left","0 · 300","0 · 300","281 · 19"],["Value (adopted workflow outputs)","0","0","60"],["PRs closed unmerged","0","0","5"]]},
  {"type":"table","caption":"Example simulated readout after 14 game days","columns":["Metric","Hand-code","Delegate","Automate"],"rows":[["Merged PRs","11","11","8"],["Issues addressed","11 / 12","11 / 12","0 / 12"],["Payroll coins paid","96","30","24"],["Agent tokens (normalized)","0","162k","0"],["AIC spent · left","0 · 300","0 · 300","300 · 0 (budget dry)"],["Value (adopted workflow outputs)","0","0","80"],["PRs closed unmerged","0","0","7"]]},
  {"type":"text","text":"Chart: merged PRs by day, one line per strategy (Hand-code: circles, solid; Delegate: squares, dashed; Automate: triangles, dotted), directly labelled with the latest value. Issues addressed counts distinct issues from the original 12 that merged PRs close. Closed issues normally expire after one game day. This comparison sets game.closedIssueRetentionDays to 0 in all three towns so the links to merged PRs survive both weeks. Scheduled workflows have no issue target, so their PRs address none. Value counts only adopted workflow outputs."}
]

#### Evidence

verified: 6123f2260e02a08f3464af3b0b1c4808e56f6230 2026-12-13
code: src/engine/world.js
code: src/engine/economy.js
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 84.8
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 80041a30f9a4
rubric: 1
ranked: 2026-12-18
why: Merged PRs get the chart even though issues addressed matter to the result; one seed cannot establish what usually wins.
fix: Use aligned small multiples and reveal issues addressed before spending. Title: Three strategies spend differently to clear the same backlog.

### Extending RepoTown {#band-extend}

#### Summary

Switch contributions on and off, inspect the JSON and try them on the same backlog.

#### Keywords

Extending RepoTown, RepoTown, chapter

#### Captions

- What would make this your town?
- Switch contributions on and off, inspect the JSON and try them on the same backlog.

#### Rank

total: 66.7
scores: thesis 2, arc 2, focus 2, encoding 2, evidence -, voice 3, memorability 1
fingerprint: f5b498ec63d6
rubric: 1
ranked: 2026-12-18
why: The roadmap orients, but the generic divider undersells the hands-on promise.
fix: Progressive disclosure: preview three things players can change. Title: Keep the backlog. Change how the town works.

### One JSON manifest plugs new views into 36 points of the town {#ext-manifest}

#### Notes

illustrative

#### Summary

A synthetic town, demo/merge-desk, has three issues and five pull requests; two are approved, pass checks and have no conflict. The town loads with the ?diagnose flag in four variants. Without extension shows only the built-in HUD. config.extensions installs a three-entry manifest from the URL scenario: a Ready to merge saved search, a HUD counter bound to it (it reads 2 and opens the same list) and a Legend row that explains the marker. As a Planetarium delivers the same contributions as a building in town data, which installs on load. The deck then selects that building.

Dashboard installs a separate demo.flow manifest through config.extensions and opens the Merge desk chart with dashboard=demo.flow:desk. Its experimental metrics contribution samples the count of open pull requests once per simulation second, retaining up to 60 samples. The dashboards contribution reads demo.flow:open from the worker's observations table and plots the last minute of simulation time. Four PRs are open, excluding the draft; only two are ready to merge. Select Merge desk to collapse or expand the chart, or Dashboards to close or reopen it.

The Anatomy tab shows the example JSON: version 1, a stable id, and 1 to 1,024 contributions. Each contribution has an id, one of 36 points and exactly one payload. The inventory lists all 36 points in six groups: HUD and signals (5, ext-hud), Map and streets (5, ext-map), Look and language (3, ext-themes), Find and inspect (10, ext-inspect), Act and delegate (11, ext-actions), and Experimental (2, ext-manifest). The dashboard definition has its own API version, repotown.dev/v1alpha2.

The Validate tab installs real manifests into the running town. The validator rejects each of these and names the path: an unknown point, custom CSS, an RGB colour instead of a theme tone, a logo below 3:1 contrast, a blank chart label, blank legend text, a script command and an unknown search. Install adds a small alert extension at runtime. Hot reload swaps its text and tone in place. A broken reload is rejected and the last good version stays. Remove disposes only that extension. Open Extension preview opens the town's own JSON editor. The Install tab lists every installation route with its status.

Gaps:
- A town cannot load an extension from a hosted manifest URL.
- The game has no extension gallery or catalogue, and no list to enable or disable extensions.
- Editing a manifest file does not hot-reload a running town. Hot reload works only through the runtime API, Extension preview, Planetarium data updates and Clover in live SDK mode.
- Clover authoring needs the local Copilot SDK preview (live).

#### Keywords

extensions, manifest, contributes, contribution points, JSON schema, version 1, picker.views, hud.widgets, legend.items, dashboards, metrics, observations, SQL, alerts, validation, accessible colors, contrast, theme tones, labels, diagnostics, Extension preview, diagnose, Planetarium, config.extensions, install, hot reload, reload, dispose, Clover, gap

#### Captions

- How do I add something new to the town?
- Write a JSON manifest with a version, an ID and a list of contributions. Each contribution picks one of 36 points and gives it one payload.
- Does it have to be code?
- No JavaScript needed. This example adds a Ready to merge search, a counter that reads two and a Legend row. Put it in the town's config or in a Planetarium building, and it installs when the town loads.
- Why does the Dashboard example show four instead of two?
- It counts all open pull requests except the draft. Only two are ready to merge. Two experimental points work together here: metrics samples the count with SQL, and dashboards plots those samples over time.
- What stops a bad extension?
- The validator. It rejects unknown points, CSS, raw colours, a low-contrast logo, blank chart labels and script commands, and it says exactly where the problem is. A broken hot reload keeps the last good version.
- Can I browse a store of extensions?
- Not yet. There's no gallery, no loading a manifest from a URL and no file watching. Those are gaps.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/merge-desk with three issues and five pull requests, two of them ready to merge. Variants: no extension; the demo.merge-desk manifest installed via config.extensions; the same contributions as a Planetarium building. The Ready to merge HUD counter reads 2."},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.merge-desk\",\"contributes\":[{\"id\":\"ready-prs\",\"point\":\"picker.views\",\"view\":{\"heading\":\"Ready to merge\",\"aliases\":[\"mergeable\"],\"filter\":{\"kind\":\"pull\",\"ready\":true}}},{\"id\":\"ready-count\",\"point\":\"hud.widgets\",\"widget\":{\"type\":\"counter\",\"label\":\"Ready to merge\",\"icon\":\"git-merge\",\"tone\":\"ok\",\"picker\":\"ready-prs\"}},{\"id\":\"ready-legend\",\"point\":\"legend.items\",\"item\":{\"markers\":[{\"icon\":\"git-merge\",\"tone\":\"ok\"}],\"picker\":\"ready-prs\",\"value\":\"Ready to merge: approved, checks passing, no conflict\"}}]}"},
  {"type":"text","text":"Fourth variant: Dashboard loads demo.flow from config.extensions and opens demo.flow:desk. The experimental metrics entry samples four open PRs, excluding the draft, with interval 1 and capacity 60. The dashboards entry plots the last minute of simulation time in a Merge desk chart. Its title collapses or expands it. Dashboards closes or reopens it."},
  {"type":"code","text":"SELECT COUNT(*) AS value FROM pulls WHERE state = 'open'\n\nSELECT time, value FROM observations WHERE metric = 'demo.flow:open' AND time >= :range_start AND time <= :range_end ORDER BY time"},
  {"type":"table","caption":"All 36 contribution points by purpose","columns":["Group","Points","Shown on"],"rows":[
    ["Experimental","dashboards, metrics","ext-manifest"],
    ["HUD and signals","hud.widgets, alerts, legend.items, settings.controls, notifications.filters","ext-hud"],
    ["Map and streets","minimap.layers, minimap.attention, city.layers, city.bars, lots.actions","ext-map"],
    ["Look and language","lots, brands, ui.locales","ext-themes"],
    ["Find and inspect","picker.views, navigation.groups, inspector.sections, tooltip.fields, dialog.views, dialog.fields, dialog.timeline, dialog.labels, dialog.users, dialog.actions","ext-inspect"],
    ["Act and delegate","actions, interactions, issue.templates, session.prompts, session.context, session.review, queue.cards, queue.review, craft.recipes, crafting.tabs, clover.projections","ext-actions"]]},
  {"type":"table","caption":"Rejected manifests (validator excerpts)","columns":["Attempt","Validator message"],"rows":[
    ["Unknown point","point: expected one of hud.widgets, minimap.layers, picker.views, …"],
    ["Custom CSS","unknown property style"],
    ["RGB colour","widget.tone: expected one of open, ok, warn, fail, info, accent, done, agent, run, idle"],
    ["Low-contrast logo","brand.fg: logo needs at least 3:1 contrast against brand.bg"],
    ["Blank chart label","widget.label: expected a nonempty accessible label, number or binding"],
    ["Blank legend text","item.value: expected a nonempty accessible label, number or binding"],
    ["Script command","widget.command: expected one of camera.left, camera.right, camera.in, …"],
    ["Unknown search","widget.picker: unknown picker ghosts"]]},
  {"type":"table","caption":"Installation routes","columns":["Route","Status"],"rows":[
    ["config.extensions in the URL scenario","implemented"],["Planetarium building in town data","implemented"],["Extension preview (?diagnose)","implemented"],["Embedding page: install, reload, dispose","implemented"],["Clover authoring","live"],["Load from a manifest URL","gap"],["Extension gallery","gap"],["File-watch hot reload","gap"]]}
]

#### Evidence

verified: 0ddbaeed618dcda2d967f136a011a9bd4404feb8 2026-12-13
code: src/engine/ui/extension.schema.json
code: src/engine/ui/dashboard.schema.json
code: src/engine/ui/dashboard-overlay.js
code: src/engine/ui/dashboard-data.js
code: src/engine/ui/manifest.js
code: src/engine/ui/registry.js
code: src/engine/ui/preview.js
code: src/engine/ui/planetariums.js
code: src/engine/view.js
code: public/play.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 62.1
scores: thesis 3, arc 1, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: 4df14a517c10
rubric: 1
ranked: 2026-12-18
why: Code, inventory and install routes bury the payoff: one search powers three views.
fix: Staged reveal: click the counter first, then trace it to the search and legend. Title: One search powers the list, counter and legend.

### Fix the last red check and the HUD alert disappears {#ext-hud}

#### Notes

illustrative

#### Summary

A synthetic town, demo/ops-deck, starts with three open bugs and four pull requests. Only PR #12, Include the final export row, is open with failing checks; PR #13 awaits review and PR #14 is a draft. One manifest, demo.check-watch, adds a saved search for open pull requests with failing checks (picker.views) and a HUD alert badge (alerts) that shows while that search has a match. Its words state the condition, its tone rises from warn to fail above one match, and View opens the same search.

Before the town loads, the Before the fix frame is drawn from the data with the manifest's own rule: the search matches PR #12, so the alert reads "Failing checks on an open PR: fix before merging". The After PR #12's checks pass frame stays open ("? matches", dashed, "Nothing has changed yet") until the player acts; the lede says the badge shows while the search matches. Pressing Fix PR #12 fills the After frame at once from the authored rule: 0 matches, "No alert: the search is empty" in the same HUD position, still dashed and labelled "Projected by the alert rule · the town confirms once loaded". Once the town is live, both frames are redrawn from town state by the manifest's rule and the status line reports the live HUD badge. Three steps follow the alert in the running town, with the camera on PR #12 throughout. Read the alert reads the badge and the search's matches from the town. Open its search presses the alert's View and lists the same saved search. Fix PR #12 is the explicit action: a pushed fix makes PR #12's checks pass (simulated), and the After frame is replaced by the running town's reading: zero matches, no alert, the badge gone from the same spot. Nothing else changes; Back rewinds to the starting data.

An optional disclosure shows the manifest and keeps the other HUD points: Compare without extension reloads the same data and seed with the built-in HUD only; four buttons add one more manifest each (hud.widgets goal card, awaiting review counter with trend, chart with values as text and Map button; legend.items Rooftop light row; settings.controls Town music and live hints; notifications.filters dependency-bump recipe), and a button fails PR #12's checks again so the alert returns.

Gaps:
- Synthetic towns have no notification inbox, so a notifications.filters recipe installs and validates but draws nothing without signing in.
- HUD toolbar buttons cannot open saved searches; only counters, alert badges and legend rows can.
- Alerts have no viewer API; the deck reads the badge and presses View in the town's HUD.

#### Keywords

extensions, contributes, alerts, badge, saved search, picker.views, pickerCount, failing checks, checks, View, tone, warn, fail, HUD, before and after, prediction, hud.widgets, goal card, counter, trend, legend.items, settings.controls, notifications.filters, illustrative

#### Captions

- The last slide built a counter from JSON. Can a manifest also tell me when something's wrong?
- Yes, with an alert. This one shows while a saved search, open pull requests with failing checks, has a match. Here only pull request twelve matches, so the badge says fix before merging.
- And what does View open?
- The same saved search the alert counts. One list, one rule: the badge and the list can't disagree.
- So how do I make it go away?
- Fix what it counts. Push a fix, pull request twelve's checks pass, the search is empty and the alert disappears from the same spot. The extension never fixed anything; it just followed the facts.
- And it's not just alerts?
- No. Goal cards, trend counters, Legend rows and Settings hints work the same way. Next, extensions change the map to show what's holding up a release.

#### Steps

- Read the alert: read the failing-checks badge and the search's matches from the running town, with the camera on PR #12.
- Open its search: press the alert's View and list the same saved search (PR #12).
- Fix PR #12: push a fix so its checks pass; the search empties and the alert disappears from the same spot.

#### Reading

[
  {"type":"text","text":"ILLUSTRATIVE. Synthetic town demo/ops-deck: three open bugs and four pull requests; only PR #12 is open with failing checks. One manifest adds a saved search (open pull requests with failing checks) and a HUD alert that shows while it has a match. Steps read the alert, open its search, then fix PR #12 and watch the alert disappear."},
  {"type":"table","caption":"Before and after, from the manifest's rule","columns":["Frame","Saved search matches","HUD alert"],"rows":[
    ["Before the fix","PR #12 Include the final export row","Failing checks on an open PR: fix before merging (warn, View)"],
    ["After PR #12's checks pass","0","Hidden"]]},
  {"type":"table","caption":"Steps","columns":["Step","Town action","Reading"],"rows":[
    ["Read the alert","Select PR #12","Badge text and search matches from the running town"],
    ["Open its search","Press the alert's View","Open PRs with failing checks: PR #12"],
    ["Fix PR #12","PR #12 checks pass (explicit, simulated)","Search empty; alert gone from the same spot"]]},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.check-watch\",\"contributes\":[{\"id\":\"failing-prs\",\"point\":\"picker.views\",\"view\":{\"heading\":\"Open PRs with failing checks\",\"aliases\":[\"red checks\"],\"filter\":{\"kind\":\"pull\",\"state\":\"open\",\"checks\":\"failure\"},\"secondary\":\"review\"}},{\"id\":\"checks-alert\",\"point\":\"alerts\",\"widget\":{\"type\":\"badge\",\"tone\":\"warn\",\"picker\":\"failing-prs\",\"visible\":{\"pickerCount\":\"failing-prs\",\"above\":0},\"highlight\":{\"when\":{\"pickerCount\":\"failing-prs\",\"above\":1},\"tone\":\"fail\"},\"value\":{\"when\":{\"pickerCount\":\"failing-prs\",\"above\":1},\"then\":\"Failing checks on several open PRs: fix before merging\",\"else\":\"Failing checks on an open PR: fix before merging\"}}}]}"}
]

#### Visualization

slide-type: concept
techniques: small-multiples, map
composition: juxtaposed
animation: staged-transition
devices: highlight, direct-labels

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/extension.schema.json
code: src/engine/ui/manifest.js
code: src/engine/ui/registry.js
code: src/engine/ui/render.js
code: src/engine/ui/hud.json
code: src/engine/ui/notifications.js
code: src/engine/render/buildings.js
code: src/engine/view.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 95.5
scores: thesis 3, arc 3, focus 3, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: 00e5f49d24e5
rubric: 1
ranked: 2026-12-18
why: The empty badge slot lands the fix; projection is marked, but the fixture says ILLUSTRATIVE, not SYNTHETIC.
fix: Direct labels: mark the fixture SYNTHETIC and distinguish projected from confirmed state. Title: Fix the last red check and the alert clears.

### Map layers expose what's holding up v2.0 {#ext-map}

#### Notes

illustrative

#### Summary

A synthetic town, demo/release-train, holds epic #1 (Ship v2.0, release candidate v2.0.0-rc.1) with sub-issues #2, #3 and #4 chained by blockers. Open PR #6, Settings store adapter, would close #2 when merged; its checks have failed and its review is pending. The slide adds extension manifests to that town and follows a single story: which work holds up the release, and why.

The side panel builds the release path from the town's data before the town loads, reading from the release down to its cause and revealing one row per step: epic #1 opens alone; the chain appears with the path (#1 waits on #4, #4 is blocked by #3, #3 by #2, the first blocker); and PR #6, linked as the PR to close #2, appears last. Four steps follow the same path in the running town. The town opens on its built-in streets with the Release path off. Light the path turns on the Release path street layer (city.layers relations blocks plus parent), selects the epic and reports its wire count; unrelated wires dim. Find the blocker selects #2, the first issue in the chain. See what holds it adds the Shipping PRs layer (closes) and selects PR #6, reading its checks and review from the running town. Read the reason first shows the authored Attention rule that matches PR #6, taken from the second manifest's minimap.attention rules (Checks failed: fix before the release), even before the town loads; it then opens the Map's Attention layer and replaces that with the reason the running town gives, or reports that none was shown. The checks stay red until someone or a configured workflow acts; the layer only changes what the town draws and how it explains it.

An optional disclosure shows the two manifests and keeps the other map points: Compare without extensions reloads the same data and seed with built-in streets only, Review state and PR size switch to SQL Map layers (PR size uses the colour-blind-safe Cividis scale), and Build menu opens the relabelled lots.actions menu. Bars over buildings are still replaced by city.bars in the running town.

Gaps:
- Street layer checkboxes have no viewer API; the deck toggles the Layers panel inputs.
- Attention reasons have no viewer API; the deck opens the Map's own data list and reads it.
- lots.actions can relabel and reorder but not hide a built-in choice or add a new kind of building.

#### Keywords

extensions, contributes, city.layers, street layer, Release path, wires, blocks, parent, closes, Shipping PRs, epic, sub-issue, blocker, release, v2.0.0-rc.1, pull request, failing checks, minimap.attention, Attention, reason, Map, minimap.layers, Cividis, city.bars, lots.actions, build menu

#### Captions

- The previous slide put live facts in the HUD. Here, version two is waiting on something. Can an extension change the map to show what?
- Yes. A manifest adds a Release path street layer. Same town, same data: switch it on, select the epic, and its chain of blockers lights up as wires on the roads.
- Where does the chain start?
- Walk it down: the epic waits on four, four is blocked by three, three by two. Issue two is first; nothing downstream can finish before it.
- So what's holding issue two?
- Pull request six would close it, and its checks have failed. The layer doesn't fix that; the checks stay red until someone acts.
- Does the town say why it matters?
- A second manifest rewrites Attention: open the Map and PR six reads "Checks failed: fix before the release". Next, extensions surface triage facts.

#### Steps

- Light the path: turn the Release path layer on and select epic #1; the panel reports its wire count and unrelated wires dim.
- Find the blocker: select #2, the first issue in the chain.
- See what holds it: add the Shipping PRs layer and select PR #6, reading its checks and review from the running town.
- Read the reason: open the Map's Attention layer and show the manifest's reason for PR #6.

#### Reading

[
  {"type":"text","text":"Synthetic town demo/release-train: epic #1 Ship v2.0 (release candidate v2.0.0-rc.1) with sub-issues #2, #3, #4 chained by blockers. Open PR #6, Settings store adapter, would close #2, with failed checks and a pending review. One manifest adds street layers and another adds release Attention rules; the steps follow the path down from the epic to its first blocker and the pull request holding it."},
  {"type":"table","caption":"Release path drawn on the slide, revealed top to bottom","columns":["From","Relation","To","State"],"rows":[
    ["#1 Ship v2.0","waits on","#4 Write the v2.0 upgrade guide","blocked by #3"],
    ["#4 Write the v2.0 upgrade guide","blocked by","#3 Sync offline edits","blocked by #2"],
    ["#3 Sync offline edits","blocked by","#2 Move settings to the new store","first blocker"],
    ["#2 Move settings to the new store","PR to close it","PR #6 Settings store adapter","checks failed"]]},
  {"type":"table","caption":"Steps","columns":["Step","Town action","Reading"],"rows":[
    ["Light the path","Release path layer on (off at first); select epic #1","Release path wire count; unrelated wires dim"],
    ["Find the blocker","Select #2","First issue in the chain"],
    ["See what holds it","Shipping PRs layer on; select PR #6","Checks, review and health from the running town"],
    ["Read the reason","Open the Map's Attention layer","Checks failed: fix before the release"]]},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.release-paths\",\"contributes\":[{\"id\":\"path\",\"point\":\"city.layers\",\"layer\":{\"name\":\"Release path\",\"tone\":\"warn\",\"enabled\":true,\"relations\":[\"blocks\",\"parent\"]}},{\"id\":\"shipping\",\"point\":\"city.layers\",\"layer\":{\"name\":\"Shipping PRs\",\"tone\":\"ok\",\"enabled\":true,\"relations\":[\"closes\"]}}]}"}
]

#### Visualization

slide-type: diagram
analytical-intent: flow
narrative-pattern: journey, reveal
techniques: flow-diagram, map
composition: juxtaposed
animation: staged-transition
devices: highlight, annotation, direct-labels

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/extension.schema.json
code: src/engine/ui/manifest.js
code: src/engine/ui/registry.js
code: src/engine/ui/hud.json
code: src/engine/ui/layers.js
code: src/engine/minimap.js
code: src/engine/view.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 100
scores: thesis 3, arc 3, focus 3, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 42588d38096c
rubric: 1
ranked: 2026-12-18
why: The dependency chain leads from the release to a specific PR without implying the layer fixes it.
fix: Highlight: dim the chain when PR #6 is revealed. Title: Follow the release path to the PR with failing checks.

### Extension advice on a failing PR leaves review rules unchanged {#ext-inspect}

#### Notes

illustrative

#### Summary

Two live towns load the same synthetic demo/triage-desk data and seed, each with pull request #11, Fix Safari cookie flag, inspected. Only the right-hand town loads one manifest: a picker.views saved search, Failing pull requests, and an inspector.sections section, Before you review, visible only while the inspected PR matches that search (itemInPicker). With checks failing, both inspectors report the same decision state: checks failing, review pending, PR open, Review required and Merge pull request unchanged. Only the extended inspector adds the text "Checks are failing on #11. Ask Copilot to fix them before anyone reviews." Pressing the slide's demo control, Demo: fix checks on #11, updates #11's checks to success in both running towns; the engine then hides the section because #11 has left the search, while the PR stays open and waiting for review. Demo: restore failing checks brings the advice back. The section is text only: it adds no button, check, rule or approval, and it does not fix or review the PR.

Gaps:
- The deck's demo controls apply the fix and the restore with world.update in each town; no workflow, CI run or developer in the town runs them.
- The official still is a labelled recording of the live run (same rows, advice before and after); live towns and Play load on the slide.
- The other display points (saved searches with aliases, Buildings list groups, tooltip fields, dialog views and issue-form layout) are described in Reading, not demonstrated on this slide.

#### Keywords

extensions, contributes, inspector.sections, itemInPicker, picker.views, saved search, inspector, details dialog, failing checks, review, advice, demo control, matched comparison, same seed, synthetic town, manifest

#### Captions

- Two towns, the same failing pull request. One has an extension installed. Can it change what you see without changing what you're allowed to do?
- Open #11 in both. Checks failing, waiting for review, still open, identical. Only the extended inspector adds a Before you review note: ask Copilot to fix the checks first.
- So does that advice block the review, or fix anything for you?
- Neither. Use the slide's demo control to fix the checks: the section disappears because #11 has left the failing search. It's still open and still waiting for a reviewer.
- Advice is useful. Could an extension go a step further and suggest the next action?
- It can draft one. Next, an action extension prepares the message, and you still decide whether to send it.

#### Reading

[
  {"type":"text","text":"Synthetic town demo/triage-desk, loaded twice with the same data and seed. Pull request #11, Fix Safari cookie flag, starts open with failing checks and review pending; it closes issue #4. Only the With extension town loads the manifest below."},
  {"type":"table","caption":"Inspector of PR #11, read from both running towns","columns":["Row","Without","With extension, checks failing","With extension, after the demo fix"],"rows":[
    ["Checks","Failing, then Passing after the demo fix","Failing","Passing"],
    ["Review","Waiting for review","Waiting for review","Waiting for review"],
    ["Pull request","Open, not merged","Open, not merged","Open, not merged"],
    ["Before you review","No section","Checks are failing on #11. Ask Copilot to fix them before anyone reviews.","No section"]]},
  {"type":"text","text":"Demo: fix checks on #11 is a slide demo control, not a game or CI action: it sets #11's checks to success in both towns with world.update. The section then disappears because #11 no longer matches the Failing pull requests search. Nobody reviewed, approved or merged #11, and Demo: restore failing checks brings the advice back."},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.review-notes\",\"contributes\":[{\"id\":\"failing-prs\",\"point\":\"picker.views\",\"view\":{\"heading\":\"Failing pull requests\",\"filter\":{\"kind\":\"pull\",\"state\":\"open\",\"checks\":\"failure\"}}},{\"id\":\"advice\",\"point\":\"inspector.sections\",\"widget\":{\"type\":\"section\",\"label\":\"Before you review\",\"visible\":{\"itemInPicker\":\"failing-prs\"},\"value\":{\"template\":\"Checks are failing on {itemRef}. Ask {itemAuthor} to fix them before anyone reviews.\"}}}]}"},
  {"type":"table","caption":"Other display points for the same kind of manifest (documented, not shown on this slide)","columns":["Point","What it adds"],"rows":[
    ["picker.views","Saved searches in Clover's Browse list, with aliases and extra text per result"],
    ["navigation.groups","Headings, order and row text for the keyboard Buildings list"],
    ["tooltip.fields","Up to three extra facts on hover or keyboard focus, scoped by kind"],
    ["dialog.views","Ordered rows and advice in a kind-specific details dialog, such as a release or dependency"],
    ["dialog.fields, dialog.users, dialog.labels, dialog.timeline, dialog.actions","Labels, guidance and order of the issue form's controls"]]}
]

#### Visualization

slide-type: diagram
techniques: table, small-multiples
composition: juxtaposed
animation: staged-transition

#### Evidence

verified: c58a1568e8dfc4faa47a7d1b4872c477fb4207fe 2026-12-18
code: src/engine/ui/extension.schema.json
code: src/engine/ui/manifest.js
code: src/engine/ui/registry.js
code: src/engine/ui/bindings.js
docs: skills/repotown/references/contributes.md

#### Rank

total: 86.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 3cc6a4666f7c
rubric: 1
ranked: 2026-12-18
why: A matched comparison from failing checks through a right-only note to its removal with review still pending. The inspectors are dense; the table carries most of the explanation. Synthetic and no-CI limits are visible.
fix: Mute matching inspector fields and emphasize the advice by difference. Title: Extension advice appears only while #11 fails, and review is still required.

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

### Change the skin, not the signal {#ext-themes}

#### Notes

illustrative

#### Summary

In the simulated demo/lantern-lane town, pull request #5 already has failing checks and a pending review. One extension reports that existing failure as a town alert; it does not change the check or the pull request. Four cards show that alert recorded in the live town with the same camera, in Night shift, Daylight, Dark dimmed and High contrast: the ink changes and the words stay the same. The authored beats land on Daylight, the first switch.

The manifest names the semantic tone `fail`, not a colour; RepoTown chooses the ink for whichever skin the player picks. Under each crop, a bar in that skin's fail ink shows the swatch's contrast against the skin's background, with a line at 4.5:1, the minimum RepoTown lifts every UI tone ink (alerts and HUD) to; map lot and layer inks use 3:1. The ratios cover swatches only; they are not an accessibility audit of the interface. Each card names its fail ink in hex, so the dark skins can be told apart without the bars. Dark dimmed shows the lift at work: it inherits the default dark red #f85149, which reaches only 4.4:1 on that grey, so RepoTown lifts it to #f85a52 (4.7:1); a thin bar in the original colour stops just short of the line under the lifted one. The extension never had to know. Each card is also a button that applies its skin to the smaller live town; until it loads, and in stills, a labelled recorded frame stands in.

#### Keywords

extensions, contributes, alerts, badge, failed checks, semantic tone, skins, Night shift, Daylight, Dark dimmed, High contrast, contrast swatch, 4.5:1 reference line, small multiples

#### Captions

- PR five's checks were already failing. The extension only reports that failure, and its manifest says "fail", not red.
- So who picks the red? You do. Flip your skin to Daylight and RepoTown re-inks the same words for a light background.
- High contrast pushes the ink brighter. Dark dimmed's usual red fell short of four point five to one on its grey, so RepoTown lifted it for you.
- Now it's your turn: tap any card and the live town re-inks while the words stay put.

#### Steps

- Daylight joins Night shift: a deeper red ink, same words. Each bar shows its fail swatch's contrast against a 4.5:1 line.
- Dark dimmed and High contrast join. Dark dimmed's red fell short of the 4.5:1 line, so RepoTown lifted it.
- Your turn: pick any card to apply its skin to the live town.

#### Reading

[
  {"type":"text","text":"In the simulated Lantern Lane town, PR #5 (Cluster nearby pins) already has failing checks and a pending review. The extension reports that failure as an alert; it does not change the check. In every skin the alert reads “Failing checks on an open PR: fix before merging.”"},
  {"type":"table","caption":"Contrast of the fail swatch against its skin background (RepoTown palette; not a WCAG assessment of the interface)","columns":["Skin","Contrast"],"rows":[["Night shift","5.6:1"],["Daylight","4.9:1"],["Dark dimmed","4.7:1"],["High contrast","7.4:1"]]},
  {"type":"code","text":"{\"type\":\"badge\",\"tone\":\"fail\",\"picker\":\"checksFailing\",\"visible\":{\"pickerCount\":\"checksFailing\",\"above\":0},\"value\":\"Failing checks on an open PR: fix before merging.\"}"},
  {"type":"text","text":"RepoTown lifts every UI tone ink (alerts and HUD) to at least 4.5:1 against the skin background; map lot and layer inks use 3:1. In Dark dimmed the inherited default dark red #f85149 reaches only 4.4:1, so the alert uses #f85a52 instead. A functional tone must use the schema's named tones: RGB values and hex strings such as #ff0000 are not valid tones. Decorative brand badges have separate colour and contrast rules. Other contributions can pair lot tones with paving patterns or translate UI strings with locale packs."}
]

#### Visualization

slide-type: concept
techniques: small-multiples, bar-chart, custom:recorded-crop
composition: juxtaposed
animation: custom:bar-grow, custom:direct-skin-switch

#### Evidence

verified: 56b4791e63b7749e2a30492ae6f3e28c39936c5b 2026-12-18
code: src/engine/ui/extension.schema.json
code: src/engine/ui/manifest.js
code: src/engine/ui/render.js
code: src/engine/render/palette.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/branding.md

#### Rank

total: 89.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: 0921197f2b4c
rubric: 1
ranked: 2026-12-18
why: The Daylight switch and Dark dimmed lift make the same-warning, different-ink idea stick, but repeated controls and a dense legend compete with the demo.
fix: Reveal each contrast bar at its true length, crop recorded View buttons, and tell PDF readers to open the interactive deck to try skins.

### Stacked extensions turn the stock town into a security desk {#ext-combined}

#### Notes

illustrative

#### Summary

This slide closes the Extending RepoTown band by putting several extensions together in one town. The synthetic town demo/security-desk has three issues, four pull requests (three of them fixes, one with failing checks), four code scanning alerts (a critical SQL injection, a high cross-site scripting alert, medium hard-coded credentials and a fixed low finding) and three npm packages (one with a critical alert, one moderate, one current). Both variants use the same data and seed. Stock shows RepoTown's built-in HUD, Map and inspector. Security desk adds three Planetarium buildings to the town data. Each building carries one manifest, and together they make 13 contributions on 10 points from all five groups of the band.

- Watchtower (desk.watch): Vulnerable packages and Critical and high findings saved searches, a HUD counter that reads 1 vulnerable package, and an alert badge shown while a critical or high finding is open.
- Map room (desk.map): a Security exposure Map layer that grades findings by severity in words and brightness, Attention rules that put security alerts first and give a reason, and a Fixes in flight street layer that wires each fix PR to its finding.
- Triage desk (desk.triage): Security findings first in the Buildings list with severity and location, a Response window row in the alert inspector (1 day for critical), Fix and Upgrade issue templates, hazard-striped terrain in the findings district and rails at the docks.

The Manifests tab shows each building's JSON in its own tab. Its Look buttons drive the town: Map layer (applied to the town, with its list), Attention, Inspect #21, Draft fix and Draft upgrade. Drafts are never filed. The Planetariums tab opens each building's summary and Extension JSON. It can also remove a building from the town data and add it back, which uninstalls or reinstalls only that concern. Clover authoring is described but not run because it needs the local Copilot SDK preview (live). Clover reads the contribution points and diagnostics and proposes a manifest. The same validator checks it, and a separate session summarizes the change. The player installs, reloads or dismisses it. Approval saves locally and commits nothing. Takeaway: small declarative manifests compose into a town for one role.

Gaps:
- Synthetic towns offer only GitHub's default labels in the issue form, so a template cannot suggest a custom label such as security.
- An extension cannot reuse a saved search that another extension owns, such as the built-in code scanning pack's critical search. Each manifest defines its own search.
- Clover authoring and Edit with Clover need the local Copilot SDK preview (live).

#### Keywords

extensions, composition, Planetarium, security desk, code scanning, Dependabot, picker.views, hud.widgets, alerts, minimap.layers, minimap.attention, city.layers, navigation.groups, inspector.sections, issue.templates, lots, Extension JSON, uninstall, reinstall, Clover, Edit with Clover, live, takeaway

#### Captions

- Can I use all of these extensions at once?
- Yes. This is the same town twice: stock, then as a security desk. Three Planetarium buildings each carry one manifest. One handles the HUD, one the map and streets, one the inspector, issue drafts and terrain.
- What changes when I switch?
- A counter for vulnerable packages and a red badge appear. The issues district gets hazard stripes, and green wires link each fix to its finding. The map grades findings by severity, and the alert shows a response window.
- And if the security team wants the HUD part gone?
- Remove the Watchtower building. The counter and badge disappear, and the map and triage desk keep working. Add it back and it installs again.
- Can Clover write one for me?
- In the local SDK preview, yes. You get a validated proposal and a separate summary, and you approve or dismiss it. The deck doesn't show that part.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/security-desk: three issues, four pull requests, four code scanning alerts (critical, high, medium open; one low fixed) and three packages (critical, moderate, current). Variants: Stock and Security desk (three Planetarium buildings in town data). Values are synthetic."},
  {"type":"table","caption":"Security desk: three Planetariums, 13 contributions on 10 points","columns":["Planetarium","Points","Visible effect"],"rows":[
    ["Watchtower (desk.watch)","picker.views ×2, hud.widgets, alerts","1 vulnerable packages counter; critical or high finding badge"],
    ["Map room (desk.map)","minimap.layers, minimap.attention, city.layers","Security exposure layer by severity; security-first Attention reasons; Fixes in flight wires"],
    ["Triage desk (desk.triage)","navigation.groups, inspector.sections, issue.templates ×2, lots ×2","Security findings list first; Response window row; Fix and Upgrade drafts; hazard-striped findings district"]]},
  {"type":"table","caption":"Ways to get an extension into a town, as shown in this band","columns":["Route","Status"],"rows":[
    ["Planetarium building in town data (remove to uninstall)","implemented"],["config.extensions","implemented"],["Clover authoring and Edit with Clover","live"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/ui/planetariums.js
code: src/engine/model.js
code: src/engine/catalog.js
code: src/engine/issues.js
code: src/engine/ui/code-scanning.json
code: src/engine/ui/extension.schema.json
code: src/engine/view.js
code: src/engine/clover.js
docs: skills/repotown/references/contributes.md
docs: skills/repotown/references/city.md

#### Rank

total: 74.2
scores: thesis 3, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 1021103f775f
rubric: 1
ranked: 2026-12-18
why: The live finale shows Stock beside the Clover checklist, leaving the security-desk payoff behind a toggle.
fix: End with Security desk selected, then remove the Watchtower to show what stays. Title: Remove the Watchtower; the rest of the security desk keeps working.

### Programming the developers {#band-developers}

#### Summary

Give residents rules, see how they score offers and follow a decision back to its cause.

#### Keywords

Programming the developers, RepoTown, chapter

#### Captions

- Who chooses the next job?
- Give residents rules, see how they score offers and follow a decision back to its cause.

#### Rank

total: 61.4
scores: thesis 2, arc 2, focus 1, encoding 2, evidence -, voice 3, memorability 1
fingerprint: fdac51fdb4d5
rubric: 1
ranked: 2026-12-18
why: The eleven-item agenda competes with the premise, and the divider has no distinctive hook.
fix: Mute the agenda in the chapter divider. Title: Give residents rules for choosing work.

### Each resident is a profile plus the playbooks it holds {#dev-cast}

#### Notes

illustrative

#### Summary

A resident's scenario profile sets its skills and attention budget. The developers in this example use five playbook verbs: code, review, repair, delegate to Copilot or investigate a failing pull request.

#### Keywords

cast, NPC, archetype, game.simulation.developers, skills, affinity, team, buddies, sessionLimit, proficiency, riskAversion, minimumScore, switchCost, starter templates, RepoTown.playbooks, town.code, town.review, town.repair, town.delegate, town.triage, verb, action, strategy, refactor, personal priority, inspector, Doing, To do, Last outcome, phase, agent session, scripted reviewer, avatar

#### Captions

- So every person in this town is running a different program?
- Pretty much. The scenario gives each resident skills, a team and how many agent sessions they can watch, and the playbooks they hold decide what work they'll even offer to take.
- What kinds of work can a playbook ask for?
- The developers here write code for an issue, review a pull request once any required checks pass, repair a finding, hand an issue to Copilot or investigate a red build. Click anyone to see their job, its phase and what's next.
- And someone with no playbook?
- They just follow a built-in script, like the reviewer who walks over to approve green pull requests. Give them a book and they join the shared work board.

#### Reading


[
  {"type":"text","text":"One synthetic town, demo/cast, paused at Monday 11:00 after two simulated hours. Cards select a resident and open its inspector; the readout combines its scenario profile with live board status. All work and outcomes are simulated."},
  {"type":"table","caption":"The cast","columns":["Resident","Avatar","Profile","Playbooks"],"rows":[
    ["Ada","Mona","ui 90, api 70; team web; buddy Bo; experienced","town.code"],
    ["Bo","Ducky","ui 80, a11y 85, test 70; team web; risk aversion 3","town.review at personal priority 12"],
    ["Cy","Mona","api 85, db 80; team platform; 3 agent sessions; experienced","town.delegate"],
    ["Dee","Ducky","ci 90, test 80, a11y 60; no agent sessions","town.triage"],
    ["Eli","Mona","api 88, db 75, ui 65; switch cost 10","town.repair and town.review"],
    ["Fay","Ducky","ops 90, api 70; learning; minimum score 5","custom team.security: code security issues with the refactor strategy, priority 30"],
    ["Gus","Ducky","none","none; reviewer script"]
  ]},
  {"type":"table","caption":"Developer verbs in this example","columns":["Verb","Target and result","Starter and base priority","Pay in coins"],"rows":[
    ["code","open issue, own pull request","town.code, 7","5"],
    ["review","approve or request changes once required checks pass; optional checks do not block review","town.review, 5","2, plus 1 after 12 hours"],
    ["repair","finding, change request or conflict, new head","town.repair, 7","4"],
    ["delegate","open issue, Copilot session and verified pull request","town.delegate, 7","0"],
    ["investigate","failing pull request, investigated, inconclusive or blocked","town.triage, 10 when more than 25 percent of open PRs fail","0"]
  ]},
  {"type":"text","text":"PM playbooks have four separate planning actions. createIssue opens an issue. createEpic opens an epic with two child issues. place adds a backlog issue to the map without assigning it. assign gives a placed open issue to a specific resident."},
  {"type":"table","caption":"Resident fields in game.simulation.developers","columns":["Field","Range and default","Effect"],"rows":[
    ["skills","domain to 0-100; omitted map gives 60-95","eligibility and competence"],
    ["affinity","-100 to 100","willingness, not skill"],
    ["team, buddies","ids","+2 teammate or +4 buddy on reviews"],
    ["sessionLimit","0-8, default 2","concurrent agent sessions to supervise"],
    ["proficiency","learning, practiced (default), experienced","briefing, steering and verification time"],
    ["riskAversion","0-10, default 1","penalty for large or conflicted pull requests"],
    ["minimumScore","-100 to 100, default 0","below it the resident stays idle"],
    ["switchCost","0-100, default 0","penalty for delegating while busy"]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/manifest.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/table.js
code: src/engine/scripts.js
code: src/engine/world.js
code: src/engine/view.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 62.1
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: e0f095274dc3
rubric: 1
ranked: 2026-12-18
why: Seven residents and a glossary hide the difference between capability and willingness to take work.
fix: Progressively disclose Skills and Assigned rules for one resident, then contrast with Gus. Title: Skills qualify a resident; rules tell them what work to take.

### Nothing moves until a playbook is assigned to a resident {#dev-assign}

#### Notes

illustrative

#### Summary

Residents only take work once a playbook is assigned to them, either seeded in the URL through config.playbooks or live through the board API's enable and setAssignments; pinning, importing or previewing a playbook never starts work.

#### Keywords

assign playbook, config.playbooks, board API, world.playbooks, setAssignments, enable, pin, disable, entries, preview, import, starter, town.review, town.code, town.repair, paused clock, cityTime, advanceTime, claims, submissions, reviews, merges, payroll, crafting table, Assignees, Enable playbook, resident grid, Apply changes, npcEditor, lock NPC behavior

#### Captions

- Two residents, four issues, two green pull requests, and the clock is paused. What happens if I just let a few days pass?
- Nothing at all. With no playbook assigned, nobody claims anything, no matter how long you wait.
- So the variants only change which playbooks the URL seeds?
- Exactly, same data and same seed. Give one resident the review starter and both pull requests get approved and merged on the first day or so. Give the other the code starter and pull requests start appearing, one per issue, but they sit waiting for review until both are assigned.
- Can I do that without reloading the town?
- Yes, through the board. Pinning a playbook just saves it disabled, so nothing moves. Only enable or setAssignments starts offering work. Players do the same at the crafting tables, and a level can lock that editor entirely.

#### Reading


[
  {"type":"text","text":"One synthetic town, demo/assign, with four open issues, two green pull requests by Copilot and two idle residents with UI and API skills. The clock is paused at Monday 09:00. The four variants differ only in config.playbooks. Counts are simulated outcomes from the deck's runs of the same seed, not measurements."},
  {"type":"table","caption":"Board counters after advancing the paused clock","columns":["Variant (config.playbooks)","After 1 day: claims, PRs opened, reviews, merged, coins paid","After 4 days: claims, PRs opened, reviews, merged, coins paid"],"rows":[
    ["none","0, 0, 0, 0, 0","0, 0, 0, 0, 0"],
    ["town.review for one resident","2, 0, 1, 1, 2","2, 0, 2, 2, 4"],
    ["town.code for the other resident","2, 1, 0, 0, 5","4, 4, 0, 0, 20"],
    ["both","4, 1, 1, 1, 7","9, 4, 4, 4, 29"]
  ]},
  {"type":"table","caption":"Board calls","columns":["Call","Effect"],"rows":[
    ["pin(manifest)","saves a disabled book; no work starts"],
    ["setAssignments(id, [{ manifest, priority }])","replaces one resident's whole list and activates those books; [] clears it"],
    ["enable(manifest, [ids])","replaces one book's definition and developer list and activates it"],
    ["disable(id)","stops new claims for everyone on that book"]
  ]},
  {"type":"code","language":"json","caption":"config.playbooks for the Both variant","text":"[{ \"manifest\": \"town.review\", \"developers\": [\"mona\"] }, { \"manifest\": \"town.code\", \"developers\": [\"ducky\"] }]"},
  {"type":"text","text":"In game, a crafting table opens the playbook in an issue-style form where players choose Assignees and Enable playbook, or a resident's grid where they drop playbooks and Apply changes. With game.features.npcEditor off, the tables are hidden and pin, enable and setAssignments throw, while existing assignments keep working. Gap: a URL cannot seed config.playbooks in a locked town."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/tiles.js
code: src/engine/playbooks/table.js
code: src/engine/view.js
code: src/engine/features.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 68.2
scores: thesis 2, arc 3, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: 394dd146297d
rubric: 1
ranked: 2026-12-18
why: Controls and counters bury the first move. Nothing moves overstates the result because the clock can still advance.
fix: Use a matched before and after with Mona's rule off and on. Title: Enable a review rule to put Mona to work.

### Waypoint puts backlog issues on the map {#dev-planning}

#### Notes

illustrative

#### Summary

Waypoint, the program manager, places a backlog issue in town. Ducky can then claim it without an explicit assignment.

#### Keywords

Waypoint, program manager, PM, backlog, unplaced, issue, epic, town.createIssue, town.createEpic, town.place, town.assign, town.code, claim

#### Captions

- Where is issue number one? I see the town hall, but no issue.
- It’s in the backlog. Advance the clock so Waypoint can give it a lot.
- There it is. Did Waypoint assign it to Ducky?
- No. Enable Ducky’s code playbook and advance again. Ducky claims the work, but the assignee still says none.
- What if I want the program manager to choose who works on it?
- Enable the assignment playbook separately. Placement alone just makes the work available.

#### Reading

[
  {"type":"text","text":"Waypoint is a resident with the pm role. The town.createIssue starter creates one issue. town.createEpic creates a parent and two child issues together. Each starts without a lot. The PM can place each independently; developers implement the children, not the parent."},
  {"type":"table","caption":"Issue #1 in the paused demo/planning town","columns":["Player action","Location","Assignee","Coding claim"],"rows":[
    ["Reset","Backlog only","None","None"],
    ["Advance Waypoint with town.place","Placed in town","None","None"],
    ["Enable town.code for Ducky and advance","Placed in town","None","Ducky"]
  ]},
  {"type":"text","text":"A coding claim records who is doing the work. The optional town.assign playbook instead records a specific qualified developer in issue.work.assigneeId after placement. The developer must have a matching code or delegate playbook."}
]

#### Evidence

verified: 02f39484376bc45cf6e3b49957b84dd7aee95ee6 2026-12-13
code: src/engine/playbooks/simulation.js
code: test/playbooks.test.mjs
docs: skills/repotown/references/playbooks.md

#### Rank

total: 89.4
scores: thesis 3, arc 3, focus 3, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 78fa715bab04
rubric: 1
ranked: 2026-12-18
why: The interaction separates placing an issue, assigning it, and claiming its work.
fix: Highlight Location then Coding claim while Assignee stays None. Title: Waypoint places the issue; Ducky chooses the work.

### Ducky gets one retry before submission {#dev-coding}

#### Notes

illustrative

#### Summary

Step through Ducky’s local coding task. An automated test fails, so Ducky debugs, edits and rebuilds before checking the change again and submitting it.

#### Keywords

Ducky, developer, coding, state machine, localChecks, edit, build, test, use, debug, retry, submission, CI

#### Captions

- Ducky took issue number one. What happens before we see a pull request?
- Start coding. Ducky edits the files, builds them and runs automated tests.
- One test failed. Can Ducky just run it again?
- First comes debugging, then an edit and a fresh build. There’s only one retry for the whole task.
- The tests passed this time. What does Use mean?
- Ducky tries the change manually, then submits it. CI, review and merge are separate.

#### Reading

[
  {"type":"text","text":"Ducky keeps the same claim on issue #1 throughout the local task. Start coding advances through preparation and travel to Edit. Next action stops at each change of phase."},
  {"type":"table","caption":"Ducky’s local checkout in sample/playbooks","columns":["Pass","Actions","Result"],"rows":[
    ["First attempt","Edit → Build → Test","An automated test fails on ui:b."],
    ["Only retry","Debug → Edit → Build → Test → Use","Ducky fixes the failed check, rebuilds, runs the tests and tries the change manually."],
    ["Submission","Publish the branch files","Local work ends. CI, review and merge are outside this task."]
  ]},
  {"type":"text","text":"The developer’s localChecks preference selects test for automated tests, use for manual testing or both for automated tests followed by manual use. All three start with a build. A second failure submits the current files without running any remaining checks."}
]

#### Evidence

verified: ce31d7e5dce86894c752035bf98516d4b589e6fd 2026-12-13
code: src/engine/playbooks/coding.js
code: test/playbooks.test.mjs
docs: spec/CityCoding.md

#### Rank

total: 81.8
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 805f3484b688
rubric: 1
ranked: 2026-12-18
why: The printed explanation reveals the player-driven retry before failure.
fix: Reveal the Test-to-Edit arrow and single retry limit when the test fails. Title: When a test fails, Ducky edits before retrying.

### Play the pull request before you merge {#dev-townbyte}

#### Notes

illustrative

#### Summary

Waypoint puts a missed catch on the town map. Play the same move on main and PR #2 to see whether doubling the paddle speed fixes it.

#### Keywords

Waypoint, program manager, town.place, backlog, TownByte, main.tb, Simulator, Town Hall, pull request, PR head, paddle, playtest, review

#### Captions

- Waypoint put issue number one on the map. Why can’t I catch that drop?
- Try it on main. Choose Town Hall, then Play. Hold the right arrow until the drop lands.
- Zero. I held it the whole time and still fell short.
- Press Shift and Escape to come back. Pick pull request number two, then Play. Hold right again.
- One! The paddle made it. Did Waypoint write the fix?
- No. Waypoint placed the issue. We supplied both versions of the game. Open main.tb to see the one line that changed.

#### Reading

[
  {"type":"text","text":"In demo/catch, Waypoint is a simulated program manager. The town.place playbook gives backlog issue #1 a lot. The lesson supplies both versions of main.tb, the source of a small game written in TownByte."},
  {"type":"text","text":"Select Town Hall or PR #2 to open that revision in the Simulator. Choose Play and hold Right until the drop lands. Shift+Esc returns to the slides. Repeat on the other revision."},
  {"type":"table","caption":"The same input on two revisions","columns":["Revision","First line of main.tb","Result"],"rows":[
    ["Town Hall · main","speed = 1","Miss (0). After 105 frames the paddle covers pixels 105–120. The drop starts at pixel 152."],
    ["PR #2 · faster","speed = 2","Catch (1). The paddle reaches the right edge in 72 frames and covers pixels 144–159."]
  ]},
  {"type":"text","text":"Only the paddle speed changes. Playing the pull request tests its proposed code without changing main or merging the PR."}
]

#### Evidence

verified: fc82ebebae4f2df7395a3a0c372abe8e38f24773 2026-12-14
code: public/cracktro/deck/dev-townbyte.js
code: src/engine/playbooks/simulation.js
code: src/engine/townbyte/simulator.js
code: test/play.browser.test.mjs
docs: skills/repotown/references/townbyte-spec.md

#### Rank

total: 100
scores: thesis 3, arc 3, focus 3, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: d9e8f5c2a7e7
rubric: 1
ranked: 2026-12-18
why: Repeating one move on main and the PR turns a miss into a catch and shows who proposed the fix.
fix: Keep the starting position matched and reveal the speed change after the catch. Title: Catch the drop on the PR before you merge it.

### A resident takes the offer with the highest score, and every term is a dial {#dev-priorities}

#### Notes

illustrative

#### Summary

Each resident ranks every eligible offer with one score: base priority plus preference, affinity, relationship and urgency, minus risk and switching cost, plus maintenance and 600 times coins per expected occupied minute, then claims the top offer that clears its minimum score.

#### Keywords

weighted scoring, score formula, priorities, personal priority, preferences, preferenceOffset, affinity, relationship, buddies, team, urgency, work.priority, security, maintenance, ux, risk aversion, PR size, conflicts, switchCost, minimumScore, willingness threshold, reward rate, coins, expected occupied minutes, board.status, todo, rejected, trace, claimed, parts, same seed, town.review, town.code, config.playbooks, game.simulation.developers

#### Captions

- One resident holds two playbooks, review and code, and has four offers on the table. Which one wins?
- The one with the highest score. Every offer adds up the same terms: the rule's priority, a seeded preference draw, affinity for the domain, a relationship bonus for a buddy's pull request, urgency from the work's priority, minus risk for big reviews, plus pay per expected minute.
- So by default the security fix and the dark theme tie at about fifteen, and the small review sits at eleven?
- Right, and a tie goes to the older work, then the seat. Now drag the review priority to fifteen. The town reloads with the same seed and the small review jumps to the top at twenty-one, because only that one dial changed.
- And if I raise the minimum score?
- Every offer falls below it and the resident stays idle; the board lists each refusal. Press Let the resident choose and the claim in the engine's own trace carries exactly the same parts.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/priorities, seed dev-priorities, clock paused at Monday 09:00. One resident holds the town.review and town.code starters. Offers: code #1 (api, security), code #2 (ui, ux), review PR #11 (ui, 60 lines, by a buddy teammate), review PR #12 (api, 640 lines, by Copilot). Values are simulated, read from board.status and the board trace."},
  {"type":"code","language":"text","caption":"Score formula","text":"score = base priority + preference + affinity + relationship + urgency - risk - switching cost + maintenance + 600 * coins / expected occupied minutes"},
  {"type":"table","caption":"Where each term comes from","columns":["Term","Source"],"rows":[
    ["base priority","rule priority (review 5, code 7) or a personal { id, priority } override in config.playbooks"],
    ["preference","seeded draw from the rule model's preferenceOffset (default -3, 0, +3 at 20/60/20%)"],
    ["affinity","game.simulation.developers.<id>.affinity for the work's domain"],
    ["relationship","reviews only: +4 buddy author, +2 teammate"],
    ["urgency","work.priority: security +6, maintenance +2, ux 0"],
    ["risk","reviews only: riskAversion * (size multiplier - 1 + 2 if conflicts); 1, 2 or 4 by changed lines"],
    ["switching cost","switchCost when taking a delegation while busy"],
    ["maintenance","refactor strategy only: debt benefit / 10, bounded -5 to +10"],
    ["600 * coins / minutes","review 2 coins, code 5 coins over the expected occupied minutes"]
  ]},
  {"type":"table","caption":"Ranked offers (score) under each dial setting","columns":["Setting","1st","2nd","3rd","4th"],"rows":[
    ["defaults","code #1 15.2","code #2 15.2","review #11 11.1","review #12 2.3"],
    ["review priority 15","review #11 21.1","code #1 15.2","code #2 15.2","review #12 12.3"],
    ["ui affinity +10","code #2 25.2","review #11 21.1","code #1 15.2","review #12 2.3"],
    ["not a buddy","code #1 15.2","code #2 15.2","review #11 9.1","review #12 2.3"],
    ["not a buddy, risk aversion 0","code #1 15.2","code #2 15.2","review #11 9.1","review #12 5.3"],
    ["minimum score 20","idle","","",""]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/board.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/manifest.js
code: public/play.js
docs: skills/repotown/references/playbooks.md

#### Rank

total: 74.2
scores: thesis 2, arc 2, focus 1, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: 57deb4deb520
rubric: 1
ranked: 2026-12-18
why: Six controls, the formula and a breakdown compete before the first move; not every term is a visible dial.
fix: Use a ranked-bar reveal for one review-priority adjustment. Title: Raise review priority and watch Ducky change jobs.

### Same four people, different roles: compare what each team ships {#dev-compare}

#### Notes

illustrative

#### Summary

Three synthetic towns with the same ten open bugs, the same four equally skilled residents (Ada, Bo, Cy, Dee) and the same seed, differing only in which starter playbooks each resident holds. Generalists: all four hold town.code, town.review and town.repair. Specialists: Ada and Bo code and repair, Cy and Dee only review. One reviewer: Ada, Bo and Cy code and repair, Dee is the only reviewer. Run 1 day and Run 1 week advance all three paused clocks by the same game time. A table compares claims by kind, PRs opened, reviews and requested changes, PRs merged, payroll coins paid and idle time on shift; a stacked bar chart with patterns and in-bar numbers shows how each team's on-shift time splits between coding, reviewing, repairing and idle. All outcomes are simulated.

#### Keywords

generalists, specialists, specialized developers, responsibilities, policy, behavioral policy, playbooks, town.code, town.review, town.repair, residents, claims, reviews, merged pull requests, payroll, coins, idle time, review bottleneck, A/B/C comparison, seed, simulated

#### Captions

- We've given residents playbooks one at a time. What happens when the whole team's roles change?
- Three towns, identical data, skills and seed. Only the playbooks each of the four residents holds differ: everyone does everything, two coders and two reviewers, or three coders and a single reviewer.
- And one button moves all three?
- Run 1 week advances every paused clock by the same game time. The table reads each town's playbook board: claims by kind, PRs opened, reviews, merges, coins and idle time.
- What does a week look like?
- In this seed the generalists merge the most and sit idle the least. The specialist reviewers wait for work early on while their coders wait for review, so that team is idle about a third of its shift. A lone reviewer becomes the queue.
- So specialists are worse?
- Not in general; these are simulated outcomes for one scenario. The point is that a resident's responsibilities are a policy you can program, and you can compare policies side by side before trying them on a real team.

#### Reading


[
  {"type":"text","text":"Three synthetic towns, all demo/team-10: 10 open bugs (5 ui, 5 api), 4 residents (Ada, Bo, Cy, Dee) with skills ui 80 and api 80 and team web, seed dev-compare, one required reviewer, no meetings, paused clock (one game day is 20 game seconds). Generalists: everyone holds town.code, town.review and town.repair. Specialists: Ada and Bo hold town.code and town.repair; Cy and Dee hold town.review. One reviewer: Ada, Bo and Cy hold town.code and town.repair; Dee holds town.review. All outcomes are simulated by RepoTown's models, not measurements of real teams."},
  {"type":"table","caption":"Example simulated readout after 7 game days","columns":["Metric","Generalists","Specialists","One reviewer"],"rows":[["Claims code · review · repair","10 · 11 · 2","10 · 7 · 0","10 · 7 · 1"],["PRs opened","10","8","10"],["Reviews (changes asked)","9 (1)","6 (1)","6 (0)"],["PRs merged","8 / 10","5 / 10","6 / 10"],["Payroll coins paid","79","52","70"],["Idle on shift","9%","30%","19%"]]},
  {"type":"table","caption":"On-shift resident time after 7 game days, % (simulated; sampled every 36 simulated minutes during working hours)","columns":["Team","Coding","Reviewing","Repairing","Idle"],"rows":[["Generalists","58","27","5","9"],["Specialists","49","21","0","30"],["One reviewer","56","23","2","19"]]},
  {"type":"text","text":"Chart: one stacked horizontal bar per team; coding is solid, reviewing hatched, repairing dotted and idle empty, with the percentage written inside each segment wide enough to hold it and a pattern legend. Idle includes waiting for CI."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/board.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 72.7
scores: thesis 2, arc 2, focus 2, encoding 3, evidence 2, voice 1, memorability 3
fingerprint: 168f4429ed19
rubric: 1
ranked: 2026-12-18
why: Day 7 confirms specialists led in both merges (4/10) and idle time (23%); patterned bars distinguish idle time, but captions name the wrong merge leader.
fix: Use aligned bars for merges and idle time and sync the captions. Title: Specialists merged the most and idled the most in this run.

### A playbook's queries decide what a resident may take; the engine says why it won't {#dev-rules}

#### Notes

illustrative

#### Summary

A playbook's queries, metrics and rules decide which issues a resident may act on, the scenario decides whether the resident is qualified and how many agent sessions it may run, and the engine names the reason for every refusal.

#### Keywords

playbook manifest, rule grammar, simulation.queries, simulation.metrics, simulation.rules, query filters, kind, from, state, domain, priority, checks, minDebt, minForecast, ratioOfCounts, when, abovePercent, action, targets, strategy, cooldownMinutes, eligibility, qualification, skills, sessionLimit, claims, seats, Not qualified, Already assigned, Already has a pull request, Session limit reached, board.status, rejected, manifest diff, same seed, work hours, gaps, labels

#### Captions

- Here the resident holds one small playbook: a query for open issues and a rule that codes them. Six issues, two offers. Why not the other four?
- The engine says why, item by item. The database query and the key rotation: not qualified, because the resident has no db or ops skill. The date picker is already assigned to someone else, and the webhook fix already has a pull request.
- Then I narrow the query to the api domain.
- The diff shows one changed line, and four issues stop being targets at all. That's different from a refusal: the playbook never offered them.
- What about a condition? Code only when more than half the open issues are security work.
- Three of six is fifty percent, and the comparison is strict, so the rule is gated: fifty percent is not above fifty percent. Lower it to twenty-five and the offers come back. Switch the action to delegate with a session limit of zero and every eligible issue says session limit reached.
- And labels or personal work hours?
- Not in the grammar today. Queries can't filter by label, shifts are fixed at weekdays nine to five, and there's no per-rule work-in-progress cap.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/rules, seed dev-rules, clock paused at Monday 09:00. One resident (skills ui 85, api 80) holds the custom playbook team.pick. Each control rebuilds config.playbooks[0].manifest or game.simulation.developers and reloads with the same seed; verdicts are read from board.status. Values are simulated."},
  {"type":"table","caption":"Rule grammar","columns":["Where","Fields"],"rows":[
    ["query (simulation.queries)","kind or from, state: open, domain (ui, api, db, ops, ci, test, a11y, release), priority (security, maintenance, ux), checks for PRs, minDebt, minForecast"],
    ["metric (simulation.metrics)","ratioOfCounts: [numerator query, denominator query] of the same kind"],
    ["rule (simulation.rules)","when { metric, abovePercent }, action { id, targets, strategy }, priority -100..100, cooldownMinutes 0..10080, model"],
    ["scenario (game.simulation.developers)","skills (qualification), sessionLimit 0-8, minimumScore, affinity, team, buddies"],
    ["engine (fixed)","one claim per issue or PR seat, one foreground task, weekdays 09:00-17:00, contributors cannot review"],
    ["missing (gap)","label filter, per-resident schedule, per-rule WIP cap"]
  ]},
  {"type":"code","language":"json","caption":"Starting manifest","text":"{ \"version\": 1, \"id\": \"team.pick\", \"contributes\": [\n  {\"id\":\"open\",\"point\":\"simulation.queries\",\"query\":{\"kind\":\"issue\",\"state\":\"open\"}},\n  {\"id\":\"pick\",\"point\":\"simulation.rules\",\"rule\":{\"action\":{\"id\":\"code\",\"targets\":\"open\"},\"priority\":7,\"cooldownMinutes\":0}}\n]}"},
  {"type":"table","caption":"Engine verdicts per issue under each edit","columns":["Issue","Default","domain: api","when share > 50%","delegate, sessionLimit 0","skills.db 70"],"rows":[
    ["#1 api security","offer 1, score 15.2","offer 1","gated: 50% is not above 50% (3/6)","Session limit reached","offer 1"],
    ["#2 ui ux","offer 2, score 12.2","not a target","gated","Session limit reached","offer 2"],
    ["#3 db","Not qualified for db","not a target","gated","Not qualified for db","offer 3, score 11.2"],
    ["#4 ui, assigned to Mona","Already assigned","not a target","gated","Already assigned","Already assigned"],
    ["#5 api security, has PR #11","Already has a pull request","Already has a pull request","gated","Already has a pull request","Already has a pull request"],
    ["#6 ops security","Not qualified for ops","not a target","gated","Not qualified for ops","Not qualified for ops"]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/manifest.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/attention.js
code: public/play.js
docs: skills/repotown/references/playbooks.md

#### Rank

total: 74.2
scores: thesis 3, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 1e8a40a33fa2
rubric: 1
ranked: 2026-12-18
why: The form, six rows and grammar bury the distinction between excluded and unqualified.
fix: Use a before-and-after table to highlight one issue that disappears and one that remains ineligible. Title: See whether Ducky's rule skipped an issue or the engine refused it.

### Every choice a resident makes can be explained, and replayed exactly {#dev-explain}

#### Notes

illustrative

#### Summary

Players can ask why a resident chose its work: the resident and item inspectors and a playbook's crafting table show the current choice, the waiting reason and recent activity, the board's trace records every claim with its score, passed-over offers and refusals, and the same seed replays the identical sequence of decisions.

#### Keywords

decision explanation, why, resident inspector, Doing, To do, Last outcome, item inspector, Playbook reason, Not enough qualified reviewers, crafting table, playbook activity, timeline, Preview, More, board trace, board.snapshot, board.status, claimed, completed, cancelled, alternatives, rejected, Not qualified for db, Already has a pull request, score parts, determinism, seed, replay, fingerprint, paused clock, Clover, gaps

#### Captions

- This town has already run for three simulated days. Three residents, six issues, a couple of pull requests. Let's ask the reviewer why she did what she did.
- Every step on the left comes from the board's trace. On Wednesday at 13:05 she claimed the date picker review: score fifteen, mostly preference, her buddy relationship and the pay rate. And she refused the database pull request, because she's not qualified for db.
- Is that just a deck view, or can a player see it in the game?
- Both. The resident inspector shows what she's doing and why she waits: not qualified for db. Open that pull request and its inspector says not enough qualified reviewers. The review playbook's table lists its latest activity and a live preview.
- What about the full history, or the offers she passed over?
- Those live only in the trace today; the game shows the current choice and the last outcome, and Clover can find things but can't answer why.
- Now replay with the same seed.
- The town reloads from the same URL, runs the same hours, and every one of the sixteen decisions matches, same fingerprint. Switch the seed and the second decision already differs.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/explain, seed dev-explain, paused clock advanced 3 simulated days hour by hour (Mon 09:00 to Thu 09:00). Residents: Ada (ui 90, api 70) and Bo (api 85, db 75, ui 60) hold town.code, town.review and town.repair; Cy (ui 80, api 80, ops 70, buddy of Ada) holds town.review only. Six open issues (api security, ui, db, ui ux, api, ops) and two green PRs. Decisions are read from board.snapshot().trace and board.status(). All values are simulated."},
  {"type":"table","caption":"Cy's decision timeline (seed dev-explain)","columns":["Time","Event","Item","Why (from the trace)"],"rows":[
    ["Mon 09:00","claimed","review #12 Raise header contrast","score 17.1; passed over review #11 (9.1)"],
    ["Mon 14:00","finished","review #12","Approved, 2 coins"],
    ["Mon 14:00","claimed","review #11 Cache search results","score 9.1; no other eligible offer"],
    ["Tue 11:40","finished","review #11","Approved, 4 coins earned"],
    ["Tue 15:28","claimed","review PR Stop logging session tokens","score 18.1; refused PR Speed up the orders query: Not qualified for db"],
    ["Wed 11:13","finished","review PR Stop logging session tokens","Approved"],
    ["Wed 13:05","claimed","review PR Date picker opens off screen","score 15.1 = base 5, preference 3, relationship 2, urgency 2, pay rate 3.1; refused the db PR"],
    ["Wed 16:05","finished","review PR Date picker opens off screen","Approved, 8 coins earned"],
    ["Thu 09:00","now","idle","To do: Not qualified for db"]
  ]},
  {"type":"table","caption":"Where a player sees explanations","columns":["Surface","Shows","Status"],"rows":[
    ["Resident inspector","Doing, Playbook rule with pay and score, To do or the waiting reason, Last outcome","implemented"],
    ["Item inspector","Playbook reason (e.g. Not enough qualified reviewers), human approvals, findings","implemented"],
    ["Playbook crafting table","3 latest trace events for the book, Preview of each assignee's choice, More: score terms","implemented"],
    ["Full per-resident history, passed-over offers","only in board.snapshot().trace (last 100 events)","gap"]
  ]},
  {"type":"table","caption":"Determinism","columns":["Run","Seed","Decisions","Fingerprint","Result"],"rows":[
    ["1","dev-explain","16","c64a5469","baseline"],
    ["replay","dev-explain","16","c64a5469","identical, 16 of 16"],
    ["1","dev-explain-2","20","ddd1047a","differs from decision 2: Bo claims #5 instead of #3"]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/table.js
code: src/engine/view.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 68.2
scores: thesis 2, arc 2, focus 1, encoding 3, evidence 2, voice 1, memorability 3
fingerprint: 6b7d2ab831a6
rubric: 1
ranked: 2026-12-18
why: The live trace and fingerprint 7b3fb98d confirm 10/10 decisions matched, not the 16 narrated. The inspector and controls compete with the result.
fix: Show one choice and its reason, then spotlight the match and read the count from the run. Title: Replay the same seed and match all 10 decisions.

### Twice-daily briefings cost 35 more person-hours for the same eight merges {#dev-meetings}

#### Notes

illustrative

#### Summary

A synthetic town with the default meeting schedule gets a Meeting room in its Playbooks district. On a paused clock, all six residents stand at its table during the 10:00 briefing, and the model counts the whole briefing, walks included, as meeting time. Replaying the same seed and twenty issues from Monday 09:00 to Friday 17:00 under three schedules, twice-daily 45-minute briefings spent 45 person-hours against the default's 10, and both merged eight pull requests; with no briefings, seven merged. It is one seed and one simulated week, not a general result.

#### Keywords

meetings, briefing, Meeting room, meeting:room, board.room(), game.simulation.meetings, default 10:00 20 minutes, twice daily, person-hours, meetingSeconds, merges, flowBreaks, rerouted, collisions, footprints, same seed, paused clock, cityTime, synthetic week, dot plot

#### Captions

- Monday, nine o'clock, clock paused. Six residents share Code, Review and Repair. What's that new lot beside the playbook tables?
- The Meeting room. It's there because this town has briefings, by default twenty minutes at ten. Step forward and all six stand at its table.
- What does the simulation charge for that?
- The whole briefing, walks included: six people times twenty minutes, two person-hours a day. Over one synthetic week, ten.
- And if we meet twice a day, forty-five minutes each?
- Same seed, same twenty issues: forty-five person-hours. That's thirty-five more than the default, and both schedules merged the same eight pull requests.
- So briefings are pure cost?
- Not proven. They share what each pull request touches; with none, seven merged. One seed can't settle it. Next, build the playbook that decides who takes the work.

#### Steps

- Advance the paused clock to the first briefing (Mon 10:09): all six residents stand at the Meeting room table, briefing until 10:20.
- Briefing person-hours over the week: None 0, Default 10, Twice daily 45.
- Pull requests merged: None 7, Default 8, Twice daily 8 — 35 more person-hours for the same eight merges.

#### Reading

[
  {"type":"text","text":"SYNTHETIC. Town demo/meetings, seed dev-meetings, paused clock (cityTime) from Monday 09:00. Six residents (Ada, Bo, Cy, Dee, Eli, Fay; one team, ui 80 and api 80) hold town.code, town.review and town.repair. Twenty open issues alternate ui and api and touch a form or sidebar region, with the other region as an equal-size alternative. requiredReviewers 1."},
  {"type":"table","caption":"The first default briefing in the live town","columns":["Step","Clock","Room: Now","Residents"],"rows":[
    ["Start","Mon 09:00","Free","all six elsewhere"],
    ["Briefing","Mon 10:09","Briefing until Mon 10:20","all six at the table"]
  ]},
  {"type":"text","text":"Residents walk to the room in the first quarter of a briefing and back in the last quarter. The model counts the whole briefing, walks included, as meeting time: 6 people × 20 minutes = 2.0 person-hours a day. In the animation some residents can still be walking after the briefing ends; that does not change the counted time."},
  {"type":"code","text":"Default: \"game\": { \"simulation\": { } } (meetings omitted, default [{ \"start\": 600, \"minutes\": 20 }])\nTwice daily: \"game\": { \"simulation\": { \"meetings\": [{ \"start\": 600, \"minutes\": 45 }, { \"start\": 900, \"minutes\": 45 }] } }\nNone: \"game\": { \"simulation\": { \"meetings\": [] } }"},
  {"type":"table","caption":"Same seed and workload, Monday 09:00 to Friday 17:00 (person-hours; one synthetic run)","columns":["Schedule","In briefings","In flow","Flow breaks","Rerouted","Merged","Collisions"],"rows":[
    ["Default (10:00, 20 min)","10.0 h","124.7 h","21","2","8","2"],
    ["Twice daily (10:00, 15:00, 45 min)","45.0 h","117.9 h","50","2","8","2"],
    ["None (control)","0.0 h","117.3 h","16","0","7","3"]
  ]},
  {"type":"text","text":"Rerouted counts plans changed to avoid footprints reported at a briefing. The slide replays all three weeks in the page and compares them with this recording. Differences of one merge in a single seed are not evidence of an effect."}
]

#### Visualization

slide-type: data
techniques: dot-plot, small-multiples, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison
narrative-pattern: contrast
continuity: Follows replayable decisions with a cost you can count in one room, then hands off to building the playbook that decides who takes the work.

#### Evidence

verified: 4a324070703e80ab81b372628216c231ddec4148 2026-12-18
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/settings.js
code: src/engine/world.js
docs: skills/repotown/references/playbooks.md

#### Rank

total: 84.8
scores: thesis 3, arc 2, focus 2, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: 818c7ad5ee3b
rubric: 1
ranked: 2026-12-18
why: The empty-to-full table makes person-hours tangible and the aligned plots make the eight-merge tie easy to see, but the headline gives away the payoff and the chart omits the matched workload.
fix: Reveal the finding on the Merges step and label the plots with the matched workload: same seed, six residents, 20 issues.

### Build a playbook from typed tiles and preview who takes the work {#dev-editing}

#### Notes

illustrative

#### Summary

Compose queries, metrics and rules in the town, check the statistical model and preview matching targets before assigning a playbook.

#### Keywords

playbook editor, New playbook, + table, Start from scratch, Templates, Tile catalog and examples, Investigate failing PRs, town.triage, my.triage, check status, ratio of counts, Above, priority, cooldown, Statistical model, weighted choices, outcome, validation, Undo, Copy, team.triage, Create playbook, resident crafting grid, keyboard, npcEditor

#### Captions

- Two pull requests have failing checks. How do we decide when someone should investigate?
- Copy the investigation starter. It counts failures among open pull requests and offers work when that share passes a threshold.
- What happens if I set the threshold to forty percent?
- Two out of five is exactly forty percent. The rule says above, so it stays quiet. At twenty-five percent, both failures qualify.
- Can an investigation end without an answer?
- Yes. The model gives each outcome a weight. If we take ten points from one outcome, we have to give those points to another before we can save.
- How do I try the rule without putting anyone to work?
- Check the preview for matching targets. Give the draft a new ID to create a separate tile. Nobody takes work until you assign the playbook in a resident’s crafting grid.

#### Reading

[
  {"type":"text","text":"The paused synthetic town has two residents and five open pull requests. Checks fail on #11 and #12. Each example reopens the editor, replacing unsaved edits. The Locked variant turns off playbook editing and resident grids."},
  {"type":"table","caption":"Try the investigation starter","columns":["Example","What to look for"],"rows":[
    ["Templates","At the + table, start with a blank design, choose a starter or browse the gallery of tiles and examples."],
    ["Queries","Investigate failing PRs opens as my.triage. The open query selects open pull requests. The red query filters @open to failures."],
    ["Metrics","The risk metric divides the count of @red by the count of @open. The two operands must have the same entity type."],
    ["Rules","Offer investigation on @red with priority 10 and a 100-minute cooldown. The starter requires risk above 25%. Raising it to 40% excludes an exact match of 2/5."],
    ["+ Choice","Statistical model contains preference, start delay, work duration and investigation outcomes. Adding a duration splits the largest weight, 50%, into two 25% choices."],
    ["Validate","Change investigated from 80% to 70%, leaving inconclusive at 15% and blocked at 5%. A total of 90% prevents creation. Raise inconclusive to 25% or choose Undo."],
    ["Preview","At 25%, town.triage matches two targets. Previewing them does not reserve work."],
    ["Copy","The draft ID changes to team.triage. Create the tile before assigning the playbook in a resident’s crafting grid."]
  ]},
  {"type":"text","text":"Play moves focus into the town. Tab to controls, use left and right arrows on tabs and Space on buttons or disclosures. Escape cancels an edit. Shift+Escape returns to the slides."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/table.js
code: src/engine/playbooks/author.js
code: src/engine/playbooks/language.js
code: src/engine/playbooks/manifest.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/playbook-tiles.md

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 888f731b8ca9
rubric: 1
ranked: 2026-12-18
why: The live Rules editor shows two matching PRs at 25% without saving or assigning work. The eight-item checklist buries the preview of what qualifies.
fix: Show the 25% to 40% threshold edit and highlight the preview dropping from two matches to zero. Title: Preview which failing PRs qualify before assigning the rule.

### Modeling developer communities {#band-communities}

#### Summary

Change one policy at a time and compare simulated communities on matching seeds.

#### Keywords

Modeling developer communities, RepoTown, chapter

#### Captions

- What happens when those choices add up?
- Change one policy at a time and compare simulated communities on matching seeds.

#### Rank

total: 70.2
scores: thesis 1, arc 2, focus 2, encoding 3, evidence -, voice 3, memorability 2
fingerprint: fffe28ee3ad3
rubric: 1
ranked: 2026-12-18
why: The title names a topic rather than promising an experience, and several preview cards clip their titles.
fix: Use short card labels in a section map with one highlighted first stop. Title: Run a town, then change one rule.

### Give 64 residents their own playbooks and watch community-level patterns emerge {#com-population}

#### Notes

illustrative

#### Summary

Opens the communities band: RepoTown is both a game and an experimental environment for programmable developer communities. One synthetic town, demo/commons, holds 64 residents, the most a town accepts, generated from one seed with six playbook mixes (18 builders on Code and Repair, 12 reviewers on Review, 12 generalists on Code, Review and Repair, 10 agent supervisors on Delegate and Review, 6 triagers on Triage and Repair, 6 newcomers on Code with learning proficiency), individual skills across six domains, teams, risk aversion and affinities, a backlog of 90 open issues and 12 open pull requests and a daily stand-up. Buttons advance the paused clock by 2 hours, 1 day or 1 week of working time in 30-minute steps (nights and weekends in one-hour chunks), yielding after every step and pausing after 12 seconds of wall time per press so the deck stays responsive; press again to continue. A live readout samples the playbook board: a stacked area chart of residents by activity (coding, reviewing, repair or triage, steering agents, waiting on CI or an agent, meeting, idle) and a line chart of PRs opened by residents, merged and open, plus claims, issues started, idle residents, the top idle reason and the measured median step, longest single engine call and frame time. All outcomes are simulated.

#### Keywords

developer communities, population, programmable developers, research environment, experimental environment, playbooks, archetypes, skills, proficiency, 64 residents, MAX_PEOPLE, synthetic backlog, paused clock, activity census, stacked area chart, pull requests opened, merged, idle, review bottleneck, emergent patterns, stand-up meeting, performance, frame time, simulated

#### Captions

- So far we've programmed a handful of developers. What happens with a whole community?
- This town has 64 residents, the most RepoTown accepts. Each holds their own playbooks, skills and habits: builders, reviewers, generalists, agent supervisors, triagers and newcomers, with 90 open issues waiting.
- And the charts?
- Each half hour of simulated work, the slide asks every resident what they are doing. The area chart stacks those answers; the line chart follows pull requests opened, merged and still open.
- What happens over a week?
- In this seed, coding dominates the first morning, then reviewing takes over as pull requests pile up; the stand-up shows as a daily spike, and by Thursday most residents are idle as the fixed backlog runs dry.
- Is that what real teams do?
- We don't know from this; it's simulated by RepoTown's models. What it shows is the environment: program a population, run it, and observe the patterns it produces.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/commons, seed com-population, paused clock starting Monday 09:00. 64 residents (RepoTown's maximum) from one seeded generator: 18 builders (town.code, town.repair), 12 reviewers (town.review), 12 generalists (town.code, town.review, town.repair), 10 agent supervisors (town.delegate, town.review), 6 triagers (town.triage, town.repair), 6 newcomers (town.code, learning proficiency). Skills across ui, api, db, ops, test and a11y; teams web, platform and quality; risk aversion 0-3; some affinities. Backlog: 90 open issues (about 8% security, 25% ux, rest maintenance) and 12 open pull requests, a quarter with failing checks. weeklyCoins 4000, one required reviewer, one 30-minute stand-up at 09:45. Outcomes are simulated by RepoTown's models, not measurements of a real community."},
  {"type":"table","caption":"Example simulated readout (residents by activity at the sample time, of 64)","columns":["Time","Coding","Reviewing","Repair/triage","Steering","Idle","PRs opened","PRs merged","PRs open"],"rows":[["Wk 1 Tue 01:00 (after one press)","—","31","—","—","—","78","9","—"],["Wk 1 Wed 13:00","—","30","—","—","—","89","57","—"],["Wk 1 Thu 13:00","0","13","0","0","50","90","84","18"]]},
  {"type":"text","text":"Charts: a stacked area of residents by activity, one sample per 30 simulated minutes on shift, with a distinct fill pattern per band (solid coding, diagonal hatch reviewing, dots repair/triage, cross-hatch steering, vertical bars CI/agent wait, horizontal bars meeting, plain idle) and direct labels with the latest counts; and three white lines (solid with circles: opened by residents; long dashes with squares: merged, including the 12 starting PRs; short dashes with triangles: open) with direct end labels. The x axes mark working days. The readout also shows claims, issues started, issues not started, idle residents, the top idle reason, the median step, the longest single engine call and the frame time. Each button press advances at most 12 seconds of wall time."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/catalog.js
code: src/engine/model.js
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/board.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 72.7
scores: thesis 2, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 5d1b337761e6
rubric: 1
ranked: 2026-12-18
why: Six roles, two charts and timing diagnostics compete with the first click; the stage is still loading in the sample.
fix: Foreground Run 1 week and annotate the coding-to-review crossover. Title: Run a week and watch coding give way to review.

### Split 250 developers across 20 repositories {#com-recipes}

#### Notes

illustrative

#### Summary

Explore 250 developers and 50 Waypoint PMs on three maps of eight, eight and four islands. Only the active repository runs. Its live playbook census sits beside the starting totals for the whole recipe. Switch to Review rush to see a separate synthetic profile with ten open pull requests and three reviewers per repository. Neither demo reads GitHub.

#### Keywords

town recipes, random town, seed 42, repository islands, playbook census, Copilot delegation, affinity, experience, workload, Review rush, reviewers, scan-town, synthetic communities

#### Captions

- Where do 250 developers fit?
- Across 20 repositories, alongside 50 Waypoint PMs. On the first island, three PMs place backlog issues before the 13 developers start coding.
- Ten delegate to Copilot, three code manually and all 13 review. Are we counting people twice?
- Yes. One person can hold several playbooks. Try the last map, then switch to Review rush.
- Now I see just three reviewers for ten pull requests. Did that come from a real team?
- No, both recipes are synthetic. A separate tool can estimate a recipe from GitHub activity, but posting more pull requests doesn’t prove someone’s skill.

#### Reading

[
  {"type":"text","text":"Seed 42 splits 250 developers across 20 repositories. Each team of up to six developers gets a Waypoint PM. The first ten repositories get 13 developers and three PMs each; the rest get 12 developers and two PMs each. PMs place backlog issues before coding starts, with two issues per developer. Choose Repos 1–8, 9–16 or 17–20. Click or Tab into the town. Q and E switch islands, G opens the map and Shift+Esc returns to the selected map choice."},
  {"type":"table","caption":"Starting assignments in the first repository and across the full recipe","columns":["Roster & roles","Repo 1","All 20 repos"],"rows":[["Developers","13","250"],["Waypoint PMs","3","50"],["Delegate to Copilot","10","188"],["Experienced delegates","5","94"],["Code manually","3","62"],["Review","13","250"]]},
  {"type":"text","text":"The generator rounds 75% of developers to 188 delegates and marks half of them experienced. The active column reads current assignments, not current tasks. Review overlaps with both Delegate and Code."},
  {"type":"text","text":"Review rush starts two repositories with eight developers and two Waypoint PMs each. Each gets four issues, ten open pull requests and three reviewers. Population and workload change too, so this is not a controlled test of reviewer count."},
  {"type":"text","text":"Outside the demo, an authenticated, read-only scan pools recent GitHub activity and exports numbers, not identities. Copilot’s share of pull requests estimates delegation. The share of human pull request authors who submitted more than once estimates experience. Neither proxy validates the simulation."}
]

#### Evidence

verified: 3b008ec48f019377230ba559a3e97340ac3dcc0a 2026-12-13
code: public/random-world.js
code: public/play.js
code: src/engine/random-recipe.js
code: recipes/
code: scripts/scan-town.mjs
docs: skills/repotown/references/city.md

#### Rank

total: 83.3
scores: thesis 2, arc 2, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 79e0193dff66
rubric: 1
ranked: 2026-12-18
why: The authored 3/3 step contrasts a new profile after browsing repositories, but the 250-developer headline persists into the separate Review rush profile.
fix: Use a focus-and-context map with a profile-specific title and callout for the first review claim. Title: Pick an island and watch its repository come to life.

### Turn a community question into a seeded, repeatable experiment {#com-experiment}

#### Notes

illustrative

#### Summary

An experiment builder for a synthetic town. Labelled sliders set the number of developers (4-64), four playbook share weights (coders on Code and Repair, reviewers on Review, generalists on Code, Review and Repair, delegators on Delegate and Review), the share of single-domain specialists, personal review and coding priorities, risk aversion, the starting backlog of issues and open pull requests, weekly coins, the agent-session limit, required reviews, and review and code coins. The seed is a number field beside Apply and Reset. Next to every control is the RepoTown config field it writes. Apply rebuilds the configuration, shows it with long arrays abbreviated and reloads the real town from it; Reset restores the defaults. Run 1 day or Run 3 days advances the paused clock in two-hour steps on shift and plots throughput (PRs merged per 2 hours), backlog (issues not yet started), WIP (open PRs) and idle residents as four labelled small multiples. Work arrival is only a fixed backlog: there is no arrival-rate generator (product gap). AI Credits don’t pay for delegation. All outcomes are simulated.

#### Keywords

experiment builder, developer communities, research environment, seeded experiment, repeatable, config fields, data.people, playbooks, playbook mix, coders, reviewers, generalists, delegators, specialists, skills, personal priority, riskAversion, backlog, work arrival, arrival rate gap, weeklyCoins, AI Credits, delegation, sessionLimit, requiredReviewers, reviewCoins, codeCoins, incentives, review policy, game.seed, throughput, WIP, idle, small multiples, simulated

#### Captions

- The last slide showed one big population. Can I ask my own question, like what happens if reviews need two approvals?
- Yes. Every slider here writes one real field of the town's configuration, and the field name sits right next to it.
- So "Required reviews" is the review policy?
- It's the simulation's required reviewers setting. Others cover the playbook mix, personal priorities, risk aversion, coins for reviews and code, the weekly coin budget and the seed.
- What happens when I press Apply?
- The configuration is rebuilt, shown on the right, and the town reloads from it. Run then advances the paused clock and samples throughput, backlog, open pull requests and idle residents every two simulated hours.
- And new issues arriving over time?
- Not yet. The backlog is fixed at the start; an arrival-rate generator is a gap. Everything you see here is simulated, so treat it as a way to explore questions, not as evidence about real teams.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/experiment-<seed>, paused clock from Monday 09:00. Defaults: 16 developers with share weights coders 4, reviewers 3, generalists 2, delegators 1 (6, 5, 3 and 2 residents), 50% single-domain specialists, review priority 5 and coding priority 7 (the starter defaults), risk aversion 1, 60 backlog issues and 12 open PRs, weeklyCoins 400, sessionLimit 2, one required reviewer, reviewCoins 2, codeCoins 5, seed 1. AI Credits don’t pay for delegation. Outcomes are simulated by RepoTown's models."},
  {"type":"table","caption":"Control to config field mapping (sim = game.simulation, dev = game.simulation.developers[id], pb[x] = playbooks entry for starter town.x)","columns":["Control","Range","Config field"],"rows":[["Developers","4-64","data.people[] and dev ids"],["Coders / Reviewers / Generalists / Delegators share","0-10 weights","pb[code,repair] / pb[review] / pb[code,review,repair] / pb[delegate,review] developers"],["Specialists","0-100%","dev.skills with a single domain (others omit skills)"],["Review priority","0-30","pb[review].developers[].priority"],["Coding priority","0-30","pb[code] and pb[delegate] developers[].priority"],["Risk aversion","0-10","dev.riskAversion"],["Backlog issues","0-150","data.issues[]"],["Open PRs","0-40","data.pulls[]"],["Weekly coins","0-2000","sim.weeklyCoins"],["Session limit","0-8","dev.sessionLimit"],["Required reviews","1-3","sim.requiredReviewers"],["Review coins","0-20","sim.reviewCoins"],["Code coins","0-20","sim.codeCoins"],["Seed","1-9999","game.seed (also seeds the generator)"]]},
  {"type":"table","caption":"Example simulated results","columns":["Experiment","Simulated time","PRs merged","Backlog not started","Open PRs","Idle"],"rows":[["Defaults, seed 1, Run 3 days","Wk 1 Wed 16:57","20","0","48","1 of 16"],["32 developers, reviewers weight 8, 2 required reviews, seed 7, Run 1 day","Wk 1 Mon 16:57","0","21","36","2 of 32"]]},
  {"type":"text","text":"Chart: four small multiples, each with its own title, 0 and maximum y labels and a direct end label: Throughput (PRs merged per 2 h, circles), Backlog (issues not started, hollow squares), WIP (open PRs, triangles), Idle residents (hollow diamonds). All lines are the same white; the panel titles and marker shapes carry the meaning. The x axis counts working days, one sample per 2 simulated hours on shift."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/manifest.js
code: src/engine/playbooks/simulation.js
code: src/engine/economy.js
code: src/engine/world.js
code: src/engine/catalog.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 63.6
scores: thesis 2, arc 1, focus 1, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 26ed1a71d0cb
rubric: 1
ranked: 2026-12-18
why: Sliders, field names, JSON and four plots appear at once rather than guiding the first experiment.
fix: Reveal Required reviews, Apply and Run first. Title: Change the approval rule and run your own town.

### Change one parameter, keep the seed, and compare two communities side by side {#com-ab}

#### Notes

illustrative

#### Summary

Two synthetic towns generated from the same seed, with the same residents, skills, backlog and engine seed, differ in exactly one parameter picked by the viewer (required reviewers, reviewer share, weekly coins or the agent-session limit); synchronized Run buttons advance both by the same simulated time, a chart compares throughput, backlog and idle residents with A and B told apart by line style and marker shape, and Repeat with the next seed builds a small per-seed table that shows how much the gap varies; all results are simulated observations, not evidence about real communities.

#### Keywords

A/B test, controlled comparison, counterfactual, ablation, one-factor experiment, same seed, seed variability, replication, game.seed, requiredReviewers, review quorum, reviewer share, town.review, weeklyCoins, payroll, sessionLimit, agent sessions, delegation, synchronized clock, cityTime, paused clock, throughput, PRs merged, backlog, idle residents, small multiples, simulated

#### Captions

- If I want to know whether two required reviews slows a team down, how do I avoid comparing two different teams by accident?
- You build both towns from the same seed. Same people, same skills, same backlog, same engine randomness, and only the one setting you pick is different.
- And they run on the same clock?
- Yes. Both clocks are paused, and each Run moves both towns forward by exactly the same simulated time, sampling every two working hours.
- One run could just be luck, though.
- That's what the next-seed button is for. It keeps the comparison, regenerates both towns from a fresh shared seed, and adds a row to the table, so you see whether the gap holds up. It's all simulated, so read it as a way to explore a question, not as a finding about real communities.

#### Reading


[
  {"type":"text","text":"Two synthetic towns, both named demo/ab-commons, generated from the same seed: 28 residents with identical skills, teams, risk aversion and proficiency; 60 open issues and 16 open pull requests; the same engine seed. Baseline: 20% review-only residents (the others hold Code+Repair, Code+Review+Repair or Delegate+Review playbooks), 1 required reviewer, 400 weekly coins, agent-session limit 2. Exactly one of these differs between town A and town B. Both clocks start paused at Monday 09:00 and advance by the same simulated time in two-hour steps on shift."},
  {"type":"table","caption":"Parameter choices (A vs B) and the config field each writes","columns":["Choice","A","B","Config field"],"rows":[["Required reviewers","1","2","game.simulation.requiredReviewers"],["Reviewer share","10% (3 residents)","30% (8 residents)","playbooks town.review developers (review-only residents)"],["Weekly coins","40","400","game.simulation.weeklyCoins"],["Agent session limit","0","3","game.simulation.developers[id].sessionLimit"]]},
  {"type":"table","caption":"Example simulated results from one headless run (values vary by seed)","columns":["Comparison","Seed","Simulated time","PRs merged A · B","Issues not started A · B","Idle A · B"],"rows":[["Required reviewers 1 vs 2","1","Mon 16:57","5 · 0","20 · 20","3 · 3"],["Required reviewers 1 vs 2","1","Thu 13:00","44 · 13","4 · 5","13 · 8"],["Agent session limit 0 vs 3","2","Mon 16:57","6 · 5","33 · 3","3 · 1"]]},
  {"type":"text","text":"Chart: three small multiples titled Throughput (PRs merged, cumulative), Backlog (issues not started) and Idle residents, each with 0 and maximum y labels. Town A is a solid line with filled circles, town B a dashed line with hollow squares, and each line ends with a direct label such as A 44 and B 13. The per-seed table lists seed, working days run, and A · B values for merged PRs, backlog and idle residents; changing the parameter clears it."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/attention.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 92.4
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 2
fingerprint: e8a26bc58c9c
rubric: 1
ranked: 2026-12-18
why: One changed input, synchronized runs and paired seeds make the comparison interpretable.
fix: Foreground the merged-PR gap in annotated small multiples before showing secondary outcomes. Title: Replay the same town with one extra approval.

### One seed, many review times {#com-stats}

#### Notes

illustrative

#### Summary

The same seed replays the same town, not the same duration for every review. Three markers show the review model's possible starting work estimates (2, 3 or 7 hours). The next step reveals the synthetic Seed 1 histogram after five working days: 104 reviews finished, with a median of 5.2 on-shift hours. Several took much longer. Replay Seed 1 or try another seed in the playable town. The chart measures claim to finish, not time waiting for a reviewer, and leaves out unfinished reviews.

#### Keywords

seeded replay, pull request review, assumed work, start delay, pace, on-shift hours, histogram, right censoring, synthetic simulation

#### Captions

- If we replay the same town, does every review take the same amount of time?
- The seed repeats the draws, but different reviews can draw different work estimates. Those three triangles mark the starting estimates, not the finish times.
- Let's reveal five days. Why are there bars so far to the right of the triangles?
- Reviews can pause or start late, and residents don't all work at the same pace. Those bars show time on the clock after a resident claims a review.
- So where do the reviews that haven't finished go?
- They stay out of this chart. That's different from counting the queue. Next, let's see what happens when work arrives faster than reviewers can finish it.

#### Steps

- Reveal the recorded Seed 1 histogram: 104 reviews finished in five working days; the median time from claim to finish was 5.2 on-shift hours.

#### Reading

[
  {"type":"text","text":"SYNTHETIC recorded run, Seed 1, five simulated working days. The histogram counts 104 completed reviews in hourly bins. The largest bins are 3 to under 4 hours (27 reviews) and 4 to under 5 hours (25); the median is 5.2 hours. The last occupied bin in this run is 20 to under 21 hours. These are outputs of the RepoTown model, not measurements of developers."},
  {"type":"text","text":"Triangles at 2, 3 and 7 hours show the default review work draw, not elapsed time. The weights are 50%, 35% and 15%. The model also draws a start delay (0, 2 or 8 hours) and adjusts effort and pace. Seeded draws match on replay when the setup and inputs match; changing seeds can change both the draws and the fixture's developer profiles."},
  {"type":"text","text":"Replay the example by selecting Seed 1 and running five working days without intervening in the town. The fixed starting backlog is 120 pull requests and 60 issues for 36 residents, including 22 assigned to review. A review counts only if it finishes by the cutoff. The measure runs from claim to completion during 09:00–17:00, Monday through Friday; it excludes time before claim and does not describe reviews still open at the cutoff."}
]

#### Visualization

slide-type: data
techniques: histogram, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: distribution
narrative-pattern: contrast, reveal

#### Evidence

verified: 762e627ca91c17618ba70111e83d8cd0cd6be6dd 2026-12-18
code: public/cracktro/deck/com-stats.js
code: src/engine/playbooks/manifest.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/simulation.js
docs: skills/repotown/references/playbooks.md

#### Rank

total: 83.3
scores: thesis 2, arc 2, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 2b6498e26873
rubric: 1
ranked: 2026-12-18
why: The synthetic histogram makes the long tail memorable against three starting estimates. Captions bridge to queue bottlenecks. Seed is unexplained on-slide, and the unloaded town competes for attention.
fix: Use progressive reveal: explain the seed controls as replay choices. Title: In one town replay, some reviews outlast every starting estimate.

### Too few reviewers and the review queue grows {#com-bottleneck}

#### Notes

illustrative

#### Summary

Changing who codes and who reviews in the same simulated town shows how pull requests pile up when residents open them faster than they merge them.

#### Keywords

developer communities, emergent bottleneck, staffing, review capacity, Code, Repair, Review, playbooks, setAssignments, approvals, work in progress, WIP, throughput, Little's law, steady state, mean wait, backlog, Review queue map layer, simulation

#### Captions

- If everyone is busy, how can the team keep falling behind?
- Six residents are reviewing work from thirty-eight coders. Each pull request needs two different people to approve it.
- Could we catch up without bringing anyone new into town?
- Try moving twenty-four coders to review on Wednesday. Compare that with giving them the same assignment on Monday, before the queue forms.
- How do I tell if the queue is shrinking?
- Look for days when the town merges more pull requests than it opens. Then check how many are still open, because those waits are missing from the average for completed work.

#### Reading

[
  {"type":"text","text":"The synthetic town demo/review-jam starts Monday at 09:00 with 44 residents on one team, 180 open issues and no pull requests. Each pull request needs two distinct approvals. The residents, skills, issues and seed stay the same. Only the playbook assignments change."},
  {"type":"table","caption":"Residents assigned to Code and Repair versus Review","columns":["Run","Monday: coders / reviewers","Wednesday at 09:00: coders / reviewers","Line and day markers"],"rows":[["Bottlenecked","38 / 6","38 / 6","Solid, circles"],["Balanced","14 / 30","14 / 30","Long dashes, squares"],["Recovered","38 / 6","14 / 30","Short dashes, triangles"]]},
  {"type":"text","text":"Run 1 day advances eight working hours. Run 2 weeks advances to the second Friday at 17:00. Pause stops after the current hour. In Recovered, the vertical marker on the first Wednesday marks the switch: 24 residents replace Code and Repair with Review. Comparing Recovered with Balanced isolates the cost of starting with fewer reviewers."},
  {"type":"text","text":"The line chart compares hourly work in progress across runs. It counts all open or draft pull requests, not just those ready for review. On the Map, the Review queue layer highlights open pull requests without approval and shows merged ones faintly. The bars show the selected run only: hatched bars count new pull requests each working day and solid bars count merges."},
  {"type":"table","caption":"First three simulated working days: open pull requests at 17:00 and Wednesday's flow","columns":["Run","Monday open","Tuesday open","Wednesday open","Opened Wednesday","Merged Wednesday"],"rows":[["Bottlenecked",30,62,96,36,2],["Balanced",9,19,29,19,9],["Recovered",30,62,87,29,4]]},
  {"type":"text","text":"Moving coders to review slowed the growth of the queue on Wednesday, but did not clear it. Recovered ended the day with 87 open pull requests, nine fewer than Bottlenecked but 58 more than Balanced."},
  {"type":"text","text":"In one simulated two-week Bottlenecked run, the team opened 180 pull requests and merged 22, leaving 158 open. Once each issue had a pull request, new arrivals stopped and the queue began to shrink. These results describe this simulation, not a real development team."},
  {"type":"text","text":"Little's law relates average work in progress L, throughput λ and average time in the system W: L = λW. Here L averages the hourly counts and λ counts merges per eight-hour working day. In that run, L was 121.4 and λ was 2.2 per day, giving L/λ of 55.2 working days. With a growing backlog, this ratio is not a steady-state estimate of the eventual mean wait and can err in either direction."},
  {"type":"text","text":"The measured mean was 4.4 working days for the 22 merged pull requests. It counts working hours from the first sample showing each pull request to the first sample showing it merged. The other 158 waits were unfinished, so the measured mean cannot tell us how long all 180 will take."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/workflow.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md
docs: skills/repotown/references/contributes.md

#### Rank

total: 95.5
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 9682dc80bf7d
rubric: 1
ranked: 2026-12-18
why: The reassignment gives the queue a turning point, and opened versus merged explains backlog growth.
fix: Annotate Wednesday's reassignment and the first day merges exceed openings. Title: Move coders to review and watch whether the queue drains.

### Broaden skills to share the workload {#com-specialization}

#### Notes

illustrative

#### Summary

In a synthetic town, letting specialists work across domains spreads pull requests among more residents without changing the backlog or seed.

#### Keywords

work starvation, specialization, generalists, domain eligibility, skills, workload distribution, same seed, author counts, playbooks

#### Captions

- Why is one group sitting out while the others still have issues to pick up?
- The database crew can only take database jobs. This backlog has none, so waiting longer won't help.
- What if they could help with the API instead?
- Replay the same three shifts with every domain open to everyone. Watch the bottom eight rows pick up work. Those are simulated submissions, not a measure of real developer productivity.

#### Reading


[
  {"type":"text","text":"The same 24 residents run the Code playbook from Monday at 09:00 through Wednesday at 17:00, with seed skills, 40 API issues, 8 UI issues and no database issues. Specialists have one skill at 85. Rebalance gives each resident all three skills at 85. The table counts pull requests opened, not merges or hours of work."},
  {"type":"table","caption":"Simulated pull requests by author, seed skills","columns":["Original specialty","Resident","Specialist","Generalist"],"rows":[["API","Ada",2,1],["API","Bo",3,3],["API","Cy",4,3],["API","Dee",2,2],["API","Eli",2,2],["API","Fay",5,2],["API","Gus",1,1],["API","Hal",4,3],["UI","Ida",1,2],["UI","Jo",1,1],["UI","Kai",1,1],["UI","Lu",1,1],["UI","Max",1,3],["UI","Nia",1,2],["UI","Oz",1,1],["UI","Pia",1,2],["Database","Quin",0,2],["Database","Rae",0,2],["Database","Sol",0,1],["Database","Tia",0,3],["Database","Uma",0,2],["Database","Vic",0,1],["Database","Wen",0,3],["Database","Xan",0,3]]},
  {"type":"text","text":"Specialists opened 31 pull requests. The eight database specialists had no eligible work. Generalists opened 47 pull requests and every resident opened at least one. This is a simulated comparison, not evidence about real teams."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/simulation.js
code: src/engine/debug.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 77.3
scores: thesis 2, arc 2, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: 8fb42b8f3a13
rubric: 1
ranked: 2026-12-18
why: The 24-row table hides the group of specialists with nothing eligible to pick up.
fix: Accentuate the database group in aligned dot plots by specialty. Title: Open API work to the database crew.

### Payroll limits which jobs residents can start {#com-budget}

#### Notes

illustrative

#### Summary

In a simulated town, weekly payroll and review rewards shape which jobs residents take, while delegation uses supervision time instead of payroll coins.

#### Keywords

weeklyCoins, reviewCoins, bonusCoins, payday, exhaustion, renewal, incentives, reserved coins, delegation, AI Credits, AIC, playbooks

#### Captions

- The town is out of coins on Monday. How did another pull request appear by Friday?
- Someone had already claimed that job. The town set aside the pay when they started, so they could still finish.
- What happens if we make a review worth as much as coding an issue?
- Try five coins per review. On this seed the first week's money goes to reviews instead. Then try delegating the coding and see what the same budget covers.

#### Reading


[
  {"type":"text","text":"Six residents start with 16 issues and 12 pull requests. Each can review and either code personally for 5 coins or supervise delegated work for no direct pay. Changing a setting restarts the same synthetic town with seed payday. The age bonus is off. Payroll coins are separate from AI Credits (AIC)."},
  {"type":"table","caption":"Simulated resident coding with 20 weekly coins and 2 coins per review. Paid coins, new PRs and completed reviews are cumulative.","columns":["Time","Free coins","Held coins","Paid coins","New PRs","Reviews"],"rows":[["Monday 09:00",20,0,0,0,0],["Monday 17:00",0,5,15,3,0],["Friday 17:00",0,0,20,4,0],["Next Monday 08:00",20,0,20,4,0],["Next Monday 17:00",0,5,35,7,0]]},
  {"type":"text","text":"By Monday evening all coins are committed. The held payment lets one more job finish by Friday. Unspent coins expire at weekly renewal. The new allowance is available before the next Monday shift."},
  {"type":"table","caption":"Simulated Friday totals when changing one policy at a time, same seed","columns":["Policy","New PRs","Reviews"],"rows":[["Original policy",4,0],["40 weekly coins",6,5],["5 coins per review",0,4],["Delegated coding",16,10]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/board.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/debug.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 78.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 78e6d86a991a
rubric: 1
ranked: 2026-12-18
why: The reader has to reconstruct how an empty payroll can stop new claims without interrupting reserved work.
fix: Follow one payment from free to held to paid in a transaction timeline. Title: Run out of coins without stopping work already claimed.

### Let two residents compete for one review seat {#com-formal}

#### Notes

illustrative

#### Summary

A review claim protects one owner and one payment for the current revision, but that safety rule cannot guarantee progress.

#### Keywords

formal verification, TLA+, bounded model checking, safety, liveness, property-based testing, concurrency, deterministic replay, playbooks, payroll, invariants

#### Captions

- Both reviewers see the same offer. Could the town end up paying twice?
- Watch the coins when Ada takes the job. There’s still enough to hire Bo, but the seat is already taken.
- What if we take away the budget and wait a day?
- The seat stays empty. Nobody gets paid twice, but nobody gets a review either. That’s why we check progress separately.

#### Reading

[
  {"type":"text","text":"In this synthetic town, Ada and Bo share the same review playbook. Pull request 101 passes its checks, needs one independent reviewer and pays two coins. The diagram follows the review seat from open to claimed to paid. Try to claim the seat, then advance one simulated day."},
  {"type":"table","caption":"Simulated review and payroll, in coins","columns":["Step","Ada","Bo","Free","Held","Paid"],"rows":[["Open","Offered 2 coins","Offered 2 coins","4","0","0"],["Claimed","Owns the review","Refused: claimed by Ada","2","2","0"],["One day later","Approved and paid","No matching work","2","0","2"],["No payroll, even after a day","Not enough payroll","Not enough payroll","0","0","0"]]},
  {"type":"text","text":"Residents choose in stable ID order. The first eligible claim ties the reviewer to this revision and reserves the fee together. Only that owner can settle the valid claim, freeing the seat and earning one payment for either approval or a request for changes. A replacement revision cancels an outstanding claim, releases its hold and clears old votes. Earned pay stays earned."},
  {"type":"text","text":"Safety means at most one owner per seat, one foreground task per person even with concurrent agent sessions, and no duplicate or stale payment. Issued coins equal free plus held plus paid plus expired coins. No coins expire in this example. Liveness asks whether work eventually finishes. The same seed, settings and ordered inputs replay the same choices, not a promise of fairness or progress. A seat may wait indefinitely without funding or eligible staff."},
  {"type":"text","text":"For property-based testing, generate sequences of claims, cancellations, revision changes and completions. Check ownership and payroll after every move. Replay a failing sequence with its seed, for example a late completion just after a new revision arrives. Passing sampled tests is not a proof."},
  {"type":"text","text":"The separate TLA+ review model explores possible event orders with two people, two session slots, two revisions, two required votes and three coins. It checks safety within those bounds. It does not verify the whole game, probability weights, every calendar behavior or eventual completion."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/playbooks.md
code: src/engine/playbooks/board.js
code: src/engine/playbooks/simulation.js
code: spec/CityReview.tla
config: spec/CityReview.cfg

#### Rank

total: 89.4
scores: thesis 2, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 4a055bcff0fd
rubric: 1
ranked: 2026-12-18
why: The single seat and unfunded replay make both safety and progress tangible; terms arrive too early.
fix: Progressively reveal Ada claiming, Bo blocked and neither funded. Title: Two reviewers can race, but only one gets the seat.

### Test whether merge conflicts slow delivery {#com-study}

#### Notes

illustrative

#### Summary

Paired simulations vary only conflict risk within each seed to compare merges and unfinished work, without treating simulated results as evidence about real teams.

#### Keywords

sensitivity study, replication, paired seeds, conflictPercent, shared regions, reconciliation, control group, confounding, right censoring, calibration, held-out validation, playbooks, pull requests

#### Captions

- If two changes touch the same form, does one slow the other down?
- A merge can leave another pull request needing extra work. We replay each town with that risk switched off, then with a thirty percent chance per shared region.
- Why count the pull requests that are still open?
- We know they missed the cutoff, but not when they’ll merge. Dropping them would hide the very delays we’re looking for.
- Would you use this to predict a team’s next release?
- No. First try more seeds, keeping the reviewers and workload fixed. Then we’d need to estimate risk from real overlaps and test those estimates on different repositories.

#### Reading

[
  {"type":"text","text":"Run 3 pairs starts six fresh synthetic towns. For each seed, four reviewers with UI skill 85 review the same eight pull requests touching one form. Meetings are off. From Monday 09:00 to Tuesday 17:00, the only difference within each pair is the chance of conflict per shared region at merge: 0% in the control and 30% in the trial."},
  {"type":"table","caption":"Observed simulation at Tuesday 17:00. Each pair lists control then trial; change is trial minus control.","columns":["Seed","Conflicts","Open PRs","Merged PRs","Change in merges"],"rows":[["1","0 then 9","1 then 3","7 then 5","-2"],["2","0 then 5","2 then 3","6 then 5","-1"],["3","0 then 4","1 then 2","7 then 6","-1"]]},
  {"type":"text","text":"The mean paired change was −1.33 merges. A PR can encounter multiple conflicts. Open PRs have right-censored merge times: only the time up to the cutoff is observed. Replay the same version, seeds and inputs to check reproducibility. Try additional seeds to test the pattern without also changing reviewer skills, which would confound the comparison."},
  {"type":"text","text":"These three pairs cannot establish a real-world effect. Proposed research: calibrate with observed conflict rates among overlapping changes and validate predictions on separate repositories."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/play.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/simulation.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 78.8
scores: thesis 2, arc 2, focus 3, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 47c2ebfa432b
rubric: 1
ranked: 2026-12-18
why: The paired method is clear, but the distinctive unfinished-PR insight stays in prose.
fix: Show merges as paired dots and unfinished work with an open marker. Title: Replay the same PRs with conflicts turned on.

### What changes with a second approval? {#com-review-gates}

#### Notes

illustrative

#### Summary

Replay one matched pair of review policies. Compare the votes cast with the PRs that clear the gate, then inspect the two-approval town.

#### Keywords

pull request reviews, approvals, open work, throughput, matched seeds, review effort, uncertainty

#### Captions

- If four reviewers do the same amount of work, will the same number of changes land?
- Not necessarily. Two votes on different pull requests can leave both waiting for another approval.
- Can we watch that happen?
- Step forward eight hours at a time. The table runs both rules. The town shows the one requiring two approvals.
- Does merging fewer flawed changes mean the code got better?
- Not by itself. Fewer changes landed at all, and we stopped the clock on Tuesday.

#### Reading

[
  {"type":"text","text":"Four reviewers start Monday at 09:00 with twelve synthetic PRs. Step 8 hours advances both policies. Finish runs to Tuesday 17:00. Reset study starts over. The town shows the two-approval policy."},
  {"type":"table","caption":"Recorded means across 40 paired seeds, not just the live example.","columns":["Approvals required","Reviews","Merged","Open"],"rows":[["One","7.275","5.575","6.425"],["Two","7.65","1.1","10.9"]]},
  {"type":"text","text":"The second approval reduced merges by 4.475 on average, with a paired 95% bootstrap interval of 4.05 to 4.90 fewer. More work remained open. This measures a synthetic queue, not software quality or release speed."}
]

#### Evidence

code: public/cracktro/studies/review-gates.js
code: public/cracktro/studies/review-town.js
docs: spec/empirical/review-gates.md

<<<<<<< HEAD
### Delegating to Copilot doesn’t prove trust {#com-ai-trust}
=======
### Green checks can hide a retry storm {#com-green-storm}
>>>>>>> origin/main

#### Notes

illustrative

#### Summary

<<<<<<< HEAD
Compare optional and required human review on the same synthetic workload. Change the cost of checking Copilot’s work or report a rollback, then compare Ada’s beliefs with what the team delegates and delivers.

#### Keywords

Copilot, AI trust, distrust, delegation, human review, verification cost, API rollback, technical debt, matched seeds

#### Captions

- Ada just heard that a Copilot change broke an API. Would she still hand it another issue?
- She might. She can be wary of API changes and still want help writing tests.
- What if another person has to check every pull request?
- That gives her a second pair of eyes, but someone has to spend the time. Try raising the cost of checking.
- So which number tells me whether she trusts Copilot?
- Not the team’s delegation count. Compare Ada’s trust and distrust separately, then see how much work actually landed. These are simulated choices, not survey results.
=======
Compare first passes with green checks after retries. Diagnose a shared outage, limit the retries and decide what to do when a new town fails for a different reason.

#### Keywords

Green Storm, GitHub Actions, flaky tests, shared failures, retries, runner queue, reviewers, backoff, quarantine, escalation

#### Captions

- My pull request passed on the second try. Can I forget about the first failure?
- Count the runner minutes you spent getting there. Now imagine a whole team pressing rerun together.
- What if those failures have the same incident ID?
- Give the service time to recover. Limit how many retries the team can spend, and keep unsafe work out of the queue.
- Will that work in the next town?
- Check the evidence. A broken test might need a code change. These synthetic towns let us practice telling the difference.
>>>>>>> origin/main

#### Reading

[
<<<<<<< HEAD
  {"type":"text","text":"Predict whether four authors delegate more to Copilot when a human must review every pull request. The worker replay compares optional and required review with the same issues. The live town shows required review."},
  {"type":"text","text":"Step one day or finish all four. Changing verification from 15 to 120 minutes or toggling the rollback report restarts both policies on the same seed. With the report on, all four authors learn at the start of day two that a Copilot API change was rolled back."},
  {"type":"text","text":"Trust and distrust are separate scores out of 100, averaged over Ada’s tasks. Failures are those Ada observed. Compare team delegations and human reviews with merged PRs, value from clean merges and minutes of technical debt. This single seed illustrates the model, not the full study panel."}
=======
  {"type":"text","text":"Predict whether retrying once improves first-pass reliability. Step one hour or finish six simulated hours. Compare green checks, attempts, runner minutes, wait and human investigation time. The live town shows the second policy. Reset starts over."},
  {"type":"text","text":"Choose a response to the most common first failure. A flake can pass unchanged. A shared incident calls for backoff. A deterministic defect needs repair. Raise the load, apply a shared retry budget, then diagnose an unseen town with a different failure mix."},
  {"type":"text","text":"These synthetic examples illustrate trade-offs, not estimates for real repositories. A green retry leaves the first failure and its cost in the record. Quarantined work is not green."}
>>>>>>> origin/main
]

#### Visualization

slide-type: data
<<<<<<< HEAD
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison
narrative-pattern: contrast
devices: direct-labels
continuity: From a rule that changes the review queue to the choices developers make when they know a reviewer will check their work.

#### Evidence

code: public/cracktro/studies/ai-trust.json
code: public/cracktro/studies/ai-trust.js
code: public/cracktro/studies/ai-trust-town.js
docs: spec/empirical/ai-trust-odd.md
docs: spec/empirical/ai-trust-results.md

#### Rank

total: 83.3
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: e5c9655d2d59
rubric: 1
ranked: 2026-12-21
why: At 120 minutes, Ada’s identical trust scores accompany different delegation counts. The synthetic one-seed caveat and conversational explanation land the distinction, but eight simultaneous metrics and overwritten prior results make the turning point easy to miss.
fix: Use directly labelled small multiples to retain both verification costs: “Compare Ada’s beliefs before you interpret team delegations.”
=======
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, map
composition: juxtaposed
animation: progressive-reveal

#### Evidence

verified: c30c526345e4c62b7faf17f62a67355ee21dffe2 2026-12-21
code: public/cracktro/studies/green-storm-town.js
code: public/cracktro/studies/green-storm.js
code: public/cracktro/studies/green-storm.json
code: src/engine/playbooks/recovery.js

#### Rank

total: 89.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: 062cfba3122e
rubric: 1
ranked: 2026-12-21
why: The manual experiment turns a prediction into a striking result: seven extra runs buy three more green PRs without improving first-pass reliability. The diagnosis and transfer questions give the band a strong close, but seven equally prominent metrics make readers hunt for the payoff.
fix: Use the juxtaposed comparison table technique to highlight First, Now and Runs, muting secondary costs. Retitle: “Retries can turn more PRs green without improving first-pass reliability.”
>>>>>>> origin/main

### Programming automation {#band-automation}

#### Summary

Craft a workflow, dispatch it and follow its outputs into the next job.

#### Keywords

Programming automation, RepoTown, chapter

#### Captions

- What can a factory do for the town?
- Craft a workflow, dispatch it and follow its outputs into the next job.

#### Rank

total: 66.7
scores: thesis 1, arc 2, focus 2, encoding 3, evidence -, voice 2, memorability 2
fingerprint: 58bb950e2872
rubric: 1
ranked: 2026-12-18
why: The chapter map orients but does not tell newcomers that a factory is a workflow they can run.
fix: Spotlight the first playable PR card and mute the rest of the roadmap. Title: Run two workflows on one pull request.

### The check starts green; Copilot adds one comment, not an approval {#auto-factory}

#### Notes

illustrative

#### Summary

Synthetic pull request #18 already has a green Shortcut checks run, set when the town loads. Pressing Run dispatches the Keyboard review agentic workflow once: Copilot with a shortcut-conflict prompt; add-comment is its only write to the pull request, and repo-memory notes go to the memory/shortcuts branch. The run succeeds, a courier carries the comment across the town, and one comment event lands on #18. The check and the review do not change. A passing check and a workflow comment are different outcomes, and neither approves the pull request.

#### Keywords

agentic workflow, GitHub Actions, check run, safe outputs, add-comment, workflow dispatch, pull request review, Copilot, keyboard shortcut, paused clock

#### Captions

- This pull request's check starts green; the demo set it that way and never runs it. So what is left for a factory to do?
- Run a different kind of factory. Keyboard review gives Copilot a prompt about clashing shortcuts, and its only write to the pull request is a comment.
- Its run just went green. Is the comment on the pull request yet?
- Not yet. It rides a courier and lands a moment later. Follow it across town to the pull request: only the comment count moves; the check stays put.
- So a green check plus one comment event means it's approved?
- No. They're different outcomes, and neither approves. The agent could only comment on the pull request because that's all we allowed. So what lets a factory produce a comment but not a review?

#### Steps

- Run dispatches Keyboard review; the agent starts working while the check stays green.
- The run succeeds; one courier leaves with add-comment for PR #18 and another with a repo-memory note for memory/shortcuts. PR #18 still has no comment.
- The add-comment courier reaches PR #18 in the town and the Comments row changes to one; the Check row is unchanged.
- A green check and a Copilot comment still leave the approval empty: an Approval row appears, empty, because the comment couldn't fill it and the check was green before Run.

#### Reading

[
  {"type":"text","text":"SYNTHETIC recorded run, demo/shortcuts, seed shortcuts, paused clock. The Shortcut checks run is green when the town loads; this demo never executes it. Pressing Run dispatches Keyboard review once; replay the slide to recompute every time live."},
  {"type":"table","caption":"Recorded run · game seconds after Run","columns":["Time","Keyboard review","PR #18 check","PR #18 comments","PR #18 review"],"rows":[
    ["Before","Idle","Success (set at load)","0","None"],
    ["0.0","Dispatched, running","Success","0","None"],
    ["4.5","Succeeded; couriers leave with add-comment for PR #18 and repo-memory for memory/shortcuts","Success","0","None"],
    ["6.1","Succeeded","Success","1 (event only; no text simulated)","None"]
  ]},
  {"type":"text","text":"The engine records the comment as an event on the pull request; it carries no text or verdict and does not approve, request changes or change the check. On GitHub, an agentic workflow's safe-outputs job posts the comment after the agent job finishes; the courier models that handoff. add-comment is its only write to PR #18. At 4.5 the run also sends a separate repo-memory courier toward the memory/shortcuts branch; it is still on its way at 6.1, and its note never touches PR #18."},
  {"type":"table","caption":"Optional configuration · the two simulated factories","columns":["Setting","Shortcut checks: GitHub Actions","Keyboard review: agentic workflow"],"rows":[
    ["Trigger","pull_request, workflow_dispatch","pull_request (dispatched by hand here)"],
    ["Runner or engine","Ubuntu","Copilot"],
    ["Tools","Node.js and npm","GitHub and repo memory"],
    ["Output","Pass or fail","add-comment only on the PR; repo-memory notes on its own branch"],
    ["Permissions","Read contents, 10-minute timeout","Read pull requests and contents, 5-minute timeout"],
    ["Dependencies","Test needs Lint to pass","Repo memory uses the memory/shortcuts branch"]
  ]}
]

#### Visualization

slide-type: diagram
techniques: table, map, timeline
composition: juxtaposed
animation: progressive-reveal
continuity: Answer the band's question with a factory you can run, then ask what lets a factory comment but not review, which the crafting table answers next.

#### Evidence

verified: 1bf837fee6cdf18379bf95af820fdf4c9802464c 2026-12-18
code: src/engine/workflow.js
code: src/engine/world.js
code: src/engine/actions.js
docs: skills/repotown/references/city.md

#### Rank

total: 89.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: 1952c8d4d755
rubric: 1
ranked: 2026-12-18
why: The courier and before-and-after ledger make the delayed comment and unchanged approval memorable, but the two departure callouts converge and exports repeat the takeaway.
fix: Label the two couriers once they visibly separate and trim the repeated export takeaway.

### Turn a prompt and a tool into an agentic workflow {#auto-craft}

#### Notes

illustrative

#### Summary

Players can build a factory on an empty lot and check how each crafting table edit changes the workflow’s Markdown before running it.

#### Keywords

automation, inventory, GitHub, gh-aw, Copilot, issue summary, agent tools, quick move

#### Captions

- The clock skips noon. Can I give someone a quick way to catch up on that bug?
- Build a factory and ask for a summary of the issue. Pick the GitHub block from the inventory so the agent has the tool to look it up.
- What if I only want one sentence?
- Change the instructions in the same factory. Compare the two previews and you’ll see the tool stays put while the text changes.

#### Reading

[
  {"type":"text","text":"This simulated town has one issue, #8 Clock skips noon. Choose Play, press B and select Agentic workflow to build a factory."},
  {"type":"text","text":"On Craft, enter “Summarize issue #8 in a comment.” Under Inventory, shift-click GitHub in the tools group or focus the block and press Shift+Enter."},
  {"type":"text","text":"Open gh-aw. The generated Markdown lists github under tools and puts the prompt below the workflow title. Return to Craft, ask for a one-sentence summary and open gh-aw again. The body changes without removing the tool or starting a run."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
code: src/engine/view.js
code: src/engine/editor.js
code: src/engine/workflow.js

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: e75d20f22f44
rubric: 1
ranked: 2026-12-18
why: Static instructions compete with the payoff before the player places a block.
fix: Reveal instructions when needed and highlight only the changed prompt in a diff. Title: Change the prompt without changing the GitHub tool.

### Start a check by hand or let the clock do it {#auto-triggers}

#### Notes

illustrative

#### Summary

A manual run and a daily schedule can each open an issue that starts the same event-driven workflow.

#### Keywords

agentic workflows, automation, triggers, workflow_dispatch, schedule, issues, triage, export

#### Captions

- I asked for one spot check. Why did two factories run?
- Your check filed a report. Triage watches for new issues, so it picked up that report and added a comment.
- What if I leave the next check to the clock?
- Advance a day and watch the counts. The daily check takes its turn, and Triage handles that report too.

#### Reading

[
  {"type":"text","text":"The simulated town starts with three idle factories. Run spot check advances half a game day. Advance one day moves the clock without a manual dispatch."},
  {"type":"table","caption":"Completed runs after each turn, starting from Reset","columns":["Factory","Trigger","After Run spot check","Then Advance one day"],"rows":[["Spot check","workflow_dispatch","1","1"],["Daily check","schedule","0","1"],["Triage","issues","1","2"]]},
  {"type":"text","text":"Other simulated events are pull_request (opened), issue_comment, push (merged pull request), pull_request_review and workflow_run (finished check). The slash_command, discussion, discussion_comment and release triggers export but do not fire in town. Those workflows can still run manually."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
code: src/engine/catalog.js
code: src/engine/workflow.js
code: src/engine/economy.js

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 1ab31860434e
rubric: 1
ranked: 2026-12-18
why: Two event inventories and a counter table obscure the second factory's effect.
fix: Use a converging flow diagram and reveal manual and scheduled paths in turn. Title: Start a check two ways; watch both reports reach Triage.

### Follow two couriers from one factory run {#auto-outputs}

#### Notes

illustrative

#### Summary

A successful factory run can finish before its couriers deliver a label and a linked pull request.

#### Keywords

agentic workflow, automation, add-labels, create-pull-request, issue, parcel, dispatch, enqueue

#### Captions

- The factory says it succeeded. Why is the issue still missing its label?
- Look at the road. One courier has the label, and another is carrying a proposed fix.
- Can I check the issue while the fix is still on its way?
- Yes. Let the first courier arrive and inspect the label. After the second arrives, open the pull request to see which issue it links to.

#### Reading

[
  {"type":"text","text":"The simulated Clock repair factory targets open issue #7, Restore the station clock. Run factory pauses after the run finishes but before either delivery."},
  {"type":"table","caption":"What the couriers change","columns":["Action","Issue #7","Pull request"],"rows":[["Run factory","Open, no label","Not created"],["Deliver label","Open with the agentic-workflow label","Not created"],["Deliver PR","Still open and labeled","Open and linked to #7"]]},
  {"type":"text","text":"Town effects include opening and closing issues and pull requests, adding and removing the workflow label, emitting a comment event and queuing work. Enqueue is town-only. Issue edits, assignments, reviewer requests, review comments and branch pushes can travel without changing the target. Discussions, scanning alerts, asset uploads, missing-tool and noop export without couriers."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
code: src/engine/catalog.js
code: src/engine/workflow.js
code: src/engine/world.js

#### Rank

total: 68.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: e64d252e9588
rubric: 1
ranked: 2026-12-18
why: A green run with no label is a memorable puzzle; the product-gap inventory dilutes the two deliveries.
fix: Use a timeline showing run success followed by the label and linked PR at separate arrivals. Title: The run finishes before its couriers deliver.

### Dispatch a crate to start the worker {#auto-chains}

#### Notes

illustrative

#### Summary

A factory arrow shows a possible handoff, but the worker only accepts a delivered crate when you dispatch it and there’s room in its queue.

#### Keywords

production chain, orchestrator, workflow_dispatch, enqueue, Work orders, capacity, backlog, pallet, pull request, Sign repair

#### Captions

- The factories are connected. Why is the repair crew still idle?
- That line tells you who can take the job. Run Intake and look for a crate at Work orders.
- There it is. How do I know the crew got the right job?
- Send the crate, let the run finish, then check the pull request. It links back to the station signs.
- What happens if I send seven orders at once?
- One starts and three line up at the factory. The other three stay on the pallet until a spot opens and you dispatch them again.

#### Reading

[
  {"type":"text","text":"The synthetic town starts with two idle factories. An arrow from the Intake orchestrator to the Sign repair worker shows a configured capability, not a run. Intake uses the town-only enqueue output to deliver a crate targeting issue #8, Fix the station signs."},
  {"type":"table","caption":"Work orders and worker capacity in the simulation","columns":["Action","Waiting on pallet","Running","Queued at worker"],"rows":[["Run Intake once","1","0","0"],["Dispatch crate","0","1","0"],["Finish one run","0","0","0"],["Reset and run Intake seven times","7 (only six crates visible)","0","0"],["Dispatch crates","3","1","3"],["Finish one run","3","1","2"]]},
  {"type":"text","text":"Inspect PR opens the latest pull request linked to issue #8. When the worker queue fills, finish a run and dispatch again to move another order off the pallet."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
code: src/engine/view.js
code: src/engine/render/buildings.js
code: src/engine/workflow.js
code: src/engine/world.js

#### Rank

total: 78.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: b76c8f490e2b
rubric: 1
ranked: 2026-12-18
why: A connected but idle worker gives the slide a point; the stress test interrupts it.
fix: Highlight the route when Dispatch is pressed, then reveal the stress test after the first linked PR. Title: A connection routes the crate; Dispatch starts the job.

### A tighter limit delays work, not just spending {#auto-economics}

#### Notes

illustrative

#### Summary

In two simulated towns, lowering the daily spending limit leaves patch requests queued and delays adoption without cutting the final bill.

#### Keywords

AI Credits, AIC, maxDailyAic, automation, Copilot, factory, backpressure, throughput, PR reviews, Value, same seed

#### Captions

- The cheaper town has spent about a third as much. Is that a win?
- Look at the queue. Half the jobs are still waiting, and neither town has earned anything yet.
- What happens if we give the reviewers a few days?
- The faster factory pulls ahead on the third day. By the fifth, the other town catches up on Value and the bills are almost identical.

#### Reading

[
  {"type":"text","text":"Four issue reports reach the same Copilot patch factory in two synthetic towns with the same seed and two reviewers each. Only the daily limit changes. A run can take spending above the limit because the factory checks before starting another run. Each adopted pull request earns 10 Value."},
  {"type":"table","caption":"Simulated snapshots. Charges, Value, completed runs and delivered pull requests are cumulative. Open pull requests and queued runs are counts at that moment.","columns":["Day","AIC/day","AIC spent","Value","Runs finished","PRs delivered","PRs open","Runs queued"],"rows":[[1,6,8.79,0,2,2,2,2],[1,60,25.07,0,4,3,3,0],[2,6,20.53,10,3,3,2,1],[2,60,25.07,10,4,4,2,0],[3,6,25.23,20,4,4,2,0],[3,60,25.07,30,4,4,0,0],[4,6,25.23,20,4,4,2,0],[4,60,25.07,30,4,4,0,0],[5,6,25.23,30,4,4,1,0],[5,60,25.07,30,4,4,0,0]]},
  {"type":"text","text":"In this run, the lower limit defers spending rather than saving credits. Both towns earn 30 Value by day five, but the town with the lower limit still has one open pull request."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md
code: src/engine/workflow.js
code: src/engine/economy.js

#### Rank

total: 72.7
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 1, memorability 3
fingerprint: 8711cd6370d4
rubric: 1
ranked: 2026-12-18
why: Day 1 shows three of four runs waiting, not half. Day 5 queues clear with 20 versus 30 Value and 29.59 versus 28.80 credits; captions say Value caught up. The synthetic data label says SIMULATED.
fix: Use aligned small multiples on a shared day axis and sync captions to spending and Value. Title: The lower cap delayed work and saved no credits over five days.

### Give the factory’s fix a second reviewer {#auto-mixed}

#### Notes

illustrative

#### Summary

A factory can open a pull request, but this town needs two residents to approve it before it can merge.

#### Keywords

agentic workflow, issue event, safe outputs, review playbook, staffing, quorum, adoption, Value, issue closure

#### Captions

- Platform three is missing from the map. Who picks up my report?
- Map repair sends over a proposed fix. Open the pull request and check what happened after Jo reviewed it.
- Jo approved, but that’s only one vote. Would another day help?
- Try it. Jo only gets one vote, so give Sam a turn with the same playbook.
- Now that it merged, what happened to my report?
- The merge closed it. Inspect the issue now, then advance a day. Its lot disappears, but the pull request stays.

#### Reading

[
  {"type":"text","text":"In this simulated town, filing “Station map hides platform 3” starts Map repair. Its courier delivers a linked pull request. No CI checks are configured. Only Jo starts with the review playbook."},
  {"type":"table","caption":"Review decisions in this scenario","columns":["Action","Approvals","Pull request","Value"],"rows":[["Deliver pull request","0 of 2","Open",0],["Advance one day","Jo: 1 of 2","Open",0],["Wait another day","Jo: 1 of 2","Open",0],["Assign Sam and advance one day","Jo and Sam: 2 of 2","Merged",10]]},
  {"type":"text","text":"The merge closes the linked issue as completed. Inspect the report before advancing another day. Closed issue lots expire one game day after closure by default (closedIssueRetentionDays). The merged pull request remains available for inspection."}
]

#### Evidence

verified: 58eb61f6fc969b907a3f39fdbfd06f89881addd9 2026-12-13
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/economy.js
code: src/engine/world.js
code: src/engine/model.js

#### Rank

total: 78.8
scores: thesis 2, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: b72973bbd637
rubric: 1
ranked: 2026-12-18
why: Waiting is a false lead and assigning Sam demonstrates the rule; the lot disappearing is release, not peak.
fix: Highlight the second approval after Sam uses the same instructions. Title: Assign Sam: waiting won't earn a second approval.

### Do two workflow reviews mean fewer weak merges? {#review-quality}

#### Notes

illustrative

#### Summary

Two matched synthetic towns file the same 32 issues on one shared clock. Only Town B adds two review workflows, so each of its pull requests gets two review comments before a human approves and merges it.

#### Keywords

agentic workflow, pull_request trigger, safe outputs, review comment, human review, matched towns, shared seed, floor health, merged quality, modeling assumption

#### Captions

- Same residents, same issues, same clock. Town B just adds two review workflows. Does that really change what gets merged?
- It can. Every B pull request waits for a Code review comment and a Tests review comment before its human reviewer approves it.
- Hold on. Does a workflow comment approve the pull request, or fix it?
- Neither. It's only a comment. We assume the author answers a comment on a weak pull request with one repair attempt.
- So the gain comes from that assumption, not from evidence?
- Right, it's illustrative. And when a workflow run fails, nothing posts until the reviewer re-runs it.
- Watch the peak: B's average merged quality ends higher and fewer of its pull requests merge below 85.

#### Reading

[
  {"type":"text","text":"ILLUSTRATIVE. Two synthetic RepoTown towns share one seed: eight teams of four Mona and Ducky residents, 32 issues, the same authors, reviewers and a schedule on one paused clock that the slide advances for both towns together."},
  {"type":"table","caption":"What differs between the towns","columns":["Step","Town A","Town B"],"rows":[["Issue filed","A teammate files it","Same"],["Draft opened","The author drafts and marks it ready","Same; the pull_request event starts Code review and Tests review"],["Workflow output","None","Two review comments, one from each workflow; a failed run posts nothing and the reviewer re-runs it"],["Final review","Below 85: the reviewer asks for changes and the author repairs once; then approve and merge","Same, but only after both workflow comments arrive"]]},
  {"type":"text","text":"Modeling assumption, not measured evidence: when a workflow comment lands on a pull request below 85, its author makes one repair attempt, keeping the better of the old and new health draw. A workflow comment is never an approval or a repair. Repairs consume later random draws, so the slide also shows first-draft quality for both towns. Metrics: average merged quality, merged pull requests below 85, issues filed, pull requests merged, workflow comments and failed runs re-run. In the recorded run both towns merge all 32; Town B averages 88.4 against 83.0 and merges 10 below 85 against 16."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast, accumulation
techniques: strip-plot, dot-plot, map, flow-diagram
composition: juxtaposed
animation: playhead
devices: highlight, annotation, reference-line
continuity: follows the second-reviewer quorum in #auto-mixed with workflow reviewers before the human one

#### Evidence

docs: spec/review-simulation.md
docs: skills/repotown/references/city.md
code: src/engine/workflow.js
code: src/engine/quality.js
code: src/engine/world.js

#### Rank

total: 87.9
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 2, voice 3, memorability 2
fingerprint: 6e2d0f53869a
rubric: 1
ranked: 2026-12-18
why: Matched towns establish the comparison; first dots teach the 85 threshold, later merges build the distributions and 12 versus 5 lands before Restart. The first contrast doesn't establish repair causality, and the chart says ILLUSTRATIVE, not SYNTHETIC.
fix: Mark the first contrast as one merge per town, then spotlight the final counts under SYNTHETIC · ONE SEED. Title: Town B merges fewer weak PRs when the model assumes one repair attempt.

### Learning to play {#band-learn}

#### Summary

Complete the guided missions, then take the controls in Creative.

#### Keywords

Learning to play, RepoTown, chapter

#### Captions

- Where should a new player begin?
- Complete the guided missions, then take the controls in Creative.

#### Rank

total: 56.1
scores: thesis 1, arc 2, focus 2, encoding 2, evidence -, voice 2, memorability 1
fingerprint: ae5885ad1128
rubric: 1
ranked: 2026-12-18
why: The generic heading and contents list obscure the transition from guided practice to Creative.
fix: Highlight the path from first merge to Creative on the roadmap. Title: Start with a guided merge, then run your own town.

### Hand off your first task to Copilot {#learn-first}

#### Notes

illustrative

#### Summary

The first practice mission teaches you to assign a task and follow its pull request through review and merge.

#### Keywords

poem generator, goal card, nearest tile, agent task, tutorial, issue, keyboard shortcut

#### Captions

- I want a page that writes poems. Where do I put that request?
- Pick an outlined lot. The town has a brief ready for you, so check it before you send the work to Copilot.
- The counter stopped at two. Am I supposed to approve the change?
- Your guide handles the review this time. When the pull request merges, the card offers the next lesson.

#### Reading

[
  {"type":"text","text":"In this simulated town, select Play and wait for the guide. Press B or choose an outlined tile to open the task. The goal card counts one of three steps."},
  {"type":"text","text":"The task asks for a page that generates a four-line poem from a theme. Select Assign to Copilot to create the issue and reach two steps. If you dismiss the brief, select Create agent task to reopen it."},
  {"type":"text","text":"Copilot opens a pull request and the guide reviews and merges it. The card shows three steps complete and offers the Pages lesson. Reset repeats the exercise without changing saved campaign progress or writing to GitHub."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/levels.js
code: public/play.js
docs: skills/repotown/references/city.md

#### Rank

total: 74.2
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 1, voice 1, memorability 3
fingerprint: 30a7a0fb7e5b
rubric: 1
ranked: 2026-12-18
why: The town shows the paddle PR merged and Level 1 complete. Captions promise a poem and say Mona reviews; slide status still waits for the town at completion.
fix: Reveal the live brief, approval, merge and play status in order. Title: Approve Copilot's paddle PR, then play the merged game.

### Unlock the next lesson with one merge {#learn-levels}

#### Notes

illustrative

#### Summary

Each guided task opens the next lesson when its pull request merges, and practice lets you try a lesson without changing your saved campaign.

#### Keywords

level menu, prerequisites, locked, replay, poem generator, Pages, Action, Agentic Workflow, tutorial

#### Captions

- I see the poetry project, but why can’t I publish it yet?
- First you need a page to publish. Finish the generator and the campaign offers a task to put it on Pages.
- Can I try that task without starting my campaign over?
- Yes. Practice gives you credit for the first task just for this run. After the Pages change merges, check the menu again. You can now add a workflow that spots repetitive lines.

#### Reading

[
  {"type":"table","caption":"Campaign lessons in order","columns":["Level","Available","Task"],"rows":[["1. Build a poem generator","From the start","Generate a four-line poem from a theme."],["2. Add an Action for Pages","After Level 1","Publish the site on push or on demand."],["3. Add an Agentic Workflow","After Level 2","Sample poems and propose a pull request to replace repeated lines."]]},
  {"type":"text","text":"Each lesson uses one simulated repository, with no economy, editor or GitHub writes. Choose an outlined tile and select Assign to Copilot. Only the guide’s merge of the resulting pull request completes the level. In the regular campaign, the browser saves completed levels for replay."},
  {"type":"text","text":"Fresh menu shows the last two lessons locked. Try Level 2 starts a separate practice run with the first lesson complete. Select Play and press B when the guide arrives. After the merge, open RepoTown at bottom right to see Level 3 available. Reset restarts the selected practice scenario without changing campaign progress."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/levels.js
code: public/play.js
docs: skills/repotown/references/city.md

#### Rank

total: 80.3
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 92826925488e
rubric: 1
ranked: 2026-12-18
why: The order is clear but both recorded states show the same roadmap rather than spotlighting the unlock.
fix: Use a before-and-after view of the campaign menu around the Pages merge. Title: Merge the Pages PR to unlock the poetry workflow.

### Inspect the workflow after the merge {#learn-advanced}

#### Notes

illustrative

#### Summary

The final lesson adds an idle agentic workflow that can propose edits in a separate pull request, while Creative mode offers a different town for editing workflows and playbooks.

#### Keywords

poem generator, repeated lines, Copilot, manual run, trigger, safe output, workflow inspector, Level 3, practice

#### Captions

- The change landed. Should I expect a new verse now?
- Look at the title of the merged request. You asked for a way to spot repetition, not a new verse.
- So what would get the poet started?
- Check the trigger on the new building. Someone has to start it by hand, and then the suggested lines would come back for review.
- Could I change the instructions to keep the rhyme, too?
- This lesson lets you read the instructions. To write your own, take the link to Creative and build a workflow in that town.

#### Reading

[
  {"type":"text","text":"In Level 3 practice, choose Play, wait for the guide, press B and select Assign to Copilot. The guide merges the resulting pull request and closes the issue. Press Shift+Esc to return to the slide."},
  {"type":"text","text":"Compare Inspect merged PR with Inspect workflow. The merge adds Improve the poem generator. Its manual trigger leaves it idle. Its prompt asks Copilot to compare sample poems and replace repeated lines without changing the theme. Its output would be a separate pull request. The lesson does not run it."},
  {"type":"text","text":"Explore Creative mode opens a separate town with workflow and resident playbook editors. Reset restarts the simulated lesson without changing campaign progress."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/levels.js
code: public/play.js
code: src/engine/view.js
code: src/engine/catalog.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/design.md

#### Rank

total: 72.7
scores: thesis 2, arc 3, focus 2, encoding 2, evidence 2, voice 1, memorability 3
fingerprint: ccea6e17a055
rubric: 1
ranked: 2026-12-18
why: Level 3 completes and the inspector shows an idle manually triggered paddle-game workflow. No follow-up PR is shown, and the poetry example doesn't match.
fix: Compare the merged PR and idle workflow side by side; label Create pull request as configured output, not an observed result. Title: Merge the workflow without running it.

### Give Kit a job when Poet files an issue {#learn-creative}

#### Notes

illustrative

#### Summary

Creative mode lets you unlock both editors and test whether a resident acts on a factory’s report with and without a coding playbook.

#### Keywords

practice, feature switches, Edit NPC behavior, Workflow editor, crafting grid, safe outputs, manual run, Last outcome, reset

#### Captions

- The lesson ended with a workflow. What if I want someone to pick up its reports?
- Try it in this separate practice town. Turn on both editors before you start, because changing those settings restarts the town.
- Who goes first?
- Give the resident a rule for open issues. Then let the factory publish one. Watch for delivery, even after the run succeeds.
- Does that guarantee a pull request?
- No. The issue might close before the resident finishes. Check the outcome, then repeat the run with no rule assigned. What changed?

#### Reading

[
  {"type":"text","text":"This simulated Creative town starts with one idle resident and a manual factory with no outputs. Unlike the guided missions, Creative lets you change the feature switches. In Settings enable Work → Edit NPC behavior and Delivery → Workflow editor. Apply features restarts the town."},
  {"type":"text","text":"Choose Edit Kit. Shift-click Code an open issue and choose Apply changes. Choose Edit Poet, then Shift-click Create issue under safe-outputs. Shift+Enter also adds a focused block. Activate the result slot to run the factory. Shift+Esc returns to the slide."},
  {"type":"text","text":"Wait for the issue count to rise after delivery. Inspect Kit to compare Doing and Last outcome with the pull request count. A closed issue can interrupt work. Reset restores the starting switches. Enable both editors again and repeat the factory step without assigning Kit’s playbook."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/play.js
code: src/engine/ui/settings.js
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/table.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 68.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: b2d8ab331a98
rubric: 1
ranked: 2026-12-18
why: Setup jargon crowds the payoff: Poet filed one issue, Kit reported Target no longer open and no PR was created. The no-playbook comparison is unverified and gets no credit.
fix: Show Poet's delivery and Kit's outcome separately, leaving the control pending until observed. Title: File an issue with Poet, then check what Kit does.

### Meet Clover {#band-clover}

#### Summary

Ask Clover for help, inspect the evidence and decide which changes to accept.

#### Keywords

Meet Clover, RepoTown, chapter

#### Captions

- How do you find your way around an unfamiliar town?
- Ask Clover for help, inspect the evidence and decide which changes to accept.

#### Rank

total: 70.2
scores: thesis 1, arc 3, focus 2, encoding 2, evidence -, voice 3, memorability 2
fingerprint: 717de8cd95ab
rubric: 1
ranked: 2026-12-18
why: Meet Clover introduces a name, not what players can do; the chapter map builds from finding work to deciding what stays.
fix: Foreground the four Clover stops and mute the global index. Title: Find work with Clover. You decide what changes.

### Find your way around a new town with Clover {#clover-meet}

#### Notes

illustrative

#### Summary

Clover’s built-in commands and Browse help players learn the controls and find work without signing in, downloading a model or using Copilot credits.

#### Keywords

console, slash commands, /help, /controls, keyboard shortcuts, minimap, saved searches, open issues, local

#### Captions

- I just arrived. Do I have to know what to ask before I can get help?
- Press slash to see the menu. The help command explains how to send a message, and the controls list tells you which key brings up the minimap.
- What if I just want to see which issues are open?
- Press Alt+K in chat to browse saved searches. Each entry shows a count, without asking a model.

#### Reading

[
  {"type":"text","text":"In the synthetic Night Train town, choose Play. T opens chat and / opens the command menu. Send /help by itself for examples, then /controls for shortcuts. Press Enter to send each command. N toggles the minimap while playing."},
  {"type":"text","text":"Press Alt+K in chat to browse saved searches. Filter by “open” to see two open issues and one open pull request. Or type /clover open and select a saved search in chat. Both work without AI. Shift+Esc returns to the slides."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/play.js
code: src/engine/clover.js
code: src/engine/ui/shortcuts.json
code: src/engine/ui/action-browser.js
code: src/engine/ui/hud.json
docs: skills/repotown/references/city.md

#### Rank

total: 75.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 35e7b0155ffa
rubric: 1
ranked: 2026-12-18
why: The open issue count reads like a third command rather than the payoff.
fix: Show Play and the slash menu first, then reveal the open issue count. Title: Find open issues without asking a model.

### Trace a failing check to the fix it delays {#clover-understand}

#### Notes

illustrative

#### Summary

Clover’s saved searches let you find a failing pull request and follow its link to the affected issue without downloading a model.

#### Keywords

/skills, /clover, Tab completion, checks, Related work, Back to PR, approval, double booking, on-device navigation

#### Captions

- Both fixes got a thumbs-up from reviewers. Are they ready to ship?
- Only one has passing checks. Pick the suggested search and you’ll see the other one, the change to seat reservations.
- What happens to customers while that fix waits?
- Follow the issue link. Two people can book the same seat. Now we know which check failure to investigate.

#### Reading


[
  {"type":"text","text":"Run /skills to discover saved searches. In Clover, type checks, then use Tab to select Pull requests with failing checks. Press Enter without editing the suggestion to open that saved search without a model."},
  {"type":"text","text":"In this synthetic town, both fixes passed review. Only PR #12, Lock seats at checkout, fails checks. PR #13, the time zone fix for issue #8, passes. Press Enter to select the result, then Enter to inspect it. Follow Related work to issue #7: two buyers can reserve the same seat. Back to PR retraces the link."},
  {"type":"text","text":"Saved searches open matching lists. They do not rerun checks or merge pull requests."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/clover.js
code: src/engine/ui/hud.json
code: src/engine/view.js
code: src/engine/related.js
code: src/engine/model.js
docs: skills/repotown/references/city.md

#### Rank

total: 84.8
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 78af678de31d
rubric: 1
ranked: 2026-12-18
why: Following the failed check to the linked issue shows why the double-booking bug persists.
fix: Carry one highlight from the failed check to its linked issue. Title: A failed check holds up the double-booking fix.

### Trace a blocked pull request to a missing briefing {#clover-webmcp}

#### Notes

illustrative

#### Summary

Read-only town diagnostics connect a blocked pull request to the briefing a reviewer needs before reviewing another team’s work.

#### Keywords

WebMCP, repotown_city_state, repotown_city_query, RepoTown.query, NPC, playbook, rejected offers, bottleneck

#### Captions

- If the checks passed, what’s holding up this train map?
- Look at the reviewer’s rejected work. The route change is there, but she needs a briefing from the other team.
- What if the author and reviewer are teammates?
- Now she can take the review. The counter still reads one because nobody has approved the change yet.

#### Reading

[
  {"type":"text","text":"On supported browsers, repotown_city_state lists viewer IDs and available queries. Pass the city ID and a query to repotown_city_query. The inspector uses the equivalent read-only JavaScript diagnostics in a paused synthetic town."},
  {"type":"code","text":"RepoTown.query(\"town\", { what: \"state\" })\nRepoTown.query(\"town\", { what: \"entity\", ref: \"routes\" })\nRepoTown.query(\"town\", { what: \"npc\", ref: \"bea\" })"},
  {"type":"table","caption":"Kai’s pull request for express routes, with no meetings scheduled","columns":["Evidence","Different teams","Same team"],"rows":[["Open / blocked pull requests","1 / 1","1 / 1"],["Checks / review","success / pending","success / pending"],["Pull request reason","Waiting for a team briefing","Waiting for review"],["Bea’s review of routes","Rejected: Waiting for a team briefing","On the to-do list, not yet approved"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/debug.js
code: src/engine/model.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/simulation.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 84.8
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: d30866d6e166
rubric: 1
ranked: 2026-12-18
why: The team toggle shows the briefing rejection become a review offer while the blocked count stays one. The small HUD and inspector bury the contrast. Verified page diagnostics, not WebMCP.
fix: Align Bea's review status and the blocked count for both team settings. Title: Bea can take the review before the PR is unblocked.

### Clover can propose a search. You decide what stays. {#clover-sdk}

#### Notes

illustrative

#### Summary

The Copilot SDK lets Clover propose a saved search, while a hand-written example lets you test the filter locally before deciding whether to keep it.

#### Keywords

review inbox, picker.views, extension, JSON, validation, preview, approval, undo, GitHub questions, /review, /plan, /research

#### Captions

- Three pull requests are open. Which one could I review while the checks are passing?
- Try the filter. The weekend schedule failed a check, and the station labels already have approval. That leaves the express routes.
- Did an assistant write that filter just now?
- No, we wrote it by hand. In a connected session you can ask for a draft, but you still get to inspect it and say no.

#### Reading

[
  {"type":"text","text":"Saved searches work without Copilot. With the Copilot SDK, Clover can answer questions about town items and read issues, pull requests, checks and reviews in one real GitHub repository. GitHub access is read-only. /review examines changes, /plan proposes work for approval and the bundled /research skill traces repository evidence. The SDK’s built-in research command is opt-in."},
  {"type":"text","text":"With the SDK, Clover can inspect UI diagnostics and the approved manifest, then propose a validated extension. Compare the summary with Review JSON before installing locally or dismissing it. The demo below uses hand-written JSON and runs no model."},
  {"type":"code","text":"{\n  \"version\": 1, \"id\": \"demo.review\",\n  \"contributes\": [{\n    \"id\": \"inbox\", \"point\": \"picker.views\",\n    \"view\": { \"heading\": \"Review inbox\",\n      \"filter\": { \"kind\": \"pull\", \"state\": \"open\",\n                  \"checks\": \"success\", \"review\": \"pending\" }\n    }\n  }]\n}"},
  {"type":"text","text":"Validate and preview temporarily installs the search in a synthetic town. Only Show express routes matches. Add weekend departures has failing checks and Label station exits is already approved. Approve search adds this extension to the demo’s Open link and Reset configuration. Undo restores the original town."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/clover.js
code: src/server/clover-plan.mjs
code: src/engine/ui/registry.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/copilot-sdk-commands.md
docs: skills/repotown/references/contributes.md

#### Rank

total: 71.2
scores: thesis 3, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 2106b306fae9
rubric: 1
ranked: 2026-12-18
why: The SDK inventory and full JSON bury the decision despite clear narration about the hand-written demo.
fix: Lead with the puzzle and preview result; disclose JSON separately, then show Approve and Undo. Title: Preview a proposed search before you keep it.

### Pick Ada’s next task. See which PR waits. {#finale}

#### Notes

illustrative

#### Summary

Replay one synthetic morning with two assignments for Ada. Investigating #101 leaves its checks failing and #102 awaiting review. Reviewing #102 lets Developers merge it, while #101 still needs a fix.

#### Keywords

finale, replay, triage, investigation, failing checks, review, simulation, Clover, Copilot SDK

#### Captions

- Two pull requests are open. Ada can chase down the broken timetable or review the platform update. Where would you send her?
- Chase down the timetable and you’ll learn what failed, but you haven’t fixed it. The platform update is still waiting for a review.
- Let’s put Ada on the platform update and start the same morning over. What gets through this time?
- Ada approves the update, then the town’s Developers merge it. The timetable still needs a fix. That’s a trade-off in this town, not a prescription for yours.

#### Reading

[
  {"type":"text","text":"In the synthetic Night Train town, both pull requests start open and awaiting review: #101, Fix the midnight timetable, has failing checks; #102, Show accessible platforms, has passing checks. Each choice restarts the same morning with one assignment for Ada."},
  {"type":"text","text":"Investigate #101: Ada investigates without fixing the checks. #101 stays open with its checks failing, and #102 is still waiting for review."},
  {"type":"text","text":"Review #102: Ada approves the platform update. The town’s Developers then merge it. #101 stays open with its checks failing, waiting for a fix. Approval did not itself merge the PR."},
  {"type":"text","text":"Take another turn from the Play GitHub band. The simulation is not empirical evidence about real teams. Live Clover chat requires the Copilot SDK."}
]

#### Visualization

slide-type: diagram
techniques: custom:paired-status-cards, table
composition: panels
animation: progressive-reveal

#### Evidence

verified: 3c9c0557931a03d21b2a66cf32c631bc953e52d0 2026-12-18
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md
code: src/engine/playbooks/simulation.js

#### Rank

total: 86.4
scores: thesis 2, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 2
fingerprint: 98f5730db55e
rubric: 1
ranked: 2026-12-18
why: The paired replays clearly show a familiar tradeoff. The title invites rather than concludes; repeated outcome text and competing controls still divide attention.
fix: Use prediction-and-reveal: keep the invitation first, narrate the recap, then reveal “Reviewing #102 clears its path to merge; #101 still needs a fix.”
