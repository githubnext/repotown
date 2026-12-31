# RepoTown City Server and Replication 1.0

## Editor's Draft, 12 December 2026

- **Short name:** repotown-city-v1
- **Editors:** RepoTown contributors
- **Feedback:** repository issues and pull requests
- **Implementation:** `src/engine/net/`, `src/server/multiplayer.mjs` and
  the optional local assistant in `src/runtime/serve.mjs` and `src/server/clover.mjs`
- **Service:** `cracktro.city.v1.City` in `spec/city.proto`

## Abstract

One server decides all changes to a simulated repository. A client can
display its own edits immediately, but only a server snapshot or delta can
confirm them. This document defines what a replica knows at each point,
how a slow reader catches up without an unbounded queue, and when clients
can expect to agree.

## Status of This Document

This is a project request for comments in W3C specification style, not a
W3C Recommendation or an IETF RFC. It describes the implemented v1 protocol.
It does not specify GitHub synchronization, hosted sign-in, local saves,
or the separate `city-play` phone controls.

## Card game service

`cracktro.city.v1.CardGames` shares the City RPC transport, not City rows,
predictions or simulation time. A replay server does not offer this service.
Install a validated Planetarium on the operator's `server.cardGames.install(manifest)`
or supply it under `data.planetariums` at server creation. Workshop is
preinstalled. The operator's registry is not writable over RPC. A new
installation affects new matches only.

```js
const cards = client.cardGames;
const access = await cards.start({ game: "workshop:duel", players: ["human", "builder"] });
const stop = cards.watch(access, state => console.log(state.revision, state.legal), console.error);
// From a current projection v and a move m in v.legal:
// await cards.submit(access, { ...m, seat:v.seat, revision:v.revision, id:crypto.randomUUID() });
// stop(); await cards.close(access);
```

`Start` returns `{id, token, catalog}`. Keep the random owner capability
private; share only `id` for spectator `Watch`. Clients cannot set the
server seed or impersonate an NPC. `Command` takes `{id, token, command}`;
the authority serializes moves, checks the active seat, exact revision,
inputs and intent, and returns `{revision}`. Retry the same command ID
and payload for the original receipt. A stale revision or conflicting
reuse fails without spending anything. `Close` requires the owner token.
Matches live in memory (64 per authority); closing the server ends them.
For the visual table pass the full access object to
`viewer.cardGames.resume(access)` on a connected viewer. A connected
`viewer.cardGames.start(id)` also returns that object. Keep it out of
diagnostics and URLs. Destroying a viewer detaches; **Leave game** closes.

`Watch` sends `{snapshot}` first, then `{base, changes, append}` with
replacement top-level fields and the new public history suffix. Only one
frame is outstanding. An ACK coalesces pending changes against the last
sent projection. Reopen `watch` with the same access on reconnect or after
a gap. A watcher never receives the seed, hidden identities, deck order
or private decision scores. Hidden zones are `{count}`. Legal moves and
failed predicates are visible only to the acting seat. Scores, resources,
game variables, action names and town inputs are public.

The server samples current open issues, open PRs and simulation time at
commit, including after asynchronous child decisions. The sole allowed
town effect is enqueueing a numeric `cards:signal` in a synthetic town
(`host:false`, `cardSignals` not false). All fallible card work completes
first; denial leaves revision, cards and balances unchanged. This commits
event delivery to the town queue, not the success of arbitrary listeners.
The standalone worker uses local observations sampled at start and human
submission and posts signals to its local host. Controlled studies simulate
the queue without live writes.

For an explicitly authorized Copilot opponent only, import `cardChildSession`
from `src/server/copilot-decisions.mjs`. Pass `cardChild: cardChildSession(sdkClient)`
in server options and use the **host** `server.cardGames.start({game:
"workshop:duel", players:["human","child"]})` to obtain owner access.
The disposable tool-free child receives only its projection and rules.
This may incur model charges; a manifest or RPC cannot request it.
An invalid or failed decision stops automation with an explicit error.

## Table of Contents

