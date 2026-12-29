### Will the workflow pay for itself? {#com-automation-economics}

#### Notes

illustrative

#### Summary

Predict whether a team that automates recurring tasks will ship more product changes than one that does them by hand. Compare time saved with time spent maintaining the workflows.

#### Keywords

The Automation Tax, ownership, lifecycle, Actions, review, automation economics, maintenance, paired study

#### Captions

- The release notes take five hours every week. Why not automate them?
- Someone needs to build the workflow and get it reviewed. When a dependency changes, the team has to fix it.
- Will the team still ship more changes by the end of the year?
- Make a prediction. Run both teams through the same year, then compare the hours they saved with the hours they spent.

#### Reading

[
  {"type":"text","text":"Predict whether Local will ship more product changes than Manual. Local builds workflows. Manual keeps performing the same duties by hand."},
  {"type":"text","text":"Step advances both workers one week. Run continues to week 52. Stop freezes the comparison, Rerun repeats seed 7 and Reset starts over."},
  {"type":"text","text":"Saved counts hours of manual work replaced by accepted outcomes. Spent includes development, review and repairs. Shipped counts completed product changes. This one synthetic year cannot predict your team’s savings."},
  {"type":"text","text":"In a separate test, Local could start one automation task a week instead of two. It spent less time on maintenance but left more upkeep unfinished, and its average net savings turned negative. The number of runner slots stayed the same."},
  {"type":"text","text":"Play the separate live town to inspect the workflow proposal. A green check alone cannot publish it to a protected branch. Shift+Esc returns to the comparison."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: table
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After governing the security queue, count the time the same team spends keeping its workflows running.

#### Evidence

code: public/cracktro/studies/automation-economics.json
code: public/cracktro/studies/automation-economics.js
docs: spec/empirical/automation-economics.md
