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

