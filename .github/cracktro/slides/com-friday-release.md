### Friday’s alert can outlast the shift {#com-friday-release}

#### Notes

illustrative

#### Summary

Follow one Friday report through two synthetic response desks. Compare when each team acknowledges the alert, contains the incident and verifies recovery. Adding an on-call responder does not put a deployment operator on call.

#### Keywords

Friday Release, on-call desk, shift handoff, monitoring, authorization, containment, repair, verified recovery, Episodes, matched simulation

#### Captions

- We left the bots running over the weekend. What if something breaks on Friday?
- The monitor can still collect evidence. Guess which team can contain the same incident by midnight.
- Both teams allow releases around the clock. What changes when someone’s on call?
- The desk gains a responder, and people rotate approval and verification duties. A report alone can’t authorize containment.
- Once they contain it, can I close the incident?
- Check the last row. Someone still has to ship a repair and verify recovery. The on-call desk doesn’t add a deployment operator.

#### Reading

[
  {"type":"text","text":"Both policies allow continuous releases. Continuous uses local desk shifts. On-call desk adds coverage and rotates authorization and verification duties, but deployment still needs an available operator."},
  {"type":"text","text":"Predict which team can contain the incident by midnight. Step through Friday evening, midnight, Monday and the end of follow-up. The two workers replay seed 42, week 4, shared infrastructure. This demo seed is outside the registered study. The timelines span Friday 14:00 to Monday 16:00 UTC and shade Saturday and Sunday. Compare the exact times below, including later recovery. Pending means the worker has not observed that stage by the cutoff."},
  {"type":"text","text":"The rerun reproduced the original incident milestones. In a separate test on the continuous schedule, adding another verification step under the same staffing increased authorization waits in every pair. Extra checks can compete for the same people."},
  {"type":"text","text":"The live town is a separate monitoring example. Its dashboard cannot tell you who approved containment or verified a repair in the workers. Open the investigation to trace the handoffs, then compare more seeds in the study. One synthetic incident cannot establish which policy is better."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast
techniques: timeline, table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After Monday’s review queue, follow the work that remains when a Friday alert reaches the response desk.

#### Evidence

code: public/cracktro/studies/friday-release.json
code: public/cracktro/studies/friday-release.js
code: public/cracktro/studies/friday-release-model.js
code: public/friday-release.html
docs: spec/empirical/friday-release.md

#### Rank

total: 86.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: e6fb6b7f4649
rubric: 3
ranked: 2026-12-28
why: The on-call lane stops at midnight while the other crosses the shaded weekend. The separate monitor competes with the comparison and later verification is visible only in the table.
fix: Use visual-language.md direct labels for the two containment dates and emphasize the final recovery row. Title: On-call can contain Friday’s incident by midnight, but recovery still takes weeks.
