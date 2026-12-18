---
name: campaign-climb
description: Optimize a RepoTown NPC goal across multiple study campaigns. Choose a goal if none is supplied, hill-climb on matched development towns, escape plateaus, and independently test one frozen finalist.
---

# Run an agent-directed campaign climb

You are the outer optimizer. **Run the experiments**, not just a proposed
plan. One neighbor is a whole SPSA + Adam campaign, not an optimizer step.
Use the [RepoTown skill](../../../skills/repotown/SKILL.md) and its
[campaign reference](../../../skills/repotown/references/policy.md#run-an-optimization-campaign).
Use Node 26.15.1+, committed source, `npm run build`, synthetic towns and one
trusted registry outside the checkout. Do not change the simulator, deploy
anything or start real agent sessions.

## Freeze the question

1. Run `node scripts/experiments.mjs list`. Translate the user's goal into
   a measurable improvement versus utility, target population, horizon and
   trade-offs. If no goal is given, choose one bottleneck from prior evidence
   and explain it before measuring. For example, can ten developers with
   agent access but only two reviewers reduce capped first-review wait by
   two hours over five days without sacrificing delivery or quality?
2. Generate `node scripts/policy.mjs experiment template PREFIX --campaign`.
   Edit a **single exploratory design**. Fix primary metrics, directions,
   minimums, guardrail margins, workloads, cohort, authority, thresholds,
   train/validation split, logging, initialization count and inner budget.
   Use a non-throughput objective. State the search limit upfront (default
   six campaigns including the starting point, two SPSA updates each, one
   restart after two consecutive non-improvements). Stop at the limit, on
   reaching every goal safely, or if no distinct proposal remains. Never
   increase the limit, change the goal or loosen a gate after seeing results.
3. Register a dedicated comparison panel with `experiment create FILE
   --registry DIR`. Leave it at **design only**. Its `seeds.evolution`
   reserve common development towns for the outer loop (default eight).
   Budget one utility run plus one per campaign per panel cell per call.
   These towns are selection data, never an independent test. Use fresh,
   disjoint seed prefixes for the panel and every trial, including all
   scalar seed fields. Keep one ordered ledger outside the checkout.

## Propose, run, inspect, repeat

1. Start with the unmodified training recipe. Thereafter describe **before
   each run** the observed problem, parent, one concrete change, its
   mechanism, and what result would disprove the intuition. Copy the parent
   recipe with fresh seeds. Change only `training.base`, `training.grid` or
   the single `architectures` entry. Keep the same seed counts as the panel
   except that inner `seeds.evolution` may be smaller (default two, fixed
   across trials). Reject repeated recipes even under new seeds.
2. Register the trial. Start `node scripts/policy.mjs serve PANEL --registry
   DIR --port PORT` once, verify `/status` and open the dashboard. Leave it
   running across proposals. Include the parent, restart (if applicable)
   and reasoning in the newest campaign's history entry:

   ```sh
   node scripts/policy.mjs climb PANEL TRIAL1 ... NEW_TRIAL --registry DIR --reason "From #1: prioritize reviews to reduce queue time"
   ```

   Pass the entire ordered prefix, not just the current leader. Save each
   JSON result. `climb` runs the development part of each campaign through
   `tune`, reuses sealed fits, and compares the selected checkpoints on the
   panel. It never runs `evaluate` or `qualify`. A null winner means no
   eligible solution so far, not permission to bypass a gate. Inspect
   `tune TRIAL --full` for failed attempts and validation diagnostics.
   Stop on infrastructure, integrity or design errors.
3. Log the ID, change, validation score, goal improvements, guardrail
   margins, rejection reasons, leader and cost. Positive `fitness.primary`
   means improvement in the desired direction. Keep the best feasible
   checkpoint ever seen. Prefer goals met, then worst normalized progress,
   then mean progress. Preserve the incumbent on ties. Do not compare raw
   training losses across loss functions or independent trial scores across
   different towns.
4. **Hill climb** from the leader (the starting recipe until a leader
   exists). When a move helps, continue in that
   direction; after a miss try a smaller step, the opposite direction or a
   different lever. Use developer intuitions, not only optimizer noise:
   - A long review queue suggests increasing `training.base.preferences.review`
     one integer level. If merges fall, try prioritizing `repair` to finish
     blocked work rather than opening more PRs.
   - Excess parallel work suggests a small negative `delegate` preference,
     not removing agent access. These levels are bounded from -4 to 4.
   - If gradients clip frequently, narrow the learning-rate bounds. If
     validation deteriorates as training improves, try a smaller network
     or stronger decay. Do not set a value in both the grid and base.
5. **Escape a plateau** with iterated local search. After two misses,
   restart from a different unvisited basin, even if the best local tweak
   looks attractive. Before starting, list at least two distinct plausible
   alternatives (e.g. pairwise loss with a narrower model, or repair-first
   with less delegation). Draw one with `random` from `src/engine/util.js`
   with `Math.floor(random(panelId + ":restart:" + restartNumber)() * options.length)`
   (number from 1); record the draw. Explore a
   neighbor of that restart even if it initially loses. Keep the global
   leader separate, never accept an unsafe winner, and use the visited
   recipes as a tabu list. Count restarts and rejected trials against the
   same limit. A restart is not a guarantee of improvement.

## Freeze and report

Record the stop reason and winning ID **before** opening any independent
evidence. If there is no eligible winner, stop and report why. Otherwise
select the winner in **Campaign history** and run `node scripts/policy.mjs campaign WINNER
--registry DIR` once. This reuses its exact sealed selection. Report the
start-to-best development change separately from the independent paired
effects, intervals, adjusted p-values, guardrails, cost and failures. If
the winner fails, do not try runners-up on their holdouts. Negative results
stand. Exploratory campaigns never qualify; confirmation is a separate,
adequately powered preregistration. Leave the winner's dashboard available.
