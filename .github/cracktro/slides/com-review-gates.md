### What changes with a second approval? {#com-review-gates}

#### Notes

illustrative

#### Summary

Replay one matched pair of review policies. Compare the votes cast with the PRs that clear the gate, then inspect the two-approval town.

#### Keywords

pull request reviews, approvals, open work, throughput, matched seeds, review effort, uncertainty

#### Captions

- If four reviewers do the same amount of work, will the same number of changes land?
- Not necessarily. Two votes on different pull requests can leave both waiting for another approval.
- Can we watch that happen?
- Step forward eight hours at a time. The table runs both rules. The town shows the one requiring two approvals.
- Does merging fewer flawed changes mean the code got better?
- Not by itself. Fewer changes landed at all, and we stopped the clock on Tuesday.

#### Reading

[
  {"type":"text","text":"Four reviewers start Monday at 09:00 with twelve synthetic PRs. Step 8 hours advances both policies. Finish runs to Tuesday 17:00. Reset study starts over. The town shows the two-approval policy."},
  {"type":"table","caption":"Recorded means across 40 paired seeds, not just the live example.","columns":["Approvals required","Reviews","Merged","Open"],"rows":[["One","7.275","5.575","6.425"],["Two","7.65","1.1","10.9"]]},
  {"type":"text","text":"The second approval reduced merges by 4.475 on average, with a paired 95% bootstrap interval of 4.05 to 4.90 fewer. More work remained open. This measures a synthetic queue, not software quality or release speed."}
]

#### Evidence

code: public/cracktro/studies/review-gates.js
code: public/cracktro/studies/review-town.js
docs: spec/empirical/review-gates.md

