# A package is not a deployment

[Run the three-island example](../../skills/repotown/references/ecosystem-map.md) ·
[Resolution](ecosystem-resolution.md) · [Networks and imports](ecosystem-networks.md) ·
[The Fragile Ecosystem: ODD+D](fragile-ecosystem.md)

For opt-in multi-parent observations, artifact integrity and the difference
between a corrected lock and a recovered deployment, see
[The Silent Dependency](silent-dependency.md).

## Run one chain

Use `game.simulation.ecosystem` only in a local synthetic town (`host: false`).
Without it, ordinary repository releases and dependency boats behave as before.
No real registry, package manager, executable package or advisory service is used.
The [example](../../public/ecosystem-example.json) gives the home island the
graph and mounts the other two by their exact `owner/repository` names.
Publish `v1.0.1` at Anchor's Shipyard. In a built preview with the example
mounted as `city`, the equivalent action is:

```js
city.viewer.world.release({ tag: "v1.0.1" }, "mona");
```

Look for a red pull request at Ferry, not an outage. Ferry requires `tie`;
the patch instead provides `moor`. Its tests can catch that before merging.
A report takes developer time and creates an issue at Anchor. The opted-in
repair policy can spend upstream time to restore the previous interface in a
new patch. Ferry must check the new lock, merge it and deploy it. Its
`republish` policy can publish a Ferry patch updating its own pinned input.
Tickets can then adopt that patch and get the new Anchor transitively. Try
turning off `report`, setting Anchor's capacity to zero, or holding a
production deployment. A red check alone does none of the repair work.
`node --test test/ecosystem.test.mjs` exercises these boundaries.

## State, decisions and time

The [engine](../../src/engine/ecosystem/simulation.js) can also run in
Node or a worker. Create it with `createEcosystem(config)`; `advanceTo(n)`
uses absolute whole simulated minutes, 1,440 per town day. Only the home
world drives a shared calendar. Participating islands interleave fixed ticks
in time order, breaking ties by island slot, regardless of the camera or
rendering budget. Calendar events with equal times follow insertion order.
Public events carry an ID, simulated minute, actor, repository and
parent when known. A batch scan has one triggering parent, not a complete
multi-parent provenance graph. Private calendar IDs leave gaps in public IDs.

| State | What changes it |
| --- | --- |
| `packages[].versions` | Initial releases and successful registry propagation. An absent `repo` means an external supplier. A repository may own multiple packages. |
| `packages[].releases` | Scenario input mapping a Shipyard tag (default `v` plus version) to a publication attempt. A GitHub release without a mapping does not publish packages. |
| `repositories[].dependencies` | Direct declarations with range, kind, optional channel, required capability names and criticality. Published releases carry independent declarations. |
| `installed` | Initial resolution (optional `lock`), then successful update merges. Missing required edges and exhausted expansion budgets block installation. |
| `deployed` | Initially the runtime projection unless `deployedInitially: false`. Later a separate deployment or the captured production build, not the current working tree. |

The default `npm` registry has no delay. Set `registries[].delay` in minutes
and `available` to model latency and outages. `registry(name, available)`
does not retry failed publications. `publish(name, release, actor)` can fail
on duplicates, abandonment, publisher preflight or registry outage.
`status(name, status, version?)` models deprecation, withdrawal of a version,
unsupported releases and abandonment. Existing deployments do not vanish.

`policy.mode` defaults to manual, with no scheduled human review. `manualReview`
enables periodic human work. `automated`, `security`, `conservative` and
`pinned` change eligibility; exact ranges independently constrain resolution.
`schedule` aligns scans to minute boundaries. `cooldown` delays ordinary
updates, not security proposals. `ignore` lists packages and `rules` excludes
specific ranges. `group` batches a scan; `openLimit` caps concurrent proposals
and `budget` caps automated proposals per run. `autoMerge` and `autoDeploy`
are separate switches. A new proposal can supersede old work; a stale lock
must be checked again. A failed, unaddressed proposal can occupy a slot.
Scans assess the versions allowed by the actual parent constraints. Grouping,
delayed work and rebases reassess the selected releases before opening a PR.
Pins, withdrawals and disclosures revoke affected proposals. Newly installed
transitive edges are checked for missed notifications; a blocked remediation
stays visible across unrelated merges.
Superseding one member of a group sends the remaining packages back for
assessment. `defer` cancels the current request until a new notification;
`ignore` also excludes later automated requests. When a second merge lands
while a patch is propagating, `republish` carries the changed inputs into
a follow-up release after propagation.

