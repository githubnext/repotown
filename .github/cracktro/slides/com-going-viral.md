### Can automation keep up with a viral launch? {#com-going-viral}

#### Notes

illustrative

#### Summary

When a growing user base brings more support work, should you build workflows or keep doing it by hand? Compare the product changes each team ships with the hours it spends on upkeep.

#### Keywords

Going Viral, GitHub Actions, support requests, product delivery, selective automation, maintenance, game score, matched seeds

#### Captions

- Our app took off! Who’s going to route all those support requests?
- Manual keeps doing it by hand. Selective looks for repeated work where a workflow could save more time than it takes to build.
- So a green check means we can move on to the next feature?
- Look at the pull request in town. It still needs a review. Even after it lands, somebody has to keep that workflow running.
- Will we earn enough points to make that worthwhile?
- Pick a team and run both through the same launch. Check what shipped alongside the upkeep hours, then compare this pair with the full study.

#### Reading

[
  {"type":"text","text":"Your app takes off and more users need support. Manual handles recurring duties by hand. Selective estimates whether automating a repeated duty will save time. Predict which policy earns more points in 16 weeks."},
  {"type":"text","text":"Choose Manual or Selective. Step advances both workers one week. Run continues to week 16. Stop freezes the comparison. Rerun repeats seed 7. Reset clears the prediction and starts fresh."},
  {"type":"text","text":"Shipped counts product changes, worth 10 points each. Completing duties also earns points. Open duties and maintenance debt cost points. Compare the scores with the hours spent on workflow upkeep."},
  {"type":"text","text":"Recorded synthetic study: across six matched seeds, the week 16 mean score difference, Selective minus Manual, was −63.67 points (paired 95% bootstrap interval: −93.17 to −33.82). The full study ran seven policies for 42 trials. This worker rerun uses one of those pairs, not an independent test. Game points don’t measure human enjoyment or real team performance."},
  {"type":"text","text":"The live town is a separate example. Choose Play to inspect the pull request that proposes routing support requests with GitHub Actions. Shift+Esc returns to the comparison. Play Going Viral opens the game for your own decisions."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Compare the cost of building a workflow with the cost of handling the next request by hand.

#### Evidence

code: public/cracktro/studies/going-viral.json
code: public/cracktro/studies/going-viral.js
code: src/engine/gameplay.js
code: src/engine/gameplay.contributes.json
docs: spec/empirical/going-viral.md
