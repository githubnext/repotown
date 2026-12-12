# RepoTown release notes

## Recording a breaking change

Add changes to the engine API, CLI, wire protocol or save format under
**Unreleased**. Include the affected behavior and instructions for upgrading.
The Release workflow files these entries under the new version.

## Unreleased

## v0.0.1

### Standalone City

Load `engine/city.js` and call `RepoTown.mount(container, options)` instead of
registering a presentation slide. Pass the existing room as `options.room` to
reuse its connection. Existing City playlists and RPC service names still work.
