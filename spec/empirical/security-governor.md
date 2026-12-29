# The Security Governor — Phase 9 (ODD+D)

**Finding:** A controller can buy apparent safety by quietly ceasing to
admit work. On the 182-day panel Hybrid stayed within budget on seven of eight
seeds, but none met the late productivity test. One fixed automatic review per
staffed day kept all eight productive and within budget, **while debt continued
to grow**. Extending those same runs to 365 days, every one breached the
budget. This is a finite operating envelope, not a sustainable rate guarantee.

## Capacity refresh · 2026-12-28

The [96-trial rerun](defensive-policy/security-governor.json) reproduced
12.25 days over budget for Hybrid versus 79.75 for Open. Does the delay
before leased runners arrive explain Hybrid's remaining breaches?
Changing only provisioning from seven days to one or fourteen gave 11.125
and 11.625 days over budget, respectively. **Only seed 53 changed** on
this measure. Mean deliveries were 442.125 and 445.125 versus 442.875;
neither timing change establishes reliable budget compliance. This varies
the lease delay, not the interval between organizational decisions.

After `npm run build` ([paired methods](defensive-policy/README.md)):

```sh
node scripts/study.mjs run security-governor --jobs 1 | node scripts/defensive-policy.mjs security-governor
```

## Overview

**Purpose and falsification.** Can delayed receipts guide admission more
profitably than a fixed quota without exhausting a security budget? A quiet
case queue with increasing latent debt, worse paired value under feedback,
or failure on a new topology counts against the corresponding claim. All
inputs and prices are illustrative; this is not a production controller.

**Entities, state and scales.** Extend [The Agent Arms Race](agent-arms-race.md)
without replacing its recipe. Harbor's product teams share an approval pool,
response desk, inference account, general runners, accelerators and six weekday
release slots. One tick is a day, starting Friday. Changes have stable request
IDs and value 1–3; conditions carry Marketplace severity 1–4. Stock increases
on introduction and decreases only on successful deployed repair, not on
report, approval, or a passing check. The envelope limits the **sum of open
severities**; pressure and containment additionally affect exposure-days.

**Scheduling.** Start empty with 28 warm-up days. Apply an intervention for
98 days, then observe 56 days of ordinary demand with the controller still
enabled. Decide on prior receipts, enforce matured decisions, generate requests,
serve the Friday desk, review, dispatch Actions, release, score and collect
telemetry. Restrictions do not cancel running work. No drain at cutoff.

## Design concepts and decisions

Separate an offline scorer from the operational observation stream. A
controller may see reported counts, releases, independent sign-offs, resource
and queue measurements, never whether a repair actually worked. The offline
benchmark alone substitutes true debt. Randomness is addressed by seed,
request ID and event, not policy call order. Ask the player to predict when
the budget runs out, delegate admission, and replay the same calendar.

## Details

**Initialization and inputs.** Use the [registered recipe](../../public/cracktro/studies/security-governor.json)
and [worker](../../public/cracktro/studies/security-governor.js), including a
no-op and the original fortnightly investment rule with seven days to install.
Match by enterprise seed within each demand scenario. Run an additional
benign panel suppressing only introductions. Score the entire fixed sample;
no stopping on favorable outcomes. Use paired seed-level differences and
descriptive normal intervals (small samples, not significance tests).
Freeze the hill-climb winner before distinct validation and adverse populations.

**Submodels and endpoints.** Compare late risk drift, accumulated excess,
longest violation, post-shock return, throughput, unserved requests and total
spend. Require productive delivery as well as bounded debt. Sweep admission,
refine empirical crossings and vary measurement delays. A finite trajectory
can refute a budget guarantee but cannot prove asymptotic stability.

Run `npm run build`, `node scripts/study.mjs run security-governor --jobs 2`
and `node scripts/security-governor.mjs`. Play the
[interactive replay](../../public/cracktro/deck/com-security-governor.js).

## Protocol and clocks

