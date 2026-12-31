# Where movement changes RepoTown outcomes

## Before: `ddfa77fd3dddae8aeee84d6f317d3f2823d143ff`

Static audit of `src/engine/` at this revision. References below use `P/` for
`playbooks/`. **Headless is not non-spatial.** `createWorld` still builds a
plan, spawns residents, runs coroutines and advances walks. Removing WebGL
does not remove any of the following gates.

### Census and duplicate policy

A **direct scientific input** is a native board call site consuming a world
movement result, location or movement-dependent readiness in a running
simulation. This includes deciding *whether* to start or resume a trip, not
just charging time. Count one source site, not one invocation, actor, action,
seed or receiving metric. Count both endpoints of a proximity test; count a
shared helper once, not again for each caller or its world implementation.
Count alternative treatments separately where they have distinct sites.
Report commands, persistence, presentation and separate game systems apart.

| Native board boundary | Sites at this revision | Count |
|---|---|---:|
| Readiness: admission, hold, dinner | `simulation.js:810,1843`, `attention.js:127` | 3 |
| Job route result and arrival, including instantaneous review | `attention.js:432,436,461` | 3 |
| Claim sender and recipient positions | `board.js:352,356` | 2 |
| Meeting origin, outward and return success; dinner presence | `simulation.js:1570,1571,1580`, `attention.js:610` | 4 |
| **Direct scientific inputs** | **11 ordinary + 1 zero-transit review only** | **12** |
| Additional spatial commands feeding later state | `attention.js:435,615,648`, `simulation.js:934` | 4 |
| Save/restore and consistency checks | `simulation.js:649,650,716,2227` | 4 |
| Read-only dinner status and room inspection | `resource-claims.js:96`, `simulation.js:2235` | 2 |

Thus **16 live boundary sites**, **22 including persistence and inspection**.
The 12 are not 12 independent causal effects. Three further **policy**
sites encode a trip without sampling geometry: two quotes and one deferred
return. They are not additional host reads. Reproduce candidates from the
repository root, then apply the classifications above (not a count of every
occurrence of `travel`, `seat` or `target`):

```sh
rev=ddfa77f
git grep -nE 'host\.(arrived|walk|move|ready|travel|meet|actor|stop|restore)\(|ctx\.(actor|ready)\(|walk\?\.target|actors.get.*\.lot|host\?\.arrived\?' "$rev" -- 'src/engine/playbooks/*.js'
git grep -nE 'job\.returning = HOUR|60 \+ steering\.answering|60 \+ overhead' "$rev" -- src/engine/playbooks
git grep -nE 'yield (api\.(sit|walkTo|enter)|e.+api\.sit)|\.agent\.arrived|if \(r\.delivery\) finishDelivery|if \(r\.arriving && !r\.walk\)' "$rev" -- src/engine/scripts.js src/engine/workflow.js src/engine/world.js
```

The last scan is separate: 16 scripted waits (13 gate gameplay, 3 animate
patrol, wander or data agents), one lab start, one delivery and one portal
arrival. The conditional sit/walk is one wait. Replay does not yield.
`ensureMeetingRoom` provisions the plan; alias bindings, layout, generic
movement machinery, rendering, network snapshots and observers are not
additional decisions. For a different policy distinguish reachable sites
from retained source, including shared paths still used by other policies.

### Families and effects

**Direct** means movement gates work or a mutation; **mixed** means the
calendar or repository rule is logical but movement can affect its outcome;
**indirect** means a downstream dependency without its own route decision;
**visual** means no work depends on the animation itself. References are to
the baseline; `scripts.js` names are distinct from same-named playbooks.

