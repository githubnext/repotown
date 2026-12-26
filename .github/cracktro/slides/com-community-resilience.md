### Merges don’t tell you who can take over {#com-community-resilience}

#### Notes

illustrative

#### Summary

Give reviewers time to mentor newcomers, then compare merged pull requests with the share of code that has a backup. Try removing a maintainer to see where the team depends on one person.

#### Keywords

community resilience, mentoring, contributors, knowledge coverage, redundancy, succession, maintainer departure, matched seeds

#### Captions

- The search fix landed. Who knows enough to handle the next one?
- Maybe just the person who wrote it. Let’s give reviewers time to teach newcomers and see what happens to the queue.
- If the team merges fewer pull requests, how do I tell whether that time helped?
- Look for a second person who knows the same part of the code. A bigger team alone won’t tell you that.
- Can I try taking a maintainer out of the picture?
- Compare Departure with Succession. Both lose a maintainer halfway through. Look at the backups before and after, then try another simulated workload.

#### Reading

[
  {"type":"text","text":"Predict whether mentoring gives more of the code a backup and how many pull requests the team will merge in four simulated weeks. Delivery prioritizes the queue. Mentoring lets reviewers spend time helping first-time contributors instead."},
  {"type":"text","text":"The first policy drives the live town. Both worker columns use the selected seed. Step 1 day advances all three simulations. Run continues to the end. Stop keeps the last completed day available to inspect. Rerun starts again. Reset or change a selection to return to day zero."},
  {"type":"text","text":"Coverage counts components with at least one available person who knows them. A backup requires two or more. The daily bars show the share with a backup, from zero to 100 percent. Compare this with merged PRs, defects, open issues and PRs, and time spent sharing knowledge. A dash means the measure is unavailable."},
  {"type":"text","text":"For a second experiment, select Departure and Succession. Both lose a knowledgeable maintainer at the start of day 15. Departure favors expert reviewers. Succession spreads reviews around. Try other seeds before drawing conclusions. This is a synthetic model, not a forecast for a real repository."},
  {"type":"text","text":"Recorded study: across eight paired seeds at day 28, Mentoring averaged 2.1 fewer merges than Delivery. The 95% bootstrap interval runs from 5.6 fewer to 1.3 more, so these runs do not establish a consistent cost in merges."}
]

#### Visualization

slide-type: data
techniques: bar-chart, small-multiples, table, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
devices: direct-labels
continuity: Move from trust in Copilot to the knowledge people share with one another and the cost of losing a maintainer.

#### Evidence

code: public/cracktro/studies/community-resilience.json
code: public/cracktro/studies/community-resilience.js
code: public/cracktro/studies/resilience-town.js
code: scripts/community-resilience.mjs
code: src/engine/playbooks/organization-metrics.js
docs: spec/empirical/community-resilience.md
