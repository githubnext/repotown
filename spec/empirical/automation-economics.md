# The Automation Tax: repository automation ODD + D

[Play](https://githubnext.github.io/repotown/automation-economics.html) ·
[Replay slide](https://githubnext.github.io/repotown/cracktro/#com-automation-economics) ·
[Worker](../../public/cracktro/studies/automation-economics.js) ·
[Recipe](../../public/cracktro/studies/automation-economics.json)

## Overview

In [long-horizon continuation](reconstructed-enterprise.md), the same economy
can also resume dated assets in an existing portfolio. The host supplies its
roster, repositories, deployment files, intake and clock. A weekly review
submits work to the host and listens for its service and push events; it
does not advance a second town or add Parcel's product stream. The greenfield
year and its accounting below use the original standalone clock.

**Purpose and patterns.** Does time saved by *accepted* automation survive a
year of upgrades and repairs? Compare delivered value, not the count of
installed files. An early break-even is not a guarantee of positive final
savings. A single profitable low-frequency trial refutes “never” in this
panel; no finite trial can establish it universally.

**Entities, state and scales.** Parcel has two developers (Mona and Ducky),
one installed app, two concurrent runner slots, a protected default branch
and a platform repository sharing the same people and runners. One step is
40 working hours per person. The [portfolio](../../src/engine/portfolio.js)
owns work, grants, CI, app leases, independent approvals, payroll and credits.
Each local asset is an Actions entry point for a task: a conventional job,
custom action, script, bot, tool, agentic workflow or reusable caller.
The [controller](../../src/engine/automation-economics.js) retains its
owner, expertise, configuration and implementation sizes, pinned dependencies,
coverage, documentation, receipts, confidence, open maintenance and cost ledger.
The platform team's template is built and maintained once, not once per caller.

**Processes and scheduling.** At a weekly boundary apply releases,
advisories and repository changes, choose investments, queue manual recovery,
recurring requests and two product changes, then run the existing scheduler.
Design or investigation precedes implementation. Workflow changes need CI,
an independent human review, applicable branch rules and a deployment slot.
Only a push of `.github/workflows/<id>.yml` to the repository default branch
activates a revision; a feature branch, rejected proposal or green check alone
does not. The prior revision serves until replacement or deletion. The
synthetic YAML describes the trigger and validation or reusable call; the
engine simulates work, not arbitrary shell commands or real GitHub writes.
Only work completed by the cutoff counts. Keep costs of unfinished attempts
and report outstanding requests and maintenance separately.

## Design concepts and ODD+D

**Decisions and emergence.** [Developer and maintainer playbooks](../../src/engine/playbooks/automation.js)
see past request counts, manual hours, reliability, age, recent use, security
notices, maintenance effort and outstanding minutes, not future requests or
outcomes. Manual keeps doing the work. Local, Agentic and Shared roll out their
respective technologies. Managed uses one agentic triage workflow to propose
repairs for itself or others. Hybrid uses a twelve-week forecast, can keep
rare work manual, consolidate release jobs, disable unreliable jobs, refactor,
delegate or retire. `capacity` bounds starts per week, not free labor.
The player chooses locally instead; the platform team maintains its own template.
An Issues-triggered AW needs a create-PR safe output, app access, runner and
credits. Neither the app nor the author can approve their own work. Failed or
rejected proposals leave the debt open. Human fallback is a new task, not a
retroactively successful run.

## Details

**Initialization.** Empty queues, no workflows or warm-up. Study policies
observe two weeks before investing. The player can invest at once. A matched
manual replay is the challenge baseline. Score one point per fulfilled duty
and ten per delivered product change. Compare seed 7 at week 52 on the slide;
the live town is a separate illustration.

**Inputs.** All workload, skill and economic settings are pedagogical, not
empirical estimates. Seed/week keys generate arrivals, product sizes and
external changes independently of policy. A release digest loses most of its
demand at midyear. The default weekly release and repository-change
probabilities are 16% and 12%. The standard agent run sampler supplies
stochastic failure and inference credits. Inspect `./repotown studies
describe automation-economics` and run `./repotown studies run
automation-economics --jobs 2`. Compare paired policies with
`./repotown studies compare RUN_ID --arm-a A --arm-b B` using the declared
arm names.

**Submodels.** Dependency releases affect only older pins. Restructuring,
permissions, handoffs, documentation, changed requirements, instruction
drift, latency and observed failed or incorrect results open attributed work.
Open minutes are principal in the CI region of [technical debt](../../src/engine/debt.js);
its quote adds investigation and repair time. A repair clears only its
captured backlog. Missing docs and unfamiliar owners take longer to investigate.
Unresolved faults plus incomplete tests increase run risk. Unanswered
changes increase manual fallback, extra validation, incorrect outcomes and
exposure (open security finding-weeks); permissions can preclude dispatch.
Failed or rejected outputs reduce confidence using the existing trust update.
Reusable callers share a weekly upstream failure draw. A performance
regression consumes longer leases. These are assumptions, not diagnoses.

The [economic contract](../../src/engine/economic-accounting.js) prices
portfolio service. Implementation includes design, validation and deployment;
operations include supervision, verification and inference. Maintenance
is paid service; open technical debt is not a payment. Asset status describes
the revision under development separately from the last operational head.
Retirement stops new work, not billing for service already consumed.

Each paid human slot costs $60. Each runner slot costs $2 by default, and
100 AI credits cost $1. Attribute existing service receipts once to the
beneficiary, including failed work. Do not add a second payroll, runner or
inference bill. Gross hours are manual effort plus one review per accepted
duty. Net hours subtract all automation human hours; dollar savings subtract
ownership cost from gross labor value. ROI divides this net value by positive
ownership cost. Neither released capacity nor hypothetical avoided wages are
sales or realized savings. A failed or rejected operation
requires a paid recovery handoff; redoing the original duty manually is
ordinary labor, not another automation charge. First break-even is the first week
with useful work and nonnegative savings. Reliability is nonfailed runs per
settled run, distinct from acceptance. Cost per outcome excludes rejected
outputs from the denominator. Missing rates and unobserved break-even use
−1, not zero. Maintenance share uses actual engineering hours. Hours spent
on upkeep when that actor had another eligible product offer are an opportunity-cost proxy, not
an additional expense. Use paired product delivery to check displacement.
Sustainability is the fraction of offered product work shipped by cutoff;
inspect debt and remaining work alongside it.

### Paired comparisons

Use the six recipe seeds for all 52 weeks, no optional stopping. Report
weekly mean lifecycle curves and nondominated mean cost (min), value (max)
and open debt (min). Compare low frequency, high churn/complexity under
limited capacity, and costly supervision with lower capability. Run two
additional ablations (Managed without delegation, Hybrid without retirement).
Bootstrap paired seed differences, 1,000 resamples, seed 921, percentile
95% intervals. These small synthetic blocks are descriptive, not calibrated
population effects. Bundled stresses do not identify individual causes.

### Refresh: isolate the weekly decision limit

On engine `84e69f2`, Node 26.15.1, all six catalog arms reproduced the
archived baseline's scalar means and break-even counts at stored precision.
The **new** sensitivity panel lowers `capacity` from two to one weekly
policy starts, without changing churn, complexity, labor or the two physical
runner slots. Shared-template maintenance is scheduled outside this limit.
The original multi-factor stresses and ablations below remain archived.

```sh
node scripts/build.mjs
node scripts/study.mjs run automation-economics --jobs 1
node scripts/automation-sensitivity.mjs automation-economics
```

Week 52 means on the same six seeds (two starts → one; JSON includes
seed pairs). Savings are dollars after ownership cost, not gross hours.

| Policy | Savings ($) | Maintenance h | Open debt h | Product changes |
|---|---:|---:|---:|---:|
| Manual | 0 → 0 | 0 → 0 | 0 → 0 | 93.3 → 93.3 |
| Local | 572 → −952 | 419.7 → 363.2 | 1.0 → 5.8 | 94.0 → 94.8 |
| Agentic | −43,305 → −33,143 | 740.7 → 540.2 | 4.3 → 21.5 | 71.8 → 77.7 |
| Shared | 9,115 → 8,006 | 317.8 → 275.2 | 0.7 → 4.2 | 96.8 → 97.7 |
| Managed | −11,236 → −11,729 | 404.0 → 312.7 | 8.5 → 17.7 | 87.7 → 87.2 |
| Hybrid | −2,965 → −3,927 | 180.3 → 183.5 | 0 → 0 | 91.5 → 90.5 |

Shared retained positive mean savings; Local crossed below zero despite
spending fewer hours on maintenance. Less recorded upkeep can mean more
work left open. This cutoff does not price future repayment.

### Results and limits

[Reproducible results](automation-economics-results.json) contain the four
blocks, contrasts and frontier membership. Each arm's `curves` follows the
top-level key order (cost, savings, delivered value), weeks 1–52.

| Baseline mean | Ownership ($) | Gross hours | Net hours | Product changes | Reached break-even |
|---|---:|---:|---:|---:|---:|
| Manual | 0 | 0 | 0 | 93.3 | N/A |
| Local | 37,418 | 633 | 18 | 94.0 | 4/6 |
| Agentic | 63,515 | 337 | −712 | 71.8 | 0/6 |
| Shared | 29,085 | 637 | 159 | 96.8 | 6/6 |
| Managed | 39,086 | 464 | −175 | 87.7 | 2/6 |
| Hybrid | 17,945 | 250 | −45 | 91.5 | 3/6 |

No rare-demand policy reached break-even within the year. Rolling out
Local everywhere changed delivery by +0.7 product changes against Manual
at baseline (paired interval −2.5 to +4), but by −21.5 under turbulence
(−26 to −17.7). Agentic saved 20 implementation hours **by construction**
but needed 321 more upkeep hours than Local. Shared saved 102 upkeep
hours on average while concentrating five callers on one template. Manual
and Shared formed the baseline frontier; only Manual remained under turbulence.

Against its human-repair ablation, Managed raised the share of product work
shipped by 6.1 percentage points under turbulence but lost 11.7 points in
the expensive block. Hybrid retirement improved savings by $14,749 under
turbulence ($12,469 to $17,595); its baseline interval included zero.
The horizon, synthetic incidence, two-person roster, assumed build effort
and common-template failure model all limit generalization. In particular,
bundled capability and supervision changes do not establish a threshold.

### Offline calibration

Pass a single, already authorized repository window to
[`observeAutomation`](../../scripts/empirical/automation.mjs). `repository`
is the full name. Supply chronological default-branch REST `commits` with
`files`, `pulls` enriched with files, `issues` with labels, `runs` with
individual attempts and optional `ownership` rows `{path, at, owners}` from
resolved historical CODEOWNERS snapshots. The adapter assigns local file
and actor numbers, preserves renames and distinguishes explicit owners
from commit authors. File removal is evidence of retirement, not proof the
task disappeared. Labels, manifest edits and bot authors are classification
proxies; missing history cannot establish absence.

Only with `authorized: true`, add [UAS arrays or CAO attempts](recovery-policy.md)
with optional `aic`, `purpose` (`execution` or `maintenance`) and `path` on
the `workflow.info` data or CAO record. Join by repository, run and attempt.
Conflicting costs fail; missing amounts remain unknown. The observed cost
is credits, never inferred human effort. Optional `minutesPerChange` produces
a separately labeled proxy for workflow modifications, not a timesheet.
No external data was used to fit these simulations.