| Native work or activity | Class | Mechanism / evidence |
|---|---|---|
| Personal coding | Direct | Issue → `DeveloperTask` → coding; `P/attention.js:223–295,440–469`. |
| Review, re-review | Direct | Pull → inspection; arrival precedes focus. Study exceptions below. |
| Personal repair, rework | Direct | Pull → coding; internal debug/rework loops do not each depart again (`P/developer-task.sb.json`). |
| Triage / investigate | Direct | Pull; no cognitive setup, still departs. Not the organization investment of the same name. |
| Draft ready | Direct | Pull; also blocked by scripted `memory.editing` (`P/board.js:171`, `world.js:1101`). |
| Planning / program management | Direct | Create issue/epic at Hall, assign at issue, place/close epic redirected to Hall (`P/manifest.js:73–76`, `P/planning.js:9`). |
| Specification, tests and commit/push | Direct | Eight `SPEC_ACTIONS` on issue/pull use personal work (`P/specification.js:5`). |
| Chat and claim broadcasts | Mixed | Chat targets Hall; a separate pre-departure distance check changes who avoids other work. |
| Delegation and assisted repair | Mixed | `AgentSession` brief, coding, CI and verification do not each walk. A delegated clarification starts a nested personal trip; assisted repair cannot draw one (`P/attention.js:285–292,389–414`). |
| Interruptions and resumption | Direct | Answers, cancellation and unpark can displace a worker and require a return (`P/simulation.js:823–836,934–945,1645–1649`). |
| Meetings / standups | Mixed | Attendance and sharing scheduled; seating, interruption and resumption touch the plan. |
| Cafeteria / dinner | Direct | Arrival and continued capacity determine sharing and morale. |
| Organization, community, on-call | Indirect | Participation, projects, demand, reports and interruptions use logical clocks and identities; shared human time and resulting jobs inherit board effects. |
| Portfolio / enterprise | Indirect | Native town leases inherit the board; aggregate switching, handoff and component relocation are not NPC routes. |

| Other NPC family | Class | Baseline evidence (`scripts.js` unless specified) |
|---|---|---|
| Patrol | Indirect | `34–43`: loop can defer board handoff; shares script RNG. |
| Wander | Indirect | `46–53`: random stops and waits; same handoff. |
| Idle | Visual / indirect | `56`: initial placement only; can establish proximity or a zero trip. |
| Greeter | Indirect | `296–299`: reuses patrol, wave produces speech. |
| Reviewer | Direct | `59–81`: walk, concentrate, check current pull, approve if allowed, return to branch, rest. |
| Developer | Direct | `126–170`: travel before floor review, repair, merge, ready or build; idle return to Hall before rest. |
| Dependency maintainer | Direct | `84–96`: walk then recheck public failure before reporting upstream. |
| Guide | Direct | `99–120`: Hall briefing and assigned lesson review/merge sequence. |
| Summoned coder / revision | Direct | `176–247`: sit on issue or walk to pull, revalidate, work, enter Hall before removal. `workflow.js:1372–1404` suppresses duplicate summons while the actor exists. |
| Data-backed agent | Visual | `253–268`: follows visits and displays phases, does not perform coding on arrival. |
| Stargazer | Direct | `273–293`: arrival before reading deployment, playing and possibly starring; wandering delays next poll. |
| Replay | Visual | `303–332`: attempt recorded **before** nonblocking walk, not permission to alter history. |
| Copilot task agent | Direct | `world.js:408–424`, `workflow.js:771–805`: travel reserves a slot; arrival starts four game seconds of work. Resumed running sessions start in place. |
| Workflow courier | Direct / visual | `world.js:426–470,501–505`: arrival calls delivery, including memory; live session reveal is presentation of already accepted work. |

### Which clock pays?

* `world.js:34,57,527–577`, `economy.js:10`, `P/calendar.js:4–6`:
  one game day = 20 game seconds = 86,400 board seconds. A default
  1/30-second frame advances **144 board seconds**; steps round to
  microticks and retain fractions. Active intervals split at deadlines,
  not just frame boundaries. Playback speed and interpolation are not
  work rates. Events → workflows → board → unheld scripts → other walkers
  → clock; a signalled coroutine normally resumes on the next step.
* `layout.js:305–354`, `world.js:206–235,1032–1057`: Manhattan street
  corners, doors, airport detours and seat offsets produce a path. A
  missing destination returns **false** (not zero); already there in the
  requested pose or a degenerate path returns **0**. Otherwise the board
  charges **3,600 active seconds** = 25 default frames = 5/6 game second
  uninterrupted = 1/8 of a default 09–17 workday, irrespective of length.
  `move` spends `dt × remainingDistance / remainingSeconds`. Arrival is
  lot identity, not visual closeness; failure at ordinary departure or
  arrival cancels, not an inferred repository action.
* `world.js:268–288,383–395,438–451,490–505`: ordinary scripts instead
  default to length / 2 cells per game second (60 frames; equivalent
  elapsed board time 144 minutes, **not** charged board travel). Fixed
  speed makes duration length / speed; room players default to 0.8.
  Couriers and outbound lab agents use length / 1.6 (48 frames), courier
  starts stagger by `0.25 × index`; appended routes retain initial speed.
  A held greeting can pause a non-board walker. A yielded script wait
  completes even on `false`; scripts generally recheck domain state,
  not a successful arrival flag.
