### Does a busier town deliver more? {#com-adaptive-director}

#### Notes

illustrative

#### Summary

Compare a fixed workload with optional and automatically accepted offers of future work. Check how many requests the team verifies, not just how many arrive.

#### Keywords

adaptive director, workload, offers, assignments, pull requests, verification, unfinished work, AI Credits

#### Captions

- The queue looks quiet. Could we take on another pull request?
- Make a prediction first. If we say yes to every offer, how many more changes will pass tests and land by the deadline?
- Can the director make the tests easier if we fall behind?
- No. It can offer work for later. The team still has to handle each request under the same rules.
- So if a change lands without a passing test, where does it go?
- If the team met the other requirements, it’s complete but unverified. Check the unfinished work separately. A busy town can leave plenty for tomorrow.

#### Reading

[
  {"type":"text","text":"Predict whether Assigned will verify more pull requests than Fixed by day 14 or just take in more work. Fixed gets the original requests. Adaptive can decline offers of future work. Assigned automatically accepts them. The director cannot change the outcome of an existing request."},
  {"type":"text","text":"Step 1 day advances the three workers and the separate live Assigned town. Select Play to inspect a pull request, then press Shift+Esc to return. Finish runs the remaining days. Reset study starts again on seed 101. This single simulated run measures work, not player enjoyment."},
  {"type":"text","text":"Across eight matched workloads, Assigned and Adaptive averaged more verified deliveries than Fixed but also left more work unfinished. The director often offered work before it had evidence of the relevant skill. A well-matched target alone doesn’t prove readiness."},
  {"type":"text","text":"Compare incoming requests (In) with verified deliveries. A verified request needs a merge, the required label and any required reply, plus passing tests on the merged revision. Unfinished requests still owe work. Subtract verified and unfinished requests from arrivals to find completed requests without passing test evidence. Compare offers with those applied and won, then check AI Credits spent."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Test whether a team that can work on its own can also keep up when the director offers more work.

#### Evidence

code: public/cracktro/studies/adaptive-director.json
code: public/cracktro/studies/adaptive-director.js
code: public/cracktro/studies/director-town.js
docs: spec/empirical/adaptive-director.md
