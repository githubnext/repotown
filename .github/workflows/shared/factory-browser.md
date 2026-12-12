---
network:
  allowed: [defaults, node, playwright]
tools:
  playwright:
  bash:
    - "node src/runtime/serve.mjs --city --port 4329"
    - "curl -fsS --retry 8 --retry-connrefused --retry-delay 1 --connect-timeout 2 --max-time 5 http://127.0.0.1:4329/"
    - "kill:*"
    - 'mkdir -p "$RUNNER_TEMP/gh-aw/safeoutputs/upload-artifacts/factory"'
safe-outputs:
  upload-artifact:
    allowed-paths: ["factory/**"]
    max-uploads: 1
    retention-days: 7
---

Use this lifecycle only when the task requires browser evidence.
Build with `node scripts/build.mjs`. Start
`node src/runtime/serve.mjs --city --port 4329` asynchronously and retain its
PID. Verify readiness with
`curl -fsS --retry 8 --retry-connrefused --retry-delay 1 --connect-timeout 2 --max-time 5 http://127.0.0.1:4329/`.
Open `playwright-cli -s=factory open --browser=chromium 'http://127.0.0.1:4329/?config=%7B%22game%22%3A%7B%22game%22%3A%22town%22%2C%22seed%22%3A%22factory%22%7D%7D'`.
Verify this is a synthetic, non-live city; never navigate off loopback.
Use snapshots, real clicks, key presses and form input; no script injection,
eval, debug writes or direct state mutation. Capture City trace before and
after milestones. Reproduce a finding after reload with identical inputs.
Allow at most 25 player actions per attempt and two attempts.

For evidence create the allowed staging directory and capture screenshots
under `$RUNNER_TEMP/gh-aw/safeoutputs/upload-artifacts/factory/`.
Use `upload_artifact` with staging-relative `factory/` paths and reference
the run artifact in the finding. Always close `playwright-cli -s=factory close`
and stop only the retained server PID, including on error.
