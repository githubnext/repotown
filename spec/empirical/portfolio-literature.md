# One developer, several repositories: evidence and existing machinery

The unit that can run out of attention is a **person**, not a repository
membership. The unit that can authorize a merge is a **particular repository
and target branch**, not the portfolio. A release can affect other teams
without giving its author access to their repositories. Keep these three
relationships separate even in a two-repository example.

This review distinguishes observations, GitHub constraints and proposals.
The hypotheses below are **not results**. None of the cited studies supplies
a universal switching penalty, failure probability or optimal team size.

## What to vary and what would count against it

### Multiple projects and interrupted work

[Vasilescu et al., *The Sky Is Not the Limit* (ICSE 2016), RQ1–3](https://www.cs.ucdavis.edu/~filkov/papers/icse2016focus.pdf)
combine GitHub histories and a survey. Interrelated projects prompted
switches; the association between switching and output was not uniformly
negative. [*Multitasking Across Industry Projects*, replication, RQ1](https://arxiv.org/html/2006.12636v1)
reports multiple projects in 3,279 of 14,655 developer-weeks in one
industrial setting. The original grouping could combine repositories.
Neither active projects per week nor consecutive commits tell us exactly
when someone stopped thinking about a task. Difficult work can cause both
more switching and longer waits.

[Parnin & Rugaber, *Resumption Strategies* (2011)](https://www.chrisparnin.me/pdf/parnin-sqj11.pdf)
describe reconstruction of programming context before editing resumes.
The [developer flow review](../developer-flow.md) distinguishes interruptions
from moving between activities on the same goal. A linked upstream fix
and a downstream test may be one goal; two unrelated PRs in one repo may
not be. Measure distinct projects, repo changes, goal changes, cause of
interruption and time to useful resumption separately.

**H1 — batching.** With the same eligible people and intake, compare immediate
handling of routine cross-repo requests with scheduled review windows;
leave incident escalation unchanged. Predict lower reacquisition minutes
per staffed day **and** more tested completions by cutoff under fragmented
demand. Either contrast reversing defeats the joint prediction. Check first
response and the oldest unserved request: batching may merely hide a queue.
Repeat with related requests and with reacquisition cost disabled to
distinguish context loss from a change in service order.

### Organization, architecture and coordination

[Conway, *How Do Committees Invent?* (Datamation, 1968)](https://www.melconway.com/Home/Committees_Paper.html)
argues that communication paths constrain which interfaces designers can
negotiate. This is a design argument, not an instruction to draw dependencies
from the org chart. [Cataldo, Herbsleb & Carley, *Socio-technical congruence*
(ESEM 2008)](https://doi.org/10.1145/1414004.1414008) relate coordination
needs derived from dependencies and assignments to actual coordination and
find shorter modification-request resolution times with better alignment.
[*In Search of Socio-Technical Congruence*, longitudinal study](https://arxiv.org/abs/2105.08198)
finds no significant relationship between its motif measure and bugs or
churn across 25 open-source projects. These are different measures and
outcomes. Do not award quality points for team alignment or message volume.

**H2 — handoffs.** Freeze the technical graph. Compare staffing aligned
with frequent dependent changes against shuffled assignments preserving
team sizes, skill mix and access. For each change, record the distinct
owner pairs needing coordination from touched interfaces **before** observing
responses. Report the fraction with a linked acknowledgment or review
before integration; no required pairs means not applicable. Predict shorter
cutoff-capped resolution for coupled work under alignment, with a smaller
gain for independent work. An equal gain on independent work undermines the
handoff explanation. Track bugs separately. This tests consequences of
alignment, not Conway's direction of causation: testing design formation
would require allowing teams to choose interfaces over time.

### Change propagation

[*I depended on you and you broke me*, findings on manifesting changes
and recovery](https://arxiv.org/html/2301.04563v1) found at least one
test-manifested break in 45 of 384 client packages. Indirect providers
also mattered, and recovery could happen on either side. That fraction
is **not** the chance of a break on each edge of each release. Test coverage,
version selection and which packages could be exercised limit inference.

**H3 — staged upgrades.** Compare a canary consumer followed by an explicit
promotion decision with parallel upgrade proposals on the same release
tape. Predict fewer distinct consumers deploying an incompatible version,
but longer time to fleet adoption of compatible releases. Count eligible,
resolved, tested, deployed and impaired consumers separately. No reduction
in affected deployments despite early detection challenges containment;
zero upgrades is not success. Include a pinned consumer, an unaffected
interface and two paths to the same consumer. A path is potential exposure;
require actual version selection and use. Deduplicate the same exposure
across paths, retaining the paths for explanation.

### Platform engineering and automation

[DORA's 2024 report, platform engineering finding](https://dora.dev/report/2024)
reports better productivity alongside possible losses in throughput and
change stability. Survey associations do not identify a causal effect of a
runner pool or workflow. RepoTown's own [enterprise AW](enterprise-aw.md)
comparison illustrates why to measure displacement: 2,704 workflow-authored
merges coincided with 1,569 fewer human-authored merges and longer first
review waits. This is synthetic evidence from one workload, not an expectation
for another company.

**H4 — pooling.** Compare dedicated runner slots with a common pool at equal
total slots and workflow eligibility. Under staggered bursts predict less
total queued job time; under synchronized bursts predict a smaller gain.
No difference across burst patterns challenges the spare-capacity account.
Report worst-repo wait, cancellations and blocked merge groups, not just
utilization. Cross the comparison with manual versus opt-in automated
intake, holding review staff fixed. If operations fall but tested deliveries
also fall, do not claim organizational leverage. Charge setup, supervision,
exceptions and repairs; report credits and human time separately.

For each comparison, pair whole portfolios on exogenous arrivals, staffing,
versions and shocks. Preserve endogenous changes in demand as outcomes.
Use the same horizon without draining queues, include unmerged work through
cutoff, and identify missing denominators. Report paired differences and
uncertainty across independently seeded portfolios, not across PRs or towns
sharing a person, dependency or pool. An interval spanning no difference
is inconclusive. Keep failure seeds and per-repo tails beside pooled means.

## GitHub rules are constraints, not hypotheses

Use a declared subset of GitHub's behavior for synthetic organizations.
Pin the assumed plan and enabled features in the scenario; do not infer
private grants or enforcement from public activity.

| Source | Consequence for a portfolio |
| --- | --- |
| [Repository roles and action matrix](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization) · [organization teams](https://docs.github.com/en/organizations/organizing-members-into-teams/about-teams) | Resolve member base access, direct grants and team access per repository. Children inherit parent access, not vice versa. Outside collaborators can receive repository access but cannot join the organization's teams. Distinguish Read, Triage, Write, Maintain and Admin; triage is not permission to push. A team maintainer is not thereby a repository administrator. |
| [About code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners) | Use the base branch's CODEOWNERS. A team owner must be visible and have explicit write access; individual members' grants do not suffice. Requesting review is not requiring approval. Require owner approval only when configured; alternatives on one matching line do not require unanimity. |
| [Ruleset layering and bypass](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets) | Combine applicable enforced organization and repository rulesets with branch protection. The most restrictive overlapping requirement applies, not the last edited. Check any explicit bypass against the applicable ruleset and actor. Local policy cannot silently relax the organization minimum. |
| [Runner group access](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/manage-access) · [merge queue checks](https://docs.github.com/en/enterprise-cloud@latest/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) | Filter permitted repositories and workflows before allocating shared runners. A merge group tests a specific proposed integration against its base and preceding changes. Required Actions checks need the `merge_group` trigger; a green PR check elsewhere cannot fill in missing evidence. |

For example, a developer may know both libraries, have Write on one and
Triage on the other. They can help route the second library's issue but
cannot push its fix there. Recheck access at execution after reassignment
or revocation; report the blocked action. A portal trip, promotion in the
community model, AI suggestion or multiplayer seat is not a grant.

## Infrastructure review: what exists and what is missing

The left column describes the current checkout. The right column identifies
integration work, not APIs that already exist.

| Existing behavior | Portfolio boundary |
| --- | --- |
| [Islands](../../src/engine/islands.js) aligns viewers and draws `shippingLanes` from upstream names and tags, **also** drawing release news without a dependency. [World](../../src/engine/world.js) `travelers()` excludes busy or production-unavailable people. `teleport()` moves a script-bearing visitor and keeps an away identity at home. | Reuse navigation and availability checks, not lane geometry as a graph or a visitor copy as another worker. Changing the viewed island must not move labor, advance time or reset commitments. |
| [Enterprise driver](../../scripts/enterprise-aw-study.mjs) uses 500 independent team pairs, one board and two runners per pair across 18 logical repos. Skills and region names partition work; the 50,000-entry catalog is not 50,000 interacting worlds. [Organizational leverage](organizational-leverage.md) uses a single repo, timed player operations and [delivery evidence](../../public/organization.js). | Reuse matched demand tapes, observed obligations and explicit supervision. Skills are not ACLs. Namespace evidence by repo and revision; a shared service between pairs invalidates pair independence. Do not equate an installed policy or a dispatched run with completed work. |
| [Organization](../../src/engine/playbooks/organization.js) registers participants, advances availability and roles, and schedules investments. [Knowledge](../../src/engine/playbooks/knowledge.js) tracks retained skill and retrievable artifacts; [relationships](../../src/engine/playbooks/relationships.js) and [reputation](../../src/engine/playbooks/reputation.js) distinguish pairwise rapport from domain and general evidence. [Community metrics](organization-metrics.md) include censoring and expert coverage. | Count a person and departure once. Separate global availability from leaving a team. Qualify paths by repository, preserve access restrictions on retrieval and make cross-repo skill transfer an explicit sensitivity, not universal trust. Measure who remains able **and authorized** to review. |
| [Attention](../../src/engine/playbooks/attention.js) schedules work and meetings. [Flow](../../src/engine/playbooks/flow.js) keys tasks by item key, head and action. The [board](../../src/engine/playbooks/board.js) manages claims and agent sessions; [decision](../../src/engine/playbooks/decision.js) ranks offers. | Combine eligible offers before committing scarce attention; one calendar must cover review, coding, incident duty and mentoring across towns. Qualify work keys before flow lookup. Preserve legitimate asynchronous agent work without granting a second human work interval. |
| [Decision intelligence](../../src/engine/net/assessment-intelligence.js) projects asynchronous public observations into a synchronous view. [NPC cognition](npc-cognition.md) adds actor-private evidence, budgeted preferences and recorded choices; [AI trust](../../src/engine/playbooks/ai-trust.js) updates beliefs. | Scope evidence and replay by repo, revision and visibility, including actor for private answers. Public **within a repo** is not portfolio-wide. Keep observations advisory after eligibility checks. Record when answers become available; do not let inference latency change study order or grant hidden knowledge. |
| [Runners](../../src/engine/playbooks/runners.js) request, grant and cancel attempts; [integration](../../src/engine/playbooks/integration.js) maintains an ordered prefix and invalidates stale groups. [Factory economy](../../src/engine/economy.js) has run, daily and city limits; [cognition budget](../../src/engine/net/cognition-budget.js) is separate. | Share capacity at grant time, not merge history. Keep queue order local to repo/base; scope attempt IDs and release each slot once. Attribute spend to the requester and debit any common ceiling once. Do not conflate simulated AW credits with inference budgets or runner minutes. |
| [Dependency entities](../../src/engine/model.js) carry upstream and version information. [Production](../production-model.md) advances deployed artifacts, faults, incidents and recovery in quarter-hours. [Adoption](adoption.md) distinguishes applied workflow outputs, team delivery and market use; [population](../../src/engine/playbooks/adoption.js) clusters incident reports. | Connect explicit consumer version transitions to tested artifacts, deployments and observed service effects. A release is not an upgrade, a failed test is not an outage, and a rollback is not an upstream fix. Preserve incident identity across follow-ups. |
| [Study workers](studies.md) share a classic simulator between browser and [Node adapter](../../scripts/study-worker.mjs). `world.snapshot()` is a time/frame and NPC view; [playbook restoration](../../src/engine/playbooks/simulation.js), [production restoration](../../src/engine/production.js) and [saved cities](../../src/engine/saved.js) have different scopes. | Run the coupled portfolio inside one trial, parallelize independent trials. A public frame is not a restart checkpoint. Save a common tick, random streams, pending deliveries, claims, queue positions, budgets and actor state atomically. Compare uninterrupted and restored runs mid-handoff and mid-build, including the next events. |
| [Trace replay](../../src/engine/trace.js) records structural links; [recorded intelligence](../../src/engine/net/assessment-replay.js) reuses observations. The [authoritative server](../../src/engine/net/server.js) orders transactions and streams revisioned deltas over a [single-repo row store](../../src/engine/net/store.js). [Rooms](../../skills/repotown/references/room.md) bind participant identity to transport. | Distinguish read-only historical playback from resuming simulation. Qualify rows and event references; authorize projections as well as commands. Serialize competing claims at one authority, reject stale writes and ensure reconnect cannot duplicate a transfer. Coalesced client deltas cannot substitute for the event log. |

The smallest discriminating replay has two repositories with the same local
PR number, one shared reviewer and one shared runner. Interrupt a review,
change one head and withdraw one grant while a build waits. Both towns must
retain distinct histories; only valid evidence can unblock a merge. Compare
the ordered events and outstanding work after restore, after changing the
viewed island and under serial versus parallel study execution. These are
correctness checks, not evidence that any staffing policy is better.
