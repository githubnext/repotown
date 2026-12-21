### Payroll limits which jobs residents can start {#com-budget}

#### Notes

illustrative

#### Summary

In a simulated town, weekly payroll and review rewards shape which jobs residents take, while delegation uses supervision time instead of payroll coins.

#### Keywords

weeklyCoins, reviewCoins, bonusCoins, payday, exhaustion, renewal, incentives, reserved coins, delegation, AI Credits, AIC, playbooks

#### Captions

- The town is out of coins on Monday. How did another pull request appear by Friday?
- Someone had already claimed that job. The town set aside the pay when they started, so they could still finish.
- What happens if we make a review worth as much as coding an issue?
- Try five coins per review. On this seed the first week's money goes to reviews instead. Then try delegating the coding and see what the same budget covers.

#### Reading


[
  {"type":"text","text":"Six residents start with 16 issues and 12 pull requests. Each can review and either code personally for 5 coins or supervise delegated work for no direct pay. Changing a setting restarts the same synthetic town with seed payday. The age bonus is off. Payroll coins are separate from AI Credits (AIC)."},
  {"type":"table","caption":"Simulated resident coding with 20 weekly coins and 2 coins per review. Paid coins, new PRs and completed reviews are cumulative.","columns":["Time","Free coins","Held coins","Paid coins","New PRs","Reviews"],"rows":[["Monday 09:00",20,0,0,0,0],["Monday 17:00",0,5,15,3,0],["Friday 17:00",0,0,20,4,0],["Next Monday 08:00",20,0,20,4,0],["Next Monday 17:00",0,5,35,7,0]]},
  {"type":"text","text":"By Monday evening all coins are committed. The held payment lets one more job finish by Friday. Unspent coins expire at weekly renewal. The new allowance is available before the next Monday shift."},
  {"type":"table","caption":"Simulated Friday totals when changing one policy at a time, same seed","columns":["Policy","New PRs","Reviews"],"rows":[["Original policy",4,0],["40 weekly coins",6,5],["5 coins per review",0,4],["Delegated coding",16,10]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/board.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/debug.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 78.8
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 78e6d86a991a
rubric: 1
ranked: 2026-12-18
why: The reader has to reconstruct how an empty payroll can stop new claims without interrupting reserved work.
fix: Follow one payment from free to held to paid in a transaction timeline. Title: Run out of coins without stopping work already claimed.

