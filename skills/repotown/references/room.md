# Rooms

To play one city together from desktop browsers without a presenter or
phones, use [shared multiplayer](city.md#shared-multiplayer) instead.

Run `node src/runtime/serve.mjs --room` (from source, run `npm run build` first).
The game and presenter API stay on loopback
(port 4329); a separate participant listener serves phones from memory
(default `0.0.0.0:4330`). Set `--room-host 127.0.0.1` for local tests.
Use `--room-port 0` for a free port, `--room-max N` to change the 500-player
cap, and `--room-url https://example.org` for an HTTPS tunnel to the phone
port. Without TLS, LAN traffic is unencrypted. You can supply a PEM pair
with `--room-cert` and `--room-key`.

Open the private **presenter** URL. The room client moves its fragment token
to session storage. The ordinary preview URL shows only the joined count.
Click the count in the presenter window to share a QR code or the phone
URL and six-character code. **New join code** invalidates previous invitations
without disconnecting people already in the room. Removing a participant
also rotates the invitation.

Usernames are self-declared, not proof of identity. The phone checks the
GitHub API; the server can retry through the rate-limited public API
without using the presenter's `gh` credentials. `mona`
and `ducky` skip lookup, use local images and may join multiple times.
Tap **Play City** to control a temporary actor. See [game controls](city.md#through-the-live-room).
Only the presenter can opt into [cloud tasks](city.md#presenter-only-copilot-cloud-tasks).

## Shared presenter

Use `RepoTown.mount(container, { data, room })` with an existing presenter.
Do not load `engine/room.js` when embedding. The engine prefers the injected
object, then `window.RepoTownRoom`, then `window.CracktroRoom` if available.
The standalone server injects its own presenter only for `--room`.

The host supplies `state()` with a `participants` array, `status()` and
`on(fn)` returning an unsubscribe function. `on` notifies on roster changes
and connection transitions. Status is `off`, `locked`, `connecting`, `live`,
`offline` or `denied`. An active local viewer claims `city-play`; pass
`players: false` for additional viewers. Cancelling or destroying the viewer
releases its actor claims and pipe, not the host connection. Reconnecting
resets actor claims. Live GitHub writes stay disabled while a room is active.

## Pipe

`room.pipe(channel, { message(from, frame), leave(from), reset(), error(err) })`
returns `{ send(to, frame), close() }`. A frame is an opaque string. The
host owns subscriptions and credentials. Only one presenter may own a
channel. `city-play` carries phone controls. For authoritative replication,
`RepoTown.hostRoom(server, { room })` claims `city` and returns a handle
whose `close()` releases that channel. The server binds requests to the
room participant id. Never infer identity from message text.
With `{playbooks:true}` and [software architecture](architecture-view.md)
enabled on the server, read `client.architecture` for the latest merged
revision and counters. Do not run a second propagation model in the room.

Custom participants join with `POST /api/join` and `{ key, login }` or
`{ code, login }`. Use the returned `id` and `token` as in
[Server and clients](city.md#through-the-live-room). `roomEndpoint` opens
`/api/events?pipe=city` over WebSocket with SSE and long-poll fallbacks.
The phone app subscribes to `city-play` on its existing connection.

If a participant already has an authenticated stream subscribed to `city`,
use `RepoTown.roomEndpoint({ connection })` instead of supplying a URL or
token. Its adapter must implement:

- `subscribe(channel, receive, signal)`: forward decoded pipe events
  `{ ch, data: [frame, ...] }` to `receive`. Forward `{ ch, closed: true }`
  on disconnect. Detach the listener when the signal aborts.
- `post("send", body)`: send the JSON string `{ ch, data }` on the existing
  transport and resolve with a Response-like `{ ok, status, headers }`.

The endpoint batches ordered frames, ignores unrelated channels and never
closes the shared transport. A lost host terminates the replica with
`UNAVAILABLE`; reconnect with a fresh endpoint.