The [plant](../../src/engine/ecosystem/agent-arms-race.js) still uses the
Runner Commons scheduler, the Friday response desk, Marketplace condition
traits, and Agent Arms Race's event-addressed development, repair and check
draws. With no governor the original 84-day API, worker, recipe and archived
observations are unchanged. The new study uses the same initial defensive
setup as Adaptive (50% adoption, independent verification, authority 5).
It replaces the offer schedule **for every arm**, not just the treatment.
Two automated requests arrive per calendar day plus two human requests per
staffed day. Each 28-day cycle in the intervention adds six automated offers
on its first ten days. Seed 7 has 604 automated offers, irrespective of policy.
The two product accounts are logical partitions of one shared repository and
runner fleet, not two independent towns. Hub demand splits 75:25 in expectation;
distributed splits 50:50 and also changes the common-error domain and growth
law inherited from the race. Each day's automated offers form groups of one
root and up to two children. The fan-out cap applies only to children;
human offers do not shift the groups. Team, complexity, price, pressure, incidents
and automation offers never depend on a controller's random draw count.

1. At the start of day *d*, mature prior orders. Read the latest 14 retained
   daily receipts available by *d*; even zero latency sees at most yesterday.
   Proposals are processed in enterprise, organization, repository, workflow,
   agent order. Within a scope registration order breaks ties. A conflicting
   lower proposal or invalid grant is denied, an outstanding change, commitment
   or insufficient credit defers, and required but absent/stale evidence gives
   unknown. No implicit retry: the next sample must justify another action.
   Shadow proposals neither change the plant nor consume credits.
2. The [governance clock](../../src/engine/governance.js) records the source
   observation, controller memory, principal, binding authority and objective.
   It charges accepted orders at proposal, including unfinished orders at
   cutoff. The measured result is the observed flow **on activation day**,
   not the causal effect. Estimate the latter only by matched replays.
3. Credits reset to 24 each day. Switching, leases and inference share that
   account; a reservation blocks development spending, not other defense.
   One extra general runner costs one credit per day after provisioning plus
   the normal capacity and service charges. A desk transfer removes three
   review units and adds three desk turns per reviewer actually present and
   transferred. Level 2 allows holds but not new agent repair proposals,
   even if the agent initially had a higher grant. Resizing drains
   existing work. Dispatch and verification ceilings cannot create workers.
   Release holds retain queued changes and repairs. The legacy Adaptive rule
   still pays four to invest every 14 days after a seven-day lag, can hire
   and expand the fleet and is charged actual staff and capacity days; equal
   daily credit ceilings **do not mean equal total expenditures**.
4. At cutoff every condition occupies exactly one stage: never positively
   detected, open report awaiting resolution, authorized/pending repair,
   attempted repair awaiting clearance or deployment, or residual after an
   unsuccessful/dismissed case. Cumulative unique discoveries also include
   already eliminated conditions. A verification retry retains the condition.
   Ages are under 7, 7–27 and 28+ days. A mistaken independent sign-off is a
   receipt, not a verified recovery. Only actual independently checked fixes
   deployed against real conditions increment `verified`.

### Decisions and imperfect measurements

[Controller definitions](../../src/engine/ecosystem/security-governor.js)
are separate from the plant. The Blind Investigator collector applies 95%
coverage, 95% sampling, 10% uncertain records, two-day lag and 21-day retention.
An incident can simultaneously drop all feeds and a runner. Age above 14 days
is stale. Missing estimates are −1, not zero. The risk proxy uses the larger
of confirmed open cases and 0.26 per delivered change less 0.9 per independent
sign-off, times 2.5 severity. These are assumed priors, not observed labels.
The moving average gives the latest sample weight 0.35 (0.12 if uncertain);
a discrepancy over five points flags a possible change. Runway divides
remaining budget by positive window drift, otherwise no crossing is projected.
The same window estimates alert, introduction, sign-off and compute rates.
Headroom is recent service divided into nominal current supply, not a promise
of capacity for a particular compatible job. The offline benchmark substitutes
the previous true debt for this estimate with complete, zero-lag receipts.
It does not know future events or optimize the whole path.

