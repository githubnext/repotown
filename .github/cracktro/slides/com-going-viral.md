### Can automated tests keep a viral app online? {#com-going-viral}

#### Notes

illustrative

#### Summary

Does automating pull request tests keep an app online or help ship more working features? Compare both outcomes with testing by hand, then check which defects reached production and how much testing time each team used.

#### Keywords

Going Viral, GitHub Actions, manual testing, pull request tests, deployment uptime, feature velocity, escaped defects, testing hours, matched seeds

#### Captions

- Our app took off! Should we automate our tests to keep it online?
- Try both paths. The Manual team spends author time checking changes by hand. The Tests team starts that way, then adds a workflow that uses runner time.
- Does a green check mean we’re ready to deploy?
- Look at the pull request in town. It still needs a review. Even after testing and review, a defect can reach production.
- So every defect that slips through costs us uptime?
- Only severe ones cause outages. Predict uptime, then compare working features per week too. This is one simulated launch, not a forecast.

#### Reading

[
  {"type":"text","text":"The Manual team tests product changes by hand. The Tests team starts with manual testing, then sets up GitHub Actions to test pull requests. Both face the same synthetic launch in Going Viral v2."},
  {"type":"text","text":"Predict which team will have higher uptime after 16 weeks: Manual, Tests or Tie. Step advances both workers one week. Run continues to week 16. Stop freezes the comparison. Rerun repeats seed 7. Reset clears the prediction and starts fresh."},
  {"type":"text","text":"Uptime is the share of all observed work hours when the app was available. Time before the first deployment and time in outages both count as unavailable. Feature velocity divides the number of distinct working features delivered to an available service by the weeks elapsed. A repair or repeat deployment does not earn another feature."},
  {"type":"text","text":"Manual checks use author hours. Automated checks use runner hours. An escape is a defect missed by testing and review that reaches production. Only severe escapes cause outages. Compare the two outcomes separately: this is one matched pair, not an estimate across launches."},
  {"type":"text","text":"The live town is a separate example. Choose Play to inspect the pull request that proposes adding tests with GitHub Actions. Shift+Esc returns to the comparison. Play Going Viral opens the game for your own decisions."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Compare testing by hand with a pull request workflow on the same launch, tracking availability and delivery separately.

#### Evidence

code: public/cracktro/studies/going-viral.json
code: public/cracktro/studies/going-viral.js
code: src/engine/gameplay.js
code: src/engine/gameplay-delivery.js
code: src/engine/gameplay.contributes.json
docs: spec/empirical/going-viral.md
