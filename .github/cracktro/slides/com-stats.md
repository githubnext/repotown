### One seed, many review times {#com-stats}

#### Notes

illustrative

#### Summary

The same seed replays the same town, not the same duration for every review. Three markers show the review model's possible starting work estimates (2, 3 or 7 hours). The next step reveals the synthetic Seed 1 histogram after five working days: 104 reviews finished, with a median of 5.2 on-shift hours. Several took much longer. Replay Seed 1 or try another seed in the playable town. The chart measures claim to finish, not time waiting for a reviewer, and leaves out unfinished reviews.

#### Keywords

seeded replay, pull request review, assumed work, start delay, pace, on-shift hours, histogram, right censoring, synthetic simulation

#### Captions

- If we replay the same town, does every review take the same amount of time?
- The seed repeats the draws, but different reviews can draw different work estimates. Those three triangles mark the starting estimates, not the finish times.
- Let's reveal five days. Why are there bars so far to the right of the triangles?
- Reviews can pause or start late, and residents don't all work at the same pace. Those bars show time on the clock after a resident claims a review.
- So where do the reviews that haven't finished go?
- They stay out of this chart. That's different from counting the queue. Next, let's see what happens when work arrives faster than reviewers can finish it.

#### Steps

- Reveal the recorded Seed 1 histogram: 104 reviews finished in five working days; the median time from claim to finish was 5.2 on-shift hours.

#### Reading

[
  {"type":"text","text":"SYNTHETIC recorded run, Seed 1, five simulated working days. The histogram counts 104 completed reviews in hourly bins. The largest bins are 3 to under 4 hours (27 reviews) and 4 to under 5 hours (25); the median is 5.2 hours. The last occupied bin in this run is 20 to under 21 hours. These are outputs of the RepoTown model, not measurements of developers."},
  {"type":"text","text":"Triangles at 2, 3 and 7 hours show the default review work draw, not elapsed time. The weights are 50%, 35% and 15%. The model also draws a start delay (0, 2 or 8 hours) and adjusts effort and pace. Seeded draws match on replay when the setup and inputs match; changing seeds can change both the draws and the fixture's developer profiles."},
  {"type":"text","text":"Replay the example by selecting Seed 1 and running five working days without intervening in the town. The fixed starting backlog is 120 pull requests and 60 issues for 36 residents, including 22 assigned to review. A review counts only if it finishes by the cutoff. The measure runs from claim to completion during 09:00–17:00, Monday through Friday; it excludes time before claim and does not describe reviews still open at the cutoff."}
]

#### Visualization

slide-type: data
techniques: histogram, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: distribution
narrative-pattern: contrast, reveal

#### Evidence

verified: 762e627ca91c17618ba70111e83d8cd0cd6be6dd 2026-12-18
code: public/cracktro/deck/com-stats.js
code: src/engine/playbooks/manifest.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/simulation.js
docs: skills/repotown/references/playbooks.md

#### Rank

total: 83.3
scores: thesis 2, arc 2, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 2b6498e26873
rubric: 1
ranked: 2026-12-18
why: The synthetic histogram makes the long tail memorable against three starting estimates. Captions bridge to queue bottlenecks. Seed is unexplained on-slide, and the unloaded town competes for attention.
fix: Use progressive reveal: explain the seed controls as replay choices. Title: In one town replay, some reviews outlast every starting estimate.