1. [Conformance](#1-conformance)
2. [Authority and state](#2-authority-and-state)
3. [Connections and RPC](#3-connections-and-rpc)
   - [Local GitHub access](#31-local-github-access)
4. [Transactions and simulation updates](#4-transactions-and-simulation-updates)
5. [Watch and flow control](#5-watch-and-flow-control)
6. [Replica reconciliation](#6-replica-reconciliation)
7. [Consistency and failure](#7-consistency-and-failure)
8. [Example execution](#8-example-execution)
9. [Temporal contract and verification](#9-temporal-contract-and-verification)
10. [References](#10-references)

## 1. Conformance

Sections 1-7 are normative. Examples, verification notes and references
are informative. The key words **MUST**, **MUST NOT**, **SHOULD** and **MAY**
have the BCP 14 meanings in [RFC 2119] and [RFC 8174] only in capitals.

The *server* owns one in-memory city. A *replica* is a client of one
`Watch` stream. An *endpoint* carries calls between the two; an *adapter*
maps a transport to an endpoint. Implementations MUST follow the rules for
their roles. The proto describes payload shapes; this document defines the
JSON representation, omitted fields, ordering and lifecycle. No binary
protobuf or HTTP/2 implementation is required.

## 2. Authority and state

Between complete steps, persist `server.checkpoint()` privately. Recreate
with `createServer(null, game, { checkpoint, playbooks })` and matching
options. Reconnect by opening a new watch: first consume its full projection
and `ack`, then issue the next sequence. A decided request stays decided
across disconnect, even on rejection. Reusing an acknowledged number never
executes it again. Transports, timers, live intelligence and independent
card sessions are not recoverable from a city delta or checkpoint.

The server MUST own the game, simulation clock, scripts, NPCs, economy, production,
layout and committed document. Neither a prediction, a roster change nor a
transport acknowledgment changes that document. The initial repository
data is a seed, not a continuing upstream authority. A commit is in memory;
it is not a GitHub write or a promise of persistence across restarts.

| State | Meaning and scope |
| --- | --- |
| `revision` | Global document revision, initially 1. |
| Row `{key, ord, rev, value, lot}` | `ord` is insertion order; `rev` is the global revision of the last value or lot change. `lot` is `[blockX, blockZ, slot]` or `null`. |
| Tombstone | Key and deletion revision, not a live row. |
| `seq`, `Delta.ack` | Per-client request number and highest number decided, initially no decisions (`ack: 0`). |
| `sent` | Per-Watch revision captured for sending, not the client's last applied revision. |
| `time`, `frame` | Simulation seconds and step count, independent of document revisions. |
| Credit | Per-stream permission to send another delta, unrelated to transaction decisions or AI Credits. |

The singleton keys are `repo` (name and host), `branch` and `events` (an
array of repository data, **not** the live event stream). Collection keys
are `<collection>/<id>` for `features`, `issues`, `pulls`, `runs`, `deployments`, `releases`, `agents`,
`dependencies`, `codeScanning`, `memories`, `queues` and `people`. Only historical replay
includes `advisories/<id>` digests. Ordinary servers MUST omit advisories from
snapshots and reject writes to those rows. IDs in operation keys
MUST be nonempty, trimmed and at most 120 UTF-16 code units. A flow key
is `flows/<from>><to>` (for example `flows/a>b`), with nonempty trimmed
endpoints. The key determines the stored identity, not fields supplied
in the value. See [repository data](city.md#data) for model constraints.

## 3. Connections and RPC

An adapter MUST preserve frame order in each direction and isolate calls
of different connections. It MUST NOT silently resume a broken delta chain:
the protocol has no replay request, base checksum or gap-repair exchange.
An endpoint provides `post(text)` and `listen(callback)` returning an
unsubscribe function, or equivalent `MessagePort` operations.

| Profile | Establishment and lifetime |
| --- | --- |
| Direct or worker | `createServer().serve` accepts an endpoint. `spawn` initializes a worker and transfers a port per client. Worker readiness is not replica readiness. Unbound ports are for trusted callers. |
| [Shared multiplayer](city.md#shared-multiplayer) | The browser sends the join token as the first WebSocket message at `/.repotown/multiplayer/socket`. Admission checks the token and player cap. `hello` supplies an assigned ID, player count and invitation. The server binds that ID; roster and keepalive messages are not deltas. |
| [Room](room.md#pipe) | `hostRoom` binds each `city` pipe link to the participant ID supplied by the room. `roomEndpoint` uses an existing connection or WebSocket with SSE/long-poll fallbacks. Leave/reset releases links. The adapter MUST detach from borrowed connections, not close them. |

The room adapter splits presenter frames longer than 262,144 UTF-16 code
units into at most 32 consecutive slices of that size (the last may be
shorter), prefixed `~city:<zero-based index>/<count>:`. Reassemble on
the same connection before RPC delivery. Fragments do not consume extra
Watch credit. Oversized responses or out-of-order slices fail the link
with `UNAVAILABLE`. Participant request limits are unchanged.

`clientId` MUST be a string of 1-64 UTF-16 code units. A bound server
MUST supply the bound ID when omitted and reject a different claim with
`PERMISSION_DENIED` before dispatch. An ID is not an authentication
mechanism. Adapters SHOULD protect join links and use encrypted transports
outside trusted local environments. Identity binding does not confer row
ownership: admitted replicas can propose edits to the same document.

Frames are [RFC 8259] JSON text beginning literally with `{"cs":1`.
Payloads use lower camel case and JSON numbers, not stringified `uint64`
values. Counters MUST stay within JavaScript's safe integer range. `id`
is a numeric call ID unique among outstanding calls on this endpoint,
not a participant ID, sequence number or revision.

| `k` | Direction | Fields in addition to `cs`, `k` |
| --- | --- | --- |
| `call` | client to server | `id`, `m` = `/cracktro.city.v1.City/` followed by `Transact`, `Watch` or `PortfolioAction`, `p` request, `t` timeout in ms (0 disables it) |
| `msg` | server to client | `id`, `p` = one Watch delta |
| `end` | server to client | `id`, `s` = `{code, message}`, optional unary result `p` |
| `ack` | client to server | `id` of Watch, `n` credits returned |
| `cancel` | client to server | `id` of call to abandon |
| `fatal` | adapter/server to client | `s` failing all calls on the channel |

With `game.portfolio`, Watch includes `portfolio` on the first delivery and
when the slot or event count changes. `PortfolioAction` accepts only a
host-configured action name for that bound endpoint and the last observed
portfolio event count. Missing grants and historical replay give
`PERMISSION_DENIED`; a stale count gives `ABORTED`. A success returns the
new event count, not a document revision. Clients do not predict these
actions. Ordinary room participants have no grants by default.

The receiver ignores non-protocol frames. The server ignores a second
call with an outstanding call ID. Unknown methods end with `UNIMPLEMENTED`
(12). Other status codes include `OK` (0), `CANCELLED` (1),
`INVALID_ARGUMENT` (3), `DEADLINE_EXCEEDED` (4), `ALREADY_EXISTS` (6),
`PERMISSION_DENIED` (7), `ABORTED` (10) and `UNAVAILABLE` (14).
Cancellation releases call resources without requiring a reply.

Worker endpoints also serve `cracktro.city.v1.TownByte` on separate call
IDs. Its `Watch` pins a source revision and delivers one [game frame](townbyte-spec.md#webgl-presentation)
or status at a time, with one credit returned per message. `Command`
addresses a subscription on this connection only. Neither method changes
City Watch credits, document revisions or transaction acknowledgments.
Leaving a room cancels its game subscriptions. A server without a worker
returns `UNIMPLEMENTED` for this optional service.

### 3.1 Local GitHub access

Local GitHub and Copilot capabilities use private HTTP endpoints, **not**
City RPCs. The server MUST NOT expose them on shared or participant
listeners or in hosted mode. Neither City admission nor a chat ID grants
access. The room's fallback username lookup MUST use only the public
GitHub API without credentials, never the presenter's `gh` account.

| Endpoint | Required launch fragment | Scope |
| --- | --- | --- |
| `/.repotown/clover` | `clover` | Catalog, chat and Planetarium files, only with `--copilot-sdk` |
| `/.repotown/models` | `models` | Local `gh aw` inventory, not in room or multiplayer mode |
| `/.repotown/replay?id=…` | `replay` | Local replay preview only; current title and body for a visible issue, pull request, milestone or release in that town |
| `/.repotown/city/api/` | `city` | Live state, issue and workflow reads; actions only in write mode |
| `/.repotown/city/api/` with `--city-tasks` | `room` | Presenter reads and confirmed cloud tasks, not ordinary writes |

On each launch the server MUST generate fresh, independent, unpredictable
keys for the enabled capabilities. Only the local operator's launch link
carries these URL fragment parameters. A key MUST NOT substitute for a
different capability or appear in HTML, invitations, replicated state, SDK prompts
or request logs. The browser MUST remove the parameter from history,
preserve other launch parameters and keep the key at most for the tab
session. Possession of the private link authorizes use on this machine;
the server does not authenticate an OS account.

Replay lookups MUST derive the repository and item kind from authoritative
rows, never an endpoint or repository supplied by the viewer. The result is
transient inspector text, not a City transaction, event or SQLite update.

Before reading a request body, serving cached data or running any local
`gh` or SDK operation, the server MUST check **each** request:

1. Require a permitted loopback Host, a direct `127.0.0.1` socket at both
   ends and no `Forwarded`, `X-Forwarded-*` or `X-Real-IP` headers (403).
2. Require a same-origin `Origin` on POST and reject conflicting `Origin`
   or `Sec-Fetch-Site` values on either method (403).
3. Compare `Authorization: Bearer <key>` with the current endpoint key in
   constant time. Missing, unrelated and prior-launch credentials fail (401).

The preview MUST resolve repository identity offline. A periodic refresh
MUST be driven by an authorized state request, not by startup or an
unattended timer. The poll interval limits refresh frequency. An authorized
action may still refresh state immediately. Existing mode, room, repository
and write checks apply independently of admission.

Live browser and Copilot canvas clients hold an authenticated `GET state`
with `since` (last publication revision) and `version` (document version).
The server waits up to 25 seconds, returning `null` on timeout, metadata
for an unchanged document, or a `delta` with a matching `base` and City row
operations. It sends a full snapshot for a missing base or changed row order.
Closing the request cancels its pending timer. Concurrent requests share
one repository refresh. Authenticated `POST polling` sets `{ enabled, interval }`
in milliseconds (5000–3600000) for this preview, without granting write
access or overriding API cooldowns. Changes wake pending readers even
when automatic refresh is off.

Single-player polls may start one background `gh aw logs` read at most
every five minutes for a changed or incomplete sample of up to 20 completed
factory runs. Skip low API budgets. Publish only the grouped episode graph
in `state`, independently of the document version. A failed read MUST NOT
discard the last good graph or block repository updates. Recovering none
of the requested runs counts as a failure even if the command succeeds.
Recovered runs with no edges are a valid sample.

For [Clover](city.md#clover-console), `GET` returns the repository, skills and command names without starting
the SDK. `POST` accepts a prompt, optional chat ID and town snapshot.
Invalid requests MUST NOT start SDK work, modify chat history or evict
another chat. An unknown chat returns 410; a concurrent turn in the same
chat returns 409. Up to four chats are retained; a new chat may evict the
least recently used idle chat, or fails with 429 if all are busy. Idle
chats expire after 15 minutes.

At startup the preview reads optional `clover.prompts` contributions
from `.repotown/clover.json` in its working directory. Matching `shared`
and mode-specific entries are appended, in manifest order, after the fixed
built-in prompt from the packaged `src/server/clover.contributes.json`.
The server MUST NOT source prompt contributions from request bodies, town
state, Planetarium extensions or model output. Additions do not change tools,
approvals or the independent reviewer's instructions.

A turn can return `{chat, queryId, ui}` to request the current viewer's
read-only WebMCP `ui` query. The client fixes the viewer and query kind,
and posts `{chat, queryId, result}` with the same local authorization to
continue the turn. Query IDs are single-use, scoped to that chat and expire
after ten seconds. A final `contributes` array is a proposal only. Its
`summary` comes from a fresh, tool-free SDK session comparing the approved
and proposed arrays. Only the currently installed `clover.projections`
style can select the reviewer's fixed instructions. The summary is plain
text for the player, never input to the authoring session.

Both reply kinds MAY carry `reasoning`, an array of strings holding the
`assistant.reasoning` content the SDK emitted since the previous reply. The
server forwards only the main agent's reasoning, never subagent reasoning.
The client renders it as collapsed reasoning before the answer and never sends
it back to the model.

The operator's client posts `{extensions:"load", scope}` on town load.
**Install extension** or **Reload extension** posts `{extensions:"approve",
scope, chat, proposal, id, name, lot}`. This consumes a single-use proposal
from the chat. Only the server's reviewed contributions and summary are
written, under `.repotown/extensions/<town-key>/<id>.json` in a matching
checkout. Neither the model nor shared players can trigger the write.
Without a matching checkout, `load` returns `{tiles:[], browser:true}` and the
client keeps approved Planetariums in IndexedDB, never posting `approve`.

An answer, extension or plan MUST NOT mutate the City document or launch an agent
session. Only a separate player action can accept a proposal. Cloud work
still requires the presenter's explicit confirmation. Clover credentials,
chat IDs and transcripts MUST NOT be sent over `Watch` or room pipes.

## 4. Transactions and simulation updates

In historical replay mode only the local replay driver applies transactions.
Before committing an event, the server MAY replicate provisional NPC work.
It MUST reconcile the resulting rows to the recorded projection even if the
attempt failed, changed unrelated fields or created additional rows.
The server MUST reject every `Transact` RPC with `PERMISSION_DENIED`, even
before a watch. Replicas MUST NOT predict writes or emit events in this mode.
The `replay` flag conveys no authority to resolve items through the private API.

The server MUST serialize `Transact({clientId, seq, ops})` in arrival
order, not timestamp order. `Watch` is not a prerequisite for the raw
method. A predicting client MUST wait for its first full image and use
one increasing sequence per identity, starting at 1 for a fresh identity.

1. Validate identity and positive safe integer `seq`. Failure here MUST
   NOT advance the decision counter. Synchronize simulation changes.
2. If `seq <= ack`, return `{seq, revision, duplicate: true}` with the
   **current** revision, without applying the request. This is not a
   replay of the original result. Gaps are permitted; skipped lower
   numbers cannot subsequently be applied under this counter.
3. Set the sender's `ack` to `seq` **before** validating the batch.
   Stage the operations in order. Each optional non-null `rev` MUST be a
   nonnegative safe integer matching the row **before the batch** (0
   for absence). In contrast, a merge reads earlier writes in this batch.
4. Discard net no-ops (the implementation compares JSON serializations).
   If writes remain, validate the entire resulting world, including
   references and script names, before committing. A failed precondition
   or missing merge target is `ABORTED`; invalid operations or resulting
   data are `INVALID_ARGUMENT` over RPC. On rejection the server MUST
   discard **all** staged writes and emits, but retain the decision.
5. Commit the net writes, then enqueue staged events in order, overwriting
   `client` with the sender ID. Return `{seq, revision}`. A successful
   unary response does not mean a replica has received the change.

`ops` MUST be an array of at most 4,096 operations. Empty batches are valid.

| Operation | Effect |
| --- | --- |
| `put` | Create or replace `key` with `value` (object, except `events` requires an array). |
| `merge` | Apply an object [JSON Merge Patch](https://www.rfc-editor.org/rfc/rfc7396) to an existing object row. `null` removes a member; arrays replace. |
| `delete` | Remove a collection row; absent is a no-op. Singletons cannot be deleted. |
| `emit` | Queue a world event with `type` of 1-60 UTF-16 code units and optional object `detail`. `*`, `model:changed`, `pipeline:changed`, `tx:rejected` and `disconnected` are reserved. |

The server MUST reject client changes to scenario policy (`requiredReviewers`,
`reviewRoute`, `responsePlan` and `requireCI`) with `PERMISSION_DENIED`.
When the merge queue is required, clients MUST NOT change the home repository,
default branch or a protected pull's repository/base, or set a protected pull
to `merged`, including on creation. Check net writes before applying the
world update. A client event is not a queue command. Trusted host replacements
are observations, not successful queue decisions.

Each nonempty commit MUST increment `revision` once, stamp changed rows
and changed building lots with it, and mark deletions at it. Existing
rows retain `ord`; newly inserted rows append in staged order. Recreating
a key after a committed deletion assigns a fresh `ord` and supersedes its
tombstone. A delete and put within **one** batch are a single net write.
Rejections, duplicates, no-ops and emit-only batches do not themselves
increment `revision`.

Simulation changes MUST enter the same revision stream. `syncWorld`
compares exports of the previous and current world models before a
`data()` or `revision` read, a validly addressed transaction, a new Watch
or a broadcast with watchers. It preserves unrelated raw fields and row
revisions. Simulation-only people are represented by NPCs, not new
`people` rows. Several steps can become one commit; a simulation commit
can precede even a rejected client write. Event dispatch on a later step
can itself cause further changes.

## 5. Watch and flow control

The core server MUST reject a second active Watch for one ID with
`ALREADY_EXISTS`. The room adapter handles takeover **before** this check:
a new Watch from the participant replaces its previous watching link.
Registration starts at the current live event cursor with four credits.
The first message MUST consume one credit and contain a full image.

Every delta carries `revision`, the recipient's `ack`, `time` and `frame`.
Absent lists represent no entries. The following rules define one capture:

| Field | First image (`full: true`) | Subsequent delta |
| --- | --- | --- |
| `game`, `map`, `step`, `interval` | Game ID, map input or `null`, step seconds and snapshot interval seconds | Omitted |
| `features` | Immutable `game.features` boolean switches; omitted by older servers means all enabled | Omitted |
| `replay` | `true` only for a read-only historical replay | Omitted |
| `rows` | All live rows in document order | Complete live rows with `rev > sent`, in document order |
| `removed` | Omitted | Keys with deletion revision greater than `sent` |
| `npcs`, `gone` | All current NPCs, no removals | Changed/new records and vanished IDs relative to the last sent sample |
| `economy` | Whole economy or `null` | Whole replacement only on change; `null` disables it |
| `production` | Public production snapshot or `null` | Whole replacement only on change, even at the same document revision; `null` disables it |
| `weather` | `"clear"`, `"rain"`, `"storm"` or `null` | Replacement only on change, even at the same document revision; `null` means the town has no simulated weather |
| `episodes` | `{ runs, traits, episodes, limited? }` weighted town graph and grouped evidence | Whole replacement only on change, even at the same document revision |
| `pipeline` (field 21) | Public decision sample or `null` | Whole replacement on a changed sample serial, even at the same document revision; `null` clears |
| `architecture` | Optional aggregate counters for authoritative playbooks | Whole replacement when the software revision changes; no private graph, plans or fault attribution |
| `events`, `dropped` | No historical replay | Retained events after this Watch's cursor, plus the count missed through eviction, if any |

The production snapshot MUST NOT include the simulator's private fault
journal. A replica reads `client.production` and `client.weather` and MUST NOT run a second
production simulation or predict deployment outcomes.

The server groups connected work on initial load and samples changed
relationships and run history at most once per simulated second, including
when nobody is watching. Only observed handoffs have run IDs. The sample
is capped at 400 traits, with `limited: true` on overflow. Replicas emit
`episodes:changed` when replacing `client.episodes()`, even without a
`model:changed` event. They MUST NOT reconstruct causal traits from
possibly dropped events. This observation does not replace configured
`flows` rows.

With `simulation.explain` and an active synthetic board, `pipeline` is:

```text
{version:1, serial, at, productionAt, stock, limits, totals,
 items:[{repo,id,episode,head,opened,route,humanGoal,votes,checks,stage,waits,reason,owner,position}],
 runs:[{serial,kind,target,queuedAt,start,due}],
 groups:[{id,tail,position,phase,sentAt,expires}],
 firstSeq,lastSeq,evicted,rows,limited,omitted:{items,runs,groups,rows}}
```

Otherwise send `null`. `serial` advances on changes to public content
excluding `serial` and `at`. `at` is board seconds at that cut, not a
heartbeat; `productionAt` is the last acknowledged airport time in hours
or `null`. `stock` holds exact simultaneous town gauges, `limits` capacity
and queue bounds, `totals` cumulative public flows. Never send private
saves, defect ledgers or production truth. Votes are counts, positions
one-based, unavailable values `null`.

Cap items, runs, groups and decision rows at 128, 128, 100 and 32.
To fit 128 KiB of UTF-8 JSON remove oldest decisions, then trim runs,
groups and items from the end in that order. `omitted` counts each cut;
`limited` is true iff any detail was omitted. `evicted` counts only
rotation of the 256-decision source ring. `firstSeq` and `lastSeq` bound
the consecutive transmitted suffix; both are `null` for an empty suffix.

The replica MUST validate bounds and deeply freeze the replacement before
notifying `pipeline:changed`. A missing partial field retains the previous
sample; a full image resets it. Never predict decisions or derive them
from events. `client.pipelineGap` and the notification's `gap` count
missing decisions at this cut: subtract the prior last sequence (zero on
full or after `null`) from `evicted + omitted.rows`, floored at zero.
This also detects fully trimmed suffixes and is independent of `dropped`.

NPC samples include position rounded to thousandths, direction, activity,
script and presentation state, including optional `carrying`. A person
without a row has `avatar` and `label` on its sample. The live ring holds
256 dispatched events. Unserializable events and events whose serialized
text exceeds 4,096 UTF-16 code units never enter the ring and do not count
toward `dropped`. A transaction acknowledgment is not an event receipt.

On a flush the server MUST capture all eligible deltas from one snapshot
before invoking delivery callbacks. A changed decision alone requires a
delta; a clock tick alone does not. The server MUST NOT send without
credit. Each send consumes one credit and advances the stream's sent
cursors at capture, **not** on receipt. A blocked stream retains its
cursors. The next eligible flush coalesces intervening edits into the
latest values or removals; it need not reproduce intermediate revisions.

The server MAY collect a tombstone once every active Watch has been sent
at least its deletion revision, or if there are no watchers. A stream
without credit still counts. This is safe before receipt because earlier
messages remain ordered on that connection. A new connection gets a full
image instead.

The consumer MUST return credit only for consumed messages. The RPC client
returns one in a later task after handling each message; a direct watcher
uses `handle.ack(n)`. Credit is capped at four. Returning credit does not
itself flush. `start()` schedules 1-120 snapshots/s (default 20), skips
missed ticks and schedules an early flush for new decisions. Manual hosts
MUST keep calling `flush()` for progress. Pausing simulation steps does
not revoke a Watch or prevent transactions.

## 6. Replica reconciliation

The replica MUST keep confirmed rows separate from the visible prediction.
`update(data)` validates a whole input document but sends only changed
puts and deletions relative to the **visible** document, with no implicit
revision guard. It does not send an unchanged document or reorder existing
rows. An unseen concurrent addition is therefore not an implied deletion.

1. Validate a proposed transaction against the visible view, using
   confirmed revisions for guards. On local failure, do not send it or
   allocate a sequence number. Otherwise enqueue a copy and predict its
   row effects immediately. Do not execute scripts or predict emits.
2. Apply Watch messages in order, including equal-revision messages. On
   `full`, clear confirmed rows, NPCs and prior layout first. Replace
   supplied rows, reinserting a key whose `ord` changed, and remove the
   keys in `removed`. Use authoritative lots for confirmed land buildings.
   Release rows have no grid lot. Derive Shipyard docks in document order
   on the bank between the northern road and the river.
3. Retire all pending requests through `ack`. Rebuild the visible view
   by replaying the remaining requests in sequence against confirmed
   state, skipping any batch that no longer applies. A successful unary
   response alone MUST NOT retire a prediction. On RPC rejection remove
   that prediction if still pending, rebuild and report `tx:rejected`.
4. Replace supplied economy, production, episodes, pipeline and NPC state, remove `gone` NPCs and deliver
   live events. `ready` resolves only after the first image is installed.
   Renderers MAY interpolate between samples (default delay: two
   intervals); displayed positions are not committed rows.

## 7. Consistency and failure

**Safety.** Within one stream, confirmed rows after a complete message
MUST equal the committed document at that message's revision. Revisions
and decision counters never decrease within the stream. They need not
advance together. Concurrent unguarded replacements resolve in server
order; merges on independent fields can both survive. A stale guarded
batch cannot partially commit. Different replicas need not agree at the
same wall-clock time.

**Progress.** If document changes and submissions cease, outstanding
requests are decided, the Watch stays live, eligible flushes continue,
and messages and returned credits eventually arrive in order, confirmed
and visible rows MUST eventually equal the final document, with no pending
predictions. There is no latency bound, event-history guarantee or
requirement for interpolated positions to agree. During continuous writes
replicas can skip revisions. Loss of credit or a stopped manual host can
stall a stream indefinitely.

**Termination.** Cancellation, failed delivery or endpoint shutdown MUST
release the affected Watch, not another stream reusing its ID. The server
forgets that Watch's client decision counter. A failing watcher MUST NOT
prevent delivery to others. Manual `flush()` reports delivery failures
after the batch; timed delivery logs them. Reentrant flushes run after
the current delivery pass. `stop()` stops timers; `close()` also tears
down served calls and clears Watch and client state.

A replica treats unexpected stream end as disconnection, not confirmation.
After loss, establish a fresh endpoint and Watch, discard stale frames and
predictions, and wait for the full image. A timeout or lost response
does not undo a commit. **There is no exactly-once guarantee across
connections.** Do not blindly replay ambiguous requests, especially emits.
A raw caller that used `Transact` before subscribing may already have a
nonzero counter; it SHOULD use a fresh ID for a new predicting replica.

## 8. Example execution

Alice and Bob start at revision 1. Bob receives a full image and three
NPC-only deltas without returning credit. The following operations concern
a single issue:

| Step | Server decision | Effect |
| --- | --- | --- |
| Alice merges with `rev: 1`, `seq: 1` | Commit at 2 | Alice can receive the changed row and `ack: 1`. |
| Bob merges with `rev: 1`, `seq: 1` | `ABORTED` at 2 | Bob rolls back; his decision counter is 1 despite rejection. |
| Alice deletes, then recreates in separate calls | Commit at 3, then 4 | The live row has a new `ord` and `rev: 4`. |
| Bob returns one credit; host flushes | No new commit | Bob receives the new row and `ack: 1`, not a deletion followed by a put. |
| Bob reconnects after Watch removal | Full image at 4 | A fresh counter starts at 0; no earlier live events are replayed. |

## 9. Temporal contract and verification

The following Temporal Logic of Actions (TLA) formulas summarize the
executable TLA+ modules in the source checkout. `[]` means always, `<>`
eventually, `[Next]_vars` permits a stuttering step, and `WF_vars(A)`
requires progress if action `A` remains continuously enabled.

```tla
Spec == Init /\ [][Next]_vars /\ WF_vars(Flush)
        /\ \A c \in Clients : WF_vars(Receive(c)) /\ WF_vars(ReturnCredit(c))

Safety == [](StreamSafety /\ DeletionSafety /\ SampleCut /\ GapVisible)
Convergence == \A c \in Clients : (<>[]Live(c)) =>
    <>[](watch[c].applied = Rev /\ watch[c].rows = Rows /\ watch[c].observed = observation
         /\ watch[c].credit = Window)
```

This is the **row and sample Watch projection** for an independent
observation (production, episode graph or pipeline): changes are bounded, so
both eventually stop changing. `Live(c)` means a Watch is registered,
not that its first image has arrived. No fairness assumption forces a
connection to open or stay open. `history` records snapshots for the
checker only; neither the server nor the wire stores this history.

| TLC model and bounds | Implementation correspondence and obligations |
| --- | --- |
| `spec/CityReplication.tla`: two clients, two requests each, one row, one outstanding prediction per client | `Predict`, `Process`, `Deliver`, `Collect` abstract guarded writes, stale/no-op decisions, reconciliation and deletion. `ReplicaSafety` and `Convergence` check confirmed images and fair draining. Send and receipt are combined here. |
| `spec/CityWatch.tla`: two clients, two keys, three changes, two credits, pipeline serials 1–3, null or two stocks, suffix length two | `Open`, `Close`, `Change`, `Observe`, `Flush`, `Receive`, `ReturnCredit` separate capture, FIFO receipt and credit. `StreamSafety` checks full-first ordering, exact patch keys, sample ordering, reconstruction and credit conservation; `DeletionSafety` protects lagging cursors. `SampleCut` checks the captured replacement, retention on omission and clearing on null; `GapVisible` detects missing decisions. `Convergence` allows other clients to reconnect indefinitely. |
| `spec/CityRoom.tla`: two participants, sequence numbers 1 and 2, one game subscription per participant | `Handle` and `Allowed` check bound IDs, duplicates, invalid batches, reserved emits, successful writes and controller-only input independent of city revisions against `Authority`. |
| `spec/CityClover.tla`: disabled, two launches, four key scopes, one chat, three listeners | `LocalAuthority` checks per-endpoint key scope, listener, peer, origin and anonymous phone lookup. `Launch` invalidates earlier keys. `Finish` can propose work but cannot accept it. |

Each adjacent `.cfg` selects the finite domain and properties. The smaller
Watch window exercises exhaustion and coalescing without four initial
sends. Its abstract row value is the last write revision; zero means
absence. It omits other same-revision traffic, modeled decisions in the other
modules, payload validation, timers, NPCs, economy and event retention.
These checks do not prove JavaScript conformance. `test/net.test.mjs`
exercises the real four-credit window, prediction, simulation changes,
reentrant delivery, protected writes, pipeline validation, gaps and room takeover. `test/multiplayer.test.mjs` covers
socket admission and shared state. `test/clover.test.mjs` checks actual
HTTP admission, key separation and SDK isolation. `test/serve.test.mjs`,
`test/real.test.mjs` and `test/room.test.mjs` cover live request admission,
polling, model discovery and anonymous lookup. The model combines enabled
profiles, treating presenter reads separately from single-player reads. It treats
keys as distinct values and abstracts header parsing, prompt validation,
tool policies, expiration and the multi-chat limit. It does not model
key theft or prove secrecy. See `CONTRIBUTING.md` in the checkout
for the TLC command and pinned toolchain.

## 10. References

- [RFC 2119] and [RFC 8174]: BCP 14 requirement terminology.
- [RFC 8259]: JSON. [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396):
  JSON Merge Patch (obsoletes RFC 7386).
- [Server and clients](city.md#server-and-clients) and [Rooms](room.md):
  API usage and transport setup.

[RFC 2119]: https://www.rfc-editor.org/rfc/rfc2119
[RFC 8174]: https://www.rfc-editor.org/rfc/rfc8174
[RFC 8259]: https://www.rfc-editor.org/rfc/rfc8259
