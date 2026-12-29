---
name: cracktro-refresh-security-economy
description: Recheck the synthetic bill in One library breaks. Who pays?
---

Data delivery: live illustration plus a study snapshot. After `npm run build`,
run `node scripts/study.mjs run security-economy --jobs 2` and
`node scripts/security-economy.mjs`. Use the [study design](../../../spec/empirical/security-economy.md)
and [recipe](../../../public/cracktro/studies/security-economy.json) from the same revision.
Match the worker to Flat, seed 7, quarter 20: check `loss`, `transferred`,
`retained` and `pending` separately. Never add pending claims to payouts.
Grade Insurers against Everyone else, or Tie if the amounts match.
`retained` is total damage minus paid primary indemnity. It covers operators,
customers and suppliers together, not just the operators who filed claims.
For the 2026-12-29 snapshot use all eight paired markets. Average the
five-year `loss` differences (Flat minus Self), not annual rates. The
mean was +458.875 credits (descriptive 95% paired bootstrap +308 to +619,
2,000 draws, seed 9213). Flat mean `transferred` was 758.375 credits.
Round to whole credits for the slide. Do not substitute the town or a
single run for the panel.

## Story

```json story
{
  "id": "com-security-economy",
  "workflows": ["security-economy"],
  "status": "measured",
  "spatial": {
    "candidate": true,
    "recipe": "guided-spatial-tour",
    "camera-purpose": "Follow the shared update out to every affected shop, then hold the bill still for comparison.",
    "reason": "A shared library connects several places in town, but depth, assembly, scale, path and viewpoint do not explain money. Keep the 3D town for inspection and the exact split flat."
  },
  "engines": {
    "considered": ["sim", "viz", "animation-graph"],
    "reason": "CracktroSim computes each quarter. A single two-part CSS bar and direct labels reflect accepted snapshots without a second simulation clock or custom SVG."
  },
  "intent": {
    "source": "prompt",
    "provenance": ["spec/empirical/security-economy.md", "public/cracktro/studies/security-economy.json"],
    "problem": "A developer sees claims filed together and mistakes reimbursement for prevention.",
    "outcome": "Distinguish the combined remaining loss of operators, customers and suppliers from operators’ own losses, insurance payments and pending claims.",
    "mechanism": "Split cumulative damage by payments actually made at each quarterly cutoff.",
    "beneficiaries": "GitHub and Copilot users tracing a shared dependency for the first time.",
    "success": ["Readers can name the larger share and explain why pending claims are not cash."],
    "questions": ["Who bears more of the bill after five years?"],
    "evolution": [{"when":"2026-12-29","change":"Separate the shared-library example from the flat-rate worker."}]
  },
  "evidence": [
    {"id":"shared","level":"context","claim":"Three fictional shops depend on one receipt library.","source":"public/cracktro/deck/com-security-economy.js"},
    {"id":"split","level":"mechanism","claim":"Everyone else includes operators, customers and suppliers. Their combined retained loss is damage minus primary payouts. Pending claims are separate at the cutoff.","source":"spec/empirical/security-economy.md"},
    {"id":"run","level":"activity","claim":"Flat seed 7 is a registered 20-quarter illustration.","source":"public/cracktro/studies/security-economy.json"},
    {"id":"panel","level":"outcome","claim":"Across eight paired synthetic markets, Flat paid 758 credits on average while damage was 459 credits higher than Self over five years.","source":"scripts/security-economy.mjs","value":"Flat minus Self +458.875 credits (95% paired bootstrap +308 to +619), Flat payments 758.375 credits","window":"20 quarters","snapshot":"2026-12-29"}
  ],
  "narrative": {
    "patterns":["discovery","accumulation"],
    "thesis":"A payment shifts the cost of shared damage without undoing it.",
    "structure":"recognition",
    "techniques":["juxtaposition","specificity","callback"],
    "limits":["Synthetic credits only. One market is not an estimate of actual insurers. The live issue does not feed the worker."],
    "beats":[
      {"assertion":"One broken update can hurt several shops at once.","visual":"Inspect the receipt issue and predict who bears more.","evidence":["shared"]},
      {"assertion":"Only payments made by the cutoff shift the bill.","visual":"Step the market and watch the split change while pending claims stay outside it.","evidence":["split","run"]},
      {"assertion":"Flat paid claims yet averaged more damage than Self in this model.","visual":"The recorded comparison appears below the final split with its paired interval.","evidence":["panel"]}
    ]
  },
  "concepts":[
    {
      "stars":11,"name":"Follow the update","metaphor":"street network",
      "mechanics":"Fly from a shared library to each shop and follow the claims home.",
      "scores":{"intent":2,"mapping":2,"evidence":1,"surprise":3,"comprehension":2,"originality":3,"feasibility":1},
      "visual":{"techniques":["3d:guided-spatial-tour"],"composition":"sequential","animation":"staged-transition","scores":{"perception":2,"accuracy":1,"memorability":3,"accessibility":1,"originality":3,"performance":1}}
    },
    {
      "stars":9,"name":"Settlement queue","metaphor":"ticket counter",
      "mechanics":"Move claim tickets between the waiting line and payment window.",
      "scores":{"intent":2,"mapping":2,"evidence":1,"surprise":2,"comprehension":2,"originality":2,"feasibility":2},
      "visual":{"techniques":["flow-diagram"],"composition":"panels","animation":"morph","scores":{"perception":2,"accuracy":1,"memorability":2,"accessibility":2,"originality":2,"performance":2}}
    },
    {
      "stars":7,"selected":true,"name":"Split the bill","metaphor":"shop receipt",
      "mechanics":"Predict who pays more, then read both shares on the same bill.",
      "rationale":"Exact public totals make one split legible without inventing individual claim paths or implying the example shops are in the trial.",
      "scores":{"intent":3,"mapping":3,"evidence":3,"surprise":2,"comprehension":3,"originality":2,"feasibility":3},
      "visual":{"techniques":["stacked-bar","big-number"],"composition":"juxtaposed","animation":"progressive-reveal","scores":{"perception":3,"accuracy":3,"memorability":2,"accessibility":3,"originality":2,"performance":3}}
    }
  ],
  "metaphor":{
    "world":"shop receipt",
    "mapping":[{"source":"bill total","target":"physical damage"},{"source":"paid amount","target":"insurance payouts"},{"source":"balance","target":"retained loss across operators, customers and suppliers"}],
    "mechanics":["composition: one split underneath the total","revelation: advance one quarter to read the bill","interaction: predict which share will be larger"]
  },
  "layout":"Scenario console: split bill beside a shared library issue",
  "interaction":"Predict, step or run, stop and repeat the same market.",
  "band":{"id":"communities","role":"Move from hidden alerts to the costs of shared dependencies."},
  "reconsider":["Recheck the split if settlement rules, endpoints or the horizon change."],
  "visualization":{
    "takeaway":"Payouts shift the bill, not the damage.",
    "audience":"GitHub users who know issues but not insurance accounting.",
    "data":"Cumulative damage, paid and retained credits plus outstanding claims each quarter for 20 quarters.",
    "intent":["part-to-whole","temporal"],"patterns":["reveal","accumulation"],
    "engines":{"considered":["plot","flow"],"reason":"A normalized two-part bar only needs a flex row. A flow layout would imply unobserved individual transfers."},
    "inventory":"The previous slide compares dashboard rows. A single divided length emphasizes a conserved total instead."
  },
  "review":{
    "stage":"plan","reviewer":"self",
    "scores":{"intent":3,"mechanism":3,"grounding":2,"significance":2,"metaphor":3,"delight":2,"visual":2,"originality":2,"honesty":3,"coherence":3},
    "tests":{
      "removal":"Without the total the reader cannot see that payouts leave damage intact.",
      "substitution":"A generic queue would lose the connection between shops using the same library.",
      "causality":"The example illustrates dependence, not an observed causal estimate.",
      "diversity":"A divided receipt contrasts with the adjacent matched dashboard.",
      "encoding":"Lengths show shares within one quarter. Values show absolute credits. Pending claims have no segment."
    }
  }
}
```
