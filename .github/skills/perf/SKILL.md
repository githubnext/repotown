---
name: perf
description: Run and compare RepoTown server and client performance tests using seeded random towns, accelerated simulation time and JSON replication probes.
---

# RepoTown performance tests

Read `skills/repotown/SKILL.md`. From the source checkout root with Node.js
26.15.1+, run the starter scenario:

```sh
npm run --silent perf
```

The command builds the engine and writes one JSON object to stdout. Keep
stderr separate. No browser, live repository, credentials or listener is
needed. For a comparison, run three times **sequentially** on each revision
on the same machine and Node version, with the same arguments:

```sh
for run in 1 2 3; do
  npm run --silent perf -- --seed 42 --repos 10 --clients 2 --rounds 100 || exit 1
done
```

Change one variable at a time: `--repos` (1–1000), `--clients` per repository
(1–16), `--rounds` (1–10000), or `--seed` (unsigned 32-bit integer). Use
`--repos 1 --clients 1` to isolate single-replica costs. Do not compare
different workloads as a before/after pair.

## Check the workload

Each repository has ten generated residents and twenty issues. The runner
loads successive maps, not just the first nine repositories. Replicas use
real `MessageChannel` RPC in one Node process. The server runs seeded
`wander` instead of local playbooks. Every client edits a distinct issue
each round, predicts the change, then reconciles with the server.

Ten warmup rounds precede measurement. Each round advances three 30 Hz
ticks and one flush (100 ms simulated), including client interpolation and
deferred stream credit, without sleeping. The default report should show
20 replicas, 2,000 measured transactions and 10,000 simulated ms. A stall,
rejected write, replica mismatch or engine error fails the run. Diagnose
failures before interpreting timings; do not discard a failing result.

## Run a month-long capacity sweep

```sh
for repos in 10 30 100 300 1000; do
  npm run --silent perf -- --month --repos "$repos" || exit 1
done
```

`--month` replaces `--rounds`. It starts on day one without warmup and
runs all 18,000 ticks (30 days of 20 game seconds) on every server and
client. Each client writes once per day and each server flushes once per
day, not every 100 ms. The probes now summarize **daily** batches; do not
compare them directly to the continuous-write scenario. All repositories
stay resident together. Watch `peakRssKiB` (whole-process high-water mark)
before increasing the workload. The largest case can take several minutes.

For long-run stability and pacing without clients, add `--days`. See the
[RepoTown skill](../../../skills/repotown/SKILL.md#before-editing-the-engine).

## Profile NPC work over a month

```sh
npm run --silent perf -- --repos 100 --playbooks mixed --seed 42
```

`--playbooks` implies a month with **one client total** on the first
repository. Its daily transaction emits a check-in, not an issue edit.
All servers run the random town's starter assignments. At 100 repositories
this means 500 residents and 1,000 issues. The runner does not create PRs,
approve them or close issues on the residents' behalf.

`mixed` rotates these policies by repository. To isolate a policy change,
run each named policy instead of `mixed` on the same seed and repository
count. Mixed groups have different residents and issues.

| Policy | Required approvals | Variation |
| --- | ---: | --- |
| `standard` | 1 | Generated mix of coding and delegation |
| `paired` | 2 | Same setup, two distinct reviewers |
| `slow-ci` | 2 | 20-minute builds, 50% flakes, 60% conflict chance |
| `manual` | 1 | No delegation, 45- and 15-minute meetings each workday |

Compare `policies` before timings. Check `stats.travelSeconds` (summed
NPC time), `meetingSeconds`, `calls`, `retries`, `repairs`, `reviews`,
`submissions`, `merges` and `openPulls` for each group. A merge without
enough distinct approvals since the last repair fails the benchmark.
For CPU attribution, build once with `node scripts/build.mjs` and run
`node --cpu-prof --cpu-prof-dir=/tmp test/random-town.bench.mjs --repos 100 --playbooks mixed`.
Keep profiled runs out of timing comparisons.

## Read the probes

- `wallMs` includes per-round checks. `speedup` is simulated time divided
  by wall time, not a comparison with another revision.
- `probes` gives p50, p95 and max **per round across all repositories**.
  Start with `roundMs`, then check `clientPredictMs`, `commitWaitMs`,
  `serverStepMs`, `clientAdvanceMs`, `serverFlushMs` and `deliveryMs`.
- `serverReceiveMs` and `clientReceiveMs` measure synchronous RPC handlers
  **inside** the waits. Do not add them to wait times. Compare upstream
  and downstream frame counts and UTF-8 bytes to explain payload changes.
  These timings do not measure WebGL, WAN latency or separate CPU cores.

Report the workload, revisions (note any uncommitted edits), median of the
three run-level p50s and p95s, spread, and the largest repeatable change.
Do not set pass/fail thresholds from a single machine. For the separate
1/8/32-repository baseline run `node --test test/bench.mjs` after building.
