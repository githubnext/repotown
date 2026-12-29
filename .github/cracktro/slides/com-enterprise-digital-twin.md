### Can we spend less without shipping less? {#com-enterprise-digital-twin}

#### Notes

illustrative

#### Summary

Try two dispatch caps on the same synthetic workload. Before choosing the cheaper one, check how many fixes last, what the reviewer still owes and where maintenance work piles up.

#### Keywords

The Enterprise Digital Twin, cao.json, dispatch cap, worker credits, clean deliveries, review queue, maintenance debt, incidents, matched synthetic futures

#### Captions

- Two fixes are waiting in checkout. Should we retry lost receipt emails or prevent a second charge?
- Pick a pull request in town. Both passed their checks, but one reviewer still has to read them.
- Could we save credits by asking automation to start fewer jobs?
- Try a daily cap of two instead of six. Both versions get the same synthetic workload across twelve repositories.
- How will I know whether we gave up useful fixes?
- Predict first, then run thirty days. Compare clean deliveries alongside credits. A smaller queue might just mean fewer proposals came in.
- Is that enough to change the policy?
- Check debt and incidents too. Try the other workloads in Studies. This experiment never changes a real repository.

#### Reading

[
  {"type":"text","text":"The Enterprise Digital Twin tries a change to cao.json, the file that controls how automation runs across repositories. Cap 6 allows up to six maintenance dispatches per day. Cap 2 allows two. One reviewer covers twelve synthetic repositories in each run."},
  {"type":"text","text":"Predict Yes if Cap 2 will spend fewer worker credits and deliver at least as many clean fixes by day 30. A clean fix is accepted, lasts and causes no incident. Credits count worker runs, not the cost of coordinating them."},
  {"type":"text","text":"Step advances both workers one day on seed 7. Run continues to day 30. Stop freezes the last matched day. Rerun repeats the same workload. Reset clears the prediction and restarts the town and workers."},
  {"type":"text","text":"Change is Cap 2 minus Cap 6. A negative number means less of that measure, not necessarily an improvement. Compare the proposals waiting for review, maintenance debt in hours and incidents alongside worker credits and clean deliveries."},
  {"type":"text","text":"Recorded study: over 30 days across eight matched synthetic futures, Cap 2 saved 284.5 worker credits on average (250 to 305) but delivered 26.1 fewer clean fixes (19 to 30). The ranges describe these pairs, not confidence intervals or production forecasts."},
  {"type":"text","text":"This worker rerun is one example from those eight pairs. In Studies, compare the caps within each seed. Neither the slide nor the study uses production data or applies the change."},
  {"type":"text","text":"The live town shows a separate review decision, not the worker results. Choose Play and inspect both pull requests in checkout. Which one deserves attention first? Shift+Esc returns to the comparison."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Change the daily cap on the same synthetic future and compare the work that reaches a reviewer with the work that lasts.

#### Evidence

code: public/cracktro/studies/enterprise-digital-twin.json
code: public/cracktro/studies/enterprise-digital-twin.js
code: src/engine/enterprise-twin.js
