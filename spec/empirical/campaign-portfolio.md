# The Campaign Portfolio

[Studies](https://githubnext.github.io/repotown/studies.html#campaign-portfolio) ·
[Cracktro](https://githubnext.github.io/repotown/cracktro/#com-campaign-portfolio) ·
[worker](../../public/cracktro/studies/campaign-portfolio.js) ·
[recipe](../../public/cracktro/studies/campaign-portfolio.json)

## Overview

**Purpose and patterns.** Does coordinated admission beat independent dispatch on
the same synthetic enterprise? A negative paired change in value, more unresolved
alerts, worse outages or less product work for the bottom decile counts against
the case. A worker success, issue or proposal is not a delivery.

**Entities, state and scales.** Five repositories per product team; the existing
ownership model supplies two engineers per team and takes platform staffing from
that workforce. Campaign installations, teams, runners, versioned dependencies,
issues, diagnostics, recommendations and adoption receipts interact for 4, 4, 5
weeks per fiscal quarter. One study step closes one month. Credits, runner hours,
engineering hours, delivered changes, alert stock and exposure hours remain separate.

**Processes and scheduling.** Apply due callbacks, ownership changes and shocks.
Release dependencies, generate maintenance demand and project evidence. Dispatch
through CAO and Actions. Queue manual fallback and adoption work. Serve the existing
engineering queues and use spare time for product work. A callback waits at least
one week. Closing intake leaves outstanding reviews, CI, incidents and liability
in the experiment. Compare intervention and recovery, not just the last launch.

## Design concepts

**Decisions and emergence.** Controllers see delayed, selectively observed demand
and feedback, not the evaluator's installed versions or future outcomes. The
diagnostic oracle lifts observation restrictions only. Local subscriptions do not
pay a central orchestrator. Ownership can be held fixed when varying targeting.
Identical issue keys compete; one accepted resolution changes subsequent demand.
Shared validation and repair queues can turn individually useful campaigns into
substitutes. No pair-specific benefit multiplier is fitted.

## Details

**Initialization.** Start with installed workflows, a maintenance backlog, no
pending reviews and no learned rules. No burn-in. The human arm has no campaign
installations. Each seed is a separate enterprise. Exogenous tickets use seed,
repository and period, not the order of admission.

**Inputs.** All numerical rates and prices are synthetic. Primary comparison:
independent vs coordinated on 10 repositories for six months, seeds 7, 19, 41,
73, 101, 137, 163, 191. Fixed weekly budget 90, incremental sensitivity 30 per
campaign. Compare all eight subsets. Resample whole paired enterprises (1,000
percentile bootstrap draws); no optional stopping. Guardrails: do not increase
terminal alerts, incident count or reduce bottom-decile team product deliveries
relative to human service. Report violations separately. Do not deploy a winner.

**Submodels.** [Allocation](../../src/engine/campaign-allocation.js),
[adapters](../../src/engine/campaign-adapters.js), [host](../../src/engine/campaign-portfolio.js),
[ownership](../../src/engine/centralization.js), [learning](learning-dividend.md),
[common causes](monoculture.md), [observation](invisible-enterprise.md).
This is an offline mechanism study, not an estimate of GitHub performance.
