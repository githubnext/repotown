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

