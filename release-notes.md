# RepoTown release notes

## Recording a breaking change

Add changes to the engine API, CLI, wire protocol or save format under
**Unreleased**. Include the affected behavior and instructions for upgrading.
The Release workflow files these entries under the new version.

## Unreleased

### Shared multiplayer without a room

`node serve.mjs --multiplayer` hosts one simulation in Node and prints a join
link. Every desktop browser that opens it plays the same city as an equal
client replica. No room, presenter or phone page is involved. Custom pages
join with `RepoTown.joinCity({ token, url })`. This change is additive and
needs no migration.

## v0.0.1

### Standalone City

Load `engine/city.js` and call `RepoTown.mount(container, options)` instead of
registering a presentation slide. Pass the existing room as `options.room` to
reuse its connection. Existing City playlists and RPC service names still work.