The [decision rule](../../src/engine/ecosystem/policy.js) uses published
reputation and confidence, age, observed adopters, coverage, criticality,
migration guidance, known defects, debt and available minutes. Missed
versions add effort. Conservative consumers wait longer when confidence or
capacity is low. Effort queues behind prior work. The behavioral model has
one serialized CI lane per consumer, a bounded repeat-review time penalty,
and an `ai` assumption reducing estimated review and migration time to 60%.
It does not call an AI provider. A scheduled job reserves its cost up front;
abandonment of the job does not refund it.

On mounted islands, proposals and reports are ordinary pulls and issues.
An enabled matching playbook with `pull_request` CI uses the board, test
files, runner pool and merge gates. Other proposals use the dependency
policy's check and review timers. An unrelated workflow cannot stand in for
that check, and a scheduled approval cannot override requested changes.
Independent checked lock changes can land together; overlapping changes
that no longer apply must rebase. A queue batch builds the combined lock.
Shipyard publication and board merges reach the graph before a save can
capture the corresponding board changes. Use runner telemetry for real board work;
the graph's minute counters cover the behavioral queue, not a second bill
for those runners. Organizational availability constrains labor, software
adoption supplies active user counts, and ordinary review history contributes
to organizational knowledge. The model does not create maintainers or add
each consumer's users to the publisher's adoption population.

`evidence(repo, name)` returns bounded public information. `decide(repo,
action, name, actor, detail?)` accepts upgrade, defer, ignore, pin, merge,
deploy, report, contribute, test, repair, document, replace and fork. For the
last three supply guidance, an existing replacement or a fresh package name
respectively. A temporary fork copies the installed version, not a guaranteed
fix. Replacement still requires a reviewed lock change. A contribution is a
costed report with reduced upstream repair effort, not a second executable
codebase. Repairs restore the previous contract; they can still be inadequate.
The board's Decision Intelligence and optional cognition rank ordinary
issue and pull actions using bounded public text and check results, not
the private graph. The maintenance API is for scripts and scenario actors,
not a new set of model-generated commands. Never give an NPC `save()`.

## Resilience, observation and bounds

`advisory({name, range, discovery, disclosure})` schedules discovery and
then a disclosure delay. Only disclosure makes installed alerts visible.
A susceptible declaration is not an affected lock. A development-only edge
can alert without reaching production. Exposure counts elapsed time once
per affected repository, even with multiple simultaneous advisories.
An unresolvable security proposal does not relax constraints or clear an alert.
Capabilities, changed behavior and configuration are independent of version
numbers. Build failures always surface; other detection uses a stable draw
per consumer, version and seed. In reduced simulations an escaped runtime
failure is observed on deployment. In a production town it lowers build
quality; attribution waits for a production incident on that build, so
coincident unrelated incidents can be misattributed. Activation of a healthy
dependency graph ends that dependency episode, not necessarily the outage.

Use `view()` for public graph inspection, `metrics()` or the `ecosystem`
TownSignal table for outcomes, `topology()` for declared repository
structure, and `impact(repo)` for distinct consumers, users, support and
maintenance obligations. Within a publisher, count a consumer once even if
several packages reach it. Do not sum publisher audiences: they overlap.
User counts assume distinct end-user populations across repositories.
Replacement cost is a proxy of 60 minutes per unsupported installed edge
times depth. Maintainer concentration is the sum of squared assignment
shares. The history slider replays observations, not private past worlds.

Reverse indexes target only affected repositories; full metrics, map and
cohort projections are on demand. Expansion is bounded by the
[resolver](ecosystem-resolution.md); repeated graph nodes retain incoming
edges without recursive re-expansion. Limits: 10,000 repositories, 30,000
packages, 256 versions per package, 1,024 public advisories, 100,000 queued
events, 500,000 dispatches per advance, 2,048 retained events and 256 recent
report keys per consumer. Restoring `createEcosystem(null, save)` rebuilds
indexes; reconnect host adapters separately. Room clients receive normal
public dock, issue and PR changes, not the private simulator or a second
authoritative clock. A graph save alone is not a checkpoint of every
neighbor's active board, renderer or production worker. A fresh neighbor
board reconstructs pending dependency pulls and their review verdicts.
Missing runner-managed checks require a new proposal and fresh CI.

