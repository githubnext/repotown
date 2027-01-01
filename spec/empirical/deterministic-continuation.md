# Deterministic continuation

## ODD

**Purpose and patterns.** H1: inserting a supported checkpoint and JSON
round trip changes neither the cut nor the terminal evidence. A single
counterexample rejects the implementation, regardless of statistical power.
H2 (exploratory): a decision after a common week-four checkpoint changes
week-12 product or closing cash. Differences here are not replay errors.

**Entities, state and scales.** One worker step executes the following
bounded paired cases using the production engines, not a new time base.
`Single` uses the named cut; `Repeated` also cuts after the first and
penultimate steps; `Random` takes three interior draws with replacement,
coalescing duplicates. `placement:<seed>:<case>` is diagnostic only.

| Case | Cut / end | State compared |
| --- | --- | --- |
| AI Trust town, open delegation | 95 / 240 frames | Entire host including payroll, reviews, route, supervision, work, streams and queues |
| Authoritative server | 1 / 120 frames | Full server cut; resubmit command 1 on frame 2 |
| TownByte | 3 / 56 instructions | Program counter, locals and both buffers |
| Actions | 3 / 14 seconds | One runner, two pushes, failure and dependent handlers, entire runtime |
| Production | 3 / 24 quarter-hours | Storm, faulty rollout, incident response, public snapshot and latent truth |
| Automation Overload | 6 / 14 weeks | Interactive no-op policy through crisis, portfolio outcomes and Phase 2E postings |
| Enterprise twin | 5 / 10 days | Daily observations and inspection, including hourly dispatch |
| Campaign portfolio | 2 / 4 months | Monthly outcomes and detailed weekly cohort traces |

**Initialization.** Run two fresh instances per case with the same scenario
and seed. The control never restores. No browser storage or live API inputs.

**Inputs.** Seeds 7, 19 and 41; placement and action as declared in the
recipe. No fitted distributions or inference calls.

**Processes and scheduling.** Advance both
through the boundary, serialize only the treatment, replace it before the
next step, and compare canonical portable values without epsilon. Any
different pending work, reservation, settlement or evidence in these
comparisons fails the trial. Check runner invariants, scheduled less
occupied, blocked and idle seconds, reserved payroll against active jobs,
and distinct Workshop postings after repeated delivery. Record the largest
JSON cut in UTF-8 bytes. Keep physical latency and memory out of results.

