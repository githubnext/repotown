### Do more security checks mean less exposure? {#com-security-campaigns}

#### Notes

illustrative

#### Summary

Predict whether continuous assessment leaves customers exposed for less time than an annual test. Compare findings, verified repairs and customer-weeks of exposure on the same synthetic workload.

#### Keywords

Continuous Agentic Security Campaigns, annual pen test, continuous assessment, findings, verified repairs, customer exposure, customer-weeks, synthetic study

#### Captions

- The agents found a problem in checkout. Are shoppers safer now?
- Someone still has to fix it and verify the repair. Look at the pull request waiting for review in the town.
- What if we send the agents back more often?
- Predict whether continuous assessments will reduce exposure compared with an annual test. Then step through the same synthetic year twice, side by side.
- How do I tell whether customers spent less time exposed?
- Compare customer-weeks. One customer exposed for two weeks counts as much as two customers exposed for one week each. This run is exploratory, not a forecast.

#### Reading

[
  {"type":"text","text":"Annual runs The Annual Pen Test. Continuous runs the same synthetic enterprise with more frequent assessments. Predict Yes if Continuous will accumulate fewer customer-weeks of exposure by the end of the year. A tie counts as No."},
  {"type":"text","text":"Step advances both workers one month. Run continues through month twelve. Stop keeps the last matched month visible. Rerun repeats seed 7 with your prediction. Reset clears the prediction, results and live town."},
  {"type":"text","text":"Assessments count activity. Findings are reports, not verified repairs. Compare each count across the two schedules, then compare customer exposure. Each customer-week represents one customer exposed for one week. Shorter bars mean less exposure within that month’s comparison."},
  {"type":"text","text":"This worker rerun is one exploratory pair, not a recorded estimate across the study’s seeds or a recommendation. Open the study to explore other workloads and repair capacity."},
  {"type":"text","text":"The live town is a separate synthetic example. Choose Play to inspect the checkout repair awaiting review. Shift+Esc returns to the comparison."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: bar-chart, table
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Keep the synthetic workload fixed and compare assessment schedules as the months pass.

#### Evidence

code: public/cracktro/studies/security-campaigns.json
code: public/cracktro/studies/security-campaigns.js
