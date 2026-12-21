### A green run is the start; the issue opens on arrival {#world-industry}

#### Notes

illustrative

#### Summary

Follow one synthetic farm, a scheduled agentic workflow, through a delivery. Its run turns green while the repository still has two open issues. A courier carries the create-issue output down the street, and the third issue opens only when it arrives, 1.6 game seconds later. A green run log says the job ran; to know what changed, check where the output lands.

#### Keywords

farm, scheduled workflow, agentic workflow, workflow run, safe outputs, create-issue, courier, delivery, open issues, paused clock

#### Captions

- The automation buildings hum while residents work. What does the farm actually produce?
- Issues, on a schedule. This run just went green, yet the repository still has two open issues.
- So a green check doesn't mean anything changed?
- Not yet. The issue is a crate on that courier. Follow it down the street; the count stays at two.
- And when it reaches the empty lot?
- The issue opens right there, and the count reads three, a gap of 1.6 game seconds when anything listing issues still saw two. So check where outputs land. Once automation hands off a change, is the service it reaches actually healthy?

#### Steps

- The farm's run succeeds and a courier leaves; still two open issues.
- The courier walks toward the empty lot; the count hasn't moved.
- The courier arrives and a third issue opens at its stop.
- The traced route shows the gap between a green run and a landed output, when readers still see two issues.

#### Reading

[
  {"type":"text","text":"SYNTHETIC recorded run, demo/industrial-district, seed industry, paused clock advanced in 0.05 game-second ticks. Replay the slide to recompute every value live."},
  {"type":"table","caption":"Recorded run · game seconds","columns":["Time","Farm run","Courier","Open issues"],"rows":[
    ["0","Not run yet","None","2"],
    ["20.4","Run 1 failed","None","2"],
    ["40.4","Run 2 failed","None","2"],
    ["60.4","Run 3 succeeded","Leaves carrying create-issue","2"],
    ["62.0","Still succeeded","Arrived; gone","3: Daily docs scout: report"]
  ]},
  {"type":"text","text":"A courier walks for 1.6 game seconds; its target lot is reserved but holds nothing until delivery. On GitHub, an agentic workflow's agent job finishes before a separate safe-outputs job creates the issue; the courier models that handoff. Later activity, such as triage of the new issue, is outside this slide."},
  {"type":"table","caption":"Optional field guide · other industry buildings","columns":["Building","Represents"],"rows":[
    ["Actions factory","GitHub Actions workflow run"],
    ["Agent factory","Agentic workflow: trigger, tools and safe outputs"],
    ["Farm","Scheduled workflow with create-issue or create-pull-request"],
    ["R&D lab","Copilot coding agent session"],
    ["Data center","Repo-memory branch; notes land when a courier arrives"],
    ["Crate stack","Work queue fed by enqueue outputs"],
    ["Dispatch mast","Orchestrator and worker roles"]
  ]}
]

#### Visualization

slide-type: diagram
techniques: map, timeline, big-number
composition: juxtaposed
animation: progressive-reveal
continuity: Move from residents at work to the automation that ships outputs, then to the service those outputs reach.

#### Evidence

verified: 59399e6d6004c22fc2675d586d4b73ccaca88677 2026-12-18
code: src/engine/world.js
code: src/engine/workflow.js
code: src/engine/view.js
docs: skills/repotown/references/city.md

#### Rank

total: 95.5
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: dde4144abc17
rubric: 1
ranked: 2026-12-18
why: The dual timeline and live courier establish that a green run does not open the issue until the crate arrives. The synthetic timing is labelled; busy map icons and repeated PDF text compete slightly with the reveal.
fix: Mute non-actor icons and label game-time units consistently. Title: A green run dispatches; the issue opens when the courier arrives.