## Evidence and scope

**Specifications and platform documentation.** [SemVer 2.0.0](https://semver.org/spec/v2.0.0.html)
describes intended compatibility with a declared public API, not a guarantee
that all consumers work. Initial development has different expectations.
[node-semver ranges](https://github.com/npm/node-semver#ranges) and
[npm lockfiles](https://github.com/npm/cli/blob/latest/docs/lib/content/configuring-npm/package-lock-json.md)
motivate the range and lock model. GitHub's [version updates](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-version-updates)
and [options reference](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference)
distinguish configured proposals from acceptance. RepoTown policy JSON is
not a parser for `dependabot.yml`. Grouping, cooldowns, budgets, registry
timing, adoption scores and compatibility tests are simulation assumptions,
not claims about GitHub's algorithms.

**Empirical motivation, not calibration.**

- Decan, Mens & Grosjean, [An Empirical Comparison of Dependency Network
  Evolution in Seven Software Packaging Ecosystems](https://arxiv.org/abs/1710.04936)
  (2017 preprint): in the January 2017 npm snapshot, dependent packages had
  a median of two direct dependencies, but half had at least 21 transitive
  dependencies. This motivates comparing both graph layers and hub exposure.
- Decan, Mens & Constantinou, [On the Evolution of Technical Lag in the npm
  Package Dependency Network](https://arxiv.org/abs/1806.01545) (2018):
  their longitudinal analysis spans about 120,000 packages and eight million
  dependencies. Our elapsed lag and missed fixes are separate proxies;
  lag itself is not a defect.
- He et al., [Automating Dependency Updates in Practice](https://arxiv.org/abs/2206.07230)
  (2022): 502,752 Dependabot PRs in 1,823 projects and 131 survey responses.
  Lag fell in a selected npm subset; observational adoption and reported
  notification burden do not identify a causal effect in our towns.
- Venturini et al., [I Depended on You and You Broke Me](https://doi.org/10.1145/3576037)
  (2023): dependency-origin breakage affected 11.7% of 384 studied npm
  clients. Non-major releases could break clients; the findings do not
  prescribe how many minutes a simulated migration should cost.
- Decan, Mens & Constantinou, [On the Impact of Security Vulnerabilities in
  the npm Package Dependency Network](https://doi.org/10.1145/3196398.3196401)
  (2018): 399 historical reports illustrate why availability of a patch and
  adoption under downstream constraints are different events.
- Latendresse et al., [Not All Dependencies Are Equal](https://arxiv.org/abs/2207.14711)
  (2022): studying 100 npm projects, they found that manifest metadata
  alone does not reliably describe shipping code. Runtime projection here
  is a declared convention, not an analysis of executable code.
- Wattanakriengkrai et al., [Giving Back: Contributions Congruent to Library
  Dependency Changes](https://arxiv.org/abs/2205.13231) (2022) examine
  contributions and dormancy across 107,242 npm packages. An association
  does not establish that contributions prevent abandonment.
- Kula & Reid, [Rethinking Reuse in Dependency Supply Chains](https://arxiv.org/abs/2503.02804)
  (2025 preprint): ten popular chains included many leaf packages. This
  motivates small critical providers, not a representative registry prior.

## Scale check

`node test/ecosystem.bench.mjs` generates a preferential network (seed 7),
offers one compatible central patch and advances seven days. These are
single local Node 26.13.1 observations, not hardware-independent targets.
Timing excludes final projections; RSS is the process after observation.

| Repositories | Initialize ms | Week ms | Merged / opened | RSS MiB |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 6 | 20 | 9 / 9 | 55 |
| 100 | 32 | 50 | 75 / 75 | 62 |
| 1,000 | 150 | 169 | 627 / 627 | 110 |
| 10,000 | 850 | 701 | 5,430 / 5,430 | 248 |

This measures the behavioral graph, not 10,000 WebGL views or production
workers. The benchmark checks successful adoption, no blocked repositories
and bounded history; it does not impose a fragile wall-clock threshold.
