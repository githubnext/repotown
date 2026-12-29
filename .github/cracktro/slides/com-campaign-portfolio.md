### Can reviewers keep up with three campaigns? {#com-campaign-portfolio}

#### Notes

illustrative

#### Summary

Predict whether pacing automation around reviewers leaves fewer proposals waiting and more clean product changes delivered. Compare independent launches with coordinated launches on the same synthetic workload.

#### Keywords

The Campaign Portfolio, review pipeline, pipeline backlog, clean product deliveries, Repo Assist, Dependabot, optimization, operations center, synthetic study

#### Captions

- A dependency update and a faster build both need a review. Who’s left to check the new feature?
- That’s the trade-off. Three automation campaigns share reviewers with the product teams. Try letting each campaign launch work independently.
- What if we check how much work reviewers can take first?
- That’s the Review policy. Predict whether it will leave fewer proposals waiting and deliver more clean product changes. Then step through the months.
- Can I just watch the queue?
- A short queue could mean fewer proposals came in. Compare clean deliveries too, then open the operations center to inspect what happened.

#### Reading

[
  {"type":"text","text":"Repo Assist, Dependabot and optimization campaigns share reviewers across ten synthetic repositories. Independent lets campaigns launch work separately. Review coordinates launches around review capacity."},
  {"type":"text","text":"Predict Yes if Review will end month six with a smaller pipeline backlog and more clean product deliveries than Independent. A tie on either measure counts as No."},
  {"type":"text","text":"Step advances both workers one month. Run continues to month six. Stop keeps the last matched results on screen. Rerun repeats seed 7. Reset clears your prediction and starts fresh."},
  {"type":"text","text":"The pipeline backlog includes proposals awaiting implementation, checks, review or deployment. Clean product deliveries count completed product changes, not automation proposals. Compare the two policies within each row. The worker rerun is one synthetic example, not a forecast."},
  {"type":"text","text":"Recorded study: after six months across eight matched synthetic enterprises, Review minus Independent averaged −11.6 clean product deliveries (−16.9 to −7.5) and −0.5 proposals still in the review pipeline (−3.4 to +1.8). The paired 95% bootstrap confidence interval for deliveries is entirely negative. The pipeline interval spans zero. Open the operations center to compare other policies and inspect the workload."},
  {"type":"text","text":"The live town is a separate example, not a replay of the workers. Choose Play to inspect the pull requests waiting for review. Shift+Esc returns to the comparison."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: table, bar-chart
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Change when campaigns launch while keeping the same three campaigns and synthetic enterprise.

#### Evidence

code: public/cracktro/studies/campaign-portfolio.json
code: public/cracktro/studies/campaign-portfolio.js
docs: spec/empirical/campaign-portfolio.md
