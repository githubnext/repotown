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

