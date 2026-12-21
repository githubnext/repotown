### Test whether merge conflicts slow delivery {#com-study}

#### Notes

illustrative

#### Summary

Paired simulations vary only conflict risk within each seed to compare merges and unfinished work, without treating simulated results as evidence about real teams.

#### Keywords

sensitivity study, replication, paired seeds, conflictPercent, shared regions, reconciliation, control group, confounding, right censoring, calibration, held-out validation, playbooks, pull requests

#### Captions

- If two changes touch the same form, does one slow the other down?
- A merge can leave another pull request needing extra work. We replay each town with that risk switched off, then with a thirty percent chance per shared region.
- Why count the pull requests that are still open?
- We know they missed the cutoff, but not when they’ll merge. Dropping them would hide the very delays we’re looking for.
- Would you use this to predict a team’s next release?
- No. First try more seeds, keeping the reviewers and workload fixed. Then we’d need to estimate risk from real overlaps and test those estimates on different repositories.

#### Reading

[
  {"type":"text","text":"Run 3 pairs starts six fresh synthetic towns. For each seed, four reviewers with UI skill 85 review the same eight pull requests touching one form. Meetings are off. From Monday 09:00 to Tuesday 17:00, the only difference within each pair is the chance of conflict per shared region at merge: 0% in the control and 30% in the trial."},
  {"type":"table","caption":"Observed simulation at Tuesday 17:00. Each pair lists control then trial; change is trial minus control.","columns":["Seed","Conflicts","Open PRs","Merged PRs","Change in merges"],"rows":[["1","0 then 9","1 then 3","7 then 5","-2"],["2","0 then 5","2 then 3","6 then 5","-1"],["3","0 then 4","1 then 2","7 then 6","-1"]]},
  {"type":"text","text":"The mean paired change was −1.33 merges. A PR can encounter multiple conflicts. Open PRs have right-censored merge times: only the time up to the cutoff is observed. Replay the same version, seeds and inputs to check reproducibility. Try additional seeds to test the pattern without also changing reviewer skills, which would confound the comparison."},
  {"type":"text","text":"These three pairs cannot establish a real-world effect. Proposed research: calibrate with observed conflict rates among overlapping changes and validate predictions on separate repositories."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/play.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/simulation.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 78.8
scores: thesis 2, arc 2, focus 3, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 47c2ebfa432b
rubric: 1
ranked: 2026-12-18
why: The paired method is clear, but the distinctive unfinished-PR insight stays in prose.
fix: Show merges as paired dots and unfinished work with an open marker. Title: Replay the same PRs with conflicts turned on.

