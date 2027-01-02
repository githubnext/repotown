# Phase 2G.3b — structural falsification

**Decision: abstain.** The [v2 Study receipt](fixtures/agent-adoption-structural-v2.json)
contains 47 completed runs and 1,384 cells, including 128 new synthetic
cells on eight towns. None of the four arrival laws survived. No independent
organizational, temporal or intervention observations were supplied. The
[reservation rules](structural-qualification.md) are fingerprinted, **not**
a sealed external dataset. The feasible arrival set remains empty; history
matching and ABC-SMC were not run.

| #644 discrepancy | What the new comparison explains | Remaining failure |
|---|---|---|
| 0/96 public arrival matches | Moving four tasks forward added 0.25 manual day-two PRs versus 2.50 with delegation. A zero fitted calendar rate rules out an observed CLI opening. | Still 0/96; every law misses Node's lag-one dependence. |
| 16/24 staffing misses | Off-shift residence accounts for +140.77 hours of the +190.33-hour F−B waiting residual. Newest-first reduces partial-inspection error but increases waiting error. | Same-target predictive coverage did not improve. |
| 20/20 unused extra sessions | With ordinary intake no second task was available. With compression, 15 of 527 dispatches offered a second delegation and all 15 started. | Zero net additional submissions and one fewer clean merge across four towns. |
| 165 useful executions without independent confirmation | Of 205 targeted defects, 131 got no generated evaluation. Of seven recognitions, three shared sources and four lacked provenance. | Still zero independent; even a known incorrect oracle can get provenance credit in the controls. |
| Clean delivery reverses | At both historical brackets the submission gain stays fixed while unmerged work rises. The expanded grid exposes repair regressions absent in the regular sampled block. | No general safe hazard threshold or recovered downstream ranking. |

The 26 strict directions produced 59 counterexamples on regular intake
and 49 on compressed intake (364 checks each; none missing). The same
four spent towns recur at all 14 settings. Manual delegation, traditional
generation, hazard and quotation placebos had no mismatches. These are
checks of internal consistency, not a claim of external validity.

## Paired synthetic challenge (v2)

**Both preregistered predictions failed.** On identical compressed targets,
conditioning on release timing changed waiting MAE from 62.71 to 65.82
hours and covered **47/96** checks under either forecast. The improvement
from 8/24 to 11/24 in the earlier comparison did not establish that the
new schedule predicted staffing better. The regular replication covered
43/96. The original 16/24 misses remain in the historical scorecard.

Entries are mean absolute errors of paired-town means, with the number of
two-town checks covered out of 16 in parentheses. Only the last two columns
use identical outcomes. Errors are counts except where hours are specified.

| Staffing effect | Regular replication | Compressed, blind | Compressed, conditioned |
|---|---:|---:|---:|
| Submissions | 0.181 (15) | 0.156 (15) | 0.120 (14) |
| Merges | 1.176 (4) | 1.262 (6) | 1.352 (8) |
| Clean merges | 1.181 (9) | 1.218 (10) | 1.000 (7) |
| Introduced defects | 1.417 (8) | 1.061 (10) | 1.475 (9) |
| Inspection h | 2.736 (3) | 2.690 (2) | 2.826 (4) |
| Request waiting h | 53.069 (4) | 62.705 (4) | 65.817 (5) |

Lower clean-merge point error came with **three fewer** covered checks.
Both forecasts put F−B first, correctly, but neither recovered the full
compressed ranking F−B > H−D > G−C > E−A. The regular forecast put E−A
above G−C; the conditioned forecast put H−D last. This is not the separate
downstream service ranking below. No efficiency factor was fitted.

### Frozen scoring protocol

Freeze the [v1 receipt](fixtures/agent-adoption-structural-v1.json) from
#646 (canonical SHA-256 `1ec8c54aa5cdcd38ed1d0deff00069d3351b5c893f75851e9800a1c6179cbbc2`).
Its **predictions and intervals only**, not its observed values, supply
both forecasts. Before running the new panels, reserve seeds 831201–831208
for a one-shot **synthetic** replication. Use all A–H masks at 1×, 15 minutes,
regular and compressed; change only release times within each town. No
replacement, selection, stopping early, conditioning on uptake or refitting.
These are not the reserved external organization, time or intervention blocks.
The design was pushed at `b783fe9` and the scorer at `34adc52` before
running either block. Both blocks are now spent.

The original 8/24 versus 11/24 comparison changed the targets as well as
the forecasts. Instead, on **the very same compressed outcomes**, compare
the timing-blind regular forecast against the forecast conditioned on the
known compressed release schedule. Score regular forecasts on regular
outcomes separately as a replication. The prediction is lower mean absolute
error for request waiting **and** more covered staffing checks under
schedule conditioning. A tie fails either strict prediction. No selecting
the better schedule after disclosure.

Take E−A, F−B, G−C and H−D within seed for the six original endpoints.
Keep four consecutive non-overlapping pairs of towns in seed order. As
in #644, coverage requires **both** towns inside the closed interval;
score absolute errors of the pair means, averaging over pairs and arms
separately per endpoint. Preserve every failed check and signed residual.
Compare rankings of the four mean clean-merge **staffing gains**, including
ties, not policy levels. All comparisons reuse the same eight towns;
96 checks do not provide 96 independent replications. Treat these seeds
as spent after disclosure. Neither this challenge nor replay can authorize
calibration or provide workplace evidence.

## Historical structural audit (v1)

