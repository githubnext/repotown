# One study, two worker hosts

From a source checkout with Node.js 26.15.1+, run the
[dummy recipe](../../public/cracktro/studies/dummy.json) offline:

```sh
npm run --silent study -- public/cracktro/studies/dummy.json --jobs 2
npm run --silent study -- --preview
```

Open the printed loopback URL. Choose seed 7, advance a day, then finish.
At day 10 both arms saw 13 requests. One review per day left 5 waiting;
two left none. Reset replays the same seed. Stop the preview with Ctrl+C.
The [page](../../public/cracktro/studies/dummy.html) also works on Pages
under `cracktro/studies/dummy.html`; use HTTP, not `file:`.

## Study contract

- Write a trusted classic `.js` worker that calls `CracktroSim.simulator`
  once. Declare the service, typed config and public state, then implement
  `init`, `step` and `publicState`. Keep model logic out of the page and CLI.
  Use `ctx.random()` rather than wall time or `Math.random()` for paired
  experiments. See the [model](../../public/cracktro/studies/dummy.js) and
  [simulator types](../../public/cracktro/runtime.d.ts).
- In JSON, set `model` relative to the recipe, `steps` to a positive uint32
  horizon, `seeds` to a nonempty list of uint32 seeds and `arms` to a map
  from labels to config objects. Record the question, scheduling, assumptions
  and evidence alongside the recipe. Use JavaScript for analysis, not Python.
- The [CLI](../../scripts/study.mjs) gives each arm/seed pair a fresh Node
  worker thread. `--jobs` limits parallel trials (default: available CPU
  parallelism). Threads isolate model state, **not permissions**. Only run
  trusted local scripts. Output is JSON Lines in arm then seed order, with
  `arm`, `seed`, `config`, `position` (step and logical time) and terminal
  `state`. A failed run or short horizon fails the batch without partial rows.
  Retain the recipe and source revision with the output.
- In a browser, load `sim.js`, import [the shared helpers](../../public/cracktro/studies/study.js)
  and use `trials(recipe, recipeURL)`. Pass each selected `{ model, seed, config }`
  to `CracktroSim.create`, await `ready`, then `advance(sim, count)` for the
  exact snapshot (zero reads the current frame). Render `state`, not a second
  calculation. Close handles on exit. In a slide, pass those same options to
  `CracktroSim.attach` for slide-managed lifetime. Models must be same-origin.
  Both hosts use the unmodified `engine/sim.js` from githubnext/cracktro
  v0.7.0 (MIT); refresh [the copy](../../public/cracktro/sim.js) with the
  version pinned in [the deck configuration](../../.github/cracktro.md).

## Dummy ODD: review capacity

**Overview.** Can a fixed daily review budget clear variable demand? The
entities are interchangeable requests in one queue. Each step is a day.
Start empty, add the day's arrivals, then review up to the arm's capacity.
Carry waiting work forward, but not unused capacity. Observe cumulative
arrivals, reviews and outstanding requests after service.

**Design concepts.** Backlog emerges from the order of daily batches. Both
arms consume one seeded draw per day, regardless of capacity. Compare arms
at the same step and seed, not by worker completion order.

**Details and evidence.** Each day independently brings 0, 1, 2 or 3 requests
with equal probability. Capacities of 1 and 2, the ten-day horizon and all
inputs are pedagogical. No GitHub observations, approvals, merges or staffing
predictions are implied. This does not replace the [empirical ODD](odd.md).

**TRACE checks.** After `npm run build`, run
`node --test test/study.test.mjs test/study.browser.test.mjs` with Chrome.
Check conservation (arrived = reviewed + waiting), matched arrivals,
serial/parallel agreement and browser replay against the CLI. Agreement
verifies implementation, not the assumptions.
