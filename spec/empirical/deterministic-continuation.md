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

`test/continuation-state.test.mjs` verifies exact JSON-restored suffixes and
random-stream positions with explicit live-state preconditions. Native
fixtures include open-pull review requests, payroll reservations, active
delegate editing, unfinished verification and clarification phases, and an
active repair assignment traveling toward a pull with a linked confirmed
defect. The repair cut does not show that productive repair has begun.
A separate Actions fixture includes one running and one capacity-queued job.
Workshop branches record the same parent checkpoint and their exact
intervention identities.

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
after 80 frames. This covers one verification request, not blocked brief or
clarification requests, other schedules or cross-host transport.

These are implementation checks, not empirical validation. Other interruption
and governance protocols remain unverified at explicit live cuts. Other
checkpoint boundaries remain limited to the cases and steps in the table above.
Branches with a shared prefix are paired descendants, not independent
replications; fresh seeds supply the replication
units.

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
