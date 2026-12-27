# Enterprise ODD+D: who does the work?

## Overview

**Purpose.** Compare how tool access changes specialization, coordination,
management, delivery and cost. This is a synthetic extension of the
[one-workforce portfolio](../portfolio.md), not an estimate of the effect
of AI on real workers. When portfolio calendars are configured, enterprise
management, onboarding and routine work use the same resident availability
and shared service slots as other portfolio work. Agents retain their own
availability; the configured on-call exception applies only to incident work.

Open `/portfolio.html?enterprise`. Locate Product Studio, run ten slots,
then inspect **Funding & decisions**. Compare requested vs. approved
investment, the staffing request and the time spent onboarding. Advance
again and look for Quality Lab. **Restart without AI** changes only tool
availability. Both arms offer the same work, execution methods, permissions,
budgets and contract. The same model runs
without the renderer:

```js
import town from "./src/engine/index.js";
for (const agents of [false, true]) {
  const input = town.enterprisePortfolio(42, agents);
  const sim = town.createPortfolio(input);
  sim.run(32);
  const s = sim.snapshot();
  console.log({ agents, ...sim.report(), division: town.portfolioMetrics(s).enterprise });
}
```

The [example](../../src/engine/enterprise-example.js) is a complete input
recipe. Use matched seeds and equal observation horizons. Include unfinished
work, rejected requests and lost contracts. A single replay illustrates a
mechanism, not an effect size.

## Entities, state and scales

- `enterprise.houses` are stable units. Each has `id`, `org`, `center`,
  `neighborhood`, `type`, `capacity`, `repositories`, optional `lead`,
  `links`, `objectives`, `rights`, `access`, `reporting` fraction and `cost`.
  Repeat types with different IDs. Set `open:false` to reserve a future
  house. Town Hall uses the existing branch building. Other houses share
  facility blocks by neighborhood, with a distinct 3D design per type.
  A service can appear on multiple
  islands; residents are drawn once, on the first home repository.
  A house is **not** a GitHub team. Use portfolio teams and repository
  grants for actual access. Use `team` or `candidates` on work to form
  cross-functional project rosters.
- A global `actors[].profile` names an `archetype`, `home`, optional
  `affiliations`, `reportsTo` (multiple managers allowed), `rights`,
  information `access`, `tools` and personal AI `budget`. List allowed
  activities as `responsibilities: {analyze: 0.4, implement: 0.6}`.
  Shares total at most one and favor under-served work, not guaranteed
  reservations. Omit to consider all assigned work. A single service slot
  covers management, a native lease, consultation, review or other work.
  External residents use attention but not internal headcount or salary.
- Inspect `town.enterprise` for the nine neighborhoods, 60 title priors,
  competencies and activities. Override `enterprise.archetypes[title]`
  or a resident's `profession`, `title`, `seniority`, `experience`,
  `competencies`, `proficiency`, `objectives`, `incentives`, `preferences`
  and `beliefs`. Experience, proficiency and individual skill priors take
  fixed values or uniform `[low, high]` ranges, keyed by seed, ID and trait.
  Skills and proficiency use 0–1. Role priors never grant rights. Learning
  changes the runtime profile, not the initial recipe. Repository knowledge,
  relationships and reputation remain in the portfolio community.
- `enterprise.centers[]` identifies a business `unit` and `org`, period
  `funding`, `headcount`, optional `frozen`, `infrastructure`, `tooling`
  and `github` costs. Monetary amounts are synthetic cost units; one unit
  per AIC in the example, not a dollar conversion. Numeric `period` is in slots.
  With an hourly portfolio clock, `period: {months: 3, startMonth: 2}`
  instead opens quarterly budgets in February, May, August and November.
  Use 1, 3 or 12 months; the fiscal year starts in January unless specified.
  `RepoTown.fiscalPeriod(now, startMonth)` takes simulation seconds and
  returns the starting year, one-based fiscal month and quarter, and next
  UTC boundaries in simulation seconds. Charge the initial partial period
  in full, then roll at the first slot starting on or after each boundary.
  Contract renewals keep the first `due` slot's UTC day and time, clamping
  to shorter months without moving the original anniversary.
  Each period charges active internal wages once (including idle staff),
  facilities and overhead. Pool payroll remains the separate existing
  service constraint; never add it to recurring costs. Mandatory expenses
  may overrun a revised envelope. Remaining funding is authorized minus
  actual minus outstanding commitments. Commitments carry across periods;
  unspent authorization does not accumulate.

## Scheduling and decisions

1. Admit arrivals. Account for recurring costs and due contracts, then
   deliver reports, allocate onboarding and management attention and consider
   proposals. `delay` defaults to one slot, plus one per full `span` of
   reports (default six). Demand includes only arrived work the designated
   manager can see, scaled down by the house's reporting fraction. Objectives
   travel down one reporting edge per delay. `incentives.local` favors home
   work, `enterprise` favors matching objectives and `cost` penalizes spend.
