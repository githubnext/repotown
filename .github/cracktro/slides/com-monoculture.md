### Ten model families. One blind spot? {#com-monoculture}

#### Notes

illustrative

#### Summary

Trace what ten different automated reviewers rely on. Give each its own evidence source, then compare how often reviewers miss planted bugs and how many independent opinions their votes are worth.

#### Keywords

The Monoculture, automated verification, correlated misses, model families, shared evidence, concentration, effective reviews, synthetic study

#### Captions

- Our enterprise chose ten different model families. Surely one will catch a mistake the others miss?
- Look at the checks on the returned parcel. Labels and Tracking both use the same file of outbound shipments.
- So neither check sees a return. How can we tell whether the reviewers have a similar blind spot?
- Give both panels the same planted bugs. Change just one thing: let the second panel draw on ten separate evidence sources.
- What should I watch besides the number of bugs they miss?
- Compare effective reviews. That estimates how many independent votes would give the same precision. One synthetic enterprise can illustrate the risk, not predict yours.

#### Reading

[
  {"type":"text","text":"Inspect the returned parcel in the separate live town. Labels and Tracking both check outbound.csv. Which cases are missing from the file? Choose Play to enter the town. Shift+Esc returns to the investigation."},
  {"type":"text","text":"In twelve synthetic repositories, both panels use ten different model families. Shared evidence gives them one source. Independent stacks gives each reviewer its own. Predict which panel will give more effective reviews by month 24, or predict a tie."},
  {"type":"text","text":"Step advances both workers one month. Run continues to month 24. Stop keeps the last comparison. Rerun repeats seed 7. Reset clears the prediction and results."},
  {"type":"text","text":"The bars show how likely two draws from this month’s panel assignments, with replacement, are to use the same model family or evidence source. A match rate of 100% means every draw leads to one source. Compare those rates before counting misses."},
  {"type":"text","text":"The challenge uses known errors separately from production. Across all months so far, compare individual misses with the share of planted bugs that all ten reviewers missed. Effective reviews estimate the number of independent votes that would give the same variance in the panel average. A tie uses the two decimals shown. This is one synthetic run, not a benchmark of real reviewers."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, intervention
narrative-pattern: reveal, contrast
techniques: bar-chart, table
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels, predict-reveal
continuity: After the savings from sharing automation, ask what happens when reviewers share their evidence too.

#### Evidence

code: public/cracktro/studies/monoculture.json
code: public/cracktro/studies/monoculture.js
code: src/engine/monoculture.js
code: src/engine/technology.js
docs: spec/empirical/monoculture.md
