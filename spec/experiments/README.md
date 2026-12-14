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
