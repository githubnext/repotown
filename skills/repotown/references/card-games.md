# Card games

`city.cardGames` is an experimental, data-only contribution. It reuses faces
from `city.cards`, compositions from `city.decks`, and the TownByte trigger
parser and runtime. See the three source examples:

- `src/engine/cards/resource-duel.json` draws and spends resources.
- `src/engine/cards/card-combinations.json` matches two typed cards.
- `src/engine/cards/town-intervention.json` sends an authorized town event.

Install one as a Planetarium extension. Inspect that Planetarium, select an
opponent strategy and choose **Play**. The local worker owns the match; the
town keeps running independently. The player can close the match at any time.
An installed extension does not start a match on its own.
When the viewer is connected to a City server, **Play** instead connects to
that server's pre-registered game with the same extension-qualified ID.
The server controls seats and opponent policies; a missing game or seat
assignment is reported rather than silently starting a local match.

The public `viewer.cards.games()` lists installed definitions and strategies.
`RepoTown.query(city, { what: "cardGames" })` lists game contributions;
`await RepoTown.query(city, { what: "cardGame", ref: gameId })` inspects a
definition and, when open, the viewer's projected match, legal moves and
history. Clover's `ui` tool supports the same queries. These diagnostics never
reveal another seat's private projection or NPC candidate scores.
`await RepoTown.query(city, { what: "cardGameDecision" })` previews the active
viewer seat's configured policy and candidate scores without consuming its
random stream. It is unavailable to spectators, human-controlled seats and
other seats.
`await RepoTown.query(city, { what: "cardGameExplain", action, cards, target })`
checks a proposed move against the latest visible match without committing it.
The optional `cards` array contains selected instance IDs in order; `target`
is the separately targeted card's instance ID or `seat:0`/`seat:1` for a
player target. A valid
result with `requiresTownCommit: true` still needs the town adapter to
authorize and commit the effect when the actual command is submitted.
`await viewer.cards.playGame(id, strategy, seed)` starts a local human match;
`viewer.cards.stopGame()` closes it. `viewer.cards.startGame(id, seed,
controllers)` creates a worker-backed session without a table. Await `ready`,
then connect with seat `0`, `1`, or `null` for a spectator. A connection has
`snapshot()`, `legal()`, `history()`, `explain(command)`, `submit(command)`, `watch(callback)` and
`close()`; a configured algorithmic seat also has `decide()` and `act({ id, revision })`,
with the same retry and revision requirements as other commands. Controllers are
an array of two strategy names or nulls. Close connections and sessions when
finished. Running matches retain the definition they started with; reloading
an extension changes subsequent matches, not a match in progress.

## Authoring

A `city.cardGames` view supplies `title`, `properties`, `cardProperties`,
`resources`, `zones`, `phases`, `actions`, and optionally `initialResources`, `stateProperties`, `gameProperties`, `turnOrder`, `aggregates`, `victory`,
`maxActions`, `strategies`, `town`, and `syntheticTown`. Card-property keys
name `city.cards` contributions in the same extension. A zone supplies either
an explicit `cards` list or `deck`, naming a `city.decks` contribution.
Player-scoped zones are copied for each seat; shared zones have one copy.
Visibility is `public`, `owner` for player zones, or `hidden`. The hidden
projection contains only the number of cards, not their IDs or order.

Properties can be `number`, `boolean` or `string`, and every face supplies each
declared property. Strings support equality between inputs, but not string
literals or ordering. String-valued effects copy one of the current rule
inputs; they cannot create arbitrary strings. Resources are finite nonnegative numbers.
`resources` supplies each seat's default values; optional `initialResources`
is a two-element array of per-seat overrides of declared resources. Phases are
ordered names. `turnOrder` is a cyclic list of seat numbers containing both
0 and 1, defaulting to `[0, 1]`; repeated seats and either starting seat are
supported. Each action declares its allowed `phases`, a boolean `when`
RuleByte program and one or more effects:

