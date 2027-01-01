# Phase 2G.3b — structural falsification

The [#644 receipt](fixtures/agent-adoption-calibration-v1.json) at
`9ee952b43349a63605895b5f74e81634aea0267b` is the historical control
(file SHA-256 `fcc80509060ce5db1aeff09672eb10388699eb27612364f68c7b4a7775ffed5f`).
All its observations, **including** seeds 830101–4, are development data.
Neither replay nor a new treatment on these towns restores independence.

## Pre-analysis contract

* Reapply the frozen five-point synthetic population, not inference, to the
  paired E−A, F−B, G−C and H−D staffing changes. Keep the original six
  endpoints and count a miss if either target town falls outside the
  predictive interval. Report signed residuals in native units; don't pool
  hours with counts. Preserve failed forecasts and zero uptake.
* Reuse the full seven-hazard, two-quote factorial and whole-town bootstrap.
  Compare four daily batches of four to 4/8/0/4, moving the third batch
  forward without changing its owners, domains, regions or order. This tests
  **timing pressure**, not increased total demand. Keep ties, all crossings
  and absent crossings. No interpolation or recalibration.
* Compare downstream rankings only on the identical fixed review ledger.
  A public PR opening is not task intake. A detectable seeded fault is not
  an independent field detection. A replayed training trace is not a forecast.
* No history matching or ABC-SMC until structural falsifiers pass and
  compatible independent evidence exists. Never fill an empty feasible
  set with a least-bad parameter vector.

## How to read the comparisons

1. [Opening forecasts](structural-arrivals.md) use two public training
   weeks and a spent third week. Keep the original exact-timestamp screen
   (`replay.support`) separate from these hourly forecasts. The pressure
   screen (`matchedArrivalSupport`) uses only the 1×/15-minute block to
   avoid counting the same manual arrivals once per hazard.
2. [Staffing](structural-staffing.md) compares service laws on one fixed
   tape, then reconciles changes in that tape. The frozen 24 checks are a
   separate prediction problem. `predictions.compressed` applies the old
   weights to **both** forecast and target under compressed intake; this
   changes the scenario, not the fit to the original targets.
3. [Concurrency](structural-concurrency.md) and [generated tests](structural-detection.md)
   separate policy assignment from opportunity, execution and benefit.
   They are not filters on which seeds count.
4. [Exposures](structural-hazards.md) distinguish initial decisions and
   repairs. The maps use completed clean deliveries, not estimated incidence.
   B−A and F−E sample review service; D−C and H−G actually fix minutes
   per size unit. Do not interpret a changed quote as a controlled change
   in sampled inspection.
5. [Independent falsification](structural-qualification.md) keeps reserved
   evidence out of the reducer. Its internal controls do not authorize a fit.

For downstream transfer, reconstruct the exact repository/revision cohorts,
calendar and demands from the convergence Study. Compare counts through
cutoff under the original twin and portfolio and the existing indivisible
and onsite approximations. Onsite adds one board hour and one minute of
setup, not an estimated productivity loss. In the admissions comparison
A/B admit four/eight items with one reviewer and C/D repeat with two.
In the size comparison all admit eight; A/C are mixed and B/D small.
Rank by mean completions with ties retained. This ranks **service**, not
adoption, defects or economic return.

## Reproduction

Use the checkout and Node version in the receipt. No external inference
or live data retrieval is required. Keep the complete result locally.

```sh
set -e
npm ci
npm run build
./repotown doctor
./repotown studies list
./repotown studies describe agent-adoption-verification
./repotown studies schema agent-adoption-verification
mkdir -p .repotown/g3b
./repotown studies adoption-panels --structural --json --out .repotown/g3b/design.json
for point in $(node -p 'Object.keys(require("./.repotown/g3b/design.json").specs).join(" ")'); do
  spec=".repotown/g3b/$point.study.json"
  ./repotown studies adoption-panels --structural --point "$point" --json --out "$spec"
  ./repotown studies estimate "$spec"
  ./repotown studies run "$spec" --jobs 2 --budget-seconds 450 --max-inference-calls 0 \
    --json --out ".repotown/g3b/$point.run.json"
done
IDS=$(node -e 'const fs = require("node:fs"); console.log(process.argv.slice(1).map(path => JSON.parse(fs.readFileSync(path, "utf8")).runId).join(","))' .repotown/g3b/*.run.json)
./repotown studies adoption-panels --structural --runs "$IDS" --json --out .repotown/g3b/full.json
./repotown studies adoption-panels --structural --runs "$IDS" --json \
  --fields protocol,status,scope,runs,analysisDigest,scorecard,audit --out .repotown/g3b/receipt.json
```

Use `./repotown studies resume ID` for interruptions or `./repotown studies
retry ID --failed-only` for failed cells and `./repotown studies verify ID`
to replay a complete run. Do not substitute seeds. Compare `trialDigest`
per panel and `analysisDigest` over the entire reduction including the
scorecard, excluding execution metadata. IDs, revisions and elapsed time
are local; the worker fingerprint alone does not cover all imports.

Separately run `./repotown studies run deterministic-continuation --arms
Single,Repeated --seeds 19,41 --jobs 1` and verify its ID. This control
gave 94 exact comparisons with zero residual seconds or duplicate
transactions across four trials. It checks checkpoint transport, not
forecast accuracy. `node --test test/continuation-state.test.mjs` also
checks live work through JSON cuts, including partially delivered inspection
interrupted by a meeting. Do not count those controls as adoption towns.
