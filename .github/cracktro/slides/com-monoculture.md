### Three reviewers, one answer sheet {#com-monoculture}

#### Notes

illustrative

#### Summary

Check an approved ticket price against the sale rule. Predict whether giving each set of checks its own evidence can reduce the business value lost in the worst week.

#### Keywords

Monoculture, shared evidence, independent verification, correlated failures, worst weekly loss, portfolio, matched synthetic study

#### Captions

- Web, mobile and kiosk all approved the same ticket price. Why check it again?
- They all copied the same spreadsheet. Switch to Rule and work out what a buyer should pay.
- Wait, we’re charging ten credits too much! Would separate sources stop one mistake from spreading?
- Try it. Predict which way the worst week goes, then run both teams. Check how much they delivered and what they spent, too.

#### Steps

- Switch from Review to Rule and compare the approved price with the sale terms.

#### Reading

[
  {"type":"text","text":"In the separate live town, three reviewers used the same spreadsheet to approve a price of 90 credits. Select Play to inspect the pull request. Shift+Esc returns to the slide. Switch to Rule: taking 20% off 100 credits gives 80, not 90."},
  {"type":"text","text":"The workers compare the same synthetic workload. Shared evidence gives all checks one source. Independent gives each verification stack its own source. Each stack is a set of tools that checks a change."},
  {"type":"text","text":"Predict Yes if Independent will lose strictly less business value in its worst week than Shared evidence loses in its own worst week. A tie counts as No. The two worst weeks need not fall on the same date."},
  {"type":"text","text":"Step advances both workers one week. Run continues to week 104. Stop freezes the comparison. Rerun repeats seed 7 with your prediction. Reset clears the prediction and starts the town and workers over."},
  {"type":"text","text":"Compare bars only within a row. Total loss adds up business value lost across weeks. Most repos hit at once counts the most repositories newly affected in a single week. Effective checks estimates how many distinct checks the three provide on average. Higher concentration means more reliance on the same evidence."},
  {"type":"text","text":"Recorded study: across eight paired synthetic enterprises, separate evidence reduced the worst weekly loss by 13.5 business-value units on average (95% paired bootstrap interval: 7.38 to 19.63). Both plans delivered 832 changes. Separate sources cost 174 more credits on average. Seed 7 illustrates just one pair."},
  {"type":"text","text":"Explore the portfolio on seed 7. Compare the worst weekly loss with delivery and credits spent before deciding how to source your checks."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: bar-chart, table
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Sharing a test can carry a lesson to a new team. What happens when every team inherits the same mistake?

#### Evidence

code: public/cracktro/studies/monoculture.json
code: public/cracktro/studies/monoculture.js
code: scripts/monoculture.mjs
docs: spec/empirical/monoculture.md
docs: spec/empirical/monoculture-results.json