- `move` moves the top card, a selected card, or a target card between named
  zones. Zone seats are `player`, `opponent` or `shared`. Selected and target
  cards must come from their declared zones.
- `resource` adds a numeric RuleByte result to a player's or opponent's
  resource. A negative result that would make a resource negative is rejected.
  When targeting a player, `"seat": "target"` applies the change to that seat.
- `cardState` sets a declared mutable numeric, boolean or string property on a
  selected instance, or the target with `"card": "target"`. `stateProperties`
  declares each property's `type` and
  `initial` value; rules read it as `event_card_state_name`.
- `gameState` sets a shared, public numeric, boolean or string property. Declare it in
  `gameProperties` as `{ "type": "number", "initial": 0 }` (or boolean/string).
  Rules and policies read it as `event_game_name`; all players and spectators
  receive it in the `gameState` projection.
- `cardControl` changes the `owner` and/or `controller` of a selected card
  (with optional `index`) or `"card": "target"`. Each supplied value is
  `player`, `opponent` or `none`. Moving a card does not itself change either.
- `advance` moves to the next phase; advancing past the last phase starts the
  next player's turn.
- `town` stages a host-authorized town command.

An action can select one card or a fixed `count` of two to four distinct
visible cards. The first card's properties are `event_card_name`, the second's
are `event_card2_name`, and so on. An optional `target: { zone, seat }`
selects one distinct visible card, which can be in another zone. Its
properties and state are `event_target_name` and `event_target_state_name`.
Selected cards also expose `event_card_meta_owner` and
`event_card_meta_controller` (using `event_card2_...` for the second card);
targets use `event_target_meta_owner` and `event_target_meta_controller`.
These values are seat 0, seat 1, or -1 for none. Compare them with
`event_player` and `event_opponent`, the acting and opposing seat numbers.
Card properties named `meta_owner` and `meta_controller` are reserved.
Alternatively, `target: { "kind": "player", "seat": "any" }` selects a
player (`seat` can also be `player` or `opponent`). Legal commands identify
the target as `targetId: "seat:0"` or `"seat:1"`. Rules and policy criteria
can inspect `event_target_player` and `event_target_resource_name`.
Predicates and numeric effects can also
read `event_turn`, zero-based `event_phase`, `event_resource_name`,
`event_opponent_name`, and declared `event_town_name` inputs. All effects
evaluate their expressions against the same pre-action observation.
For zone IDs made of letters, digits and underscores, rules can read
`event_zone_player_hand_count` (or `opponent`/`shared`) and, where card faces
are visible to that player, numeric sums such as
`event_zone_player_hand_sum_value`. Counts do not reveal card identities;
hidden and opponent-private zones do not expose property sums.
For filtered aggregation, declare `aggregates` entries with an `id`, `zone`,
`seat` and boolean `where` rule. Each card is evaluated as `event_card_*`
against the same player, zone and town inputs. Omitting `value` counts
matches; a numeric `value` rule sums the matching results. Action, victory
and policy rules can read the result as `event_aggregate_id`. Aggregate rules
cannot reference other aggregates or inspect hidden card faces. Evaluation
is bounded across each legal-action enumeration or submitted command.
Each rule assigns `result` on every path. Boolean expressions use comparisons
and `and`/`or`; numeric expressions use TownByte arithmetic. RuleByte checks
types, finite intermediate numbers, and TownByte's statement limit.

Victory rules are checked in order after the effects; each has a boolean
`when` and a `winner` of `player`, `opponent` or `draw`. A game reaching
`maxActions` stops with a limit result. A game with no legal action is not
silently advanced. A command has a unique `id`, the expected `revision`, an
`action`, optionally `cardId` or ordered `cardIds`, and optionally `targetId`. Commands are validated
and committed atomically. Repeating an identical ID and payload returns the
original receipt; reusing an ID for a different payload or submitting a stale
revision fails. Legal-action enumeration is capped at 4096 candidates.
An action can also specify a positive `limitPerTurn`, reset at the start of
each turn even when the same seat acts again.

