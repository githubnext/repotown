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

