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