Set `automatic: true` on an action without selections or targets to run it whenever its
phase and predicate permit, including at game creation and after submitted
commands. Automatic actions are evaluated in declaration order, use the same
effects and victory rules, and are included in history and action budgets.
They cannot be submitted by a controller. Use a turn limit or a changing
predicate to prevent repetition. A chain exceeding 128 actions fails without
committing the submitted action or staged town effects. Automatic effects
in a chain see the same pre-transaction town observation; the complete town
command batch must fit the town adapter's 16-command limit.

Strategies are named data. `kind` is `random`, `priority`, `greedy`, `weighted`
or `multi`; `priority` maps action IDs to finite numbers. `rules` maps action
IDs to arrays of `{ "rule": "...", "weight": 1 }` numeric criteria. Greedy
and multi maximize the weighted sum; priority maximizes priority; weighted
samples nonnegative scores and falls back to uniform choice when all are
zero. Ties in deterministic strategies use legal-action order. All random
choices use seeded streams. `act()` returns candidate scores and submits the
chosen move through the normal authoritative command path.

## Experiments and replay

`viewer.cards.experiment(id, [strategyA, strategyB], options)` returns
`{ result, cancel }`. Options include `seeds`, `swap`, `maxTurns`, and
`maxActions`. Await `result` for JSON results including winners, first-player
wins, limits, stalls, turns, actions, card usage, resource consumption, final
resources, per-strategy results, first-player win difference, invariant
violations and command history. Cancellation rejects with
`AbortError`. This runs actual game transitions in a separate worker, with
bounded total work. Resource consumption counts each negative resource effect,
including automatic actions, rather than netting it against later gains.
The turn budget is enforced inside the authority, including automatic phase
chains; reaching it ends the final permitted turn as a limit draw.
Rejected legal-candidate submissions end that match with `status: "invalid"`,
an explicit reason, and an invalid-action count; they do not count as card use.
The Node export `runCardExperiments` in
`src/engine/cards/experiments.js` runs the same engine and policies.

Seed, definition, strategy configurations and the controlled town inputs are
needed for replay. Unseeded live matches use browser-native secure randomness
for shuffling and independently generated opaque card IDs. Explicit seeds use
the simulation's deterministic random stream and are intended only for
controlled testing, not untrusted multiplayer. For controlled replay only,
pass a `replayIdentitySeed` to both authorities; its deterministic IDs
are predictable and must not be used to protect hidden cards in multiplayer.
Experiment workers set this seed automatically. `history()` is a seat-specific projection: opponents'
selected card IDs are omitted. Only the trusted host may inspect the complete
authoritative state and history.

An optional host-supplied, restricted child session can choose for a seat:
wrap it with `childSessionCardController` and call `runCardController` with
that seat's connection and a fresh command ID. The adapter sends only that
seat's projection and legal moves, validates the returned choice and submits
it with the observed revision. The host must explicitly create and authorize
the session, restrict its tools and permissions, and close it afterward.
`replayCardController` uses the same path for recorded moves. Neither
controller is required by the engine or the algorithmic players.

For an explicitly requested server-side Copilot decision, a host with a
started SDK client can call `runCopilotCardTurn(sdk, seatConnection,
{ id, model, timeout, signal })` from `src/server/card-game-controller.mjs`.
It creates a disposable session with tools, skills, configuration discovery
and permission grants disabled, submits its choice through the same revisioned
controller path, and disconnects and deletes the session afterward. The
projection is sent to the configured model service; do not invoke this adapter
without the host's authorization. It is not needed for local policies.
For a complete turn, `driveCopilotCardTurn` accepts the same options plus
`maxActions` (default 32, maximum 128), repeatedly creates restricted sessions
and stops when the turn changes or the game ends, including consecutive turns
by the same seat. It fails explicitly if the
budget is exhausted. The host chooses when to invoke it and supplies a unique
ID prefix.
For a host-authorized persistent seat, `scheduleCopilotCardPlayer` watches
the seat-bound connection and invokes the same bounded driver whenever it is
that seat's turn. The host must observe its `done` promise, handle errors, and
call and await `stop()` at shutdown. Cancellation aborts the active session.
The scheduler is opt-in; it does not grant access or start a model service.