| Rule | Decision under the same daily funding ceiling |
| --- | --- |
| Open / Adaptive | No new throttles / original receipt-based investment |
| Fixed | Three automatic reviews per staffed day, 45% scan allowance, two verification slots |
| Threshold | Close at 75% of budget, reopen below three quarters of that target |
| AIMD | Add one below target, halve above; round down |
| PI | Half quota plus proportional normalized error (gain 6) and integral (0.4); reject windup into a saturated bound |
| Buckets | Refill risk from estimated recovery plus 0.1/day, compute by 20/day; subtract observed automated claims and inference; spread remaining tokens over the next interval |
| Backpressure | Reduce admission with defensive and release backlog, allow one unit of opposing review pressure |
| Forecast | Recompute a 14-day constant-admission plan from the provisioning forecast's empirical demand paths; maximize predicted releases less four times terminal target excess and switching distance |
| Hybrid | Forecast plus enterprise admission stop at estimated budget, change-triggered release hold, queue priority, credit reservation, capacity and slower staffing controls |
| Delegated | Hybrid with alternating first claims, per-team caps under local backlog, idle-share reclamation and a smaller concurrent development window |

The workflow samples every four days, implementation takes one day and
commitment lasts four days. Organization allocation samples weekly and desk
transfers every 28 days. See `exportGovernor()` for exact actuator bounds,
delays, minimum commitments and switching prices. Hard bounds apply to
**actions**, not the future stock: overshoot remains possible. Buckets govern
future proposals, not retroactive debits. Detection, authorization, running,
deployment and discovery have separate clocks.

### Reproduction and scoring

The [analysis](../../scripts/security-governor.mjs) retains per-seed outcomes
in the [archive](security-governor-results.json), including benign replays,
and reports whole-seed paired differences against the first arm. Normal
intervals use 1.96 sample standard errors. Read time windows separately:
`transientRate` covers intervention days; late measures use the final 28.
`within` requires zero excess days. `productive` requires at least two daily
deliveries and 0.25 automated admissions per day in that late window.
`returned` requires productivity and a final 14 days inside budget, including
those that never left; `settling` counts recovery days through the last
breach, with 57 denoting right-censoring or nonproductivity. Do not average
this sentinel as an uncensored time. A near-boundary sample is not a proof.
Flag growth over seven points in 28 days, aggregate runner saturation at 80%,
and four admission reversals as separate, possibly overlapping diagnostics.
`quietGrowth` additionally requires mean defense queue at most ten. Count a
warning 8–21 days before first breach for runway at most 28 or queue above
12. These are descriptive hits, not calibrated predictors.

`deferred` is outstanding unadmitted automation, `rejected` suppressed
campaign/child offers, `displaced` blocked dispatch attempts, starvation age
the oldest unreviewed request. Inversions count change starts ahead of older
pending repairs. Fairness is Jain's index of each team's delivered fraction
of offered automation (zero for no service). Interruptions count days mixing
human service and outstanding approvals; fatigue is a staffed day exhausting
all review attention. Both are proxies, not clinical measurements.

Hill climb starts from Hybrid and tries up to nine neighbors (seed 946) on
eight hub enterprises (941). Utility is delivered value less spend/20,
excess/5, one per switch, deferred/3, rejected and a 250 penalty for failed
late productivity. Report the nondominated set on value, excess, spend,
fairness and overhead as well. Freeze parameters before validation (942)
and a larger distributed adverse population (943). Independently run
`node scripts/study.mjs forecast governor --jobs 2` or replay
`node scripts/study.mjs forecast --replay spec/empirical/forecast/v1/governor.json --case 0`.
The [stress archive](forecast/v1/governor.json) preserves all paths:
six new Monte Carlo blocks, regional outages, two-week provisioning, uncertain
reliability and demand bias, matched contrasts and mixed finite differences.
The scenario panel separately exercises a ramp, concurrency step, cheaper
inference, incidents, temporary staffing and runner shortages, extra holidays,
observation outage, repeated shocks and overlapping campaigns. Weekends
already remove human review and release capacity.

### Research interpretation and portability

