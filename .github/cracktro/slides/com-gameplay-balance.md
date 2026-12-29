### Same pull requests, fewer player decisions? {#com-gameplay-balance}

#### Notes

illustrative

#### Summary

Compare doing the work yourself with delegating and automating it. Check how many incoming pull requests land alongside the player actions and AI Credits each approach takes.

#### Keywords

gameplay balance, pull requests, player decisions, delegation, automation, AI Credits, issue triage, matched seeds

#### Captions

- If I hand the queue to my team, how often will I still need to step in?
- Make a prediction. We’ll give all three towns the same incoming pull requests and count what the player does, including setup.
- So I should pick the shortest bar?
- Check the merges first. You could make very few decisions just by leaving pull requests untouched.
- What if the team does the work instead?
- Inspect the automated town. Then compare what the team handled and the credits it spent. These simulated actions can’t tell us how much fun anyone had.

#### Reading

[
  {"type":"text","text":"Which approach will merge the most pull requests with the fewest player decisions? Compare doing the work manually, delegating to teammates and automating the work. All three start with the same synthetic workload."},
  {"type":"text","text":"Step 1 day advances all three workers. Finish runs the remaining days. Reset study starts over with the same seed. The live town lets you inspect the automated approach. The table reports the worker results."},
  {"type":"text","text":"The matched study replayed two player speeds. When the player acted more slowly, automation merged more pull requests than manual play on average, but it didn’t finish more issue and pull request pairs. Check whether the team also handled the incoming request."},
  {"type":"text","text":"Each successful direct player action or setup operation counts as one decision. Compare incoming and merged PRs, then check the team’s merges with verified CI checks, delivered issue triage and AI Credits spent. A single simulated run does not measure human time or enjoyment."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Compare the work players hand to a team before exploring how to program automation.

#### Evidence

code: public/cracktro/studies/gameplay-balance.json
code: public/cracktro/studies/gameplay-balance.js
code: public/cracktro/studies/balance-town.js
docs: spec/empirical/gameplay-balance.md
