### Test whether merge conflicts slow delivery {#com-study}

#### Notes

illustrative

#### Summary

Replay the same pull requests with and without conflict risk. More conflicts need not mean fewer merges by the cutoff. Try an earlier design in the study catalog and distinguish a new run from a historical record.

#### Keywords

sensitivity study, replication, paired seeds, conflictPercent, shared regions, reconciliation, control group, confounding, right censoring, calibration, held-out validation, playbooks, pull requests, earlier experiments, Waypoint placement, study catalog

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
  {"type":"table","caption":"Synthetic run at Tuesday 17:00, engine 121bb1fe. Each pair lists control then trial; change is trial minus control.","columns":["Seed","Conflicts","Open PRs","Merged PRs","Change in merges"],"rows":[["1","0 then 9","1 then 3","7 then 5","-2"],["2","0 then 5","3 then 3","5 then 5","0"],["3","0 then 2","4 then 4","4 then 4","0"]]},
  {"type":"text","text":"Only the first pair lost merges by Tuesday. The mean change was −0.67 merges per pair. A PR can encounter multiple conflicts, and we don’t yet know when the open ones will merge. Try more seeds without changing reviewer skills."},
  {"type":"text","text":"For a different experiment, open Waypoint placement in the catalog and choose Run study. Explore reruns a single trial on the current engine. The original records preserve the old results; a rerun is not a new independent sample."},
  {"type":"text","text":"These three pairs cannot establish a real-world effect. Proposed research: calibrate with observed conflict rates among overlapping changes and validate predictions on separate repositories."}
]

#### Evidence

verified: 121bb1fe7c271eabd7492898fb4f43aa1e6fa8b9 2026-12-29
code: public/studies.json
docs: spec/empirical/older-experiments.md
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

