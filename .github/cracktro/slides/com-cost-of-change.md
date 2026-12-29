### One new ID format can ripple through town {#com-cost-of-change}

#### Notes

illustrative

#### Summary

Give demo/identity string user IDs. Trace which callers need edits, then hide the format behind a stable interface and replay the same feature. Compare the first bill with later work, unfinished requests and failures.

#### Keywords

The Cost of Change, user IDs, propagation, dependencies, serializer, private imports, architecture, refactoring, encapsulation, adapter, matched seeds

#### Captions

- Our new users bring IDs like “guest” instead of numbers. Can’t we just change the part that writes the ID?
- That’s the serializer. Before we try it, pick a caller you think will need an edit. I’m watching the web client.
- What if we hide the new format and keep the public interface stable?
- Replay the issue that way. Follow the road under the shield. The command-line tool imports private code, so it can go around that interface.
- Could we just keep both formats working with an adapter?
- Try it. Follow the next few months, too. A smaller first bill tells us little if requests pile up or more of them fail.

#### Steps

- Introduce string IDs directly. Trace the first merged change from the serializer to the consumers that needed edits.
- Encapsulate the format and replay the same issue against Direct. Compare the paid edits and effort, including the refactor.

#### Reading

[
  {"type":"text","text":"The Cost of Change is a synthetic experiment in demo/identity. A user wants string IDs instead of just numbers. The serializer writes those IDs. Predict whether the database, authentication code, user service, API, web client and command-line tool (CLI) must adapt."},
  {"type":"text","text":"Introduce change alters the public format directly. Encapsulate and replay starts two fresh workers on the same seed. One makes the direct change. The other pays to hide the representation before changing it in the same pull request. Try adapter compares Direct with a compatibility layer instead."},
  {"type":"text","text":"The maps trace the first ID change only. A dashed road is a dependency. A solid road means that a caller needs an edit. A check marks a paid adaptation; an exclamation mark means a required edit escaped. The CLI imports private code, so protecting the public interface may not protect it."},
  {"type":"text","text":"Step 1 month advances the worker rerun by 30 simulated days. Run continues through month 24. Stop keeps the last completed month. Use View month to inspect earlier bills without changing the run. Rerun starts fresh. Reset or change the seed to make another prediction."},
  {"type":"text","text":"Total minutes measure simulated effort on merged changes, not elapsed time or money. The chart starts at zero and uses a common scale. Direct is solid and the other approach is dashed. Compare delivered and open feature or maintenance requests, escaped faults and failed production requests before calling a lower cost a saving."},
  {"type":"text","text":"The live town illustrates only the first issue on a separate clock. Choose Play to inspect it and Shift+Esc to return. The worker results come from the shared simulation, not from the town counters."},
  {"type":"text","text":"Recorded synthetic study · Replay 2026-12-28 · Simulated months 1–24. On every matched seed from 101 to 108, the first change required six consumer edits with Direct and one with either Encapsulate or Adapter. That one was the CLI. Each approach delivered all 47 external requests by month 24, leaving none open."},
  {"type":"text","text":"The same runs showed a trade-off: Adapter took less time overall than Direct but more time to maintain. Encapsulate needed fewer cross-team changes, but the study could not tell whether it reduced failed requests."},
  {"type":"text","text":"The ODD+D study design in spec/empirical/cost-of-change.md describes the monthly schedule, assumptions and comparisons. A worker rerun here shows one seed, not an estimate for real repositories."}
]

#### Visualization

slide-type: data
techniques: flow-diagram, small-multiples, line-chart, table, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison, flow, temporal
narrative-pattern: contrast, accumulation
devices: direct-labels, highlight
continuity: After a growing user base stretches the maintainers, follow one new user request through the code they maintain.

#### Evidence

verified: 84e69f2cb2f0c4764ba1825af7bb616c5176c70e 2026-12-28
code: public/cracktro/studies/change-town.js
code: public/cracktro/studies/cost-of-change.js
code: public/cracktro/studies/cost-of-change.json
code: src/engine/software/evolution.js
code: src/engine/software/impact.js
code: src/engine/software/planning.js
docs: spec/empirical/cost-of-change.md

#### Rank

total: 92.4
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 2
fingerprint: f45484a92209
rubric: 3
ranked: 2026-12-27
why: Six checked callers versus one road beneath the shield makes the trade-off clear, though the ledger and live town compete for attention.
fix: Use progressive reveal to introduce the ledger after the roads settle; retitle “A private import lets the ID change slip past the shield.”