* `P/attention.js:422–469`, `P/simulation.js:826,1555–1559,2314–2315`:
  review Study `zero` still routes and verifies arrival instantly; `remote`
  bypasses movement and relocation; `coordination` adds 900 preparation
  seconds then works remotely. These are review-only, not a global switch.
  `P/board.js:252–253,279,608` separately quotes **60 minutes** per
  personal offer and `clarify% × (60 + answering minutes)` in expectation
  for unassisted delegation. That affects reward rate, ranking and
  willingness even on a zero actual trip.

### Lifecycle, hidden inputs and accounting

* `world.js:118–166,376–406,969–974,1021–1035`: live/replay lack the
  synthetic board; replication needs explicit board activation. History
  suppresses mutations. A roster member must reach a safe stop (no walk;
  reviewer/developer also resting). Holding pauses normal script execution
  and movement, not all event hooks. Disabling a rule does not release
  unfinished jobs (`P/simulation.js:1826–1845`). Portal transfer checks
  busy state and production capacity, then walks from portal to home before
  starting the script (`world.js:354–358,755–796`). Spawn order and waits
  can shift shared NPC RNG draws; board claim draws are keyed, not that
  stream (`world.js:104–109,248–250`).
* `P/board.js:25–44,347–370,467–508,557–565`: with Clover, local non-Hall
  claims sample Euclidean distance **before** walking (default radius 3),
  then keyed communication probability capped at 99%. Heard claims avoid
  the entire target until expiry (default 120 minutes) or release. Even a
  miss cannot double-book a logical work seat; artifact conflicts also
  apply. A seat here is not a rendered chair. PR placement near the issue
  (`workflow.js:1449–1470`) can affect later spatial inputs.
* `P/attention.js:418–469,562–651`, `P/resource-claims.js:24–38`:
  personal preparation → traveling → work/coding/answer, possibly in one
  transition. Travel occupies human capacity, not engineering, inspection
  or cognitive acquisition. Duty, competing attention, capacity, meetings
  and interruptions can stretch elapsed time. A suspended autonomous phase
  is not another human. `returning` takes priority over `left`; restoring
  a displaced worker preserves unfinished travel or assigns a new trip
  (even a deferred `HOUR` while seated). Do not add overlapping
  `stats.travelSeconds`, human accounting, review ledger and occupation
  totals as separate costs. See [developer flow](../developer-flow.md).
* `P/attention.js:116–150,607–618,684–692`, `P/simulation.js:1550–1584`:
  scheduled meetings use roster, calendar, availability and obligation,
  not arrival, for attendance. Held actors walk within the first and last
  `floor(remaining duration / 4)` seconds, resuming interrupted trips
  afterwards. Ordinary meeting seconds count participants, not extra
  job travel. Dinner spans 17:55–19:05 with five minutes each way.
  During 18:00–19:00 diners must stay held, available and at the cafeteria.
  At least two share reports and gain 5 morale; other invitees lose 5
  (clamped). Hiding the cafeteria removes the lot, not the invitation.
* `world.js:632–694,1058–1071`, `P/simulation.js:428–434,647–658,716,1014–1016,1197–1206,2209–2228`:
  invalid destinations end walks; moved courier targets extend routes,
  invalid deliveries cancel, seats follow tiles, changed scripts restart.
  Lost owners and superseded heads invalidate work. Saves contain held
  actors, paths, distances, room seats/walkers, jobs and broadcasts.
  Restore checks active destination and answering location, with meeting
  exceptions. A no-relocation policy must address those checks, not just
  set trip duration to zero.
* `P/organization.js:177–202,291–353`, `P/attention.js:571–605,621–631`:
  investment and mentoring use available participants and timed projects,
  not co-location; occupied seconds include job travel while supervision
  engineering seconds exclude it. `portfolio-town.js:9–50,94–103,130–139`
  leases actors and agents, advances 25 fixed native frames per hour, and
  saves lots plus board state. Outer world playback defaults to 75 frames
  per portfolio slot (`world.js:547`); do not equate those clocks.
  `portfolio.js:338–344,570–574,606–611` charges logical move, switch and
  handoff costs without city geometry.

## After: transition schema 1

Gameplay retains physical travel, including route failures and time spent
walking. Only local synthetic worlds created with `{ scientific: true }`
can run the policies below or the historical reviewer treatments. Views may
draw those worlds but cannot enable decoupling through game or save data.

The unit below is a **native playbook** activity, not a claim that every
activity has a path. Y = ordinary nonempty legacy route, N = no own
movement charge, I = inherits a parent or shared capacity, M = conditional.
Time means incremental scientific time for movement, not the service itself.
Blocking means occupying or delaying the person because of movement.
Outcome includes eligibility, timing and queue order, not only final counts.