**Submodels.** Each adapter calls its own step, save and restore. See the
[host contracts](../modeling-inventory.md#phase-2f-continuation-contract).
The transport test separately compares a fresh process and actual Chrome
to Node. Native exponential learning can differ by one floating-point unit
between engines: require exact transfer there, exact suffix on matched
engines only. Never round away scientific differences.

**Decisions and emergence.** Independently recreate the Going Viral week-four parent for
each seed. Single, Repeated and Random leave it alone. Staffing, Automation
and Policy apply exactly one `notes` decision (`hire`, `actions`, `assist`)
before continuing to week 12. Evidence identifies the parent, intervention,
stream policy and all cuts. Pair within seed against Single, not across
different towns. Keep keyed common shocks and generator positions, not
post-intervention outcomes. No real participants, external inference or
calibration. Three synthetic seeds are insufficient evidence for advice.

## Additional live-state verification

`test/continuation-state.test.mjs` runs synthetic controls against actual
JSON saves. Its repeated native fixture uses AI Trust seed 19 with two
required reviewers and a short triage playbook instead of repair. No
finding, verdict or diagnosis is injected. The same treatment is restored
at all five frames before continuing to frame 240.

| Frame | Live precondition |
| --- | --- |
| 4 | Delegate editing with work delivered and remaining; a second delegate receiving verification time |
| 5 | Assigned, paid review still preparing, two open approval obligations on the same head, no inspection yet |
| 8 | Partial manual implementation and a CI result pending board settlement, not yet in the testing log |
| 10 | Productive inspection with remaining demand and no verdict |
| 13 | One of two approvals delivered; on another pull an unsettled finding and partial investigation pinned to the failed check |

The tests compare full portable checkpoints (including queued events,
random positions, resources and developer exposure), ordered dispatched
events across listener reattachment and native labor/payroll transactions.
They compare final AI Trust, organization and testing projections, check
human time conservation, unique testing charges, two distinct approvals
and a single linked diagnosis. Equality is on JSON values, not the presence
of optional JavaScript properties with value `undefined`.

The ordinary seed-19 repair fixture includes travel at frame 9 and a
separate cut at frame 14 during productive editing. Remaining plus completed
units are conserved through the next edit and final settlement; the
resolved finding links to one repair attempt and its passing check. The
Actions fixture cuts at second 4 during a partly executed test step with
another job capacity-queued. This is distinct from pending board settlement.

An interrupted-review fixture cuts while the reviewer answers a delegate's
clarification and retains a review job traveling toward its pull. Both
trajectories resume that review and produce identical checkpoints; productive
review had not begun at the cut, so preservation of already-delivered effort
is not established by this fixture. A second fixture cuts during a scheduled
meeting after productive review has begun; the restored review resumes with
its prior work retained and matches the uninterrupted checkpoints. This does
not cover every interruption source or schedule. A separate command-boundary
fixture preserves a pending organizational vote and decision gate, records
the same explicit decision after restore, and compares the subsequent
evaluated decision and full checkpoint.

A blocked-steering fixture cuts a native Study J town while a verification
request is waiting for its busy supervisor. After restoration, both
trajectories service the request, record the same positive steering delay and
clear the blocked count; their full checkpoints match at the next frame and
after 80 frames. A second Study J fixture (seed 229, frame 5) has both a
verification and a clarification waiting for one supervisor. It checks
service order, delay retention and the return to editing after the answer.
Blocked initial briefings and other schedules are not established.

These are same-host implementation checks, not empirical validation or
cross-host tests of these additional cuts. They cover native observations,
not restoration of external Study callback collectors or arbitrary
mid-frame execution. Other interruption and governance protocols remain
unverified at explicit live cuts.
Branches with a shared prefix are paired descendants, not independent
replications; fresh seeds supply the replication units.

## Replication-lineage guard and limits

The host Studies reducer and browser/Clover summary and comparison paths
check the recorded week-four `workshop/1` parent in each continuation
receipt before calculating statistics. Siblings in different arms may
share a parent **within** a seed; a parent reused under different seeds,
different parents within a seed, or a duplicate seed/arm cell is rejected.
Missing or malformed parent evidence fails with lineage **unknown**, not an
independence claim. Partial valid blocks can still be inspected. This check
does not change existing trial receipts or valid historical calculations.
When comparing two runs of this Study, the host also checks their receipts
together before pairing: matching seeds must identify the same parent and a
parent cannot be assigned to different seeds across runs. Identically named
arms in separate runs are distinct cells, not duplicate receipts.

Workshop tests restore the week-four parent and then its week-six child
through JSON for each intervention. They compare week-12 postings and
checkpoints, preserve the original parent and reject an edited parent ID
under an unchanged checkpoint seal. `test/continuation-lineage.test.mjs`
also checks conflicting parents in statistics using real Workshop IDs.

The scope is the immediate parent recorded by this specific Study, not a
general ancestry proof. Checkpoint IDs are short corruption checks, not
authenticated or collision-resistant identities; distinct IDs do not
prove independent origins, and a collision may reject valid data. Native
town and campaign-portfolio continuation cuts do not record a parent on
restore. Twin and Workshop intervention cuts record an immediate parent,
but unmodified restores and deeper ancestors cannot be reconstructed from
that field alone. Those paths do not supply a general replication-lineage
contract to the statistical reducers; their ancestry is **unknown**, not
independent. Standalone numerical helpers receiving only values or seed
maps cannot audit ancestry. Other Studies retain their historical protocols
and must establish replication units separately; this guard does not validate
their independence.

## Reproduction

Build with `npm run build`, then use `./repotown studies describe
deterministic-continuation`, `schema`, `validate`, `plan` and `estimate`.
Run `./repotown studies run deterministic-continuation --jobs 1` and repeat
with `--jobs 2`. Compare ordered trial payloads, not timestamps or run IDs.
Use `./repotown studies verify RUN_ID` and `node --test
test/continuation.browser.test.mjs` for the separate transport checks.
