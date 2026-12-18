# Fitting a town to a repository

**Exploratory [command and dashboard](../skills/repotown/references/policy.md#watch-a-repository-fit).**
Given the same incoming work, can a
town reproduce **who does what, when work moves, and where it queues** in one
repository? Fit for resemblance, not speed. A town that clears a historically
growing queue is a bad fit even if it merges more PRs.

Optionally use the GitHub Copilot SDK between simulations to propose **which playbooks
exist and who uses them**. Use small neural selectors inside simulations to **choose among
eligible offers**. Use measured differences from history, not LLM judgments,
to keep or reject a change. The output is a reproducible, inactive town
proposal, not a model of anyone's intent, skill or productivity.

```mermaid
flowchart LR
  H[Local activity] --> P[Actor profiles and personas]
  H --> W[Initial queues and external arrivals]
  H --> T[Observed trajectories]
  P --> B[Select or generate books and bindings]
  B --> V[Validate and fit selectors]
  V --> S[Run matched towns]
  W --> S
  S --> D[Measure local and global gaps]
  T --> D
  D -->|Timing or choice gap| V
  D -->|Missing behavior| B
  D -->|Stop and freeze| E[Evaluate once on later history]
```

## 1. Observe activity without replaying answers

Read an explicitly supplied, authorized export locally. A local adapter
can read one town's `baseline` and ordered `(at, seq)` activity from the
[replay database](../scripts/replay.mjs). Use event time, not the playback
clock. **Never run the replay driver for scoring**: it nudges the recorded
actor and reconciles the town to the recorded outcome, even after a failure.

Normalize to `(eventId, timeUTC, actorKey?, actorKind, verb, itemKey,
relatedItemKey?, stateChange, source)`. Deduplicate by source ID, reject
conflicting duplicates and retain ties in source order. Track source coverage,
unknown actors, missing links, censoring and exclusions by window. Replay
aliases are linkable; re-key locally per repository and study. Keep the private
mapping separate and deletable. Do not send names, aliases, item identifiers,
text, raw timelines or individual traces to the LLM. No background collection.

Declare the observation contract **before** fitting. Start with two actions:

| Observation | Simulation counterpart | Avoid |
| --- | --- | --- |
| Open issue to first linked, non-draft PR at creation, attributed to its author | `code` completion for that issue | Treating every replay `code` event as linked, or using a link added later as an opening fact |
| PR opening to first submitted approval or changes requested, attributed to its reviewer | First `review` completion on that PR | Counting comments, requests or pending reviews as decisions |

Use the [history rules](../scripts/policy/history.mjs) for strict deadlines,
known nonresponses and complete follow-up. A missing stream is not an empty
array. The [miner](../scripts/replay-github.mjs) does not establish historical
link time from today's PR body, or that every commit was a repair. Require
dated evidence or mark such mappings unavailable. Separate confirmed bots and
configured workflows from people; unknown actors can contribute to measured
totals but not to attributed profiles. Require explicit evidence for delegation.

Split chronologically into **profile**, **development** and **sealed test**
intervals. Fit profiles only on the first, search only on the second. Assign
responses to their opening cohort and censor openings without full follow-up
inside that interval. Prior open work can initialize a queue but is not a new
opening. Reconstruct snapshots using only fields known at the boundary.

For each interval, partition events into **inputs** and **outcomes** once.
Feed new external issues and independently submitted PRs at their recorded
times. If fitting `code`, a linked PR produced by that action is an outcome,
never also an arrival. If fitting only review, PR arrivals are inputs, not a
success metric. An uncertain origin needs an explicit scope restriction, not
a guess. Hold calendar, repository rules, Actions and starting
backlog fixed across candidates. Advance one continuous world through bursts
and quiet days; do not reset it at reporting boundaries or inject observed
reviews, check conclusions, merges or future queue sizes.

## 2. Map contributors to behavioral personas

Keep a local ledger per actor and week: distinct qualifying items by action,
active days, first-response delay buckets and counts of explicitly addressed
opportunities (for example, individual review requests). Count the same
actor/action/item once for the action mix. Silence without a recorded request
is not a declined offer. Never impute permissions, employment, timezone or
work hours from activity.

Start with interpretable **author**, **reviewer** and **mixed** prototypes.
For a two-action pilot, smooth each actor's action counts with five observations
at the repository mix, then divide by the new total. Compare the resulting
review share with prototype shares `0.1`, `0.9` and `0.5` respectively.
Choose the nearest, breaking ties toward mixed. These are study settings,
not GitHub roles. With fewer than five items or two active weeks, use a
pooled **unknown** bucket. With just one observable action, do not infer a
specialization. Record support, distances and the gap to the runner-up.

When Copilot is enabled, refine each sufficiently supported cohort once
**before** opening development history. In review-only studies this can
separate well-supported activity patterns within `unknown` without inferring
an author/reviewer role. Offer only cohort means for distinct items per
active week, days per active week and the percentage of first responses
before eight hours (the latter requires five first responses per actor).
Require the disclosure minimum and at least two supported actors on each
side of the rounded mean. Copilot picks one offered metric and names the
below-mean and at-or-above-mean personas. Reject invalid IDs, collisions,
unsupported metrics or splits without roster capacity. Keep sparse actors
out of the split. Record the exact reply and rule; assign actors locally.
Small resulting groups cannot be sent back for playbook proposals.

For example, with an even repository mix, 18 reviews and two authored changes
over four weeks give a smoothed review share of `20.5 / 25 = 0.82`. Bind that
slot to the reviewer bundle, not to a rule that forces 82% reviews. A single
review by a newcomer is insufficient evidence for the same assignment.

Map observed actors to an initial set of synthetic slots within the declared roster
budget. For larger populations allocate slots proportionally by persona using
largest remainders and a fixed tie order; report pooling and lost coverage.
Slots inherit the scenario's capabilities. Keep a private actor-to-persona
table, but export only synthetic slots, counts and proposed bindings. Freeze
the profile and **observed** persona labels before search so moving a
resident cannot relabel a bad result away. Unseen actors stay unknown.
Search the simulated roster independently: add or remove a slot, or exchange
one persona for another, up to the population cap. Try a bounded number of
these neighbors on the same development seeds, prioritizing persona count
gaps. Retune the winning roster's playbooks and selectors. Keep at least one
NPC and coverage for every fitted action. Freeze the winning roster before
holdout; no fitted assignment identifies a real person.

## 3. Select first, generate only for a missing behavior

Seed a deterministic baseline with compatible starters (`town.code`,
`town.review`, or both). Let the LLM select from an approved catalog and
propose persona-level bundles. Give it only sufficiently supported, aggregated
development gaps, eligible action names, current bindings, legal query fields,
and counts of no offer, lost arbitration, delayed start and completion.
Suppress small groups under the study's disclosure threshold; if nothing can
be shared, use the deterministic baseline and numerical search only.

Distinguish **no matching rule** from **no eligible resident**, **eligible
but lost**, and **won but late**. Try a binding, preference or timing change
before generating a rule. For a persistent structural gap, allow one new
manifest replacing a catalog book for the same action across the town.
For example, if reviews arrive too early while checks are pending and no
approved book covers that pattern, test a rule that waits for passing CI.
It must also match the queue, including PRs whose checks never pass:

```json
{
  "persona": "reviewer",
  "select": ["town.code", "fit.greenReview"],
  "replace": "town.review",
  "generate": {
    "version": 1,
    "id": "fit.greenReview",
    "contributes": [
      {"id": "green", "point": "simulation.queries",
       "query": {"kind": "pull", "state": "open", "checks": "success"}},
      {"id": "review", "point": "simulation.rules", "rule": {
        "action": {"id": "review", "targets": "green"}, "priority": 5, "cooldownMinutes": 0
      }}
    ]
  }
}
```

`select` replaces one persona's bundle; `replace` rewrites all references to
the old book atomically. Omit `replace` and `generate` for selection alone.
Reject unknown fields, unresolved IDs, duplicate fitted actions, changed
measurement definitions, missing objective coverage, unsupported filters,
custom executable content and replay-only operations. Reuse
[`RepoTown.definePlaybook`](../src/engine/playbooks/manifest.js) and validate
the full board in a disposable world, including limits and binding priorities.
The SDK starts an isolated, tool-free session per uncached proposal. No
checkout or town mutations are available to the model. Cache the exact reply,
model, proposal index and prompt revision. Charge invalid proposals to the budget, log the
reason and retain the incumbent. A failed provider is not a successful round.

## 4. Fit choices and timing together

For each validated structure, run utility on separate training seeds. Extend
[the NPC selector](../scripts/policy/npc-policy.mjs) to pool training decisions
by persona as well as town. Represent each eligible book by its best offer.
Train with the existing choice loss on **synthetic** decisions with competing
books. GitHub records actions, not rejected alternatives. The initial network
is a utility prior; history influences it through simulation error.

Fit each structure in two steps, retaining the unchanged prior as a candidate:

1. Freeze the networks. Use [joint search](../scripts/policy/fit.mjs) over
   shared rule timings, separate timing choices for generated personas,
   persona binding priorities and the persona models'
   bounded action preferences. Skip a base priority if every binding overrides
   it. Score all personas together; one group's work changes another's queue.
2. Fix the best discrete settings. Calibrate the selectors' last-layer weights
   against development history with [SPSA](../scripts/policy/campaign.mjs).
   Center a predeclared bounded range on each prior weight. Perturb them
   together in opposite directions on identical towns, minimizing global
   error plus `0.1` times mean cell error. This scalar guides proposals only;
   rank every measured candidate by the full scorecard below. Skip this step
   without competing books. Do not backpropagate through the simulator.

At inference, average town and persona residuals, quantize once and add utility
once. Use the town model alone for unsupported personas and utility for no
model or no competition. Keep within-book target order and all engine gates.
Refit the prior when a structural change alters the choice set. Never train
on a candidate's own wins as if they were observed human decisions.

## 5. Measure convergence of the whole town

Fix the cells, support minima, error tolerances and reporting cadence before
search. Compute the same observations from history and simulated events.
Compare **seed-mean predictions to history**, retaining signed gaps to guide
the next proposal. Report at least:

| Family | Cells | What a local fit can miss |
| --- | --- | --- |
| Response | Fraction responding before 8, 24 and 48 hours per action | Fast responses on a small subset, abandonment elsewhere |
| Participation | Share of first responses by frozen persona per action, including unknown; busiest slot's share when mapped one-to-one | One resident doing everyone's work |
| Staffing | Weekly distinct first responders overall and per action and persona, excluding bots | The right persona shares produced by too few people |
| Flow | Completions and merges per week, where observable and not supplied | Good average latency but wrong throughput |
| Queue | Daily open issues, unreviewed PRs and PRs waiting over 48 hours, including the final day | Catch-up bursts hiding persistent backlog |

Use absolute percentage-point gaps for fractions and absolute item or
contributor gaps for counts. Omit a historical staffing cell when an
unattributed non-bot response could change its count. A staffed slot that
doesn't respond does not contribute to measured staffing; these are
activity counts, not a census or inferred availability.
Divide each gap by its positive, predeclared tolerance in the same
units. For each family take the worst normalized cell; **global error** is
the largest family error. Compare candidates by the sorted family errors,
worst first, then mean normalized cell error, then fewer generated rules.
Keep the incumbent on exact ties. Never drop a required cell mid-search:
insufficient historical support blocks the claim. For a supported fraction
with a zero simulated denominator, assign the maximum 100-point gap and
flag the absent cohort. Never reward a town for producing no PRs to review.

For example, a review rate off by 3 points with a 5-point tolerance scores
`0.6`. A queue of 18 instead of 10 with a tolerance of 4 scores `2`. Even
with every other cell in tolerance the town has **not converged**. A change
that brings that queue to 13 and the rate gap to 4 points brings these two
scores to `0.75` and `0.8`. These are illustrative, not measured results.

## 6. Close the loop and stop

```text
lock contract, profile map, workload, matched seed panels and budgets
score stock utility and fit the starter bundles without an LLM
repeat on development history only:
    diagnose the incumbent's largest signed gaps and blocked offers
    propose catalog changes, or a replacement for a persistent coverage gap
    include the incumbent structure with fresh numeric proposals
    for each valid structure:
        fit or reuse its synthetic selectors
        evaluate joint settings across the same development towns
        retain nondominated candidates and update the best valid town
    score bounded roster neighbors and retune an accepted roster
    append trial evidence and the incumbent trajectory
    stop on tolerance, plateau or budget
freeze one finalist before opening later history and fresh test seeds
report the paired comparison; do not feed it back into this search
```

Default pilot limits: eight rounds after initialization, up to two LLM proposals per round, 16 discrete
settings and three SPSA steps per structure per round, eight roster
neighbors per round, eight development
seeds, 24 test seeds. Change search seeds by round, not the comparison towns.
Stop when all required cells are within tolerance, or after three rounds
without a reduction of at least `0.02` in global error from the last progress
marker, or on budget exhaustion. Plateau and exhaustion are **not** convergence.
Abort on engine violations or non-finite measurements. If all candidates
miss the same queue, inspect arrivals, coverage and capacity rather than
relaxing a repository rule or increasing the declared population cap.

Append one local record per trial: contract and parent hashes, round, proposal
or rejection, manifests, slot bindings, model hashes, settings, seeds,
per-seed measurements, support, signed gaps, family errors, global error,
incumbent decision, cost and stop reason. Persist the referenced artifacts.
Plot current and best global error by round alongside the worst cell and the
observed versus simulated queue. Resume only with matching input, source,
measurement and seed hashes; replay cached proposals without calling the LLM.

Compare the frozen finalist with stock utility, numerically fitted starters
and the finalist's exact bindings with neural adjustments off. Report paired
seed differences and uncertainty separately from historical coverage and
drift. Label development convergence and later-window agreement separately;
neither proves a global optimum or qualifies a model for deployment. For
ongoing tracking, append newly authorized windows, report changes in persona
mix and queue gaps against the frozen fit, then start a **new** study with a
fresh future test window if drift persists. Never silently reassign players.

## Integration and acceptance

The [optimizer](../scripts/policy/repository-fit.mjs) uses the discrete search
from [joint history calibration](Policy.md#joint-history-calibration), not
the full `fitPlaybooks` routine, which would read the holdout each round.
The [panel](../scripts/policy/repository-panel.mjs) supplies external arrivals
to [the simulator's schedule](../scripts/policy/simulator.mjs) and measures
time from each opening rather than from a synthetic batch. This is a separate
research path, not a change to `fit`,
`--per-npc`, replay, or the player board. Export manifests and proposed
assignments separately from research-only weights. Import and preview stay
inert; a player must explicitly enable or assign work.

Acceptance fixtures should demonstrate that:

- Changing only sealed outcomes leaves every proposal, assignment and
  development score unchanged. No recorded completion enters the input tape.
- Sparse actors pool, bots stay separate and a newly seen actor cannot
  change a frozen persona. A missing stream cannot become a nonresponse.
- A malformed replacement leaves the previous board intact. Single-book
  decisions retain utility and no selector can make an ineligible offer win.
- A candidate matching response rates but doubling the queue fails the
  global gate. A stalled search reports a plateau, not a successful fit.
- Replaying a saved run without a model provider reproduces its decisions,
  scores and stopping round on the same source and seeds.