1. `enterprise.proposals` are explicit, one-shot interventions, not
   permission to invent commands. Specify `id`, `by`, `house`, `kind`,
   `trigger` (`demand`, `surplus`, `vacancy`, `overrun`), `threshold`,
   `benefit`, `cost`, optional `objective`, `access`, `voters`, `executive`.
   Surplus is trained staff minus reported demand. Forecast benefit scales
   with observed pressure per trained worker, management competence and
   `beliefs[proposalId]`. `automatic:true` lets the manager request the
   highest positive score; otherwise use `portfolioManager().decide(sim)`
   with the configured actor and org, or
   `sim.command({kind:"enterprise", id, by, org})`. A named executive can
   take an escalation when the sponsor lacks rights. Direct `delegations`
   are `{by,to,right}` from a current holder, never a GitHub role.
   Contested requests use the existing deliberation engine: approve/reject
   alternatives, independent paid commitments, majority with full quorum,
   leadership escalation on a tie, and a retained record of dissent.
1. `hire` requires the hire right, an inactive `actor`, recruiting `cost`,
   positive `onboarding`, vacancy, funding, headcount and no freeze.
   Predeclare candidates with `employed:false`; specify any future GitHub
   grants separately. `staff` permits `transfer` to an open house, `form`
   or `split` into a closed one (`members`, `to`), `consolidate` into an
   open house or `succession` (`actor`). Moves change reporting, unfinished
   ownership, local knowledge, trust and `transition` effort. History and
   completed work survive. `budget` permits `freeze` (`frozen`) and `budget`
   (`funding`, `headcount`). `spend` permits `procure` (maximize quality
   minus cost over `bids` with `vendor`, `quality`, `cost`) and `invest`
   (reserve funds; draw once when named `project` work starts).
1. Offer dependency-ready work. `house`, `activity`, optional additional
   `requires` minima, `right` and `access` gates are independent of title.
   Non-code artifacts need repository read access and never simulate a
   merge. Implementation and automated evidence require write access and
   follow the existing CI, review, architecture and delivery path.
   `methods` defaults to `["direct"]`. `consult`, `collaborate` and
   `escalate` use an explicit `partner`; escalation must follow a reporting
   edge. Collaboration on code requires partner write access. Advice does
   not transfer authority. Cross-house work without a link adds latency.
   In the example, Compliance publishes its evidence from `platform` to
   the `assurance` channel. Counsel retrieves it while preparing the
   assessment in `application`. Knowledge decays; channel membership and
   repository grants at both ends are checked separately. Delegating the
   dependency inspection does not enroll Copilot in the channel.
1. `assisted` and `delegate` require the corresponding tool, `ai` right,
   personal budget, cost-center funds and pool credits. Delegation also
   needs an authorized `agent` actor, independent repository access and
   any required information access. Reuse the economy's run sampler, then
   rank eligible methods by preference and success-adjusted utility per
   estimated cost. AI boosts skill through proficiency and delegation or
   supervision skill. Operational estimates include briefing, execution,
   verification, seeded error and additional remediation work before
   submission. Red GitHub checks still need explicit recovery. Native
   detailed towns accept direct and delegated implementation; real board
   sessions, checks, repairs and votes replace the operational estimates.
   A native PM needs engineering responsibility in the town profile.
   Native delegation uses `agent: "copilot"` to match the board's actual
   author; an installation belonging to a different app cannot substitute.
1. `contracts` name `customer`, `center`, `needs`, first `due` slot,
   recurring `revenue` and base renewal `risk`. Each period from `due`,
   risk increases by `(1 - risk) * fractionUnfinished`. Only retained
   contracts earn revenue. An obligation references actual scheduled work;
   signing does not implement it. Revenue never substitutes for objective
   delivery or grants spending authority.

## Observation and limitations

Inspect `snapshot().enterprise` for profiles, house queues and commitments,
reports, messages, decisions, staffing history and period accounts. Compare
`portfolioMetrics(snapshot).enterprise` across arms: method starts vs.
completions, coordination and verification slots, remediation demand,
dissent, committed and actual costs, and revenue. Concentration is the sum
of squared shares of observed operational activity slots (null without
observations); native board internals, reviews and management are not
inferred from a job title or counted as additional operational work.

The distributions, skill thresholds, overheads, proposal scores and
renewal response are hypotheses. The existing agent-cost sampler is not
calibrated to legal or commercial work. There is no labor market, cash-flow
financing or claim of empirical validity. Supply possible hires, facilities,
project alternatives and contract obligations explicitly. Managers can
select among those alternatives, not create arbitrary grants or new policies.
