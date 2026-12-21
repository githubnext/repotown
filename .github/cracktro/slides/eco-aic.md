### Every agentic workflow run spends AI Credits from one monthly town budget {#eco-aic}

#### Notes

illustrative

#### Summary

A paused synthetic town with an 80 AI Credit monthly budget and three agent factories. Run buttons dispatch real simulated workflow runs, and +1 day lets a scheduled run and the event run it triggers fire. A live ledger from the town's economy query and a chart of credits left show the wallet falling, guardrails capping runs, and the town breaking when the budget runs out.

#### Keywords

AI Credits, AIC, budget, wallet, monthly budget, max-ai-credits, max-daily-ai-credits, guardrails, broken, stalled, workflow_dispatch, schedule, gh-aw, cost model, log-normal, HUD, economy query, paused clock

#### Captions

- What actually costs money in a town full of agents?
- Every agentic workflow run. It spends AI Credits, where one credit is a cent of model inference, from a single monthly town budget.
- So if I hit Run on the bug fixer a few times?
- Each run draws a cost from a model fitted to real gh-aw runs. The Claude fixer with three tools costs more than the Copilot triage, and one unlucky run hits its 30 credit cap and fails.
- And if I just let time pass?
- The daily docs scout files an issue and triage picks it up, so a quiet day still spends a little. Keep dispatching and the wallet hits zero: every factory breaks until next month, and the HUD says so.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/credit-desk on a paused clock with an 80 AIC monthly budget: Bug fixer (Claude, three tools, 30 AIC per-run cap, manual dispatch), Issue triage (Copilot, on issues, 10 AIC daily cap) and Daily docs scout (Pi, on schedule, files issues). Costs are simulated from RepoTown's cost model, not GitHub billing."},
  {"type":"table","caption":"AI Credits economy rules","columns":["Rule","Setting","Effect"],"rows":[["Unit","1 AIC = $0.01","Model inference metered per agentic workflow run"],["Monthly budget","game.economy.budget (default 2,000)","Refills on day 1 of each 30-day month; a game day is 20 game seconds"],["Per-run cap","max-ai-credits / maxAic (default 100)","A run that would cost more stops at the cap and fails"],["Daily cap","max-daily-ai-credits / maxDailyAic (default 60)","Event runs stall until tomorrow; manual dispatch skips it"],["Broken","wallet reaches 0","Every factory fails; queued runs dropped, triggers and dispatches refused until next month"],["Build cost","game.economy.build (default 10)","Building a new agent factory"]]},
  {"type":"text","text":"Cost model: log-normal around an engine median (copilot 4, claude 9, codex 4.1, pi 1.95 AIC), about 16% more per tool, a fixed per-factory offset and a trigger-dependent spread; 14% of runs fail at about a third of the cost. Fitted to github/gh-aw runs (median 3.8, p90 13.7, p99 58 AIC)."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/economy.js
code: src/engine/workflow.js
code: src/engine/ui/hud.json
code: src/engine/ui/state.js
code: src/engine/debug.js
docs: skills/repotown/references/city.md

#### Rank

total: 84.8
scores: thesis 3, arc 2, focus 2, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: b9107f629b5c
rubric: 1
ranked: 2026-12-18
why: The falling wallet makes shutdown tangible, but three guardrails compete and the refill is told rather than shown.
fix: Use progressive disclosure and show the run that takes the wallet to zero. Title: Run enough workflows and the whole town runs out of credits.

