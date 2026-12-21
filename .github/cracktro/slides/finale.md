### Pick Ada’s next task. See which PR waits. {#finale}

#### Notes

illustrative

#### Summary

Replay one synthetic morning with two assignments for Ada. Investigating #101 leaves its checks failing and #102 awaiting review. Reviewing #102 lets Developers merge it, while #101 still needs a fix.

#### Keywords

finale, replay, triage, investigation, failing checks, review, simulation, Clover, Copilot SDK

#### Captions

- Two pull requests are open. Ada can chase down the broken timetable or review the platform update. Where would you send her?
- Chase down the timetable and you’ll learn what failed, but you haven’t fixed it. The platform update is still waiting for a review.
- Let’s put Ada on the platform update and start the same morning over. What gets through this time?
- Ada approves the update, then the town’s Developers merge it. The timetable still needs a fix. That’s a trade-off in this town, not a prescription for yours.

#### Reading

[
  {"type":"text","text":"In the synthetic Night Train town, both pull requests start open and awaiting review: #101, Fix the midnight timetable, has failing checks; #102, Show accessible platforms, has passing checks. Each choice restarts the same morning with one assignment for Ada."},
  {"type":"text","text":"Investigate #101: Ada investigates without fixing the checks. #101 stays open with its checks failing, and #102 is still waiting for review."},
  {"type":"text","text":"Review #102: Ada approves the platform update. The town’s Developers then merge it. #101 stays open with its checks failing, waiting for a fix. Approval did not itself merge the PR."},
  {"type":"text","text":"Take another turn from the Play GitHub band. The simulation is not empirical evidence about real teams. Live Clover chat requires the Copilot SDK."}
]

#### Visualization

slide-type: diagram
techniques: custom:paired-status-cards, table
composition: panels
animation: progressive-reveal

#### Evidence

verified: 3c9c0557931a03d21b2a66cf32c631bc953e52d0 2026-12-18
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md
code: src/engine/playbooks/simulation.js

#### Rank

total: 86.4
scores: thesis 2, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 2
fingerprint: 98f5730db55e
rubric: 1
ranked: 2026-12-18
why: The paired replays clearly show a familiar tradeoff. The title invites rather than concludes; repeated outcome text and competing controls still divide attention.
fix: Use prediction-and-reveal: keep the invitation first, narrate the recap, then reveal “Reviewing #102 clears its path to merge; #101 still needs a fix.”