| Foundation | Assumption exercised or deliberately relaxed |
| --- | --- |
| Hellerstein et al., *Feedback Control of Computing Systems*; Åström & Murray, *Feedback Systems* | Discrete sampling, dead time, saturation and anti-windup apply. No linear time-invariant plant or identified gain margin is assumed. |
| Chiu & Jain, *Analysis of the Increase and Decrease Algorithms for Congestion Avoidance*; Kelly et al., *Rate Control for Communication Networks* | Shared bottlenecks and multiplicative retreat motivate AIMD and fairness comparisons. Unequal service times, partial signals and nonconvex value preclude transferring convergence results. |
| Tassiulas & Ephremides, *Stability Properties of Constrained Queueing Systems*; Neely, *Stochastic Network Optimization* | Feasible service sets and queue drift motivate backpressure. Latent debt is not an observed queue; service and arrivals are neither stationary nor independent. No throughput-optimality claim. |
| Mayne et al., *Constrained Model Predictive Control: Stability and Optimality* | Replan from a finite horizon; no invariant terminal set, calibrated transition model or guarantee of recursive feasibility. |
| Google SRE, *Embracing Risk* and *Handling Overload* | Budget exhaustion motivates admission and capacity choices. Severity is a stock, not a rolling availability SLO; delayed recovery differs from error expiry. |
| Goodhart's law; Sterman, *Business Dynamics* | A visible queue can improve while undiscovered stock grows. Repeated decisions and delayed organizational investment can amplify shocks; test rather than assume equilibrium. |

**Portability, not integration.** In the control room export a JSON policy.
The generic contract accepts evidence, scope grants, integer actuator domains,
controller intervals, a credit ceiling and an objective. A future GH-AW/CAO
adapter could use UAS session receipts, detector/grader signals and claims as
inputs; admission, claim concurrency, continuation budgets, campaign pause,
safe-output review, cooldowns and enterprise allocations are candidate
outputs. The mapping is conceptual: no live workflow, credential, scheduler
or permissions changes. A portfolio would need its own receipt projection,
grant table, enforcement adapter and outcome measurement. No calibrated
exchange rate between these synthetic credits and production cost is implied.

## Observations · synthetic snapshot 2026-12-28

One illustrative replay: choose seed 7 in the control room. Hybrid on day
135 and Open on day 136 each show **two** defensive tasks, yet true debt is
101 and 266 points respectively. On day 182 Hybrid has delivered 415 changes
and has 139 points of debt, 449 deferred offers and no recent automated
admissions. Change to Fixed with quota 1: 196 and 194 changes by quarter,
20 automated admissions in the final window and no breach. Inject a surge
to compare the two policies against a new, matched Open counterfactual.
The slide's playable example town is illustrative, not another observation.

### Which feedback worked?

Means over eight matched seeds. The last column is admissions per **calendar**
day over the final 28 days, not the cap per staffed day. Zero violation days
is stricter than being under budget at cutoff.

| Arm | Delivered | Final debt | Days over | Switches | Late automated/day |
| --- | ---: | ---: | ---: | ---: | ---: |
| Open / Shadow | 665.1 | 312.3 | 79.8 | 0 | 2.53 |
| Adaptive | 710.3 | 376.5 | 90.8 | 12 | 2.00 |
| Fixed (3) | 593.4 | 265.9 | 54.0 | 3 | 1.83 |
| Threshold | 450.6 | 157.0 | 12.6 | 4 | 0 |
| AIMD | 455.8 | 160.1 | 13.1 | 5.1 | 0.004 |
| PI | 474.3 | 167.5 | 26.4 | 6 | 0.027 |
| Buckets | 511.4 | 218.5 | 29.4 | 15.9 | 1.43 |
| Backpressure | 542.8 | 238.0 | 34.9 | 19.5 | 1.65 |
| Forecast | 443.1 | 155.3 | 12.3 | 12 | 0.049 |
| Hybrid | 442.9 | 156.8 | 12.3 | 17.5 | 0.040 |
| Delegated | 447.4 | 156.6 | 5.6 | 21.3 | 0.071 |

The backpressure rule reverses admission 14.75 times on average and meets
the oscillation flag on all eight seeds. The forecast and hybrid rules
both miss the late productivity floor on all eight. Only Buckets returns
to the productive envelope even once among the registered arms (1/8).
The five-objective frontier does not separate these policies: **all** are
nondominated, including the observationally identical Open and Shadow.
Small differences in fairness and switch cost matter to that result.

### Answers and limits

