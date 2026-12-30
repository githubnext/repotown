# Enterprise Temporal Resolution Sensitivity: ODD and TRACE

**Status:** registered synthetic observation-resolution sensitivity study; not an empirical telemetry benchmark.

## Purpose and intended use

Quantify how observation frequency (`event`, `hourly`, `daily`, `weekly`) distorts scientific conclusions about congestion, peak queue depth, transient burst detection, trajectory fidelity and FHWA diurnal/weekly variation envelopes when applied to **identical underlying simulation trajectories**.

This study explicitly separates **observation resolution** (how often telemetry samples an already-generated lifecycle event stream) from **simulation resolution** (the fixed 1-hour internal step of `enterprise-twin.js`). It demonstrates why coarse daily or weekly snapshots can miss transient runner saturation completely and even flip the sign of measured congestion bias when snapshot clocks phase-lock with shift or cancellation boundaries.

## ODD

**Purpose and patterns.**

Within each backlog regime (`persistent` = mask `0`, `weekly-cancel` = mask `8`), every seed runs one identical 42-day (1,008-hour) `campaignSurgeTrial` simulation at 1-hour simulation resolution and projects its exact continuous-time lifecycle event log (`src/engine/enterprise-measurement.js`, `projectTemporalResolution`) onto four observation grids:

- `event` (`stepHours = 0`): exact piecewise-constant continuous occupancy integral from stage lifecycle timestamps (`reviewQueueTrue`).
- `hourly` (`stepHours = 1`): end-of-hour periodic snapshots (`t = 1, 2, ..., 1008`).
- `daily` (`stepHours = 24`): end-of-day midnight snapshots (`t = 24, 48, ..., 1008`).
- `weekly` (`stepHours = 168`): end-of-week Sunday-midnight snapshots (`t = 168, 336, ..., 1008`).

**Entities, state and scales.**

- **Population:** four teams and twenty synthetic repositories from `campaignSurgeTrial` over 42 days (1,008 hours).
- **Arms (`8`):** `persistent-event` (reference), `persistent-hourly`, `persistent-daily`, `persistent-weekly`, `cancel-event`, `cancel-hourly`, `cancel-daily`, `cancel-weekly`.
- **Replicates (`16` matched seeds, `128` trials):** `[7, 19, 41, 73, 101, 137, 163, 191, 223, 257, 293, 331, 373, 409, 449, 491]`.
- **Measurements:**
  - `reviewQueueAbsBias`, `reviewQueueBias`, `reviewQueueRelBias`: absolute, signed and relative difference between periodic snapshot mean and exact time-weighted occupancy (`reviewQueueTrue`).
  - `reviewPeakAttenuation` / `runnerPeakAttenuation`: fractional underestimation $1 - \hat{Q}_{\max} / Q_{\max}$ of true peak review queue and runner lease occupancy.
  - `reviewTransientMissRate` / `runnerTransientMissRate`: fraction of distinct contiguous positive-occupancy congestion episodes never hit by any snapshot at the chosen resolution.
  - `reviewL1Error` / `runnerL1Error`: exact time-averaged $L_1$ reconstruction error $\frac{1}{T}\int_0^T |\hat{Q}(t) - Q(t)|\,dt$ under zero-order-hold reconstruction.
  - `reviewVarianceRetention`: ratio of snapshot variance to true continuous occupancy variance.
  - `envelopeRetention`: fraction of combined FHWA diurnal (hour-of-day) and weekly (day-of-week) P50 spread retained at the observation resolution.

**Processes and scheduling.**

Simulation dynamics are identical across all four observation arms within each `(seed, mask)` pair (`reviewQueueTrue` matches to machine precision across `event`, `hourly`, `daily` and `weekly`). Only the post-hoc projection of the emitted lifecycle log changes.

**Decisions and emergence.**

Periodic snapshot bias emerges solely from Nyquist/phase aliasing between the observation grid and endogenous process schedules:

- Weekday review shifts drain the review queue at 18:00–24:00, so midnight (`daily`) snapshots systematically sample the post-shift trough.
- Weekend proposals accumulate on Saturday/Sunday when no review shift runs, so Sunday-midnight (`weekly`) snapshots sample the weekly peak under `persistent` backlog — and immediately after Sunday-midnight deletion (`0.000`) under `weekly-cancel`!
- Runner execution bursts typically last 1–4 hours during daytime weekday arrivals, falling completely between midnight snapshots.

**Initialization.** Each replicate initializes `campaignSurgeTrial` (`mask = 0` for `persistent`, `mask = 8` for `weekly-cancel`) with 4 teams, 20 repositories and a deterministic Mulberry32 PRNG keyed by the replicate seed.

**Inputs.** Exogenous synthetic parameters are fixed across all observation resolutions: 42-day horizon (1,008 hours), 1-hour internal simulation step, and surge window on days 14–20 (hours 336–504).

**Submodels.** Underlying enterprise dynamics come verbatim from `campaignSurgeTrial` in `src/engine/enterprise-twin.js`; post-hoc temporal projection, zero-order-hold $L_1$ error, transient episode miss rates and FHWA diurnal/weekly envelopes come from `projectTemporalResolution` in `src/engine/enterprise-measurement.js`.

## TRACE

### Technology & replication

Registered in `public/studies.json` with worker `public/cracktro/studies/enterprise-temporal-resolution.js` and recipe `public/cracktro/studies/enterprise-temporal-resolution.json`. Reproduce and verify via:

