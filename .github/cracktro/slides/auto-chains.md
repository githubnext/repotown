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

