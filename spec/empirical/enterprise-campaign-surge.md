# Enterprise Campaign Surge: ODD and TRACE

**Status:** registered synthetic mechanism-sensitivity study with stage-level lifecycle observability; not an empirical forecast or causal intervention evaluation.

## Purpose and intended use

Determine how six interacting modeling assumptions change queues, waiting/service/elapsed times, resource utilization, cross-team displacement, cancellations and post-surge recovery in a small synthetic enterprise — and determine whether legacy aggregate/terminal measurements conceal congestion, contention, displaced work and incomplete recovery. The purpose is to expose and compare mechanisms, verify deterministic replay, event-log conformance and conservation laws, and prioritize empirical validation. It is not to select a preferred operating policy or tune the model to make its own benchmarks pass.

The population is four teams and twenty repositories observed for 42 daily steps (1,008 simulated hours). The registered panel has 64 full-factorial arms and sixteen matched seeds (1,024 trials; doubled from the initial 8-seed / 512-trial panel in #584 to improve paired precision and multiplicity-adjusted power). A seed is the paired enterprise replicate across all 64 arms. All results remain strictly synthetic until validated against independent enterprise observations.

## ODD

**Purpose and patterns.**

The model uses the enterprise-twin continuation path (`src/engine/enterprise-twin.js`) instrumented purely observationally with the shared v1 lifecycle measurement contract (`src/engine/enterprise-measurement.js`, `repotown.enterprise-measurement.v1`). Instrumentation never alters simulation decisions, capacity rules, or PRNG draws. Each daily step advances its 24 hourly plant and organization ticks, records timestamped stage-level lifecycle events across admission, runner execution and review service, and reduces those events into flow, backlog-age, survival, displacement, recovery and conservation metrics.

The model does not execute Google's Borg scheduler, GitHub's private Actions scheduler, or a real enterprise. Industrial frameworks below are methodological precedents, not evidence that RepoTown reproduces their domains.

**Entities, state and scales.**

- **Repositories:** twenty synthetic work queues distributed over four teams.
- **Teams and agents:** four heterogeneous organizational units with assigned synthetic behavior; the adaptive response is an illustrative rule, not a learned or locally calibrated policy.
- **Reviews and infrastructure:** modeled reviewer hours, action executions, queue delay and shared capacity. The isolated-capacity treatment is a per-team concurrency gate on the same host, not independent runner pools.
- **Time:** 42 daily observations backed by 24 hourly simulation ticks per day (1,008 simulated hours). Observation resolution (`event`, `hourly`, `daily`, `weekly`) is strictly separated from simulation resolution (see `spec/empirical/enterprise-temporal-resolution.md`). Clocks and state boundaries still differ from `campaign-portfolio.js` and `portfolio.js`, so raw outcome levels across model families are not directly comparable without matched-capacity alignment.
- **Causal identifiers & stage lifecycle contract (`repotown.enterprise-measurement.v1`):** every emitted lifecycle event carries `{ seq, at, type, stage, itemId, parentItemId, campaignId, repo, team, workerId, workflowId, runId, resource, resourceId, effortHours, waitHours, serviceHours, reason }`, preserving causal lineage across campaign, repository, team, worker and workflow boundaries and cleanly separating **waiting time** (queued before service/acquisition), **service time** (active execution or reviewer effort), and **elapsed time** (`wait + service`). `fromWorkLedgerEvents` adapts normalized `workEvents` from the cross-model `work-ledger` contract into the same reducers without duplicating engine consolidation.
- **Measurements:**
  - *Legacy counters (preserved unchanged):* `clean` (accepted, sustained, incident-free maintenance changes, not general product delivery), `reviewQueue` (day-42 terminal snapshot), `peak`, `recoveryDays` (`-1` censored), `teamInequality`, `credits`, `cancellations`, `attention`, `hidden`, `debt`, `coverage`, `saturation`, `peakAfterSurge`, `proposals`, `accepted`, `reviewed`, `runnerHours` (sampled worker runtime excluding control jobs and sampled queue delay), `maintenance`, `recurrent`.
  - *Stage-level flow, survival & displacement reducers:* `reviewQueueTw` (continuous time-weighted queue occupancy $L_q$), `reviewWipTw` (continuous time-weighted WIP $L$), `reviewWaitMean`/`P50`/`P75`/`P90`/`P99`, `reviewServiceMean`/`P90`, `backlogAgeMean`/`P90`, `reviewUtilization`, `reviewSaturationHours`, `reviewInterruptions` (preemptions across shift/calendar boundaries), `runnerWaitMean`/`P90`/`P99`, `runnerServiceMean`, `runnerLeaseUtilization` vs `runnerServiceUtilization`, `runnerSaturationHours`, `throughputPerDay`, `crossTeamDisplacementHours` (time-integrated runner slot-hours held above a team's equal share while peer teams have queued work), `displacedAdmissions`, `strandedRejections` (work rejected by per-team isolation caps while fleet slots sit idle), `postSurgeRecoveryHours` (hours after day-21 surge end until all surge-end backlog drains via service; `-1` when right-censored or cleared by cancellation), `unfinishedAtSurgeEnd` (items waiting/in-service immediately before day-21 Sunday-midnight cancellation), `budgetExhaustionDay` (`-1` if unexhausted), `rightCensoredItems`, `reviewRmstHours` (Kaplan-Meier restricted mean survival time for review wait), and `littleLawRelError` (exact sample-path Little's Law relative error).

**Processes and scheduling.**

Each day generates work, admits or retains backlog, schedules work against available capacity, records reviews and completions, and updates demand and feedback state. The fixed synthetic surge spans zero-based days 14–20. Generated demand uses probability 0.9 on every day of the surge; frozen-synthetic demand uses calendar-dependent probabilities. The six binary factors are:

1. endogenous versus sampled queue delay (`queue-delay`, bit 0);
2. pooled versus calendar-aware reviewer capacity (`review-capacity`, bit 1);
3. generated versus frozen-synthetic demand (`demand-source`, bit 2);
4. persistent backlog versus weekly cancellation (`backlog`, bit 3);
5. shared versus per-team concurrency-gated capacity (`infrastructure`, bit 4);
6. fixed versus outcome/queue-pressure-adaptive agent behavior (`agent-behavior`, bit 5).

The recipe encodes these levels in mask bits 0 through 5 in the order above; bit 0 is the least-significant bit. Each arm is a unique six-bit combination.

**Decisions and emergence.**

Agents apply the selected fixed or assumed adaptive decision rule; queues and team-level outcomes result from those choices competing for shared modeled capacity. No target completion, congestion or inequality outcome is hardcoded. The adaptive coefficients and feedback law are not calibrated, so emergent aggregate patterns demonstrate only what this implemented synthetic mechanism can produce.

All 64 combinations run on each of the 16 matched seeds. Main effects are paired high-minus-low contrasts averaged over the other 32 factor combinations per seed (`512` paired blocks per main effect across 16 seeds). Two-way effects are paired difference-in-differences (`HH - HL - LH + LL`) averaged over the remaining 16 combinations (`256` paired blocks). Statistical inference in `src/studies/semantics.mjs` computes:

- Seed-level paired percentile bootstrap 95% confidence intervals (1,000 resamples) plus simultaneous Bonferroni-widened bootstrap intervals.
- Exact two-sided paired Student-$t$ $p$-values ($df = n_{\text{seeds}} - 1 = 15$).
- **Multiplicity adjustment** across the main-effect family ($m = 138$ across 23 factorial metrics) and the two-factor interaction family ($m = 345$): Benjamini-Hochberg FDR $q$-values (`bhQValue`, $\alpha = 0.05$) and Holm-Bonferroni FWER-adjusted $p$-values (`holmPValue`, $\alpha = 0.05$).
- **Censoring accounting:** sentinel metrics (`recoveryDays: -1`, `postSurgeRecoveryHours: -1`, `budgetExhaustionDay: -1`) track `censoredCount` per arm and `censoredBlocks`/`censoringShare` per factorial effect. Differentially censored post-surge recovery (`postSurgeRecoveryHours`: 100% censored under `weekly-cancel`, 0% under `persistent`) is reported per-arm alongside survival-complete Kaplan-Meier `reviewRmstHours` in the factorial panel to avoid complete-case selection bias.

The sampled queue-delay treatment adds its sampled wait to modeled runner lease duration, so lease utilization rises while active execution service utilization remains unchanged — an effect completely invisible to legacy `runnerHours`. Frozen-synthetic demand is a deterministic calendar-shaped trace, not historical demand. Eight synthetic reviewers provide six hours each on working days; calendar-aware reviews redistribute the same 48 modeled weekday reviewer-hours and use no real calendars. Cancellation occurs weekly at Sunday midnight, and adaptive behavior uses a newly assumed rule.

**Initialization.**

Each seed initializes a fully synthetic town. There is no imported enterprise event log, production calendar, observed demand series, or held-out organization. Therefore the study's directly observed quantities are outputs recorded by the simulator; no empirical observation is claimed.

**Inputs.**

Inputs are the matched PRNG seed (`16` fixed seeds), the 42-step horizon and a six-bit mask that selects the six factors. No external inference, network workload or private enterprise dataset is required.

**Submodels.**

The study's authoritative execution is the enterprise-twin model (`src/engine/enterprise-twin.js`) and its shared CAO runtime, instrumented by `src/engine/enterprise-measurement.js`. Within that boundary, every trial validates event-log conformance (`checkLogConformance`), stage flow conservation (`admitted + rejected + right_censored = offered`, `completed + canceled + abandoned + right_censored = entered`), elapsed-time decomposition (`elapsed = wait + service`), and exact finite-horizon sample-path Little's Law ($L_q = \lambda_{\text{all}} W_{q,\text{all}}$).

Model-family comparability gaps across `campaign-portfolio.js`, `enterprise-twin.js`, `portfolio.js`, `action-runtime.js`, and `enterprise.js` remain structurally distinct (addressed separately by the cross-model `work-ledger` consolidation effort); `fromWorkLedgerEvents` enables the same flow, survival, displacement and temporal reducers to operate on normalized cross-model event traces once aligned.

## TRACE

### Technology

The executable path is the registered Cracktro worker (`public/cracktro/studies/enterprise-campaign-surge.js`) invoking `campaignSurgeTrial` in `enterprise-twin.js` with observational instrumentation from `enterprise-measurement.js`; the recipe, worker, ODD file and seed manifest are fingerprinted and persisted with every Study run via `./repotown studies` / MCP / Clover.

### Replication

Replay the registered `enterprise-campaign-surge` Study with its 16 seeds, 42 steps and all 64 arms (`1,024` trials):

```sh
./repotown studies run enterprise-campaign-surge --jobs 4
./repotown studies verify <RUN_ID>
./repotown studies explain <RUN_ID>
```

Verify the complete 1,024-trial arm-by-seed matrix, deterministic replay (`0` mismatches), checkpoint equivalence, event-log conformance (`0` violations), conservation identities, exact sample-path Little's Law (`littleLawRelError < 1e-12`), censored recovery semantics and multiplicity-adjusted factorial summaries. A successful replay verifies this implementation only; it is not external validation.

### Analysis

Report per-arm outcomes, seed-paired factorial effects with BH-FDR and Holm-Bonferroni adjustments, two-factor interactions, right-censoring counts, Kaplan-Meier RMST and team displacement together. Compare future held-out observations to simple baselines before making predictive claims.

## Evidence classes and limitations

Study metadata distinguishes:

- **Observed:** stage-level lifecycle events, time-weighted occupancy, waiting/service quantiles, survival curves and aggregate counters directly emitted by this synthetic simulator.
- **Inferred:** multiplicity-adjusted factorial contrasts summarize seed variability in this simulator only; they do not estimate field effects.
- **Assumed:** delay law, generated calendars, frozen synthetic demand, cancellation cadence, per-team capacity gate, adaptive response rule, and non-stationary Little's Law scope.
- **Unidentifiable:** empirical enterprise prediction, private scheduler internals, cross-model equivalence, causal intervention effects, and uncensored completion-time counterfactuals under informative weekly cancellation.

### Quantitative measurement limitations

1. **Informative competing-risk censoring under weekly cancellation:** Sunday-midnight cancellation removes the oldest waiting review items preferentially (competing risk correlated with long service wait). Naive completed-only quantiles (e.g., `reviewWaitP90`) are biased strongly downward (`-46.23 h` apparent drop vs `-3.50 h` Kaplan-Meier RMST). Even Kaplan-Meier RMST assumes independent censoring and therefore serves as a non-parametric lower-bound / sensitivity summary rather than an unbiased counterfactual completion time without a competing-risk model (Fine & Gray 1999).
2. **Non-stationarity vs steady-state Little's Law:** On the finite 42-day surge horizon, exact sample-path Little's Law ($L_q = \lambda_{\text{all}} W_{q,\text{all}}$ across all items including canceled and right-censored) holds identically (`max littleLawRelError = 1.07e-16` across all 1,024 trials). By contrast, steady-state completed-only $L_q = \lambda_{\text{completed}} W_{q,\text{completed}}$ diverges whenever backlog accumulates, carries across window boundaries, or is canceled without completion.
3. **Simulation step floor (1 hour):** Stage instrumentation achieves exact continuous-time accounting for events emitted on the simulator's 1-hour tick and fractional review-shift clock, but intra-hour runner preemption, micro-bursts and sub-hour CI queue dynamics below the 1-hour simulation clock remain unobserved.
4. **Synthetic scope:** All 16 seeds generate synthetic four-team, twenty-repository towns. No empirical enterprise log is used, so `studies explain` returns `ABSTAIN` on external validity by design.

## Reevaluated 16-seed factorial result (1,024 trials)

The registered 1,024-trial run (`run-20261230000307-enterprise-campaign-surg-ad2670ee`, 16 matched seeds × 64 arms) completed and passed deterministic replay (`verified: true`, 1,024/1,024 checkpoints, `0` mismatches). Across the 23 factorial metrics (`138` main effects and `345` two-factor interactions), **60/138 main effects** and **29/345 interactions** survived Benjamini-Hochberg FDR ($\alpha = 0.05$), and **43/138 main effects** and **15/345 interactions** survived Holm-Bonferroni FWER ($\alpha = 0.05$).

### What legacy #584 aggregate measurements concealed

Across all **1,024 trials**, terminal `reviewQueue` at day 42 remained identically **`0.0000`** (every main effect `0.0000`, $p = 1.0$), while continuous time-weighted occupancy `reviewQueueTw` reached up to **`7.91` items** (and exact sample-path Little's Law held with `max littleLawRelError = 1.07e-16`). Stage-level instrumentation cleanly separates all four competing mechanisms that legacy outputs previously blurred or concealed:

| Factor (high vs low) | Legacy #584 outcome (blind/confounded) | Stage-level metric | Paired effect | 95% bootstrap CI | BH $q$ | Holm $p$ | Synthetic mechanism revealed |
|---|---|---|---:|---:|---:|---:|---|
| **Sampled vs endogenous delay** (`queue-delay`) | `reviewQueue`: `0.000`, `clean`: `+0.010` ($p=0.54$), `peak`: `0.000` | `runnerWaitMean` | **+1.763 h** | `[1.730, 1.797]` | `1.4e-20` | `2.8e-20` | Explicit runner queueing wait invisible to `runnerHours` |
| | | `runnerLeaseUtilization` | **+5.66 pp** | `[+5.5, +5.8 pp]` | `2.3e-19` | `8.8e-19` | Lease occupancy more than doubles while active service utilization stays invariant |
| | | `crossTeamDisplacementHours` | **+13.82 h** | `[12.78, 14.87]` | `1.5e-12` | `2.0e-11` | Sampled runner delays hold shared slots longer, amplifying peer displacement |
| | | `reviewQueueTw` / `reviewRmstHours` | **-0.459** / **-1.480 h** | `[-0.471, -0.447]` / `[-1.521, -1.440]` | `6.5e-19` / `8.0e-19` | `3.2e-18` / `4.6e-18` | Runner delay shifts proposal arrivals closer to the 18:00 review shift |
| **Calendar vs pooled reviewers** (`review-capacity`) | `reviewQueue`: `0.000`, `clean`: `-0.037` ($p=0.27$), `peak`: `0.000` | `reviewInterruptions` | **+3.822** | `[3.479, 4.213]` | `3.7e-11` | `5.9e-10` | Per-team calendar blocks fragment shifts and multiply service preemptions |
| | | `backlogAgeMean` | **+0.232 h** | `[0.207, 0.257]` | `1.6e-10` | `3.0e-9` | Partitioned shifts leave cross-team review capacity stranded while items age |
| | | `reviewQueueTw` / `reviewRmstHours` | **+0.066** / **+0.327 h** | `[0.055, 0.078]` / `[0.242, 0.437]` | `1.2e-7` / `5.7e-5` | `2.9e-6` / `1.6e-3` | True time-weighted queue and survival-adjusted wait increase (opposite sign to naive `reviewWaitP90`: `-0.096 h`) |
| **Weekly-cancel vs persistent** (`backlog`) | `recoveryDays`: `-1.004 d` (confounded with cancellation) | `reviewWaitP90` (naive) vs `reviewRmstHours` (KM) | **-46.226 h** vs **-3.496 h** | `[-46.39, -46.04]` vs `[-3.87, -3.14]` | `2.8e-31` vs `9.7e-11` | `2.8e-31` vs `1.7e-9` | Naive completed-only P90 exaggerates wait reduction by ~42.7 h due to informative censoring of aged items |
| | | `unfinishedAtSurgeEnd` | **-0.170** (NS, $p=0.26$) | `[-0.481, +0.086]` | `0.36` | `1.0` | Identical surge backlog accumulates before Sunday midnight; `postSurgeRecoveryHours` is `22.09–34.58 h` (`0/512` censored) under `persistent` vs **`512/512` (100%) right-censored** under `weekly-cancel` |
| **Isolated vs shared infra** (`infrastructure`) | `teamInequality`: `-0.0047` (NS, $p=0.15$) | `crossTeamDisplacementHours` | **-56.512 h** | `[-59.02, -54.40]` | `1.4e-16` | `1.3e-15` | Per-team isolation eliminates cross-team runner displacement completely |
| | | `strandedRejections` | **+38.731** | `[35.26, 42.11]` | `2.3e-11` | `3.5e-10` | Isolation strands idle fleet slots, rejecting ~39 admissible items per trial (`clean`: `-2.61`, `pHolm = 1.5e-2`) |

### Key two-factor interactions surviving Holm-Bonferroni FWER ($\alpha = 0.05$)

1. `queue-delay × infrastructure` on `crossTeamDisplacementHours`: **`-27.633 h`** (`[-29.67, -25.47]`, $p_{\text{Holm}} = 5.67 \times 10^{-11}$) — sampled runner delays inflate cross-team displacement only under shared infrastructure, disappearing completely under per-team isolation.
2. `review-capacity × backlog` on `reviewInterruptions` (**`-7.270`**, $p_{\text{Holm}} = 1.16 \times 10^{-8}$), `reviewQueueTw` (**`-0.199`**, $p_{\text{Holm}} = 3.50 \times 10^{-8}$), and `backlogAgeMean` (**`-0.455 h`**, $p_{\text{Holm}} = 3.85 \times 10^{-8}$) — calendar-partitioned reviewer shifts amplify interruptions and queue age primarily when backlog persists across weekend boundaries rather than being truncated on Sunday midnight.
3. `queue-delay × backlog` on `reviewRmstHours` (**`+0.399 h`**, $p_{\text{Holm}} = 3.16 \times 10^{-10}$) and `reviewWaitP90` (**`+0.885 h`**, $p_{\text{Holm}} = 1.16 \times 10^{-4}$) — the pre-shift arrival-shifting benefit of runner delay is attenuated when Sunday cancellation truncates long-waiting items.
4. `review-capacity × infrastructure` on `reviewWaitP90` (**`-0.180 h`**, $p_{\text{Holm}} = 6.95 \times 10^{-6}$), `backlogAgeMean` (**`-0.142 h`**, $p_{\text{Holm}} = 6.85 \times 10^{-5}$), and `reviewQueueTw` (**`-0.056`**, $p_{\text{Holm}} = 1.13 \times 10^{-4}$) — team-isolated runner caps smooth bursty single-team proposal arrivals into per-team review calendars.

## Industrial research foundations and applicability limits

These six foundations govern RepoTown's measurement methodology; each carries explicit applicability boundaries:

1. **Little's Law & operational queueing analysis** — Little (1961, 2011); Denning & Buzen (1978). Sample-path conservation $L_q = \lambda_{\text{all}} W_{q,\text{all}}$ verifies continuous-time queue/wait accounting identically on finite horizons; steady-state completed-only identities fail under surge non-stationarity and cancellation.
2. **Sargent's simulation verification & validation** — Sargent (2013); NASA-STD-7009B (2024). Distinguishes computerized model verification (replay, conformance, conservation — all verified here) from operational validity (unidentifiable without held-out field data).
3. **FHWA time-dependent variation envelopes** — FHWA (2019), *Traffic Analysis Toolbox III*, Chapter 5. Motivates diurnal hour-of-day and day-of-week P10/P50/P90 variation envelopes rather than mean-day or terminal snapshots; road traffic dynamics do not calibrate software review queues.
4. **Semiconductor manufacturing flow & cycle-time analysis** — Hopp & Spearman (2011), *Factory Physics*; Lee et al. (2023). Motivates separating WIP, throughput, waiting vs active service time, lease vs execution utilization, and bottleneck saturation duration; software review rework differs from physical fab lots.
5. **Process mining & event-log conformance checking** — van der Aalst (2016); IEEE Std 1849-2016 (XES); Camargo et al. (2019, *Simod*). Motivates causal case/lifecycle correlation across stage boundaries and automated structural conformance checking (`checkLogConformance`); conformance confirms log integrity, not real-world process fidelity.
6. **Survival analysis for incomplete work & recovery** — Kaplan & Meier (1958); Royston & Parmar (2013, RMST); Fine & Gray (1999, competing risks). Motivates treating unfinished cutoff items and canceled work as right-censored / competing risks rather than dropping them or coding them as zero; independent-censoring assumptions are violated under age-selective cancellation, requiring explicit competing-risk caveats.

## Prioritized research roadmap

1. **Cross-model `work-ledger` alignment:** connect the concurrent `work-ledger` consolidation PR (`campaign-portfolio.js`, `portfolio.js`, `action-runtime.js`) through `fromWorkLedgerEvents` so all model families share one verified stage-level measurement suite.
2. **Empirical demand and queue envelopes:** obtain authorized, privacy-reviewed event aggregates; fit time-of-day/day-of-week distributions and hold out organizations and periods.
3. **Competing-risk survival modeling:** extend Kaplan-Meier RMST with cumulative incidence functions (Aalen-Johansen / Fine-Gray) to separate service completion from cancellation and abandonment hazards.
4. **Predictive credibility & causal evidence:** predeclare acceptance thresholds and abstention regimes; score time-varying intervals and recovery against simple baselines on untouched data before making operational claims.

## References

- Little, J. D. C. (1961), [A Proof for the Queuing Formula: L = λW](https://doi.org/10.1287/opre.9.3.383), *Operations Research*, 9(3), 383–387.
- Denning, P. J., & Buzen, J. P. (1978), [The Operational Analysis of Queueing Network Models](https://doi.org/10.1145/356733.356735), *ACM Computing Surveys*, 10(3), 225–261.
- Little, J. D. C. (2011), [Little's Law as Viewed on Its 50th Anniversary](https://doi.org/10.1287/opre.1110.0940), *Operations Research*, 59(3), 536–549.
- Sargent, R. G. (2013), [Verification and validation of simulation models](https://doi.org/10.1057/jos.2012.20), *Journal of Simulation*, 7(1), 12–24.
- NASA (2024), [NASA-STD-7009B: Standard for Models and Simulations](https://standards.nasa.gov/sites/default/files/standards/NASA/B/1/NASA-STD-7009B-Final-3-5-2024.pdf).
- FHWA (2019), [Traffic Analysis Toolbox Volume III: Guidelines for Applying Traffic Microsimulation Modeling Software, Chapter 5](https://ops.fhwa.dot.gov/publications/fhwahop18036/chapter5.htm).
- Hopp, W. J., & Spearman, M. L. (2011), *Factory Physics* (3rd ed.), Waveland Press.
- Lee, S., et al. (2023), [Multi-Resolution Modeling Method for Automated Material Handling Systems in Semiconductor FABs](https://informs-sim.org/wsc23papers/196.pdf), *Winter Simulation Conference*.
- van der Aalst, W. M. P. (2016), *Process Mining: Data Science in Action* (2nd ed.), Springer.
- IEEE Std 1849-2016 (2016), *IEEE Standard for eXtensible Event Stream (XES) for Achieving Interoperability in Event Logs and Event Streams*.
- Camargo, M., Dumas, M., & González-Rojas, O. (2019), [Simod: A Tool for Automated Discovery of Business Process Simulation Models](https://ceur-ws.org/Vol-2420/paperDT5.pdf).
- Kaplan, E. L., & Meier, P. (1958), [Nonparametric Estimation from Incomplete Observations](https://doi.org/10.1080/01621459.1958.10501452), *Journal of the American Statistical Association*, 53(282), 457–481.
- Fine, J. P., & Gray, R. J. (1999), [A Proportional Hazards Model for the Subdistribution of a Competing Risk](https://doi.org/10.1080/01621459.1999.10474144), *Journal of the American Statistical Association*, 94(446), 496–509.
- Royston, P., & Parmar, M. K. B. (2013), [Restricted mean survival time: an alternative to the hazard ratio for the design and analysis of randomized trials with a time-to-event outcome](https://doi.org/10.1186/1471-2288-13-152), *BMC Medical Research Methodology*, 13, 152.
- Benjamini, Y., & Hochberg, Y. (1995), [Controlling the False Discovery Rate: A Practical and Powerful Approach to Multiple Testing](https://doi.org/10.1111/j.2517-6161.1995.tb02031.x), *JRSS-B*, 57(1), 289–300.
- Holm, S. (1979), [A Simple Sequentially Rejective Multiple Test Procedure](https://www.jstor.org/stable/4615733), *Scandinavian Journal of Statistics*, 6(2), 65–70.
- Verma et al. (2015), [Large-scale cluster management at Google with Borg](https://research.google/pubs/large-scale-cluster-management-at-google-with-borg/).
- Grimm et al. (2005), [Pattern-Oriented Modeling of Agent-Based Complex Systems](https://doi.org/10.1126/science.1116681).

