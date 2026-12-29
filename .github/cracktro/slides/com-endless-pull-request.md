### Which design would you defend two years later? {#com-endless-pull-request}

#### Notes

illustrative

#### Summary

Settle a design review before opening a pull request for string user IDs. Weigh a reviewer’s objection, request an independent test and choose a design. Follow the work and faults that accumulate after that decision.

#### Keywords

The Endless Pull Request, design review, objections, independent evidence, disagreement, maintenance, adapter, encapsulation, matched seeds

#### Captions

- We’ve traced the change through the code. Now the reviewers disagree. How do we settle this before we start coding?
- Pick the design you’d back. Before committing, check whether any callers rely on private code to read the IDs.
- If that settles the objection, have we settled the design?
- Not quite. You still have to decide who pays for compatibility. Choose a design and check the first month’s bill.
- What if the cheap fix gets expensive later?
- Run two years of requests. Check what shipped and which faults slipped through, then replay another design on the same seed.

#### Steps

- Request an independent test of the ID migration. Read the result alongside the objection.
- Try a design and inspect the first month’s work.
- Follow the same design through month 24 and compare cumulative work, deliveries and escaped faults.

#### Reading

[
  {"type":"text","text":"The Endless Pull Request is a synthetic design review. The team wants to accept string user IDs. Direct changes the public format, Adapter keeps a compatibility layer and Encapsulate hides the representation behind an interface. Which design would you defend after two years of changes?"},
  {"type":"text","text":"Request an independent test to check whether any caller relies on private code that writes IDs. That asks for new evidence rather than another opinion. The team spends time on discussion and testing. The test cannot predict all future maintenance."},
  {"type":"text","text":"Choose a design to exercise maintainer authority, or step forward to follow the team’s decision. Changing the design starts a fresh replay with the same seed. If you requested a test, the replay includes that work."},
  {"type":"text","text":"Step 1 month advances the worker. Run to month 24 continues automatically. Stop keeps the last completed month. Rerun starts the same trial again. Reset clears your intervention."},
  {"type":"text","text":"Compare cumulative simulated minutes on merged changes, including upkeep, with the number of requests delivered and the faults that escaped. A smaller bill can mean less work shipped. Discussion effort is separate. This worker rerun is one synthetic seed, not an estimate for real projects."},
  {"type":"text","text":"The rerun matched the original four workloads. Testing the design first saved time on average compared with letting the maintainer decide, but the interval included no saving. With an ambiguous requirement, the experiment added work instead."},
  {"type":"text","text":"The live town shows the scenario on its own clock. Play moves focus into town and Shift+Esc returns to the slide. The worker, not the town counters, supplies the results. See spec/empirical/endless-pull-request.md for the study design."}
]

#### Visualization

slide-type: data
techniques: flow-diagram, table, timeline
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison, temporal
narrative-pattern: reveal, accumulation
devices: direct-labels, predict-reveal, highlight
continuity: After tracing an ID change through the code, put the player in charge of the review that decides how to make it.

#### Evidence

code: public/cracktro/studies/endless-town.js
code: public/cracktro/studies/endless-pull-request.js
code: public/cracktro/studies/endless-pull-request.json
docs: spec/empirical/endless-pull-request.md
