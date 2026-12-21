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

