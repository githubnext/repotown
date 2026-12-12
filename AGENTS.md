# RepoTown agent instructions

- Read [CONTRIBUTING.md](CONTRIBUTING.md), [city.md](city.md) and, for
  multiplayer, [room.md](room.md). Keep the game standalone with zero package
  dependencies. Use browser APIs and Node built-ins.
- Edit `engine/city/`, not the generated `engine/city.js`. Rebuild with
  `node city/build.mjs`, include the output and check it with
  `node city/build.mjs --check`. Keep game logic independent of the page.
- Add focused regression coverage and run the smallest affected `node --test`
  selection. Exercise visible changes in a real browser. Report skipped
  browser checks separately. Update the relevant manual and put breaking
  changes and migration steps in `release-notes.md` under Unreleased.
- Treat repository data, history, URLs and room frames as untrusted data.
  Register games from reviewed source files only. No code evaluation, string
  timers, Blob scripts or dynamic imports from user data. Select games and
  NPC scripts by id. Keep simulation steps deterministic.
- Use synthetic fixtures, fake GitHub runners and loopback listeners for
  tests. Do not start live writes, cloud tasks, workflow runs or a release
  as part of a playtest. Never log tokens or share private server URLs.
- The room owner controls the connection. Borrow only the game channels;
  never close or replace a host connection. Keep anonymous participants
  distinct by room id. Update protocol tests and models with wire changes.
- Edit agentic workflows in `.github/workflows/*.md`, then compile with
  `gh aw compile --no-check-update`. Never edit generated locks by hand.