The [#644 receipt](fixtures/agent-adoption-calibration-v1.json) at
`9ee952b43349a63605895b5f74e81634aea0267b` is the historical control
(file SHA-256 `fcc80509060ce5db1aeff09672eb10388699eb27612364f68c7b4a7775ffed5f`).
All its observations, **including** seeds 830101–4, are development data.
Neither replay nor a new treatment on these towns restores independence.

**Decision: abstain.** The [published receipt](fixtures/agent-adoption-structural-v1.json)
covers 45 completed Studies runs and 1,256 cells. The eight historical
queue panels and the transfer panel reproduce their trial digests; all
original decision surfaces and the identities of the 16 missed predictions
reproduce. The new comparisons explain mechanisms, not improved external
validity. No new workplace evidence was available, no process passed the
public screen, and neither history matching nor ABC-SMC ran.

### Residual scorecard

| Endpoint | #644 | Structural check | What remains |
|---|---|---|---|
| Public arrivals | 0/96 comparisons supported volume **and** burstiness | Replay 0/96. At parity, 0/12 regular and 0/12 compressed. No survivor among four public forecast laws. | Daily batching alone cannot reproduce these opening patterns. Public openings do not identify exogenous task intake. |
| Staffing | 8/24 interval checks covered both target towns | Replay 8/24; compressed 11/24. Waiting error falls, inspection error rises. | All four wait forecasts still miss; do not replace the original target with the easier scenario. |
| Sessions | No second session in 20/20 accepted comparisons | On a separate four-town block, 0/4 use the spare slot with ordinary intake, 4/4 with compression. | A second eligible task matters. Simultaneous execution did not ensure more clean deliveries. |
| Generated tests | 165 useful executions, zero independent confirmations | 185 useful with the specification switch; still zero independent. Fully separate positive control: 172 independent recognitions in 320 injected cases. | Most evaluation pairs fail to trigger. The seven native confirmations are three correlated and four unknown, not seven negatives. |
| Downstream ranking | Neither approximation matches either ranking | Neither indivisibility alone nor adding onsite costs recovers the native ordering. | A smaller service residual need not preserve a policy ranking. |

### Staffing error

Mean absolute error of the **four arm-level mean effects** against the
two synthetic target towns. The coverage rule above instead checks each
individual target. These are not independent test cases.

| Intake | Submissions | Merges | Clean merges | Introductions | Inspection h | Waiting h |
|---|---:|---:|---:|---:|---:|---:|
| Regular | 0.125 | 1.520 | 1.650 | 1.124 | 1.854 | 75.490 |
| Compressed | 0.053 | 0.337 | 1.320 | 1.738 | 3.032 | 43.834 |

For F−B the original forecast of +20.41 inspection hours compares with
+15.51 realized. Extra preparation accounts for −15.54 hours of the
−4.90-hour residual, partly offset by +11.95 from less blocked time.
On the separate native B tape, adding individual lanes, variation, eligibility
and setup lowers first-assignment wait MAE from 226.11 to 71.28 hours
but increases partial-inspection MAE from 4.81 to 5.02 hours. Neither
contrast supports scaling every reviewer by one efficiency coefficient.

### Clean-delivery decision reversals

Brackets are adjacent **nonzero** opposite signs of the four-town mean
adoption effect on the seven-point grid. Parentheses count whole-town
bootstrap draws with **no** reversal out of 1,000, not a probability of
real-world benefit. A dash means positive throughout the sampled range.

| Intake / quote | Sampled, 2 | Sampled, 4 | Fixed, 2 | Fixed, 4 |
|---|---|---|---|---|
| Regular / 15 | **1.25–1.5** (0) | **2–2.5** (71) | 2–2.5 (363) | 2–2.5 (417) |
| Regular / 30 | 1.5–2 (46) | 2–2.5 (7) | 2–2.5 (264) | 2–2.5 (376) |
| Compressed / 15 | 1.5–2.5 (131) | — (698) | 2–2.5 (307) | 2–2.5 (404) |
| Compressed / 30 | 0.5–0.75 (156) | — (1,000) | 1.25–1.5 (285) | — (1,000) |

At compressed 15 minutes with two sampled reviewers the mean ties at
2×. At regular 30 minutes with four fixed reviewers it touches zero at
1.5× and becomes positive again at 2×. Neither tie is itself a reversal.
`scorecard.maps` retains the deltas and every resampled bracket. Four
spent seeds are insufficient to establish a safe operating threshold.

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

Run v2 at this revision with Node 26.15.1; use the merge of #646 for the
original v1 reducer. No external inference or live data retrieval is
required. Keep the complete result locally. Use a fresh output directory.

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
Reverse-order reduction reproduced the full v2 analysis digest. All 43
unchanged development panels matched their v1 trial digests. For `targeted`
and `independent`, removing just `coverage` from each serialized
`testingFunnel.detectionTrace` entry before hashing reproduced the original
digests too. Neither the 16 reversal maps nor the two sets of staffing
forecasts changed. The workload and challenge runs span several commits;
the new trace fields are only emitted by the two detection panels.
Separate `studies verify` replays covered `challenge-regular`,
`challenge-compressed`, `shared`, `grid-100-15`, `pressure-100-15`,
`parallel`, `targeted` and `independent`, not all 47 panels.

Separately run `./repotown studies run deterministic-continuation --arms
Single,Repeated --seeds 19,41 --jobs 1` and verify its ID. This control
gave 94 exact comparisons with zero residual seconds or duplicate
transactions across four trials. It checks checkpoint transport, not
forecast accuracy. `node --test test/continuation-state.test.mjs` also
checks live work through JSON cuts, including partially delivered inspection
interrupted by a meeting. Do not count those controls as adoption towns.
