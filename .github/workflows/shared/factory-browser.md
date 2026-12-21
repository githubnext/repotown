---
env:
  # Chromium needs a writable Crashpad database outside the runner home.
  XDG_CONFIG_HOME: /tmp/repotown-browser-config
  XDG_CACHE_HOME: /tmp/repotown-browser-cache
network:
  allowed: [defaults, node, playwright]
tools:
  playwright:
  bash:
    - "node .github/scripts/playtest-server.mjs"
    - "kill:*"
safe-outputs:
  upload-artifact:
    allowed-paths: ["factory/**"]
    max-uploads: 1
    retention-days: 7
---

Use this lifecycle only when the task requires browser evidence.
Build with `node scripts/build.mjs`. Run `node .github/scripts/playtest-server.mjs`
as a standalone foreground command without shell operators. It starts the
loopback server and checks HTTP readiness. Retain the printed PID for `kill PID`.
Open `playwright-cli -s=factory open --browser=chromium 'http://127.0.0.1:4329/?config=%7B%22game%22%3A%7B%22game%22%3A%22town%22%2C%22seed%22%3A%22factory%22%7D%7D'`.
Verify this is a synthetic, non-live city; never navigate off loopback.
Use snapshots, real clicks, key presses and form input; no script injection,
eval, debug writes or direct state mutation. Capture City trace before and
after milestones. Reproduce a finding after reload with identical inputs.
Allow at most 25 player actions per attempt and two attempts.

The Bash sandbox is an allowlist. Run one approved command per call; do not
chain commands, use pipes or `cd`, or probe the runner. Use the read tool for
repository files. After each state-changing UI action, take a fresh snapshot
and use only its current references. Prefer named controls and keyboard
navigation over canvas clicks; after a timeout, refresh the snapshot instead
of retrying a stale reference.

Trusted setup creates the `factory/` artifact staging directory. Capture and
upload screenshots only for a verified finding you intend to file; a `noop`
does not need an artifact. Use `upload_artifact` with staging-relative
`factory/` paths and reference the run artifact in the finding. Always close
`playwright-cli -s=factory close` and stop only the retained server PID,
including on error.
