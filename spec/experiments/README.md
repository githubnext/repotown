# NPC experiment memory

Keep one immutable JSON file per paired experiment. Start with
`node scripts/experiments.mjs list` to find a question or finding. See the
[literature review](../npc-tuning.md) for the rationale and the
[study guide](../../skills/repotown/references/playbooks.md#read-a-paired-study)
for metric definitions.

```sh
node scripts/experiments.mjs show 2026-12-14-flow
node scripts/experiments.mjs replay 2026-12-14-flow
```

`show` reads stored observations without running the game. It computes
means, pooled escapes per 100 merges and paired differences from the
reference, with 95% bootstrap intervals. `replay` runs every arm on the
**current** engine and fails on the first different seed result. It does
not switch branches or overwrite the evidence. A difference after an
engine change is a reason to investigate, not to refresh old files.

## Record another experiment

Use Node.js 24+ with committed engine and study code. Put a recipe like
this outside the checkout and run `node scripts/experiments.mjs record
/absolute/path/to/recipe.json`. Choose a new ID even for a replication.
Use a larger seed set than this two-seed example for an actual comparison.

```json
{
  "id": "2026-12-15-example",
  "question": "Does priority 10 reduce first-review waits?",
  "reference": "usual",
  "policies": {
    "usual": { "reviewPriority": 5 },
    "earlier": { "reviewPriority": 10 }
  },
  "seeds": ["example-0", "example-1"]
}
```

Review the result with `show`, add a short `finding` describing the effect
and any trade-off, then commit the new file. Never reuse holdout seeds to
claim independent confirmation after tuning. Do not store player data,
credentials, or live repository events.

## Explore developer and agent work

Both GitHub Actions workflows run the production simulator locally on the
runner. Neither uses an LLM, live repository work, write access or a token
for agent sessions. They compare **simulated** developers doing new coding
themselves with developers who may also delegate. The starting PRs include
agent-authored work in both arms. Delegation is optional, so `calls` counts
simulated calls, not completed tasks or real human participants.

- [NPC delegation experiment](../../.github/workflows/npc-experiment.yml):
  choose the workload and review priority (5, 12 or 16) in **Run workflow**.
- [Explore NPC delegation](../../.github/workflows/npc-exploration.yml):
  run on Tuesdays at 06:23 UTC or on demand. A deterministic selector
  counts archived seed pairs for each exact policy pair. It picks a least
  sampled combination and rotates ties by workflow run number. It never
  uses observed outcomes to pick a winner.

Each run publishes a paired summary and a 30-day JSON artifact. To retain
it, download the artifact, inspect the question, settings and results,
place its JSON in `spec/experiments/`, run `show` and `replay`, then submit
the record for review. Only committed files count on the next scheduled
run. Neither workflow changes gameplay defaults or pushes to a branch.

For the same paths locally, use a unique alphanumeric batch name:

```sh
node scripts/explore-delegation.mjs trial1 slow-ci 12
node scripts/explore-delegation.mjs trial2 auto 7
```

The first command fixes the workload and priority. The second uses 7
as the tie-break rotation. Each writes one dated archive record. All
workloads start with one coin per review, 140 coins per week and 90%
reach and assertion for all test profiles unless overridden by the
[workload definition](../../scripts/explore-delegation.mjs).

### Statistical review and fixed sample plan

For the ten `2026-12-14-delegation-*-p12-confirm` experiments, fix priority
12, the ten named workloads, and 128 new seed pairs per workload **before**
examining results. Each workload uses a different prefix. Run every pair
once, without outcome-dependent stopping. The primary outcome is weekly
merges. Secondary outcomes, including escaped defects, are exploratory.
The design target is 80% power **per comparison** for a two-merge difference,
not an 80% probability of detecting all ten effects simultaneously.

**Pilot.** The previous 21 records contained 1,656 simulated weeks but only
360 distinct seed names, not independent replications of one intervention.
Use `baseline` minus `noDelegation` in the [paired pilot](2026-12-14-paired.json):
16 differences, mean 8.19 and sample SD 4.07 merges. This estimates noise
under another policy, not the effect in this study. The one-sided normal
model 95% upper bound for SD is $4.07\sqrt{15/7.261}=5.85$, using the
lower 5% chi-square quantile with 15 degrees of freedom. Plan for SD 6.
This allowance does not guarantee that every workload has SD below 6.

**Proof sketch.** For seed $i$, subtract developer-only merges from mixed
team merges to get $D_i$. The unit is a pair, not a PR or tick. For
independent pairs, $\mathrm{Var}(\bar D)=\sigma_D^2/n$; the covariance of
the two arms is already included in $\sigma_D^2$. Under normal differences,
the standardized sample mean and scaled sample variance are independent
normal and chi-square variates, respectively. Thus under a true difference
$\delta$, the statistic has the distribution

$$
\frac{\bar D}{s_D/\sqrt n}
\sim \frac{Z + \sqrt n\,\delta/\sigma_D}{\sqrt{V/(n-1)}},
\qquad Z\sim N(0,1),\quad V\sim\chi^2_{n-1}.
$$

Allocate $0.05/10=0.005$ two-sided error per workload. By the union bound,
the chance of any false positive is at most $10(0.005)=0.05$ if each test
is calibrated, even if workloads are dependent. For $n=128$, use
$\bar D \pm 2.85690522\, s_D/\sqrt{128}$ (99.5% paired t intervals).
With discrete counts this is an approximation, not a distribution-free
guarantee. Report all ten results and inspect actual paired SDs.

**Power.** A normal approximation gives
$n \approx (2.807+0.842)^2(\sigma_D/\delta)^2$.
Integrating the two tails of the above noncentral t distribution beyond
the corresponding critical values at SD 6 and $|\delta|=2$ gives 9.5%
power at 24 pairs, 80.1% at 124 and 81.7% at 128. A one-merge difference
would require about 484 pairs. These intervals do not cover arbitrary
future searches over all 30 settings or repeated weekly looks.

The generic `show` command reports unadjusted 95% bootstrap intervals.
For the primary comparison use `mergeInterval` in the exploration script.
For secondary escape rates, resample matched seeds and recompute pooled
ratios; inspect raw escapes, merges and pending defects together. Few
events cannot establish equivalent quality. This sample covers simulated
randomness in one town, not variation among human players or repositories.

## Format v1

- `id` is the filename without `.json`, in `YYYY-MM-DD-slug` form.
  `question` describes the decision. Optional `finding` is interpretation,
  not input to the simulator.
- `version` is `1`. `commit` identifies the source revision for the
  simulation and `node` records the runtime. Defaults come from that
  revision of [`run`](../../scripts/playbook-study.mjs), including the
  synthetic town, meeting and five-day horizon.
- `policies` maps each arm name to its complete set of overrides to `run`.
  `reference` names the arm used by `show`. `seeds` is the ordered list of
  distinct seed strings shared by every arm.
- `measurements[arm][metric][i]` is the numeric observation for `seeds[i]`.
  Missing observations are `null`, never zero. Every arm has the same
  metrics and every column has the same length. `merges` and `escaped`
  are required nonnegative counts. Retain raw observations rather than
  rounded means, intervals, per-PR traces or duplicate derived escape rates.
- Optional `search` metadata preserves the original search objectives,
  evaluation order, frontiers and finalists. Replaying the training record
  checks the selected policies, not the search algorithm.

## 2026-12-14 collection

| Records | Purpose | Runs |
| --- | --- | ---: |
| [Paired study](2026-12-14-paired.json) | 14 scenarios on the same 16 seeds, including controls and budget stress | 224 |
| [Training](2026-12-14-search.json) and four `holdout-*` records | 15 distinct training policies, then eight finalists including baseline on four workloads | 376 |
| [Scheduled](2026-12-14-burst-scheduled.json) and [live](2026-12-14-burst-live.json) bursts | Six change-risk conditions after a seven-day warm-up | 192 |
| Three `followup-*` records | Separate priority, budget and coverage effects on 32 seeds per workload | 384 |
| `aging`, `briefing`, `conflicts`, `flakes`, `flow`, `meetings`, `priority`, `retention`, `setup`, `sharing` | Ten single-setting comparisons on 24 fresh seed pairs each | 480 |

These 1,656 simulation rows are **not** independent observations. Training
reuses the first eight paired seeds. Holdouts share eight other seeds
across workloads. The paired and search reports initially ran with local
changes on `67990d9`; their records point to `e537ff4`, the commit that
captured that study code. Burst rows were regenerated at `18ab586`.

The [burst study](../change-risk.md) compares **mean per-seed rates** and
uses separate controls for distributed regions and stronger tests. `show`
instead uses a common reference and **pooled counts** across seeds for
all records. Use `node scripts/playbook-study.mjs --bursts` for the
original analysis and per-episode details. The measurements here exclude
the warm-up and all measured merges in these runs are modeled.
