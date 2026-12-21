### The same workload costs about 8× more on a heavy engine with five tools {#eco-engines}

#### Notes

illustrative

#### Summary

Two synthetic towns side by side, identical in repository, seed and workflow except the triage factory's engine and tools: Lean runs Pi with one tool, Heavy runs Claude with five. One button dispatches five manual triage runs in both and advances both paused clocks equally. A readout compares AI Credits spent, runs, failures, Value earned and Value per AIC, and a chart shows RepoTown's per-engine cost model. All outcomes are simulated.

#### Keywords

AI Credits, AIC, engine, Copilot, Claude, Codex, Pi, Antigravity, tools, cost model, log-normal, median, max-ai-credits, Value, value per AIC, A/B comparison, seed, simulated, gh-aw, workflow_dispatch

#### Captions

- Does it matter which engine and how many tools an agentic workflow uses?
- To the bill, a lot. These two towns are identical: same issues, same seed, same triage workflow. Only the engine and tool list differ.
- So when I run five triage runs in both?
- Both towns draw the same luck, so they fail and get adopted together and earn the same Value. Pi with one tool spends about 12 credits; Claude with five spends about 100.
- Where does that ratio come from?
- From the cost model: each engine has a median run cost fitted to measured gh-aw runs, and every tool multiplies it by e to the 0.15. Claude's 9 times e to the 0.75 is about 19, against about 2.3 for Pi with one tool, so roughly 8 times more.

#### Reading


[
  {"type":"text","text":"Two synthetic towns, both demo/triage-bench with five open issues, seed eco-engines and one Issue triage factory (manual dispatch; outputs add-labels and add-comment). Lean: Pi engine, 1 tool (github). Heavy: Claude engine, 5 tools (github, edit, bash, web-fetch, web-search). All outcomes are simulated, not GitHub billing."},
  {"type":"table","caption":"Cost model per run (fitted to measured gh-aw runs)","columns":["Configuration","Median AIC","10th–90th percentile of manual runs"],"rows":[["Pi engine","1.95","0.62–6.2"],["Copilot engine","4.00","1.3–12.7"],["Antigravity engine","4.00","1.3–12.7"],["Codex engine","4.10","1.3–13.0"],["Claude engine","9.00","2.8–28.5"],["Lean: Pi + 1 tool","2.27","0.72–7.2"],["Heavy: Claude + 5 tools","19.1","6.0–60.4"]]},
  {"type":"text","text":"Model rules: run cost is log-normal around the engine median times e^0.15 per tool, times a fixed per-factory offset; manual runs spread with log sigma 0.9; 14% of runs fail at about a third of the cost; a run over max-ai-credits (default 100) stops at the cap and fails; no run exceeds 250 AIC."},
  {"type":"table","caption":"Example simulated readout after five runs in each town","columns":["Metric","Lean: Pi, 1 tool","Heavy: Claude, 5 tools"],"rows":[["Runs","5","5"],["Failures","0","0"],["AIC spent","12.30","103.51"],["Value earned","10","10"],["Value per AIC","0.81","0.10"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/economy.js
code: src/engine/workflow.js
code: src/engine/catalog.js
code: src/engine/world.js
docs: skills/repotown/references/city.md

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 1b6534bc218d
rubric: 1
ranked: 2026-12-18
why: Engine and tool count both change, and the log-scale model and engine list crowd out the equal-value, different-bill reveal.
fix: Use aligned zero-baseline bars and move the model behind Show evidence. Title: Same triage value, about eight times the credits in this simulation.

