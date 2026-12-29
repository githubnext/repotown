# ODD: What changes when a PR needs a second approval?

**The second approval reduced throughput in all 40 matched towns.**
The 28 December 2026 rerun on `84e69f2cb2f0c4764ba1825af7bb616c5176c70e`
(Node 26.15.1, one worker) reproduced the original four-reviewer summary
below. These are the same seeds, not a second independent sample.
By Tuesday 17:00, 4.475 fewer of the 12 PRs had merged on average
(95% paired bootstrap interval: 4.05 to 4.90 fewer). The two-approval
policy left all 12 PRs open in 13 of 40 runs.

| Mean per town at the cutoff | One approval | Two approvals |
| --- | ---: | ---: |
| Merged PRs | 5.575 | 1.100 |
| Open PRs | 6.425 | 10.900 |
| Completed reviews | 7.275 | 7.650 |
| Active reviewer-hours | 26.62 | 27.70 |
| Merges with a modeled defect | 0.950 | 0.150 |

Reviews did not fall with merges. For example, in the
[interactive replay](https://githubnext.github.io/repotown/cracktro/#com-review-gates)
of seed 101 both policies finished seven reviews, but five PRs merged
with one approval versus one with two. Votes on different PRs cannot
combine to satisfy a two-vote gate. Across all runs, 38 of 223 merged
PRs versus 6 of 44 had modeled defects. These are different selected
subsets. The study cannot say how many defects would escape if both
policies eventually merged the same work.

## Staffing sensitivity (28 December 2026)

Does moving from four to six reviewers close the throughput gap? Keep the
same 12 PRs, skills, playbooks, seeds and cutoff. Also measure time to
first completed review, counting 32 hours for each PR still waiting. This
restricted mean includes off-shift time and is not time to approval.
With four reviewers it was 23.31 vs 23.66 hours (two minus one: +0.35,
95% paired interval +0.19 to +0.55).

**More staff helped both gates but widened the absolute merge gap.**
With six reviewers, 8.275 vs 2.250 PRs merged (difference −6.025,
95% interval −6.575 to −5.475). The two-minus-one gap changed by
−1.55 [−2.15, −0.90] relative to four reviewers, resampling all four
conditions together by seed. First review came sooner (18.87 vs 19.57
hours), yet two approvals still required votes on the same revision.
Defective merges averaged 1.475 vs 0.225; neither count adjusts for
the different volumes merged. This is a fixed-batch sensitivity, not
an estimate of staffing needs for a live queue.

After `npm run build`, run both staffing levels with the same worker:

```sh
node - <<'JS'
import { runTrials } from "./scripts/study.mjs";
import { bootstrap, mean } from "./scripts/policy/statistics.mjs";
import recipe from "./public/cracktro/studies/review-gates.json" with { type: "json" };
const url = new URL("./public/cracktro/studies/review-gates.json", import.meta.url);
const gaps = [];
for (const staff of [4, 6]) {
  const arms = { one: { requiredReviewers: 1, staff }, two: { requiredReviewers: 2, staff } };
  const rows = await runTrials({ ...recipe, arms }, url, 1);
  for (const key of ["merged", "latencyHours", "defectiveMerges"]) {
    const [one, two] = Object.keys(arms).map(arm => recipe.seeds.map(seed =>
      rows.find(r => r.seed === seed && r.arm === arm).state[key]));
    const delta = two.map((v, i) => v - one[i]);
    if (key === "merged") gaps.push(delta);
    console.log(staff, key, mean(one), mean(two), mean(delta), bootstrap(delta, 21220, 10000));
  }
}
const interaction = gaps[1].map((v, i) => v - gaps[0][i]);
console.log("Change in merge gap", mean(interaction), bootstrap(interaction, 21220, 10000));
JS
```

## Overview

**Purpose and patterns.** Test whether a second required approval reduces
the number of PRs merged by Tuesday 17:00 with a fixed reviewer roster.
A nonnegative mean paired change would contradict that prediction. Count
defective merges and review effort as guardrails, not proxies for releases.

**Entities, state and scales.** Four residents share 12 open pull requests.
Each PR tracks its revision, checks, votes and latent defects. Observe the
queue every eight simulated hours from Monday 09:00 through Tuesday 17:00.
Each worker step advances 80 engine ticks of six simulated minutes.

**Processes and scheduling.** RepoTown schedules claims, reviews, changes
and repairs. A reviewer's approval counts on the current revision only.
Off-shift time counts toward the cutoff. Do not drain the queue afterward.
In pilot seed 1, Bea approved `p10` on Monday. It merged with a one-vote
gate but was still waiting for a second vote at Tuesday's cutoff. The pilot
is excluded from the sample.

## Design concepts

Reviewers choose eligible work through the same review and repair playbooks.
They cannot see latent defects directly. Detection, attention and competing
claims can change later decisions. Match workloads and engine seeds, not
the downstream sequence of choices. Measure open work as well as completions.

## Details

**Initialization.** Start fresh for each arm. Four reviewers have UI skill
85, no meetings and the default budget. Twelve Copilot PRs start green,
health 80, with sizes 30, 50 and 80 repeated four times in disjoint regions.
No new work arrives. Only `requiredReviewers` changes, from one to two.

**Inputs.** All settings are pedagogical, not fitted to GitHub data.
Run all 40 paired seeds (101-140), without interim stopping. Estimate the
mean within-seed difference (two minus one) in merges. Use a 95% percentile
bootstrap of 10,000 whole pairs, analysis seed 21220. Report active review
hours, completed reviews and merges with a modeled defect. Defect counts
depend on how many and which PRs merge; they cannot establish a quality gain.

**Submodels.** See [town setup](../../public/cracktro/studies/review-town.js),
[worker](../../public/cracktro/studies/review-gates.js), [review decisions](../../src/engine/playbooks/simulation.js),
[effort](../../src/engine/playbooks/attention.js) and [defects](../../src/engine/playbooks/quality.js).
This closed batch omits arrivals, overlapping edits and deployment outcomes.

## Reproduce and check

Run from the checkout with the [recipe](../../public/cracktro/studies/review-gates.json).
Originally recorded on engine revision `df20e617236df397f56257a3ef426574d8fad793`
with Node 26.13.1. Build first: the CLI and slide import the same generated
engine modules. The comparison uses the fixed cutoff, not time to drain.

```sh
npm run build
node scripts/study.mjs public/cracktro/studies/review-gates.json --jobs 4 > /tmp/review-gates.jsonl
node scripts/study.mjs public/cracktro/studies/review-gates.json --jobs 1 | cmp - /tmp/review-gates.jsonl
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bootstrap, mean } from "./scripts/policy/statistics.mjs";
import recipe from "./public/cracktro/studies/review-gates.json" with { type: "json" };
const rows = readFileSync("/tmp/review-gates.jsonl", "utf8").trim().split("\n").map(line => JSON.parse(line));
const arms = Object.keys(recipe.arms);
assert.deepEqual(rows.map(r => [r.arm, r.seed]), arms.flatMap(arm => recipe.seeds.map(seed => [arm, seed])));
for (const row of rows) {
  assert.equal(row.position.time, 32);
  assert.equal(row.state.open + row.state.merged, 12);
}
for (const key of Object.keys(rows[0].state)) {
  const [one, two] = arms.map(arm => rows.filter(r => r.arm === arm)
    .map(r => r.state[key] / (key === "reviewSeconds" ? 3600 : 1)));
  const delta = two.map((v, i) => v - one[i]);
  console.log(key, mean(one), mean(two), mean(delta), bootstrap(delta, 21220, 10000));
}
JS
```

After `cracktro-setup`, run `node .agents/skills/cracktro/serve.mjs --port 0`
and append `#com-review-gates` to the deck URL. Step once, finish and reset.
Compare the two worker rows with the CLI's seed 101 and the town with the
two-approval row. This replay checks implementation, not external validity.
In the original study, the serial and four-worker files matched byte for
byte. All 80 browser worker snapshots matched the CLI at the cutoff, including review seconds
and defective merges.
