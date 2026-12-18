# Evolve neural NPC behavior

Use this guide to investigate and improve a neural NPC **decision policy** in
a source checkout. The [policy reference](policy.md) has the complete command,
manifest and governance details; [Policy.md](../../../spec/Policy.md) separates
implemented evidence from requirements and remaining research.

To reproduce observed behavior rather than maximize a simulated goal,
[fit one rule](policy.md#fit-a-playbook-to-repository-history) or
[jointly fit interacting playbooks](policy.md#fit-multiple-playbooks-together)
to repository history. [Fit and apply](policy.md#apply-a-fit-and-retain-trade-offs)
with `npm run fit -- /tmp/history.json town.code town.delegate`, then
[visualize the saved frontier](policy.md#visualize-a-fit)
in Study mode to compare response curves and explore development trade-offs.
To [list a town's NPCs](policy.md#fit-a-towns-npcs) and the observations
their playbooks require, run `npm run fit -- --town creative` or replace
`creative` with a town JSON path.
Add [`--per-npc`](policy.md#compare-one-network-per-npc) to a fit to compare
resident-only selection, a blend with the town-wide playbook selector,
and a three-way blend that also scores individual offers with the shared network.

## What evolves

The policy ranks work offers that the engine has already found eligible. It
adds a bounded, quantized preference to utility; the engine still enforces
roles, skills, availability, payroll, repository rules and tie-breakers. It
does not create new NPC capabilities or bypass GitHub rules. These experiments
train and activate policies only in synthetic towns, not the viewer or a live
game. A checkpoint, a successful prediction or a shadow observation is not
permission to deploy.

## How the validators work

Each registered study fixes a hypothesis, cohort, objectives, guardrails,
baselines, workloads, seed sets, budgets and gates **before** collecting data.
The runner stores immutable, hash-linked artifacts in the local registry and
associates evidence with the design, source, schema and Node version. Commands
run missing prerequisites and reuse sealed results. Read failures; a later
success does not erase a failed mandatory gate.

| Evidence | What it checks | What it does not establish |
|---|---|---|
| Dataset validation and coverage | Decision-time features, schema, provenance, seed and outcome attribution, event counts and training-group coverage. Related trajectories stay together in the split. | A valid or representative dataset does not prove a policy is useful. Warnings are not grounds to discard legitimate extremes. |
| Training, tuning and independent test | Fit and select on training and validation groups; score the frozen winner on a separate test, including unseen identities. | Agreement with recorded choices is prediction, not improved town outcomes. Do not tune against the test. |
| Paired simulation and counterfactual | Compare the candidate and baselines on matching town seeds, with registered practical improvements, uncertainty, guardrails and invariants; fork one decision to explore simulator effects. | Unchosen offers have no observed reward. A fork or a higher merge count alone does not establish general benefit. |
| Stress and numerical checks | Exercise unusual towns and recovery, compare CPU and WebGPU inference at boundaries, and replay recorded adjustments. | A missing adapter fails the gate; software GPU or float32 results do not prove physical GPU or float16 behavior. |
| Qualification and governance | Require all mandatory evidence for a confirmatory revision, then separately shadow, activate and monitor it. A replacement must beat the current champion in a fresh paired challenge. | Qualification or a challenge win does not automatically activate a policy. |

Experiments are exploratory or confirmatory. Exploratory results generate
questions; only an adequately powered, preregistered confirmatory study can
qualify. If test or other holdout results influence a new design, retire the
exposed study and register fresh independent seeds. Never relax a gate or add
seeds after seeing a comparison.

## Improvement loop

For an automated pass from registration through qualification, use an
[optimization campaign](policy.md#run-an-optimization-campaign). Generate the
template with `--campaign`, then follow the study mode checklist below using
`campaign "$ID"` in place of `qualify "$ID"`. SPSA and Adam tune continuous
settings on development towns only. The dashboard follows the search and
then the frozen winner; confirmation and deployment remain separate decisions.

1. **Choose a behavior and comparison.** Start with a concrete NPC decision
   and a town outcome, not just prediction accuracy. Check prior paired studies
   with `node scripts/experiments.mjs list`. Use Node.js 26.15.1+ and the same
   trusted local registry throughout; the default is `.policy/`.

2. **Register and inspect an exploratory pilot.** From the checkout root:

   ```sh
   node scripts/policy.mjs experiment template npc-pilot --evolve > /tmp/npc-pilot.json
   # Edit the hypothesis, behavior, cohort, objectives, workloads and budgets.
   node scripts/policy.mjs experiment create /tmp/npc-pilot.json
   ```

   Copy the returned `experiment` hash into `ID`. The template's three
   simulation seeds are for exploration, not confirmation. The returned
   `samplePlan` describes the independent seed requirement for the registered
   objectives. Use a fresh prefix for every new study.

   `--evolve` pairs **discrete NPC preferences** with **gradient-trained
   neural weights**. Edit `training.evolution.preferences` to declare
   possible levels for each action. `tune` mutates the leading configurations,
   refits their weights and compares the same development towns against
   utility. Inspect `evolution.generations`, `winner.fitness`, the individual
   attempts and `cost` in the full report. A goal met on these towns is a
   selection result, not independent evidence. Omit `--evolve` for a
   prediction-only grid search. See [fit and interpretation](policy.md#fit-and-interpretation).

3. **Find a reason to change the policy.** Examine data and selection before
   exposing the independent test:

   ```sh
   node scripts/policy.mjs dataset validate "$ID" --full
   node scripts/policy.mjs dataset coverage "$ID" --full
   node scripts/policy.mjs tune "$ID" --full
   node scripts/policy.mjs cross-validate "$ID" --nested --full
   node scripts/policy.mjs learning-curve "$ID" --full
   node scripts/policy.mjs ablate "$ID" --full
   ```

   Inspect missing coverage, initialization variation, validation performance
   against baselines and feature diagnostics. Use them to propose a targeted
   change to training, architecture or study coverage, not to infer causation.
   Commands returning failed or invalid results exit nonzero; inspect the JSON
   and do not treat an inconclusive result as a pass.

4. **Mine and retrain a separate candidate.** Once tuning has an eligible
   checkpoint, run:

   ```sh
   node scripts/policy.mjs mine "$ID" --full
   node scripts/policy.mjs retrain "$ID"
   ```

   Mining compares equally budgeted targeted and uniform runs on the same
   validation groups, including the original checkpoint and baselines. Review
   uncertainty, cohort exposure and unresolved outcomes, not only the
   selected mean score. Retraining uses the frozen winning plan and fresh seeds
   to create a child; copy its returned `child` ID. Mined runs are training-only.
   The child is fitted and selected, but inherits no independent test,
   qualification or authority. If its parent is exploratory, the child is
   exploratory too.

5. **Evaluate, then confirm independently.** Use `evaluate`, `simulate`,
   `stress-test` and `benchmark` with the child ID and `--full` to inspect
   held-out prediction, paired town outcomes, stress cases and numerical
   evidence. `diagnostics ID --full` and `model-card ID --human` help inspect
   the recorded study. Retain negative results. If the idea remains promising,
   register a new confirmatory design with the same hypothesis, `prior` set to
   the exploratory experiment ID, fresh seeds and a fixed adequate sample and
   budget. Predeclare the proposed training and mining approach in that
   design; do not assume the exploratory child's weights or evidence transfer.
   Run its evaluation and `qualify ID --full`. Failure means no qualification,
   even when prediction or other gates pass.

6. **Make deployment a separate decision.** Only after qualification, use
   `serving` to inspect the synthetic incumbent. If there is one, independently
   qualify a same-cohort challenger and run `challenge CHALLENGER --full`.
   A win is not activation. Run `shadow`, then explicitly `activate` at the
   first nonzero registered authority level; monitor with `deploy`, `drift`
   and `audit`. Repeat the challenge if the incumbent or its authority changes.
   `incident` deliberately stops the serving revision; use it only as a
   planned rollback drill. See [deployment and rollback](policy.md#control-deployment).

## Run a study in study mode

When an agent runs a study for someone, launch **study mode** so they can
follow it live. The epoch slider replays training and validation loss and
the same validation decision; **Best epoch** returns to the restored
checkpoint. NPC evolution shows each generation's leading preferences and
goal progress on development towns. It is a read-only dashboard with the RepoTown city being
simulated, the evidence pipeline, matched-arm progress, running paired
differences and, once sealed, the registered comparisons and guardrails.
It is CLI only; there is no slash command.

1. **Commit first.** The registry fingerprints the engine and policy
   scripts, so any later change makes the study fail with "register a fresh
   experiment". Run `npm run build` so the dashboard can load the engine bundle.
2. **Register** with a fresh seed prefix and keep the design file and
   registry outside the checkout, for example in the session's files.
   Check `samplePlan`: `seeds.simulation` should cover `required`.
3. **Start the dashboard as a long-lived, detached process** on a fixed
   port and check that it responds before running anything:

   ```sh
   node scripts/policy.mjs serve "$ID" --registry "$REG" --port 59800
   curl -s http://127.0.0.1:59800/status
   ```

   Open `http://127.0.0.1:59800/` in a browser panel for the user. The page
   HTML and client script are read at startup, so restart the server after editing them.
4. **Run the study in a separate process** with the same ID and registry,
   saving output as evidence:

   ```sh
   node scripts/policy.mjs qualify "$ID" --registry "$REG" > run.json
   ```

   `qualify` runs every missing prerequisite. Paired simulation runs each
   arm on a seed before the next seed starts, so pairs and the city update
   while it runs. A 48-seed, 2-workload, 6-arm study (576 town runs) takes
   about a minute on a laptop.
5. **Report from `/status` or the sealed evidence, not the live band.**
   Live intervals are a provisional normal approximation; only the sealed
   seed-block bootstrap with Holm adjustment decides. Give the primary
   difference in minutes with its 95% interval and p value, every comparison,
   the guardrails and the qualification failures. Leave the dashboard
   running at the same URL and state that nothing was activated.

## Example results

The documented 45-seed study reached 84.9% held-out choice agreement but
failed its required paired first-review improvement; no model was activated.
A later 48-seed exploratory study over standard and reviewer-limited towns
cut capped first-review wait by 39 minutes against utility (95% CI -76 to
-2), short of the 30-minute practical target and not significant after Holm
adjustment (p = 0.21), with every guardrail non-inferior. These are useful
examples of prediction or a point estimate succeeding while behavior
validation rejects the proposed evolution, not results to generalize to
other studies.
