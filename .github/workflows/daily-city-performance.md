---
name: Daily City Performance
on:
  workflow_dispatch:
  schedule: daily
if: github.ref_name == github.event.repository.default_branch
strict: true
timeout-minutes: 30
permissions: {contents: read, issues: read, pull-requests: read, copilot-requests: write}
description: Measure seeded replication costs and report one verified bottleneck or missing performance signal.
intent: Keep larger City simulations responsive without changing client-server behavior or wire compatibility.
imports: [shared/factory-research.md]
tools:
  bash:
    - "node scripts/profile-transact.mjs"
---

# Performance wizard

Read skills/repotown/references/city.md,
spec/city.proto and test/bench.mjs.
Check `node --version`, build, and run `node --test test/bench.mjs` three
times sequentially. Record server and delivery+client p50/p95 milliseconds
at 1, 8 and 32 repositories, medians across runs, variability and time per
repository. Delivery includes scheduling and transport, not just client CPU.
Larger total work alone is not a regression.

Trace one repeatable cost to the owning source. To attribute server
`transact` samples, run `node scripts/profile-transact.mjs` after the build. Report a bottleneck only
with evidence beyond run-to-run noise, or a specific missing measurement
that prevents attribution. For a fix, run the same-workload before/after
experiment yourself and include both results in the PR. Guard it with
deterministic correctness checks, not flaky wall-clock assertions. Do not
edit the benchmark to manufacture a gain.

Preserve workload, sampling boundaries, simulation rate, fidelity, schema,
framing, ordering, revisions, prediction, acknowledgments, backpressure and
convergence. Diagnostics must be opt-in, local, bounded and off the wire.
Open a PR only for a measured improvement beyond run-to-run noise or a
bounded, opt-in attribution diagnostic. Use `noop` with concise
measurements when no actionable signal exists.
