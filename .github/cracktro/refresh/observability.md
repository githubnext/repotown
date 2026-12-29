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
Source fingerprint at capture: `RepoTown ff9795e2141230adf0c9a8027902b422e11ca5f4 · v26.15.1 · sha256:081b9a27e826767bdbd80d402a5f15243753585071397ac695ea378c664e5605`.

The [matched replay](../../../spec/empirical/observability.md#current-engine-replay-and-exploratory-dependency-fault)
at `84e69f2c` reproduced the mean on those same seeds. Follow that section's
`incident-sensitivity.mjs` command for the separate dependency fault in Reading.
Check recovery and correct identification separately. Do not pool the two faults.

## Reproduce

Run `npm run build` and then:

```sh
node <<'JS'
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

Update the **Recorded study** summary and Reading together, retaining the sign, the
95% interval and a new snapshot date. Never copy recorded outcomes into
the live readout. A changed design needs a new comparison. Run the
observability cases in `test/study{,.browser}.test.mjs`.
