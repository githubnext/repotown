# ODD and ODD+D: Enterprise Actions capacity and resource economics

**Purpose.** Who should own, pay for and share Actions capacity when an
enterprise's organizations adopt agentic workflows (AW) at different rates?
This study extends the [Actions kernel](actions.md), the
[Runner Commons](actions.md#oddd-who-gets-the-next-runner) and
[runner provisioning](runner-provisioning.md). It adds no scheduler,
provisioning engine, organization model or experiment framework. All results
are synthetic. Prices are arbitrary credits, not GitHub pricing.

```sh
npm run build
node scripts/study.mjs run enterprise-capacity --jobs 2
node scripts/enterprise-capacity.mjs > enterprise-results.json
node --test test/action-enterprise.test.mjs test/empirical-enterprise-capacity.test.mjs
```

## Entities and hierarchy

An opt-in `config.enterprise` block on `createActionRuntime` adds the
hierarchy. Omit it and the runtime, its snapshots and its metrics are
unchanged. People, organizations, teams, repositories and their owners
come from the existing [portfolio governance](../portfolio-governance.md)
directory. No second organization model is used.

```js
createActionRuntime({
  policy: "fifo",
  enterprise: {
    id: "acme",
    billing: { quantum: 60, rates: { standard: 1, gpu: 8 } },   // credits per minute
    chargeback: { model: "showback", rates: { "self-hosted": .4 } },
    runnerGroups: [
      { id: "commons", owner: "enterprise", organizations: "all" },
      { id: "gpu-runners", owner: "enterprise", organizations: ["research", "data"] },
      { id: "payments-fleet", owner: "payments", repositories: ["payments/api"] },
    ],
    budgets: [{ id: "research", scope: "organization", target: "research", limit: 300, stop: true }],
    teams: { "payments/api": "payments-core" },
    infrastructure: [{ id: "registry", operators: ["central-ops"], outages: [] }],
    experimental: true,                     // required for any hypothetical policy
    policies: { reservations: [], caps: [], shareBy: "repository" },
  },
  pools: [
    { id: "hosted", kind: "hosted", capacity: 6, labels: ["ubuntu-latest"] },
    { id: "gpu", kind: "larger", capacity: 2, gpu: 1, labels: ["gpu"], group: "gpu-runners" },
    { id: "fleet", kind: "persistent", capacity: 8, labels: ["fleet"], group: "commons",
      operators: ["central-ops"], dependencies: ["registry"] },
  ],
});
```

| Entity | Owner | Notes |
|---|---|---|
| Enterprise | enterprise owners | Holds enterprise runner groups, budgets and policies |
| Organization | organization owners | Owns organization runner groups and organization-owned fleets |
| Team | organization | Attribution only; budgets may target a team |
| Repository | organization | Workflows, triggers and `runs-on` labels |
| Runner group | enterprise or one organization | Access lists for organizations, repositories and workflows |
| Runner pool | GitHub (hosted, larger) or operators (self-hosted) | `hardwareClass`, capacity and dependencies |
| Shared dependency | operators | An outage takes dependent self-hosted pools offline |

Standard GitHub-hosted runners join no group. Larger and self-hosted pools
are placed in a group. An organization group cannot be shared with other
organizations. A pool in an organization group must belong to that
organization. GitHub-hosted pools cannot have operators.

## Three control planes

Every change goes through `actionsConsole(runtime, directory)`. It checks
the actor's plane, writes an audit row (allowed, denied or invalid) and only
then calls the kernel. NPC administrators (`npcAdministrator`) read the same
`enterpriseView` dashboard and call the same console. They cannot reach the
kernel directly. `planes(directory, runtime)(actor)` hides controls an actor
cannot use.

| Plane | Who | Controls | GitHub feature? |
|---|---|---|---|
| Workflow author | write access to the repository | `register` (triggers, concurrency, cancellation, matrix, `runs-on`, `needs`), `dispatch`, `cancel`, `rerun` | yes |
| Administrator | enterprise owners; organization owners for their own groups, budgets and repositories | `group`, `access`, `assign`, `budget` (alerts, stop usage), `disable` | yes |
| Administrator (experimental) | enterprise owners only | `reservation`, `share`, `cap`, `chargeback` | **no, hypothetical** |
| Infrastructure operator | listed `operators` of a self-hosted pool or dependency | `resize`, `online`, `tune` (warm, min, max, idle expiry, cooldown) | yes, for self-hosted and ARC |

A workflow author can only choose labels inside groups that already admit the
repository. A job whose only matching pools are in groups that do not admit it
stays queued, as on GitHub, and counts a `violations` row. Agents and apps
cannot set budgets or policies. GitHub-hosted capacity, image start time and
assignment order are environment parameters (`ENVIRONMENT`), not player
controls. The console denies `resize`, `online` and `tune` for hosted and
larger pools.

### Phase 3 and 4 control audit

| Control | Phase | Plane after audit |
|---|---|---|
| Scheduler `policy`, `weights`, `ageSeconds`, `backfillSeconds`, `reserve` | 3 | Environment or hypothetical research knob. No customer setting. |
| Runner Commons dispatch change, agent limit, GPU reservation | 3 | Experimental administrator policies (the exercise already labels them). The agent limit is an author change. |
| Runner Commons capacity purchase | 3 | Operator (self-hosted) |
| `provisioning.policy`, warm, up and down on self-hosted pools | 4 | Operator. The Monday Morning Surge now says the player operates the self-hosted fleets. |
| Elastic Linux pool in the Runner Commons workload | 4 | Was implicitly GitHub-hosted. It is now `kind: "persistent"`, so autoscaling it is an operator action. The provisioning results in the [panel](runner-provisioning.md) do not change. |
| Hosted concurrency (`hostedLimit`) | 3 | Environment |

## Process and economic flows

Each runner grant is attributed exactly once in an **append-only ledger**
(`inspect().ledger`):

* enterprise, organization, team and repository;
* workflow, job attempt and agentic session;
* pool, hardware class and kind;
* outcome: success, failure, cancelled or **superseded** (cancelled by a
  concurrency group or by newer work).

The ledger keeps two flows apart:

* **Billing** follows GitHub's semantics: only GitHub-hosted and larger
  runners bill, per started `quantum` of execution, at `billing.rates` per
  minute by hardware class. Self-hosted runners bill nothing.
* **Chargeback or showback** is an internal model (hypothetical). Each pool's
  online runner-seconds cost `chargeback.rates` per minute. Consumers are
  charged for their use. Pool owners, or the enterprise for central pools,
  absorb idle capacity. The allocation sums to the total internal cost.

Budgets apply to enterprise, organization, team or repository scope. With
`stop: true`, an exhausted budget holds **new** billable grants in phase
`budget`. It never preempts running work, so the final grant may overshoot.
Alerts fire at 75%, 90% and 100%. Forecasts extrapolate the spend rate.
Budget periods and resets are not modelled. Raising a limit clears the
exhaustion. An `opportunity` ledger counts eligible seconds spent waiting
behind budget, policy and reservation gates. `contention` records which
organization held the runner another was waiting for.

## ODD+D: administrator decisions

| Decision maker | Objective | Information | Authority | Incentive |
|---|---|---|---|---|
| Enterprise owner (player or NPC) | Delivery, critical deadlines, budget, fairness | `enterpriseView`: topology, groups, utilization, queues, budgets and forecasts, attribution, violations, contention | All administrator controls, including experimental ones | Enterprise budget |
| Organization owner (NPC playbook) | Own organization's delivery | Same view | Own groups, budgets and repositories | Own budget. The playbook raises its own budget once by 25% above 90% use. Enterprise budgets still bind. |
| Workflow author (NPC) | Merge changes | Own runs and, under chargeback, own charge share | Author plane | Under `chargeback`, every 15 minutes an organization over its demand share cuts agent fan-out by `elasticity`. This is an **assumed** response. |
| Operator (`central-ops`, `<org>-ops`) | Keep fleets healthy | Pool and dependency state | Operator plane for their pools | Not modelled beyond agreed expansions |

Administrator response to chargeback is not modelled. No decision reads
future arrivals, sampled durations or outages.

## Experimental policies versus GitHub capabilities

| Policy | GitHub today | In this model |
|---|---|---|
| Enterprise and organization runner groups, repository and workflow access | Native | `group`, `access` |
| Spending budgets with alerts and stop usage | Native | `budget` |
| Disable Actions for organizations or repositories | Native | `disable` |
| Self-hosted fleet size, ARC min and max runners | Native (self-hosted) | `resize`, `tune` |
| Dedicated versus shared runner groups | Native, by configuration | `infrastructure: "dedicated"` |
| Capacity reservation for one organization | **Hypothetical** | `reservation` |
| Fair share by organization or team | **Hypothetical** | `share` |
| Per-organization hardware caps | **Hypothetical** | `cap` |
| Internal chargeback and showback | **Hypothetical** (FinOps practice, not a GitHub feature) | `chargeback` |
| Budgets on a chargeback basis | **Hypothetical** | `budget.basis = "chargeback"` |

The kernel rejects any hypothetical policy unless `enterprise.experimental`
is `true`.

## Experiment: `enterprise-capacity`

[Workload](../../public/cracktro/studies/enterprise-workload.js) ·
[recipe](../../public/cracktro/studies/enterprise-capacity.json) ·
[worker](../../public/cracktro/studies/enterprise-capacity.js) ·
[panel](../../scripts/enterprise-capacity.mjs) ·
[results](enterprise-capacity-results.json) ·
[interactive comparison](https://githubnext.github.io/repotown/cracktro/#com-enterprise-capacity)

Each organization has three repositories with CI (build then a two-shard
test, cancel-in-progress concurrency), lint, GPU verification and AW agent
sessions (three-shard matrix). Adopting repositories also register an
hourly sweep, at minute 0 when schedules are correlated and staggered
otherwise. Offers come from one seed stream per offer. Every policy in a
regime sees identical offers, payloads, quality draws and dependency outages.
The test suite checks this pairing. Policies are console commands issued at
t = 0.

**Regimes** vary organization count and heterogeneity, workload mix,
adoption (steady or ramping), correlated schedules, fleet size, GPU scarcity,
provisioning latency, review capacity and topology:

| Regime | Change from steady |
|---|---|
| `steady` | Four organizations, 30% adoption, staggered sweeps |
| `correlated` | Sweeps at minute 0 |
| `adoption` | Enterprise-wide AW ramp, correlated sweeps |
| `scarce` | One GPU runner, 1.6× GPU demand |
| `review` | 80% adoption, more runners, review takes 2.2× as long |
| `latency` | 360 s self-hosted startup |
| `transfer` | Five different organizations and a different critical unit |

**Policies.** `shared`, `dedicated` (per-organization groups with 25%
headroom), `org-owned` (elastic fleets each organization operates),
`reserved`, `org-fair`, `gpu-cap`, `gpu-dedicated`, `chargeback` and budget
allocations `budget-historical`, `budget-equal` and `budget-pooled`. The
panel adds `expanded`, which doubles the shared fleet.

**Metrics.** These include:

* delivered value and cost per accepted objective (billing plus showback);
* utilization and idle seconds of self-hosted fleets;
* p95 queue latency and critical-organization deadline misses (critical CI
  runs taking more than 7 minutes);
* exhausted budgets, interference and opportunity seconds;
* Jain's index, worst organization delivery ratio, growing organization ratio
  and DRF balance;
* GPU waits and starvation;
* review and integration queues, interruptions, rework, debt and incidents.

`organizations` reports per-organization rows. The panel reports
enterprise means, per-organization distributions and paired differences
against `shared`. It flags policies that raise enterprise value while one
organization loses more than 0.1 of its delivery ratio. It also gives a
Pareto frontier over cost per accepted objective, value, worst-organization
ratio (fairness) and critical misses (resilience).

## Results (synthetic, 6 paired seeds)

The 2026-12-28 replay after merging `c8f8a611` (Node 26.15.1,
Cracktro 0.16.0) reproduced all seven regimes, 12 policies and six seeds
to the precision shown here. The separate catalog run (seeds 41–43)
averaged 15 late Payments runs with shared capacity and 3 with dedicated
groups. The slide replays only seed 41 (13 vs 4). Both fleet size and
access change, so this does not isolate the effect of dedicated access.

`node scripts/enterprise-capacity.mjs` (12 arms × 7 regimes × seeds 151–156)
writes [`enterprise-capacity-results.json`](enterprise-capacity-results.json).
These estimates are exploratory outcomes of the synthetic model, not
calibrated predictions. Differences are paired against `shared`, with 95%
intervals.

| Hypothesis | Verdict | Key paired estimate |
|---|---|---|
| Shared infrastructure improves utilization but increases interference | supported | dedicated − shared (steady): utilization −0.15 [−0.17, −0.14], interference −24.0k s [−35.9k, −12.0k] |
| Dedicated capacity protects critical work at higher cost | supported | dedicated − shared (adoption): critical misses −9.5 [−16.2, −2.8], infrastructure +92; reserve alone −4.8 [−8.7, −1.0] |
| Correlated AW schedules undermine multiplexing | inconclusive | correlated − steady p95 wait +15 [−11, +41] s, misses +4.2 [−1.5, +9.8] |
| Historical budgets disadvantage growing teams | supported (small) | historical − equal growth ratio −0.011 [−0.020, −0.002] |
| Specialized pools become enterprise bottlenecks | supported for GPU work | scarce − steady GPU wait +34k s [+19k, +50k]; enterprise critical misses −1.0 [−2.0, +0.0] do not rise |
| Chargeback changes behavior | supported for authors only | +22 author changes [+19, +25], utilization −0.07, billed cost unchanged; administrator responses are not modelled |
| AW adoption migrates bottlenecks to review | inconclusive | expanding 2× under review saturation: value +5.5 [−0.5, +11.5], review queue +1.7; mean review queue 6 (steady) vs 132 (review regime) |

Under rapid adoption (`adoption` regime), arm means were:

| Arm | Value | Cost / accepted | Worst org ratio | Critical misses | Utilization |
|---|---:|---:|---:|---:|---:|
| shared | 771 | 7.20 | 0.57 | 15.2 | 0.89 |
| dedicated | 811 | 7.42 | 0.52 | 5.7 | 0.73 |
| reserved | 776 | 7.21 | 0.55 | 10.3 | 0.87 |
| org-fair | 808 | 6.90 | 0.56 | 5.7 | 0.89 |
| org-owned | 872 | 7.33 | 0.60 | 2.0 | 0.69 |
| chargeback | 839 | 6.60 | 0.59 | 9.0 | 0.82 |
| budget-historical | 654 | 4.47 | 0.35 | 15.2 | 0.89 |
| budget-pooled | 650 | 5.55 | 0.46 | 15.2 | 0.89 |
| expanded | 887 | 7.98 | 0.62 | 0.8 | 0.57 |

In the `review` regime every arm delivers 566–593 value. Doubling the fleet
(`expanded`) raises cost per accepted objective from 11.4 to 16.1. The Pareto
set over cost per accepted objective, value, worst organization and critical
misses holds most arms in each regime, so each policy is a trade-off rather
than a dominant choice. In `adoption` the non-dominated arms are org-fair,
org-owned, chargeback, the three budget splits and expanded. `shared` is
non-dominated only in `scarce`. At the 0.1 ratio threshold, no arm raised
enterprise value while disproportionately harming any organization. Per-
organization distributions for every arm and regime are in the JSON.

## Empirical calibration

[`scripts/empirical/enterprise-capacity.mjs`](../../scripts/empirical/enterprise-capacity.mjs)
wraps the [Runner Commons calibration](runner-commons-calibration.md). It
takes an **authorized** panel with these inputs:

* the repository→organization→team directory;
* runner group configuration;
* enhanced billing usage rows (quantity, gross, net, SKU);
* job attempts;
* ARC metrics and runner lifecycle events;
* schedules and durations;
* GH-AW UAS/CAO lineage, with normalized `agentUsage` only when lineage is
  authorized.

It fits per-organization arrival rate, dispersion, scheduled and
top-of-hour shares, AW share, consumption by SKU and cross-organization
hourly correlation. It holds out **whole organizations** (every repository
they own) and **future periods** (after `cutoff`), and validates both
against the training distribution. Every source keeps its provenance label.
The output lists what is **observable** (configuration, billing, job
metadata, self-hosted and ARC telemetry, authorized lineage) and what is
**not** (hosted fleet capacity, provisioning and assignment order,
internal chargeback, author intent). Net billing is reported apart from
included usage. No production data was used here.

## Gameplay

**The Enterprise Commons** opens from the `enterprise-capacity` study. You
are the enterprise owner of acme, with a limited allowance. Payments is
critical, research is growing and GPU-hungry, platform adopts AW heavily
and the GPU pool is scarce. Your controls are the administrator plane:

* infrastructure ownership (shared, dedicated or organization-owned);
* `gpu-runners` access;
* organization budgets;
* experimental reservation, fair share and GPU cap, labelled hypothetical;
* a request for more runners, which `central-ops` or the organization
  operators carry out.

Results show the objectives, a per-organization table, pools, group access,
budgets, contention and the control-plane audit.

* **The Review Ceiling** adds agents until review saturates. Predict the
  value gain from more runners before you see it.
* **Transfer** replays the same controls on an unseen five-organization
  topology.

## Verification

`test/action-enterprise.test.mjs` checks:

* administrative authorization and isolation between planes, actors and
  organizations, with denied commands never reaching the kernel;
* runner group access enforcement;
* ledger conservation and detection of duplicate billing (`verifyLedger`,
  also run on every study observation and in `runtime.check()`);
* budget stop without preemption;
* experimental labelling;
* NPC administrators acting through the console;
* deterministic snapshot replay;
* unchanged legacy towns;
* paired offers;
* that the exercise needs administrator decisions.

The existing Actions, provisioning, study and formal-model tests run
unchanged.

## Simplifications

* Organization owners cannot narrow access on enterprise-shared groups.
* Larger-runner maximum concurrency is an environment parameter.
* Budget periods, resets, included minutes and discounts are not simulated
  (calibration reports them).
* The chargeback author response is an assumption. The study tests its
  consequences, not whether people respond. Cutting agent fan-out raises
  findings by `qualityLoss`.
* Administrators do not respond to chargeback.
* Review is the [Runner Commons](actions.md) delivery observer, one
  reviewer per organization.

References: [runner groups](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/manage-access),
[ARC](https://docs.github.com/en/actions/concepts/runners/actions-runner-controller),
[GitHub billing](https://docs.github.com/en/billing),
[FinOps Framework](https://www.finops.org/framework/),
[Dominant Resource Fairness](https://www.usenix.org/conference/nsdi11/dominant-resource-fairness-fair-allocation-multiple-resource-types).
