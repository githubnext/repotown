# RepoTown release notes

## Recording a breaking change

Add changes to the engine API, CLI, wire protocol or save format under
**Unreleased**. Include the affected behavior and instructions for upgrading.
The Release workflow files these entries under the new version.

## Unreleased

### Hosted authentication

Add opt-in `--hosted --hosted-url https://town.example` for a simulation
protected by GitHub App OAuth, numeric user ID authorization, expiring
server-side sessions, PKCE, throttling, browser security headers and audit
events. Configure `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and
`REPOTOWN_ALLOWED_USER_IDS`; deploy one process behind an HTTPS proxy.
Hosted mode deliberately rejects local live/room capabilities.
See the [setup guide](city.md#hosted-github-app-sign-in) and
[project specification](hosted-auth-spec.md). Existing local commands need
no migration. Restart after changing secrets or the allowlist to invalidate
sessions; distributed revocation and SSO/MFA assurance are not provided.

## v0.0.1

### Standalone City

Load `engine/city.js` and call `RepoTown.mount(container, options)` instead of
registering a presentation slide. Pass the existing room as `options.room` to
reuse its connection. Existing City playlists and RPC service names still work.
