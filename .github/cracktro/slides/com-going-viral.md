### Can automated tests keep a viral app online? {#com-going-viral}

#### Notes

illustrative

#### Summary

Does automating pull request tests keep an app online or help ship more working features? Compare testing by hand with GitHub Actions at week 16 and after a year of changing demand.

#### Keywords

Going Viral, GitHub Actions, manual testing, pull request tests, deployment uptime, feature velocity, escaped defects, testing hours, matched seeds, week 16 checkpoint, annual workload

#### Captions

- Our app took off! Should we automate our tests to keep it online?
- Try both paths. The Manual team spends author time checking changes by hand. The Tests team starts that way, then adds a workflow that uses runner time.
- Does a green check mean we’re ready to deploy?
- The pull request in town still needs review. A failed check on main stops feature work until a repair pull request passes. Some defects still escape.
- So every defect that slips through costs us uptime?
- Only severe ones cause outages. Compare uptime and working features per week at week sixteen and year end. This is one simulated launch, not a forecast.

#### Reading

[
  {"type":"text","text":"The Manual team tests product pull requests by hand. The Tests team starts with manual testing, then proposes a GitHub Actions workflow. Each team has two developers. In Going Viral v3, zero, one or two new features can arrive each week. Both teams face the same request dates, sizes and owners."},
  {"type":"text","text":"The opening bars show the model’s assumptions, not results. Given a defective revision, how likely is a manual check or an active test suite to catch it? The timeline marks the first 16 weeks of the full year."},
  {"type":"text","text":"Predict who will have higher uptime after 52 weeks: Manual, Tests or Tie. Step advances both workers one week and replaces the assumptions with observed results. Run continues through week 16 to year end. Stop freezes the comparison. Rerun repeats seed 7. Reset clears the prediction and restores the assumptions."},
  {"type":"text","text":"Uptime is the share of all observed work hours when the app was available. Time before the first deployment and time in outages both count as unavailable. Feature velocity divides the number of distinct working features delivered to an available service by the weeks elapsed. A repair or repeat deployment does not earn another feature."},
  {"type":"text","text":"The hours in the table cover pull request tests: author time by hand and runner time with Actions. Both teams also run a separate check on main after merging. If it fails, developers stop feature work until a linked repair pull request passes. An escape is a defect that reaches production; only severe escapes cause outages. Compare outcomes separately: this is one matched pair, not an estimate across launches."},
  {"type":"text","text":"The live town is a separate example. Choose Play to inspect the pull request that proposes adding tests with GitHub Actions. Shift+Esc returns to the comparison. Play Going Viral opens the game for your own decisions."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
techniques: table, bar-chart, timeline, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Compare the same two-developer launch at week 16 and week 52, tracking availability and delivery separately.

#### Evidence

code: public/cracktro/studies/going-viral.json
code: public/cracktro/studies/going-viral.js
code: src/engine/gameplay.js
code: src/engine/gameplay-delivery.js
code: src/engine/automation-economics.js
code: src/engine/gameplay.contributes.json
docs: spec/empirical/going-viral.md
