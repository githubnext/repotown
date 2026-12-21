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