```sh
./repotown studies run enterprise-temporal-resolution --jobs 4
./repotown studies verify <RUN_ID>
./repotown studies results <RUN_ID>
```

## Verified 16-seed results (128 trials)

Verified run `run-20261230000235-enterprise-temporal-reso-e15a3525` (`128/128` checkpoints, `0` deterministic replay mismatches). Within each regime, `reviewQueueTrue` is identical across all four resolutions (`7.3321` items for `persistent`, `5.6364` items for `weekly-cancel`), confirming strict invariance of the underlying 1-hour simulation trajectory:

| Arm | Observed mean | True $L_q$ | Signed bias | Relative bias | Review peak atten. | Review transient miss | Review $L_1$ error | Variance retention | Runner peak atten. | Runner transient miss | FHWA envelope retention |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `persistent-event` | 7.332 | 7.332 | 0.000 | 0.0% | 0.0% | 0.0% | 0.000 | 100.0% | 0.0% | 0.0% | 100.0% |
| `persistent-hourly` | 7.450 | 7.332 | +0.118 | +1.6% | 0.0% | 0.0% | 0.411 | 99.8% | 0.0% | 0.0% | 99.7% |
| `persistent-daily` | 2.749 | 7.332 | -4.584 | **-62.6%** | 32.0% | **77.9%** | 4.891 | 57.6% | **100.0%** | **100.0%** | 69.6% |
| `persistent-weekly` | 11.500 | 7.332 | +4.168 | **+56.6%** | 32.0% | **80.0%** | 6.564 | 106.3% | **100.0%** | **100.0%** | **0.0%** |
| `cancel-event` | 5.636 | 5.636 | 0.000 | 0.0% | 0.0% | 0.0% | 0.000 | 100.0% | 0.0% | 0.0% | 100.0% |
| `cancel-hourly` | 5.721 | 5.636 | +0.085 | +1.5% | 0.0% | 0.0% | 0.445 | 98.8% | 0.0% | 0.0% | 99.9% |
| `cancel-daily` | 0.868 | 5.636 | -4.769 | **-84.6%** | 45.8% | **84.1%** | 4.930 | 25.1% | **100.0%** | **100.0%** | 40.7% |
| `cancel-weekly` | **0.000** | 5.636 | -5.636 | **-100.0%** | **100.0%** | **100.0%** | 5.636 | **0.0%** | **100.0%** | **100.0%** | **0.0%** |

### Scientific conclusions (strictly synthetic)

1. **Hourly vs event-level telemetry:** Hourly snapshots preserve 100% of peak detection and transient episodes on this 1-hour simulator, with only `+1.5%` to `+1.6%` mean bias and `>99.7%` FHWA envelope retention — because the simulator's internal clock is 1 hour and only intra-shift fractional review completions occur between integer hours.
2. **Daily snapshot failure:** End-of-day midnight sampling underestimates true review queue occupancy by **62.6%–84.6%**, misses **77.9%–84.1%** of distinct review-congestion episodes, and is **100% blind to runner lease bursts** (`runnerTransientMissRate = 1.000`, `runnerPeakAttenuation = 1.000`).
3. **Weekly snapshot sign-reversal & blindness:** Weekly Sunday-midnight snapshots produce **opposite-sign bias** across the two regimes — **overestimating** persistent backlog by **+56.6%** (`11.50` vs `7.33`) by phase-locking to weekend accumulation, while reporting **`0.000` (-100.0% bias)** under `weekly-cancel` by sampling immediately after Sunday-midnight cancellation! Both regimes lose **100%** of FHWA diurnal/weekly envelope structure (`envelopeRetention = 0.0%`).
4. **Methodological consequence:** Comparing two policies using coarse periodic snapshots can fabricate or invert treatment effects purely from observation phase-locking. Stage-level event instrumentation (`event` resolution) or continuous time-weighted integration is required before comparing queue or workforce mechanisms.

## Evidence classes and limitations

- **Observed:** exact continuous-time event trajectories and their `hourly`/`daily`/`weekly` projections emitted by the synthetic enterprise twin.
- **Inferred:** phase-locking aliasing and sign-reversing bias across persistent vs weekly-cancel schedules.
- **Unidentifiable:** exact bias magnitudes in real production engineering organizations, where true shift schedules, CI durations and polling offsets differ from this synthetic town. Sub-hourly dynamics below the simulator's 1-hour step are also unobserved.

## References

- FHWA (2019), [Traffic Analysis Toolbox Volume III, Chapter 5](https://ops.fhwa.dot.gov/publications/fhwahop18036/chapter5.htm) (time-dependent variation envelopes).
- Little, J. D. C. (2011), [Little's Law as Viewed on Its 50th Anniversary](https://doi.org/10.1287/opre.1110.0940), *Operations Research*, 59(3), 536–549.
- Denning, P. J., & Buzen, J. P. (1978), [The Operational Analysis of Queueing Network Models](https://doi.org/10.1145/356733.356735), *ACM Computing Surveys*, 10(3), 225–261.
- Sargent, R. G. (2013), [Verification and validation of simulation models](https://doi.org/10.1057/jos.2012.20), *Journal of Simulation*, 7(1), 12–24.
- van der Aalst, W. M. P. (2016), *Process Mining: Data Science in Action* (2nd ed.), Springer.
