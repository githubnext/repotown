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

