---
name: cracktro-refresh-observability
description: Replay the synthetic failed-request comparison for A page is not a recovery.
---

## Slide, window and sources

Data delivery: snapshot. `#com-observability` reports the 2026-12-28 UTC
[v1 worker](../../../public/cracktro/studies/observability.js) comparison
on [eight matched seeds](../../../public/cracktro/studies/observability.json)
at step 32. No workflows or user data. See the
[ODD](../../../spec/empirical/observability.md) for assumptions, synthetic
service and paired uncertainty. The worker rerun reveals only seed 101.
Source fingerprint at capture: `RepoTown 6ffd1e97ac9e48e87412c2eb636758c1b6fee705 · v26.15.1 · sha256:34bae23c5bddeff2a3d14851283153274d1932f5fd292d6527942ee8ae9979c6`
(working tree, not an assertion that the base commit contains the model).

## Reproduce

Run `npm run build` and then:

```sh
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { study } from "./scripts/study.mjs";
import { resolveStudy, dashboard } from "./public/studies.js";
import { bootstrap, mean } from "./src/engine/experiment-statistics.js";
const design = await resolveStudy("observability");
const rows = await study("observability", 2);
assert.deepEqual(rows, await study("observability", 1));
assert.equal(rows.length, design.runs.length);
dashboard(design, rows);
const failures = arm => rows.filter(r => r.arm === arm).map(r => r.state.failed);
const base = failures("minimal/closed");
const paired = failures("targeted/closed").map((n, i) => n - base[i]);
console.log(mean(paired), bootstrap(paired, 1706, 2000));
JS
```

Update the **Recorded study** summary only, retaining the sign, the
95% interval and a new snapshot date. Never copy recorded outcomes into
the live readout. A changed design needs a new comparison. Run the
observability cases in `test/study{,.browser}.test.mjs`.