## Town and server boundary

A town interface declares typed `inputs` and a list of allowed command names.
For standalone games, `syntheticTown` defines initial `values` and a
`commands` map of numeric additions. This environment is isolated from the
live city and recreated for every experiment. Its values are visible to rules
and policies through `event_town_*`.

For a real city, the trusted host can supply `createCityCardTown` from
`src/engine/cards/town.js` when registering a match with
`createCardGameService`. The host supplies the read-only input function,
explicit command-to-event allowlist and a unique client ID. The adapter emits
only those mapped city events through the existing city transaction path; it
does not directly edit GitHub. Register the service with `createServer` via
`{ cardGames }`, then bind a connection's `cardSeat(gameId)` to `0`, `1`,
`null` for a spectator, or an unauthorized value. Never derive that binding
from a request. City clocks and card revisions are independent.

For the standard City worker, pass `cardGames: [{ id, definition, seed,
controllers, environment }]` to `RepoTown.spawn`. `controllers` contains two
policy configurations or nulls, and `environment` is an optional isolated
synthetic town. Alternatively, the trusted host may supply `cityTown` instead
of `environment`, for example:

```js
cityTown: {
  inputs: { openIssues: { kind: "issue", state: "open" }, signals: { value: 0 } },
  events: { signal: "cardgame:signal" }
}
```

Each input is a scalar constant or a count of city entities of the specified
kind and optional state. The host chooses the inputs and event allowlist;
an extension cannot grant itself access. Each match has its own internal City
transaction identity. Assign a trusted connection with
`server.connect({ id, cardSeats: { [gameId]: 0 } })`; for rooms, pass
`cardSeats: participantId => ({ [gameId]: seat })` to `hostRoom`. These are
host-owned assignments, never claims in participant RPCs. The connected
table can ask the authority to advance a configured NPC opponent, without
receiving that opponent's private candidate moves. If the opponent is human,
the table waits for their command. A trusted host can also call
`await server.registerCardGame({ id, definition, seed, controllers, cityTown })`
to add an independent match after startup. IDs must be unique; a running match
keeps its original definition, so use a new ID for a revised game. Seat
assignments remain host-controlled. Hosts using `createCardGameService`
directly can likewise register additional matches.

For host-managed restart recovery, `await server.cardGameCheckpoint(id)`
returns a private checkpoint containing all cards, deck order, command
receipts, and policy random state. Register it on a new worker with
`{ id, checkpoint, cityTown }` (or `environment` for a synthetic town).
Direct service hosts can use `service.checkpoint(id)` and
`service.restore(id, checkpoint, town)`. Restoration does not replay town
effects. Checkpoints contain hidden information: store them securely and
never pass them to players. Only restore trusted checkpoints from the same
game definition. The host is responsible for durable storage and a consistent
town snapshot; the worker does not persist either automatically, and a
checkpoint taken before a later town commit cannot safely recover that commit.
For a standalone worker, use `await session.checkpoint()` and
`viewer.cards.restoreGame(checkpoint, environment)`, then await the returned
session's `ready` and reconnect its seats. A synthetic environment must be
saved and reconstructed separately.

Every action reads fresh town inputs before evaluating its predicate and
stages all card and resource changes. The adapter must synchronously check
the town revision and atomically commit the entire batch, or throw without
changing the town. If it rejects, no card is spent. The city adapter uses
the city revision and frame and emits one validated transaction. Accepted
history records the town observation. Card-game watch streams update after
card actions; city-only changes arrive through the city's own stream and are
re-read on the next card query or command.

## Current limits

This is not yet a complete general-purpose game language. There are no
collection-valued card properties, general-purpose collection expressions,
non-card targets or automatic scheduling of child-session decisions.
Server seat assignment and game registration are host responsibilities.
The three examples exercise the available mechanics, not game balancing.
