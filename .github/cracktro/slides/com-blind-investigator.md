### Knowing the release isn’t knowing the route {#com-blind-investigator}

#### Notes

illustrative

#### Summary

Two investigators replay the same synthetic release with different evidence. Check whether they name the right release and trace its path to customers. In a separate run where each can intervene, compare customer exposure.

#### Keywords

The Blind Investigator, Silent Dependency, audit log, attribution, causal edge recall, customer-minutes, downstream exposure, closed loop, synthetic study

#### Captions

- The incident desk wants a release name. If I find it in the audit log, have I cracked the case?
- Make a prediction. Can the audit investigator get the release right but miss a link on the way to customers?
- What does the other investigator get?
- Complete gets more sources of evidence about the same history. Step through the reports. Compare the release verdict with the share of causal links each investigator finds.
- If I find more links, do customers spend less time exposed?
- Check the separate run where each investigator can stop delivery and order repairs. Count one customer-minute for each customer exposed for one minute.

#### Reading

[
  {"type":"text","text":"Predict whether Audit only can identify the release but miss part of its route by the last round. Step once or run all 14 rounds. Stop pauses the pair. Reset starts a fresh case."},
  {"type":"text","text":"Two workers replay the same frozen history of The Silent Dependency, seed 6. The passive investigators cannot change delivery. Check the release verdict, then compare causal edge recall: the share of real, directed links each investigator recovered. A missing receipt does not prove that nothing happened."},
  {"type":"text","text":"Only the separate closed-loop investigators can halt delivery to a downstream subscriber and order repairs. Compare their customer-minutes of exposure, not their link counts. The live town is an independent illustration, not a third result."},
  {"type":"text","text":"Recorded study: 10 policies on 12 matched synthetic histories. Complete minus Audit only averaged +64.85 percentage points of passive causal edge recall (95% interval: +43.05 to +86.72). In the separate closed-loop runs, exposure changed by −7,158 customer-minutes (95% interval: −15,392 to 0). That interval includes no change."},
  {"type":"text","text":"The rerun used those same twelve histories. Both investigators contained ten cases each. Reconstructing more of the path did not mean containing more cases."},
  {"type":"text","text":"Both intervals use a paired bootstrap with 1,000 draws of whole histories. Evidence costs, errors and subscriber timing are assumptions, not production measurements. Source: spec/experiments/2026-12-28-blind-investigator.json."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, intervention
narrative-pattern: contrast
techniques: bar-chart, table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After Friday’s response desk, switch from asking who can act to asking what the investigator can actually prove.

#### Evidence

code: public/cracktro/studies/blind-investigator.json
code: public/cracktro/studies/blind-investigator.js
code: src/engine/ecosystem/blind-investigator.js
docs: spec/empirical/blind-investigator.md
