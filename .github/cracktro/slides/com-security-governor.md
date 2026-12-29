### Can a quiet queue hide security debt? {#com-security-governor}

#### Notes

illustrative

#### Summary

Predict whether slowing new work in response to delayed reports keeps security debt within budget. Compare what the defense team can see with the severity of all unfixed problems and the changes each team delivers.

#### Keywords

The Security Governor, Phase 9, defense queue, security debt, delayed feedback, admission, budget, delivery, synthetic study

#### Captions

- The repair queue looks quiet. Can we keep shipping at full speed?
- Some problems haven’t surfaced yet. Open lets work in freely. Hybrid uses delayed reports to decide how much work to accept.
- Will Hybrid stay within its security budget every day?
- Make a prediction, then run both teams through the same calendar. Compare the estimate with the actual debt, including problems nobody has spotted.
- What if we stay within budget by hardly shipping anything?
- Check how many changes each team delivered, too. One day over budget can rule out a guarantee, but one clean run can’t prove it.

#### Reading

[
  {"type":"text","text":"Will Hybrid stay within budget all 182 days? Choose Yes or No. A day exactly at the limit counts as within budget. Open admits work freely. Hybrid adjusts intake using delayed reports."},
  {"type":"text","text":"Step advances both policies one day. Run continues to day 182. Stop freezes the comparison. Rerun repeats seed 7. Reset clears the prediction and results."},
  {"type":"text","text":"Queue counts defense tasks. Estimate is the policy’s estimate of security debt, or a dash if unavailable. Actual debt sums the severity points of all unfixed problems, including undiscovered ones. Each bar starts at zero on the same scale for that day. A vertical line marks the budget."},
  {"type":"text","text":"Compare days over budget with changes delivered since the start. If the same queue size occurs both within and over budget, look for the smallest such queue and compare the two readings. This is one synthetic example, not a safety guarantee."},
  {"type":"text","text":"Across the matched reruns, Hybrid spent fewer days over budget on average than Open, but still crossed the limit. A separate test changed how soon rented runners arrived. Only one seed changed its count of days over budget."},
  {"type":"text","text":"Choose Play in the separate live town to inspect a repair with passing checks. The study only reduces debt when a deployed repair works. Shift+Esc returns to the slide."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: bar-chart, table
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After watching the repair queue grow, check whether a smaller queue really means it is safe to keep shipping.

#### Evidence

code: public/cracktro/studies/security-governor.json
code: public/cracktro/studies/security-governor.js
docs: spec/empirical/security-governor.md
