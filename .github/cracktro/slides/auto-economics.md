### A tighter limit delays work, not just spending {#auto-economics}

#### Notes

illustrative

#### Summary

In two simulated towns, lowering the daily spending limit leaves patch requests queued and delays adoption without cutting the final bill.

#### Keywords

AI Credits, AIC, maxDailyAic, automation, Copilot, factory, backpressure, throughput, PR reviews, Value, same seed

#### Captions

- The cheaper town has spent about a third as much. Is that a win?
- Look at the queue. Half the jobs are still waiting, and neither town has earned anything yet.
- What happens if we give the reviewers a few days?
- The faster factory pulls ahead on the third day. By the fifth, the other town catches up on Value and the bills are almost identical.

#### Reading

[
  {"type":"text","text":"Four issue reports reach the same Copilot patch factory in two synthetic towns with the same seed and two reviewers each. Only the daily limit changes. A run can take spending above the limit because the factory checks before starting another run. Each adopted pull request earns 10 Value."},
  {"type":"table","caption":"Simulated snapshots. Charges, Value, completed runs and delivered pull requests are cumulative. Open pull requests and queued runs are counts at that moment.","columns":["Day","AIC/day","AIC spent","Value","Runs finished","PRs delivered","PRs open","Runs queued"],"rows":[[1,6,8.79,0,2,2,2,2],[1,60,25.07,0,4,3,3,0],[2,6,20.53,10,3,3,2,1],[2,60,25.07,10,4,4,2,0],[3,6,25.23,20,4,4,2,0],[3,60,25.07,30,4,4,0,0],[4,6,25.23,20,4,4,2,0],[4,60,25.07,30,4,4,0,0],[5,6,25.23,30,4,4,1,0],[5,60,25.07,30,4,4,0,0]]},
  {"type":"text","text":"In this run, the lower limit defers spending rather than saving credits. Both towns earn 30 Value by day five, but the town with the lower limit still has one open pull request."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md
code: src/engine/workflow.js
code: src/engine/economy.js

#### Rank

total: 72.7
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 1, memorability 3
fingerprint: 8711cd6370d4
rubric: 1
ranked: 2026-12-18
why: Day 1 shows three of four runs waiting, not half. Day 5 queues clear with 20 versus 30 Value and 29.59 versus 28.80 credits; captions say Value caught up. The synthetic data label says SIMULATED.
fix: Use aligned small multiples on a shared day axis and sync captions to spending and Value. Title: The lower cap delayed work and saved no credits over five days.

