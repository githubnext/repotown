# SOC 2: what can a town demonstrate?

Research and control design, 2026-12-28. **This is a detective control for a
simulation, not an examination, certification or opinion.** A counterexample
contradicts a stated RepoTown control. It is a lead to investigate, not a
determination that an organization failed a Trust Services Criterion (TSC).

## Check the current town

In Clover, send `/soc2` for a local check or `/soc2 on` to select the
[SOC 2 goal](../skills/repotown/references/city.md#soc-2-goal). The tile
checks every six town hours and links findings to the relevant PR, job's
workflow or factories on the return path. `/soc2 off` removes it.

This uses the same rules as the CLI on the current town snapshot and retained
episode groups. The monitor counts declared routes only once, separately
from observed run paths. It shows the latest result, not a log. A merged PR
in the snapshot produces three gaps: checks, approval and reviewer independence
**at merge time**. Today's red or green check cannot settle any of them.
Use a recorded trace for merge and delivery events, independent receipts for
direct pushes, and provenance for delegated authority.
Neither the tile nor Clover sends evidence to a model or fixes anything.

## Run it offline

Use Node.js 26.15.1+ in a source checkout. No GitHub credentials, network,
running server or theorem prover are needed for the JavaScript checker.

```sh
npm run --silent soc2 -- town.json
npm run --silent soc2 -- --export trace.json > evidence.json
npm run --silent soc2 -- evidence.json
lean --run spec/Soc2.lean evidence.json
```

Use `--silent` when redirecting npm output. Inputs are JSON:

- A repository state (`toState(world.model)`), normalized `world.model`, or
  a saved town with `data`. An aggregate `scan` recipe, a git log or a list
  of open PRs cannot establish how past changes were approved.
- A stopped `createTrace(world).snapshot()` recording (version 1) or the
  diagnose CLI's `{ complete, replay, ... }` wrapper. For a bounded City
  diagnostic, combine the `state` and `events` query results as
  `{ "state": ..., "events": ... }` from the same town, newest events first.
  `state.id` and `events.city` must be present and equal.
- A `world.episodes()` report, including the original per-episode edge
  groups, **not** just the aggregate `traits` counts.
- The array returned by `ecosystem.investigation.observe()` for a simulation
  with provenance. Use the intended audience's observations, not hidden state.

For example, this simulated handoff returns to its initiator via run 2:

```json
{
  "runs": 3,
  "traits": [
    { "from": "report", "to": "triage", "trait": "issues", "count": 1 },
    { "from": "triage", "to": "report", "trait": "issue_comment", "count": 1 }
  ],
  "episodes": [[
    { "from": "report", "to": "triage", "source": 1, "target": 2, "trait": "issues" },
    { "from": "triage", "to": "report", "source": 2, "target": 3, "trait": "issue_comment" }
  ]]
}
```

Save it as `episodes.json` and run `npm run --silent soc2 -- episodes.json`.
Expect a `reentry` violation at `/episodes/0/0` with both edges in `path`.
The result is not evidence of an infinite loop. To also check individual
handoffs, pass `--routes routes.json` containing a directed allowlist such
as `[["report","triage"]]`. This flags the second edge too. An empty list
allows no routes; omitting the option makes no assertion about authorization.
Even if both directions are allowed, the independent no-return rule still
flags this path. A return is a local policy exception, not proof of a
conflict of duties.

For direct default-branch `git:commit-push` events, supply independent records
with `--receipts pushes.json`. Use one entry per matching repository, head
and actor from **this recording**; simulated commit IDs can repeat in other
towns. Duplicate, anonymous and unmatched receipts are errors. For example:

```json
[
  { "repo": "demo/city", "head": "git:1", "by": "dev", "authorized": true,
    "verified": true, "checks": "success", "approved": true, "linked": null }
]
```

`authorized` concerns access at push time, `verified` a verified commit
signature, `checks` the validation result at the gate, `approved` the
promotion decision under an approved policy, and `linked` the traceable
change-to-delivery record. Use `null` for unknowns. The example produces a
`record` gap, not a missing-PR violation. A later test run alone cannot prove
what blocked promotion. Receipts are assertions, not independently verified
signatures or links. Supply both options at conversion time, not on recheck.

The report counts **RepoTown rule evaluations**, not changes or criteria.
`population` lists the evidence used: `configuration`, `snapshot` and/or
`observed activity`. An empty list means no in-scope observations. A single
acyclic route with no runs can support a configuration rule; it says nothing
about how automation operated. Each finding includes the rule, suggested
action, source evidence and a `relatedCriterion` (null for local-only rules).
Resolve `ref`, `reviewRef`, `triggerRef` and `completionRef` against the original
input; coverage reasons are labels. Preserve that input and the policy records
separately. The projection omits narrative text and source code but still
contains actor, repository and workflow identifiers. Treat it as sensitive.

| Exit | Meaning |
| --- | --- |
| 0 | `no-exceptions-observed` for evaluated rules, or successful `--export` (not a verdict) |
| 1 | `violations`: RepoTown policy exceptions, possibly also gaps |
| 2 | Invalid input, options or unreadable file |
| 3 | `inconclusive`: gaps but no demonstrated violation |

## Basis and scope

The [authoritative SOC 2 documentation](../skills/repotown/references/soc2.md)
reference lists the verified AICPA sources and criterion page links.

1. The AICPA's [SOC suite](https://www.aicpa-cima.com/resources/landing/system-and-organization-controls-soc-suite-of-services)
   and [SOC 2 examination guide](https://www.aicpa-cima.com/cpe-learning/publication/soc-2-reporting-on-an-examination-of-controls-at-a-service-organization-relevant-to-security-availability-processing-integrity-confidentiality-or-privacy)
   distinguish management's system description, control design and operating
   effectiveness. A type 1 examination is as of a date; type 2 also evaluates
   operation throughout a period. A snapshot cannot show operation throughout
   a period. Neither can a bounded trace, even if every retained event passes.
2. Use [TSP 100, 2017 TSC with revised points of focus (2022)](https://www.aicpa-cima.com/resources/download/2017-trust-services-criteria-with-revised-points-of-focus-2022)
   ([criterion text](https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf)),
   not the [proposed 2027 revisions](https://www.aicpa-cima.com/resources/download/aicpa-exposure-drafts-proposed-2027-soc-2-trust-services-criteria-and-description-criteria).
   The common criteria span organizational environment, information and
   communication, risk assessment, monitoring, control activities, access,
   operations, change and risk mitigation. They apply across all categories.
   Security uses only the common criteria; availability, processing integrity,
   confidentiality and privacy each add criteria when in scope (TSP 100,
   paragraphs .09–.11). Points of focus help evaluate controls; they are not
   a mandatory implementation checklist (TSP 100, introduction, points of focus).
   The checker cites [CC2.1], [CC5.1], [CC6.3] and [CC8.1]. Clover and the
   SOC 2 tile link related criteria and these AICPA sources.
   The links open only on click, without a referrer, and carry no evidence.
3. [DC 200, 2018 description criteria with revised guidance (2022)](https://assets.ctfassets.net/rb9cdnjh59cm/1vCduR1U2OnhIvFFaDBjMv/836050054707e9afb65adeb30d2e95d8/92317096_dc_section_200_clean_version.pdf)
   concerns management's description of the service system, not the JSON
   schema. That description covers services, commitments and requirements
   (DC2), components, relevant incidents, applicable criteria and corresponding
   controls (DC5), complementary user and subservice controls, reasons for
   nonrelevance (DC8) and, for type 2 only, significant changes (DC9).
   Untested does not mean inapplicable. The checker's **observation boundary**
   is one supplied town or recording, not the service system. It excludes
   GitHub infrastructure, actual authentication, customers and off-platform
   processes. Simulation time is not an assurance period.
4. CC2.1 makes quality of information important. Reconcile the population to
   an independent deployment/authorization ledger, check retention and time
   coverage, and trace exceptions to original records. A user-editable JSON
   file is not authenticated evidence. Repeating a computation proves neither
   accuracy nor completeness of its inputs. The AICPA's [peer review guidance](https://www.journalofaccountancy.com/issues/2026/may/aicpa-guides-peer-reviewers-to-address-soc-2-risks/)
   highlights the risk of identical tests for different organizations.

## Control selection and counterexamples

| Risk and related TSC | RepoTown policy and evidence | Limitation / follow-up |
| --- | --- | --- |
| Untested or unapproved changes (CC8.1) | Require green PR checks and approval at merge. Match observed review and merge pins; a request for changes, pending gate or red result at that point contradicts the policy. | A green aggregate is not test coverage or proof of production deployment. Inspect suite definitions, emergency authorizations and the exact revision. |
| Incompatible duties (CC5.1) | Compare the approving actor with the author when identifiable. | Requested reviewers are not approvers. Do not infer a person from a shared avatar, or equate the merger with the reviewer. |
| Uncontrolled default-branch push | Require authorized access (CC6.3), passing validation and automated approval (CC8.1), and linked decision-to-delivery evidence (CC2.1). Signature verification is a separate local provenance rule. | The engine doesn't establish those external facts. Obtain the control owner's records. A feature-branch push is not a production change. |
| Excess authority (CC6.3) | Check PR job overrides before inherited permissions. Delivered factory outputs must be within the triggering run's configured outputs. | This tests requested capabilities and observed use, not the effective GitHub token or business justification. |
| Unreconciled delivery (local only) | Match the output and destination to a preceding successful completion for the same factory run. | A delivery such as an issue comment need not be an in-scope system change. |
| Use after revocation (CC6.3) | At publication, non-initial deployment or inspection, follow the actor's current grant for that repository and right. A delegation must still reference the exact active parent grant. | Regranting a delegator does not renew prior delegations. A denied attempt is not a completed use. Check role justification and access reviews separately. |
| Uncontrolled automation chains (CC5.1, CC6.3) | Separate initiation from downstream execution: a directed handoff chain may not return to its initiating factory. Optionally restrict individual arrows to approved pairs. Check configured dispatch routes separately from run evidence. | A feedback loop may be intentional. Verify stop conditions and compensating controls. Work links, shared targets, and disconnected runs are not execution paths. |

These are **selected controls**, not comprehensive coverage of any CC series.
For example CC7.2-7.4 address anomaly monitoring, evaluation and incident
response. A failed build or a blocked output alone establishes neither an
incident nor failure to respond. Personnel changes, physical access, vendor
risk, training, backups and the additional categories are not assessed.
Investigate exceptions and document compensating controls rather than changing
the simulation or retroactively making a failed check green.

### Comparison with a live GitHub checklist

[Strac's GitHub checklist](https://www.strac.io/blog/github-soc-2-compliance)
lists 34 checks (19 required and 15 recommended). These tiers are a
vendor profile, not AICPA mandates. **RepoTown does not test any of those
34 settings on live GitHub.** A recorded green merge, a simulated grant or
a modeled job permission overlaps with a control objective, but cannot show
that branch protections, stale-review dismissal, MFA or token defaults are
enforced. The checker also does not inspect scanning or dependency settings,
organization governance, audit-log export or data-loss prevention. The
six-hour town check is not a daily repository scan or retained drift history.

## Reviewing the no-PR case

[Will Dollman, “That's not SOC 2 compliant” (Amp, August 2026)](https://ampcode.com/notes/thats-not-soc-2-compliant)
is a useful counterexample to a PR-counting rule. CC8.1 concerns controlled
changes, not Git, PRs or a prescribed number of human reviewers. Amp describes
role-based push access, verified commits, blocking CI and links from development
threads through deployment. CC5.1 allows alternative controls where splitting
duties isn't practical. The article is a first-party description, not an
auditor's opinion or a reusable control design for every organization.

In particular, [signature verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification)
is not authorization, a test result isn't necessarily an approval, and a
thread link alone doesn't show what shipped. Ask who approved the automated
gate, who can edit or bypass it, how failed validation stops promotion, how
emergency changes are reconciled, and whether every deployed revision can be
traced back. [GitHub branch protections](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
allow materially different stale-review, bypass and status-check policies.
[GitHub's least-privilege guidance](https://docs.github.com/en/actions/reference/security/secure-use)
also distinguishes workflow defaults from job permissions. The checker uses
an explicit local profile, not guesses about those settings.

## Executable evidence model

The question is whether a **finite observation** contradicts a control,
not whether all possible simulations satisfy a temporal specification.
[Lean 4](Soc2.lean) gives an executable semantics for this finite problem and
checks proofs about it. The [adapter](../src/engine/soc2-evidence.js) validates
and projects data into `repotown.soc2/v1` JSON, never executable source.
The [shared checker](../src/engine/soc2.js) adds actions and shortest return
paths for the browser and [Node CLI](../scripts/soc2.mjs).
`lean spec/Soc2.lean` checks the proofs; `lean --run` on **validated exports**
returns ordered `[ref, rule, verdict]` triples. `node --test test/soc2.test.mjs`
compares those with the Node implementation when Lean is installed (tested
with 4.37.1). This checks examples, not universal equivalence. Neither the
adapter, the sources nor the mapping to the criteria are proved correct.

- A required fact is `supported` if observed true, a `violation` if contradicted
  and a `gap` if unknown. Conjunction prioritizes violations over gaps. Lean
  proves that snapshot-only merge results are gaps, support requires both
  premises, stale pins contradict approval, missing pins cannot substantiate
  it, direct pushes require all five premises,
  failed runs cannot justify delivery and incomplete authority history is unknown.
- The adapter uses event order, not timestamp ties. Direct and queued
  `pull:merged` events carry `gate` facts captured before the merge, so even a
  listener changing the checks on the last recorded tick cannot rewrite them.
  Missing facts stay unknown. The adapter does not count a pending merge event
  again as a snapshot. `atMerge: false` marks a snapshot, including one at
  trace start. The latest retained approval's `[opening key, head]` must match
  the merge's `H`; a branch name or an unpinned approval cannot prove that.
  Separation compares identifiable actors independently of the pin test.
  This is not a vote-count audit.
- For `pull_request`, `pull_request_target` and `ready_for_review` jobs,
  the restricted write scopes are `contents`, `actions`, `deployments`,
  `packages` and `pages`. Unspecified workflow permissions without a job
  override are unknown. Synthetic runs retain the simulator's default jobs.
  Imported GitHub run lists do not establish job definitions: `jobsUnknown`
  prevents placeholder jobs from counting as evidence. Delivery matches a
  preceding trigger and completion by factory and run ID; cancellation,
  memory traffic and sessions do not establish a delivered safe output.
- Static `dispatch-workflow` declarations are tested as design, not proof
  of execution. Within one observed episode, adjacent edges must agree on
  **both** the factory and run ID. Never join separate episodes. A cycle
  witness needs at most the number of edges in the group. Repeating a factory
  name on unrelated branches of a graph is insufficient.
- Access history is a prefix ordered by event ID and simulation time. A
  missing sequence number might hide either a grant or a revocation. All
  subsequent uses are therefore unknown. Empty observation sets, incomplete
  traces, trace errors, bounded diagnostics and flagged episode captures
  report coverage gaps. Unmarked truncation is not detectable in general.

[CC2.1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=19
[CC5.1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=31
[CC6.3]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=36
[CC8.1]: https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf#page=45
