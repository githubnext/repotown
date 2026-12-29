---
name: cracktro-refresh-one-new-id-format-can-ripple-through-town
description: Recompute the recorded Reading comparison for "One new ID format can ripple through town".
---

## Workflows mined

| Workflow file | Repo | Role in the slide's flow | Signal mined |
| --- | --- | --- | --- |
| None (synthetic study) | `$REPO` | Simulated developers change a user ID in `demo/identity` | Required consumer edits and external requests delivered or open |

## 1. Slide

Find `#com-cost-of-change` by title `One new ID format can ripple through town`.
This deck splits `deck.js` into modules. The recorded counts appear only in the
`Recorded synthetic study` Reading block of `.github/cracktro/slides/com-cost-of-change.md`.
In `public/cracktro/deck/com-cost-of-change.js`, `bridge()` draws `.bridges` from
`state.visibility`; `show()` draws `.history` and the `measures` table from worker frames.
Do not copy snapshot values into those displays.

## 2. Window & snapshot

Data delivery: snapshot. Reading preserves a reproducible comparison across all seeds;
the interactive rerun uses one selected seed, not a live data feed.

Matched replay: **2026-12-28**, engine `84e69f2cb2f0c4764ba1825af7bb616c5176c70e`,
Node 26.15.1. This repeats the original 2026-12-27 panel, not a new sample.
Window: simulated months **1–24**, 30 days each, no warm-up. Read required consumers
from the first merged `identity` change and external requests at month 24.
Keep the window and matched seeds 101–108 fixed on refresh. Record the new run's UTC
date and source revision; treat changes to the design as a new comparison.

## 3. Sources

- [Study design](../../../spec/empirical/cost-of-change.md) and [catalog](../../../public/studies.json).
- [Version-1 recipe](../../../public/cracktro/studies/cost-of-change.json),
  [worker `repotown.study.v1.CostOfChange`](../../../public/cracktro/studies/cost-of-change.js)
  and [town scenario](../../../public/cracktro/studies/change-town.js).
- [CLI runner](../../../scripts/study.mjs). No GitHub activity, credentials or private data.

## 4. Queries

Run `npm run build` at the study revision first. From the repository root in Bash,
replay every arm without overrides and print one observation per seed and arm:

```bash
set -o pipefail
node scripts/study.mjs run cost-of-change --jobs 1 | node --input-type=module -e '
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveStudy } from "./public/studies.js";
import { changeTown } from "./public/cracktro/studies/change-town.js";
const { design, runs } = await resolveStudy("cost-of-change");
assert.equal(changeTown(101).game.simulation.architecture.version, 1);
assert.deepEqual(design.seeds, [101, 102, 103, 104, 105, 106, 107, 108]);
assert.deepEqual(Object.keys(design.arms), ["Direct", "Adapter", "Encapsulate"]);
assert.equal(design.steps, 24);
const rows = readFileSync(0, "utf8").trim().split(/\r?\n/).map(line => JSON.parse(line));
assert.equal(rows.length, runs.length);
const tapes = new Map();
for (const { seed, arm, config, steps } of runs) {
  const matches = rows.filter(r => r.seed === seed && r.arm === arm);
  assert.equal(matches.length, 1);
  const { position, state, config: actual } = matches[0];
  assert.deepEqual(actual, config);
  assert.equal(position.step, steps);
  assert.equal(state.months, steps);
  if (tapes.has(seed)) assert.equal(state.tape, tapes.get(seed));
  tapes.set(seed, state.tape);
  const first = JSON.parse(state.visibility);
  assert.deepEqual(first.intended, ["serializer"]);
  assert.equal(first.required.length, state.firstRequired);
  const { firstRequired, demand, delivered, open } = state;
  console.log(JSON.stringify({ seed, arm, firstRequired, required: first.required, demand, delivered, open }));
}'
```

Baseline: 24 rows. Check **every seed** against these counts, not just the first row.

| Arm | First required edits | Required consumers | Demand | Delivered | Open |
| --- | ---: | --- | ---: | ---: | ---: |
| Direct | 6 | users, auth, db, cli, api, web | 47 | 47 | 0 |
| Adapter | 1 | cli | 47 | 47 | 0 |
| Encapsulate | 1 | cli | 47 | 47 | 0 |

Also run the [identity reducer](../../../spec/empirical/cost-of-change.md#identity-replay-2026-12-28)
on the same rows. Check Adapter versus Direct for total and maintenance
minutes separately, then Encapsulate versus Direct for cross-team changes
and failed requests. Preserve the uncertainty when the failure interval spans zero.

## 5. Update steps

1. Update the Reading snapshot, window, baseline and revision together. If a seed
   differs, report the variation instead of retaining “every matched seed”.
2. Check the synthetic disclosure, captions, steps and speaker notes against the
   observed mechanism. Revisit the private import explanation if the CLI no longer adapts.
3. Update the host's `content-rules.md` exception and `data-refresh.md` entry.
   Regenerate the shared metadata per `.github/cracktro.md`.

## 6. Validation

Run `node --check public/cracktro/deck/com-cost-of-change.js` and
`node .agents/skills/cracktro/build/cli.mjs --check --lint`. Review the content rules.
Keep the consumer counts separate from the paired cost and traffic contrasts.

Preview with `node .agents/skills/cracktro/serve.mjs --port 0` and append
`#com-cost-of-change` to the printed deck URL. Capture the paired replay in both
themes. Compare the selected seed with its CLI row. Check new points appear without
motion in reduced mode, scrubbing only moves the cursor, and Reset clears both lines.
Stop the preview server.

## 7. Pitfalls

Count consumers in `required`, not paths in `causes`, tests or paid adaptations.
Use `delivered` and `open`, not merges or failed production traffic. The independent
town illustrates only the first issue; never use its counters for the study.