| Family | Move | Time | Block | Outcome | Classification and current owner |
|---|---|---|---|---|---|
| Manual implementation | Y | Y | Y | Y | Accidental digital tax; personal departure, then coding |
| Agent delegation | N | N | N | I | Intentional brief and agent runtime; synchronization is explicit |
| Agent supervision | M | M | M | Y | Accidental clarification trip; reply and return, not agent execution |
| Review | Y | Y | Y | Y | Accidental transit; setup, inspection and validation remain separate |
| Testing | M | M | M | Y | Personal specification/test work departs; local tests, CI and runners do not |
| Diagnosis | Y | Y | Y | Y | Accidental investigation travel; CI notification has no path |
| Repair | M | M | M | Y | Personal repair departs; agent repair and rework inherit their own task |
| Incident response | N | N | I | I | Intentional production allocation; timed board escalation, no inferred dispatch |
| Security operations | N | N | I | I | Intentional timed interruption; subsequent assigned fixes use normal departure |
| Meetings | M | N | N | I | Presentation-only seats; intentional calendar and interrupted task resumption |
| Organizational work | M | M | M | Y | PM and chat depart; investment, mentoring, community and broadcasts are logical in remote |
| Cross-repository work | I | I | I | Y | Identity is organizational, not a building; optional explicit switch and authorization |
| Campaign execution | I | I | I | I | Native leases inherit town settings; portfolio switches are intentional abstract costs |
| Meals/social | M | N | M | Y | Intentional social window; physical cafeteria gate only under routed policy |

**Census using the same grep above**, adding `present|advancePresentation`
to the command alternatives: **13** potential scientific input sites
(three readiness, four departure/arrival including instantaneous and
physical return, two proximity, three room, one dinner). The extra site
checks physical return arrival. In eligible remote digital board work with idle or
ambient residents **zero** consume presentation as a scientific gate.
Readiness still protects real scripted work and portal starts, not tagged
walks. Room commands still choose pose/seat or no animation, not attendance.
Other live commands: four retained plus three new presentation sites
(`present` and two interval paths through `advancePresentation`). Six
save/inspection sites remain. The three independent timing assumptions
(two offer quotes and one deferred return) become **zero**: use one
forecast and the actual route on resumption. Two policy implementations
(ordinary execution and review override) become **one** resolver, including
the historical override adapter. Fourteen families now have explicit
semantics above; this is not fourteen new cost knobs. Before there was no
scenario-wide policy, only the reviewer experiment.

### Ownership and limits

| Cost | Authoritative charge |
|---|---|
| Transit and organizational coordination | Policy quotes; scheduler spends waiting, effort and required travel sequentially. Objective handoffs and senior repair transfers retain priority. |
| Context and readiness | Flow owns focus/recovery; review lifecycle owns setup. Optional substitute preparation requires zero setup; context acquisition excludes flow-owned actions. |
| Implementation, testing, agent computation | Task, runner and agent clocks. Brief/reply/verification coordination does not replace their service. |
| Queueing and attendance | Review ledger records waiting; meeting clock owns attendance even when a room cannot be drawn. No second bill for seating. |
| Occupation | Scheduled = occupied + blocked + idle. Transition waiting is blocked; coordination and physical travel are occupied. Cognitive time overlaps; interruptions count once per paused transition. |
| Presentation | World advances existing paths in simulated seconds. `presentationSeconds` records board-managed animation only, never capacity; ordinary scripted walks are outside this measure. |

The [configuration reference](../../skills/repotown/references/playbooks.md#work-transitions)
specifies charge conditions. A failed required route cancels the claim;
missing scenery cannot invalidate remote work. Removing actual repository
work, changing its head, losing eligibility or an actor can still cancel it.
Remote work may finish mid-walk: the actor continues, is redirected from
the current pose on another assignment, or resumes ambient behavior on
release. The nominal one-hour visual budget is not an eligibility deadline.
Ambient patrol, greeting and wandering use separate presentation random
streams in independent modes. Rendering and interpolation consume neither
board draws nor service. The clock step remains a scientific input; frame
rate is not a substitute for changing it.

Scripted gameplay waits, lessons, courier delivery, launches, production
allocation, spatial challenges and portal arrivals remain intentional.
Passive replay and data agents are presentation-only. Dependence on the
timing of arbitrary mixed gameplay scripts is **unresolved for scientific
use**: a script can itself mutate the repository. Do not infer invariance
for such workloads from the controlled board comparisons. No calibration
or empirical estimate of commute or coordination time is available.
