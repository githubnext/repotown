### Shortcuts ship sooner, then every later change in that code pays interest {#eco-debt}

#### Notes

illustrative

#### Summary

Two synthetic towns, both demo/checkout-debt with the same seed, data and three residents, differing only in the Code playbook's Implementation strategy (and the matching game.debt default used by agent factories): Rapid delivery or Refactor. All work touches the same three code regions (cart, checkout, payment), and merge collisions are off so only debt differs. A past rapid hotfix leaves both owing 90 remediation minutes. Run 1 day and Run 1 week advance both paused clocks by the same game time; Dispatch factory sends the same agentic workflow to the same issue in both, showing how the debt quote scales run time and AI Credits. A table reads each debt journal (balance, borrowed and repaid, interest paid, last merge's signed change), an Inspect list opens a merged PR in both inspectors to show its Simulated debt change, and each minimap opens on the Debt layer. Debt is simulated remediation minutes, not a repository measurement; live GitHub repositories get no debt estimates. After Ward Cunningham (1992) and Martin Fowler.

#### Keywords

technical debt, debt, interest, principal, remediation minutes, Implementation strategy, rapid delivery, refactor, standard, game.debt, interestPercent, savingPercent, code regions, Code playbook, agent factory, agentic workflow, AI Credits, AIC, run time, minimap, Debt layer, inspector, Simulated debt change, conflictPercent, seed, Ward Cunningham, Martin Fowler, simulated

#### Captions

- Technical debt is the one cost here that grows on its own. How does the town model it?
- As remediation minutes per code region. A shortcut saves time now and leaves minutes owed; every later change in that region pays interest on the balance.
- And these two towns?
- Identical: same backlog, residents and seed, every change touching cart, checkout and payment. The only setting that differs is the Code playbook's Implementation strategy, rapid delivery on the left, refactor on the right.
- So refactoring is just slower?
- At first, yes. Dispatch the factory now and the refactor town's run takes more than twice as long and costs more AI Credits, because it pays down the hotfix's debt.
- And after a week?
- The rapid town owes hundreds of minutes and has paid hundreds in interest. The same factory job now costs it about 1.7 times the time and more credits, while the refactor town is debt-free.
- Can I see that per pull request?
- Pick a merge in the Inspect list: both inspectors open, and Simulated debt change shows the signed minutes. The minimap's Debt layer colours each building by what it owes.
- Is any of this measured from real code?
- No. It is a simulation. Live GitHub repositories get no debt estimates. The metaphor is Ward Cunningham's, as Martin Fowler describes it.

#### Reading


[
  {"type":"text","text":"Two synthetic towns, both demo/checkout-debt: 14 open maintenance issues and 3 factory issues, all with work.regions cart, checkout and payment; 3 residents (Ada, Bo, Cy) bound to a Code playbook, town.review and town.repair; seed debt-2; game.simulation.conflictPercent 0; paused clock (one game day is 20 game seconds). A pre-merged rapid hotfix leaves both at 90 debt minutes. The only difference is the strategy: rapid or refactor."},
  {"type":"code","language":"json","text":"// Code playbook team.ship: rule action\n{ \"id\": \"code\", \"targets\": \"backlog\", \"strategy\": \"rapid\" }\n// Town default, also used by agent factories\n\"game\": { \"debt\": { \"strategy\": \"rapid\" },\n  \"simulation\": { \"conflictPercent\": 0 } }\n// defaults: interestPercent 20, savingPercent 30"},
  {"type":"text","text":"Rapid delivery saves 30 percent of up to 60 minutes per region now and borrows 30 minutes per region on merge. Refactor adds the planned repayment to the work and repays up to 30 minutes per region. Each indebted region adds ceil(balance × 20%) minutes, capped at 30, to every later change there. Agent factory run time and AI Credits scale by 1 + debt minutes / 60."},
  {"type":"table","caption":"Example simulated readout","columns":["Moment","Rapid delivery","Refactor"],"rows":[["Start","90 min owed","90 min owed"],["First factory run","×1.00 time, 5.05 AIC, PR +90 min","×2.30 time, 11.61 AIC, PR −60 min"],["After about a week: balance · interest paid","540 · 324 min","0 · 90 min"],["Second factory run","×1.70 time, 2.75 AIC, PR +90 min","×1.00 time, 1.62 AIC, PR 0 min"]]},
  {"type":"text","text":"Chart: debt balance in minutes by game day, one line per strategy (Rapid delivery: circles, solid; Refactor: squares, dashed), directly labelled with the latest value. All numbers are simulated remediation minutes, not repository measurements; a reload can differ slightly."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/debt.js
code: src/engine/workflow.js
code: src/engine/playbooks/board.js
code: src/engine/minimap.js
code: src/engine/ui/hud.json
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md
docs: skills/repotown/references/contributes.md
docs: release-notes.md

#### Rank

total: 87.9
scores: thesis 3, arc 3, focus 1, encoding 3, evidence 3, voice 2, memorability 3
fingerprint: 79b6a8ec0dba
rubric: 1
ranked: 2026-12-18
why: Configuration, formulas and journals compete with the first-cheaper, then-costlier payoff; edits rather than time incur interest.
fix: Use an annotated slopegraph of matched dispatches. Title: The shortcut wins today; the same job costs more a week later.