1. **Admission.** Probe fixed caps 0, 2, 4, 6 and bisect any interval crossing
   50% breach-free frequency once at integer resolution. The added cap 1
   admits 129.5 automated requests on average out of 604, delivers 389.4
   changes and leaves 474.5 unadmitted. Cap 2 delivers 503.6 but only 3/8
   remain breach-free. Even cap 1 adds 25.6 points in the last four weeks.
   A quota constrains inflow to review, not the upstream backlog. Only one
   of eight at cap 1 also avoids the late growth flag (`bounded`). In the
   exploratory `year` extension, leave the intervention unchanged and
   lengthen recovery to 239 days. All eight runs of **both** cap 1 and
   Hybrid breach by day 365; mean final debts are 275.9 and 219.1.
2. **Early warning.** All eight Open runs breach. Projected exhaustion flags
   seven beforehand versus three for queue depth. Five have quiet late
   growth. This does not establish specificity: in matched benign enterprises
   the introduction prior penalizes safe work and Hybrid ships 379.9 versus
   751.1 for Open. The complete-receipt, true-debt benchmark gains 19.8
   deliveries over Hybrid (paired 95% interval −18.7 to 58.2); the sign is
   unresolved. Better calibration and evidence of absence matter.
3. **Throttle or defend.** Under independent compound stress, reducing
   quota 3→2 changes excess by −716 point-days; reducing two verification
   slots to one, scan allocation 45→25%, or elasticity 1→0 changes it by
   +496, +746, +101 respectively. All intervals span zero; no reliable
   ranking of these marginal moves or their interactions. The impulse to
   buy more defense when queues grow is not enough: original Adaptive
   delivers more but spends 8,146 vs 6,339 and increases mean debt. In the
   exploratory `response` comparison at cap 2, reserving six credits, giving
   defense five days' priority and leasing one extra general runner changes
   excess by +193 (−246 to 631) and adds 344 cost units. Cutting the cap to
   one instead removes 833 excess point-days (174 to 1,491) but forgoes
   114 deliveries. Under this workload, adding general capacity is not
   a substitute for controlling introduction; this does not identify when
   buying specialized verification would be preferable.
4. **Latency.** Breach-free counts on the first four matched seeds at
   configured 0/2/7/14 days respectively: Threshold 4/4/3/3, AIMD 4/3/3/3,
   PI 3/3/3/3, Buckets 0/0/0/1, Forecast 4/4/4/3, Hybrid 4/4/4/4.
   Open, Adaptive, Fixed (3) and Backpressure: 0/0/0/0. Only Buckets at
   14 has even one productive return. No universal delay margin; a stale
   receipt can freeze an existing restriction. Adaptive uses its own
   original receipts, not this delayed collector.
5. **Local authority.** Delegation reclaims 25.4 slots on average. Against
   Hybrid it ships +4.5 (−1.5 to 10.5) and changes excess by −505
   (−1,562 to 551), but fairness falls by 0.092 (−0.113 to −0.072).
   Equal turns are not proportional to unequal offered demand. The treatment
   bundles scheduling with local quotas, not an isolated authority effect.
6. **Economics.** Against Open, Hybrid saves 959 total cost units
   (774 to 1,143) and 5,770 excess point-days (4,074 to 7,467), but loses
   222 deliveries (182 to 262) and 448 value units (367 to 529). These are
   trade-offs, not dollars or a guarantee of compliance. Even the simpler
   Threshold ships more at lower cost than Hybrid on this panel.
7. **Transfer.** Hill climbing selects quota 5, target 75%, scan allocation
   45%, cooldown 7. Validation utility −37.6 trails Threshold's 131.3; both
   stay inside the budget on 5/8 seeds. On larger distributed enterprises
   neither they nor untuned Hybrid stay inside on any seed. Multiple inputs
   shift together. Independent stress has three breaches in six blocks;
   mean excess 1,286 vs median 119 shows why the tail should be inspected
   before translating any policy. As a follow-up, cap 1 (not part of
   selection) keeps all eight validation runs inside budget, seven productive,
   but all eight adverse runs breach. Those larger towns also have twice
   the human intake; reducing automated intake alone cannot bound total risk.
