### Value is earned only when people adopt an output {#eco-value}

#### Notes

illustrative

#### Summary

A paused synthetic town with four manually dispatched agent factories whose safe outputs differ: a labeler, a duplicate closer that comments and closes, a docs scout that files issues and a bug fixer that opens pull requests. Run buttons dispatch real simulated runs; Advance steps time until people decide on created issues and pull requests. A live readout from the town's economy query shows AI Credits and Value per workflow, Value per target issue or pull request, the HUD gem counter, and a value-against-AIC chart with a value-per-AIC ratio for each workflow.

#### Keywords

Value, operational value, gems, adoption, adoption rate, safe outputs, add-labels, add-comment, close-issue, create-issue, create-pull-request, approval, merge, targetValue, value per AIC, AI Credits, gh-aw, economy query, HUD, paused clock

#### Captions

- Spending credits is easy. How does the town know a run was worth it?
- Value only counts when a person adopts what the agent produced. Labels, comments and closes are accepted on delivery; created issues and pull requests wait for a decision.
- So the bug fixer's pull request pays nothing right away?
- It pays ten gems, but only after the developer approves it and it merges, which happens to about four in five agent PRs. The docs scout's issues are completed only one time in seven, so it often earns nothing.
- Which numbers are real and which are game design?
- The adoption rates and delays are fitted to gh-aw data. The gem weights are game choices. The value-per-credit ratios you see here are simulated outcomes, not measurements.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/value-desk on a paused clock: eight open issues, one developer resident (Ada) who approves pull requests, a 400 AIC budget and four workflow_dispatch factories: Labeler (Pi, add-labels), Dup closer (Copilot, add-comment + close-issue), Docs scout (Copilot, create-issue) and Bug fixer (Claude, three tools, create-pull-request). All runs, costs and adoption outcomes are simulated."},
  {"type":"table","caption":"Operational value of safe outputs in RepoTown","columns":["Safe output","Adoption rate (fitted to gh-aw data)","Decided after","Value weight in gems (game choice)"],"rows":[["add-comment","97%","at once","1"],["add-labels","99%","at once","1"],["close-issue","90%","at once","3"],["create-issue","14% completed","median 0.16 game hours","4"],["create-pull-request","79% merged, after a developer approves","median 2 game hours","10"]]},
  {"type":"text","text":"Value is credited to the workflow that produced the output (per-factory value) and to its target issue or pull request (targetValue); the HUD's gem counter shows the town total. The slide's chart plots each workflow's simulated Value against AI Credits spent, labelled with its Value per AIC."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/economy.js
code: src/engine/workflow.js
code: src/engine/model.js
code: src/engine/scripts.js
code: src/engine/ui/hud.json
docs: skills/repotown/references/city.md

#### Rank

total: 78.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 13269b4c8605
rubric: 1
ranked: 2026-12-18
why: Four workflows and the efficiency chart compete with the PR-to-gems reveal; fitted adoption rates lack a sample and period.
fix: Use a before-and-after view of one PR before offering the workflow comparison. Title: Opening the PR spends credits; merging it earns gems.

