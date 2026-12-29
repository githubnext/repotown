---
name: cracktro-refresh-shared-build
description: Refresh the synthetic paired repository count on The Shared Build slide.
---

Data delivery: snapshot. `#com-shared-build` uses step 14 of the
[2026-12-28 archive](../../../spec/experiments/2026-12-28-shared-build.json).
No repository or customer data. Rebuild with `npm run build` and replay
`node scripts/experiments.mjs replay 2026-12-28-shared-build`. Read
`comparisons.Isolated.repositories` from `node scripts/experiments.mjs show
2026-12-28-shared-build`. Negate the paired difference and reverse the
negated interval endpoints for repositories spared. There are eight
independent synthetic enterprises, not 128 independent cases. See the
[ODD+D](../../../spec/empirical/shared-build.md) for the seed, bootstrap,
resource assumptions and study limits.

The [capacity refresh](../../../spec/empirical/shared-build.md#capacity-refresh--2026-12-28)
at `84e69f2c` reran the same enterprises. Check the separate Witness
comparison in Reading with `node scripts/study.mjs run shared-build --jobs 1 |
node scripts/defensive-policy.mjs shared-build`. Compare 4+2 with 5+1 for
customer exposure, started-job waits and services still awaiting verified
recovery. Do not substitute that comparison for Isolated versus Shared.

After changing the model, record a new dated archive at a clean source
revision. Compare the slide's two live workers with the corresponding
seed 6 rows of `node scripts/study.mjs run shared-build --jobs 2` before
changing the recorded estimate, notes and ODD+D.
