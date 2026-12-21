### Pin one pull request and a 48-resident crowd becomes one story you can follow {#play-big}

#### Notes

illustrative

#### Summary

One generator and one seed build the synthetic town demo/metro at 6, 20 or 48 residents on a paused clock, and the backlog and agent options grow with it. The point is finding one thing in the crowd: select paging, a pull request Copilot opened with passing checks, and a ring, leader line and camera framing keep it in sight while every resident talks at once. A second pin marks the resident who walks over to review it, and the pin is still on paging when the review is received. In recorded runs with the same 7.2-minute clock steps, the review was first observed at the 14:02 step at every size; that is one run of one pull request, not a throughput result.

#### Keywords

busy town, crowd, find one thing, pin, leader line, residents, select, follow one pull request, camera framing, Copilot pull request, review playbook, reviewer, approved, merge, paused clock, same seed, recorded runs, synthetic town, simulated

#### Captions

- Forty-eight residents are about to start on twenty-three issues. Once they all get talking, where am I supposed to look?
- At one thing you choose. Select paging, a pull request Copilot opened, before the day starts. A ring pins it and the camera holds it.
- Then the whole crowd comes out talking. Can I still find it?
- Look for the ring and the leader line: they stay on paging, and a second pin marks the resident who walked over to review it at 10:40.
- And it is still pinned when the review comes in?
- Yes. By the 14:02 step the review was received, approved, and paging merged. Our six- and twenty-resident runs showed the same times, one run each, not a throughput result.

#### Steps

- The clock runs to 10:40: the crowd is out and talking, the ring and leader line still find paging, and a second pin labels the resident who came to review it.
- Peak: the clock runs to 14:02 and paging is still pinned when its review is received, approved; a footnote records the 6- and 20-resident runs.

#### Reading

[
  {"type":"text","text":"Synthetic town demo/metro, generated with seed play-big at three sizes on a paused clock that starts Monday 09:00. Each step runs simulated time in fixed 7.2-minute slices until the followed pull request, paging (opened by Copilot, checks passing), reaches its next moment. Times are the first slice boundary at which each event was observed in the town's event log (npc:arrived at paging, pull:reviewed), not exact event times. Every count comes from the simulation, not from GitHub."},
  {"type":"table","caption":"Following paging (recorded runs, same seed and clock steps; first observed)","columns":["Residents","Reviewer (pull:reviewed)","Reviewer at paging","Review received (approved), paging merged"],"rows":[["6","d3","Mon 10:40","Mon 14:02"],["20","d3","Mon 10:40","Mon 14:02"],["48","d27","Mon 10:40","Mon 14:02"]]},
  {"type":"text","text":"One run of one pull request per size. It shows that you can find and follow a single pull request in a busy town; it is not a measure of how size affects review time or throughput."},
  {"type":"table","caption":"Generated town per size at 09:00","columns":["Residents","Issues (open)","Pull requests (open)","Agentic workflows","Copilot session labs","Deployments","Releases"],"rows":[["6","5 (5)","3 (3)","2","1","2","2"],["20","12 (11)","8 (7)","3","2","2","2"],["48","26 (23)","17 (14)","3","2","2","2"]]}
]

#### Visualization

slide-type: data
techniques: map, timeline
composition: juxtaposed
animation: staged-transition
analytical-intent: temporal
narrative-pattern: overview-to-detail
devices: highlight, annotation, direct-labels
continuity: From who decides what agents send and merge to finding and following one of those pull requests in a crowded town; next, the field guide to everything else on screen.

#### Evidence

verified: 81999c5d0a548bd064a63d1f607a7a88c4dc02b2 2026-12-18
code: src/engine/playbooks/simulation.js
code: src/engine/view.js
code: src/engine/debug.js
code: public/play.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 87.9
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 2, voice 2, memorability 3
fingerprint: c410a5e5f12c
rubric: 1
ranked: 2026-12-18
why: The empty-to-busy map makes the pin's value clear before the merge, distinguishing this slide from play-loop's issue-to-merge walkthrough.
fix: Label times as first seen at clock steps, avoid implying all 48 residents work on the issues, and enlarge the timing caveat.

