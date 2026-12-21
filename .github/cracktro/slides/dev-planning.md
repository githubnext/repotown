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

