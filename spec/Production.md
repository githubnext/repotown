# Production control loop

[Production.tla](Production.tla) checks the control decisions of a simulated
service. [Production.cfg](Production.cfg) bounds the state, **not** the number
of ticks. TLC explores repeated outages, recoveries, rotations and handoffs,
including deployments at the same boundary as a handoff or a new page.

## Runtime correspondence

`Request` can interleave between ticks. `Tick` corresponds to one atomic
`createProduction().step()` in [production.js](../src/engine/production.js).
The primed values in the model are the results of this tick. In particular,
admission reads the **old** freeze and response reads the **new** owner.

| Model | Runtime and reduction |
| --- | --- |
| `Rotate`, `Ownership` | Two eligible developers alternate. A tick represents 15 minutes; a 672-tick week is shortened to two ticks to force handoffs during active incidents. The same incident advances under the new owner. `responding` records effort during the tick, including the final resolution tick. |
| `Request`, `Deploy` | Two normal submissions total, numbered by arrival; each represents one unit of change. `pending` counts the coalesced batch and `submitted` names its newest snapshot. Success or failure is chosen at admission rather than enqueue. Failure consumes the request without changing the deployed version. A fix or rollback planned by the active incident takes the next slot, even during a freeze. |
| `Runtime`, `Traffic`, `Telemetry` | Weather ranges over clear, rain and storm. Positive-probability outcomes are choices, not weights. The service can stay put, worsen or recover; unavailable cannot jump to degraded. [Telemetry](../src/engine/telemetry.js) has three requests per batch and zero, one or three failures for healthy, degraded or unavailable. Successful and failed requests exhaust the batch. |
| `Respond`, `Authority` | The previous tick's batch and its version stand for one-step delayed telemetry. Initial healthy data stands for the empty pipeline. Symptoms are collapsed into one page. With [on-call intervention and night paging](../src/engine/playbooks/on-call.js) enabled, detection, acknowledgment, investigation and mitigation occupy distinct ticks. Mitigation persists while symptoms continue. The resolved state also represents no open incident. A rollback requires a predecessor and matching observed version; the recency test is abstracted by allowing a fix instead. |
| `Policy` | One-batch aggregation and budget window, critical freeze enabled, budget freeze both enabled and disabled across initial states. Any failure exhausts this small budget. A total outage is critical. A freeze needs two consecutive symptom-free observations to lift. A new symptom resets the count even if not critical. |

`Safety` checks transition order, delayed paging, freeze entry and exit,
priority, authority and version changes. For example, the service may already
be healthy when the delayed outage first freezes deployments. One clean
observation must **not** release a queued normal deployment. After the second,
the earliest ordinary admission is the following tick.

## Progress and limits

`WF_vars(Tick)` rules out a simulation that stops stepping forever. There is
no fairness assumption on submitting work, deployment success, weather or
recovery. `Rotation` checks recurring duty for both developers; `Response`
checks that every detection reaches mitigation. `Recovery` is conditional:
if health eventually stays healthy, the incident closes, the freeze lifts and
both queues eventually remain empty. Submissions are finite and an attempted
deployment may fail. Persistent faults need not resolve or permit normal
deployment.

## Independent checks

[ProductionStaff](ProductionStaff.tla) checks `staff()` with two developers,
three slices per handoff and a five-slice day (work, work, evening, night,
night). The clocks drift relative to one another, so ownership can change
during work, sleep or response. The incident input may change every step.
Each developer has one activity. A response preempts work or sleep, adds one
unit of fatigue plus one for waking, and leaves a resumption cost. Fatigue
saturates at three. At two or more units a response mandates two rest slices;
further pages take priority, but the developer cannot resume feature work
until the rest and context-switch costs are paid.

`Capacity` and `Continuity` check exclusive response, mandatory rest, sleep,
preemption, wake cost and each developer's own balance across handoff. Under
weak fairness of the clock, `RestOpportunity` checks that each developer gets
recurring rest or sleep even under continuous paging. It does not promise an
uninterrupted night. `Recovery` checks full recovery if pages eventually stop.
These are abstract costs, not estimates of hours or productivity.

[ProductionProjection](ProductionProjection.tla) isolates `artifact()`,
`request()`, `deploy()` and `flight` accumulation. Debt and quality each have
two levels. `Snapshots` checks that source edits cannot change pending, live
or previous values; a normal success deploys the queued pair, failure leaves
the live and previous pairs intact, a fix preserves debt without decreasing
quality, and rollback restores the saved pair. `Flight` compares displacement
on a three-position route with scaled throughput (0, 1 or 2) every tick,
including freeze entry and exit. Zero throughput stops the aircraft;
a deployment freeze alone cannot. Freeze and throughput vary independently.
The optional progressive path snapshots the pending pair into one candidate.
New requests cannot replace it. Start, approval and abort preserve live and
rollback slots; promotion requires approval and no freeze, consumes the
candidate and saves its predecessor. This safety check needs no fairness.

These are separate bounded checks, not a proof of their composition or of
JavaScript. The control model collapses all fixes to one version class; the
projection model permits arbitrary emergency admissions because authorization
is checked in the control model. Seeded tests must check concrete artifact
identities, hazard probabilities, telemetry sampling, scheduling costs,
configuration variants and transport, and reproduce any runtime counterexamples.

## Reproduce

Use the [verified CI toolchain](../CONTRIBUTING.md#city-protocol-models)
with `TLA_JAR` set to an absolute path:

```sh
cd spec
for model in Production ProductionStaff ProductionProjection; do
  java -Xmx2g -cp "$TLA_JAR" tlc2.TLC -workers 1 -cleanup "$model" || exit 1
done
```

TLC 1.8.0 (build `5b5eae3`, Java 27, one worker) exhausted all three queues
with no deadlock, invariant, action or temporal violation.

| Configuration | Generated | Distinct | Depth |
| --- | ---: | ---: | ---: |
| [Production](Production.cfg) | 1,017,674 | 101,496 | 27 |
| [ProductionStaff](ProductionStaff.cfg) | 1,079 | 539 | 42 |
| [ProductionProjection](ProductionProjection.cfg) | 3,356,644 | 151,200 | 12 |

During development `Safety` caught an early thaw on the first
clean observation; grouping the full freeze condition on the right side of
the assignment fixed the model.
