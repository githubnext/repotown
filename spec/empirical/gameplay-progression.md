# Yesterday's gameplay becomes tomorrow's automation

The reward for mastering a system is the ability to build and manage a
larger one. The first playable test is **From Contributor to Orchestrator**.
It asks whether a player who has handled one contribution can make the
same process work for a community. It does not assume that fewer decisions
make a better game. See the [paired results](gameplay-balance.md) and
[authoring checklist](../../skills/repotown/references/design.md#design-for-mastery).

## Baseline and integration boundaries

| Existing surface | Reuse and missing link |
|---|---|
| `campaign.levels`, `public/levels.js`, `challenge-definition.js`, Mona | Tutorials already sequence tasks, unlock features, and persist progress. Challenges have seeded bests, constraints, local results and a timer. Add one contribution and controller; don't replace tutorial saves or charge currency for a skill. |
| TownByte, PromptByte, Simulator and review | Playable changes and structured agent work already offer richer evidence than a click. This first documentation PR exercises the normal review and merge path, **not** program correctness or comprehension. Use a new transfer task for that. |
| `world.js`, `workflow.js`, `actions.js`, `playbooks/` | Issues, PRs, review gates, teams, shifts, skills, focus, relationships, review and repair policies, Actions and agentic safe outputs own all outcomes. Observe their events. Do not infer success from a queued job, a configured test, or a persona. |
| Economy, factory guardrails, cards and town growth | Buildings and runs already spend AI Credits. The unlock is a reusable recipe, not a second wallet or a free factory. Card abilities and map growth are separate extension points, not evidence of mastery. |
| Debt, production, community and repository islands | Existing maintenance interest, releases, pager, external contributors and dependency edges support later work. A single repository with a fixed arrival tape does **not** model endogenous community growth, production incidents or propagation between islands. |
| Clover, diagnostics, TownSignal and Studies | Local commands, `levels` attempt snapshots, dashboard, isolated workers, portable recipes, Explore and Cracktro already exist. Add evidence, an opt-in adviser and one [registered study](studies.md), not a second runner. |
| [Empirical ODD](odd.md), [review gates](review-gates.md), [AI trust](ai-trust-odd.md), policy experiments | Reuse keyed draws, paired controls, raw rows and `scripts/policy/statistics.mjs`. Do not fit empirical coefficients to a preferred gameplay outcome. The delay sweep changes a synthetic player's attention, not measured developer productivity. |

### What runs

`levels.contributes.json` → validated `challenge.config` → `startRound`
in `public/orchestrator.js`. The study calls that same function with a
synthetic player and no save access. A separate seeded stream materializes
future issue/PR pairs before play. Only the schedule inserts circumstances;
only the player, configured automation and normal engine rules act on them.
The mentor never edits a town except on the explicit **install** command.
There is no live-repository, multiplayer, benchmark or global adaptation hook.

The v1 vocabulary is intentionally small. A responsibility has an `id`
(evidence predicate), `skill`, `role`, `objective`, `requires` and `handoff`.
IDs are unique and topologically ordered. A success can precede a prerequisite;
the graph recognizes it when the prerequisite is met. Roles never revoke
abilities. Manual work remains available. Review and delegation can advance
alongside CI or triage; governance joins all three paths.

| Proof | Evidence and consequence | Failure or recovery |
|---|---|---|
| `intake` | Player labels the guide issue documentation, or classifies a later request | Correct a wrong label; repeat edits in the same domain cannot farm evidence. |
| `review` | After labeling, the player approves and merges the same change | A team merge or an approval on a superseded revision is not this handoff. |
| `team` | A resident team merges through the playbook board | Inspect capacity, findings and repair assignments. |
| `tests` | An executed test suite passed on a PR head | A build-only green is not a test. A new revision invalidates the prior proof for merge; a repaired head can earn it again. |
| `triage` | An Issues workflow delivers a label to the request | Check run status, credits, safe outputs and actual delivery. |
| `govern` | A post-policy request gets both automated outputs and a tested team merge | From day 6 a reply is required. Amend the workflow or anticipate the policy. Missing replies still count against completion. |

A qualifying hands-off stretch lasts at least two game days without a
counted intervention and contains at least two such deliveries from new
requests after the manual handoff. The best stretch survives later edits.
Opening panels, reading, asking for help and accessibility settings do not
reset it. The challenge stores its cleared flag and best via the existing
level/seed key. On replay `/mastery install` checks the handoff and absence
of an existing Issues workflow, then calls `world.addWorkflow`. It does not
assign anyone, grant credits, approve a PR or retry a failed run.

### What is estimated, not simulated

* **Learning** is attempt-local, outside the repository. The `levels` query
  exposes `attempt.estimates`, `evidence`, `unlocked`, `metrics`, `pressure`
  and `decisions`. Six skills have evidence here; the other ten remain
  unobserved, not zero. For each proof/domain/outcome keep one observation
  with tick, target, mode and result. Start at 0.5 on first observation;
  update toward 0 or 1 with weight 0.30 (0.15 for an explicitly requested
  hint on that activity). Confidence is `n/(n+3)`; keep the last five results.
  Both are pedagogical heuristics, not calibrated probabilities. New-domain
  success after prior success is a transfer **proxy**. Automated successes
  describe the system the player configured, not independent execution.
  Only observed misclassification counts as a personal failure here; a
  stochastic red check is not a failure of the player. Replace `learning`
  behind its evidence interface only after validating a richer estimator.
* **Maturity** reports demonstrated handoffs separately from skill scores.
  A delivered label supersedes direct intake, a team merge demonstrates
  delegation, and a tested team merge demonstrates supervised verification.
  Sustained operation needs the qualifying stretch. These are highest observed
  modes in this attempt, not proof of human vigilance or future reliability.
* **Difficulty** is authored, not inferred. V1 knobs are `arrivals` (0–3
  pairs/day), horizon (4–30 game days), `replyDay` (2 through horizon − 2),
  the existing positive AI Credit budget (180 here), and staffing through
  normal playbooks. More demand or earlier replies can consume attention;
  a smaller budget can constrain runs. Synthetic decision delays of 1–600
  ticks model player availability separately. No hidden difficulty scalar.
* **Pressure** is the mean of open PRs / 4, red open PRs / 2, and
  1 − wallet / budget, each clamped to [0,1]. This deliberately counts a red
  PR as both queued and risky. At day boundaries before arrivals, opt-in
  coaching logs the inputs, eligible unearned objectives, phase and suggestion.
  Start in discovery. After two days in a phase, enter recovery at 0.32 or
  above, expansion at 0.15 or below, otherwise hold. Recovery suggests
  checking a bottleneck, never introduces one. A separate seed/day draw
  chooses among eligible objectives outside recovery. No choices left means
  compare cost, not more busywork. `/mastery lighter` gives concrete steps,
  `balanced` offers the next objective, and `stretch` offers a policy or
  full-intake goal after delegation. These preferences opt into advice for
  the current attempt; recovery takes precedence. `/mastery shadow` records only; inspect
  with `/mastery history`. `off` is the default. Replaying the same inputs
  reproduces suggestions; importing a recorded human session is not implemented.

## Research notes and maintained bibliography

Findings below concern the original populations, not RepoTown. Links identify
the work consulted; some publisher pages provided only abstracts or metadata,
and the conference PDFs were checked through indexed text and talk excerpts,
not independently replicated.

**Evidence about people.** [Sampayo-Vargas et al. (2013)](https://doi.org/10.1016/j.compedu.2013.07.004)
report different learning outcomes without a corresponding significant
motivation difference. [Lomas et al. (2017)](https://repository.tudelft.nl/record/uuid:c8957097-737e-4587-9ec8-c42984c48957)
show choice matters to the difficulty–motivation relationship. Hence optional
advice, separate measures and no universal target success rate. [Ryan,
Rigby & Przybylski (2006)](https://doi.org/10.1007/s11031-006-9051-8) and
[PENS](https://selfdeterminationtheory.org/player-experience-of-needs-satisfaction-pens/)
inform autonomy and competence measures, not two independent replications.
[Renkl, Atkinson & Große (2004)](https://doi.org/10.1023/B:TRUC.0000021815.74806.f6)
motivate fading worked steps; [Liu & Jeong (2022)](https://doi.org/10.1007/s11423-022-10145-5)
motivate measuring near and far transfer separately.

**Different objectives.** [Xue et al. (2017)](https://archives.iw3c2.org/www2017/proceedings/companion/p465.pdf)
study engagement; [Ascarza, Netzer & Runge (2025)](https://doi.org/10.1016/j.ijresmar.2025.01.006)
address retention and monetization (metadata/abstract). Neither is our
optimization target. [Guo, Thawonmas & Ren (2024)](https://doi.org/10.1016/j.entcom.2024.100663)
review mixed results; evaluate advice against a fixed control.

**Engineering precedents.** [Hunicke & Chapman (2004)](https://www.cs.northwestern.edu/~hunicke/pubs/Hamlet.pdf)
and [Dormans on mechanics and emergence](https://pure.hva.nl/ws/files/141880/556168_dormans_simulating_mechanics.pdf)
suggest monitoring stocks and resource flows. [Booth (2009)](https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf)
motivates pacing, recovery and accelerated bot tests, not mandated peaks.
[Parasuraman, Sheridan & Wickens (2000)](https://doi.org/10.1109/3468.844354)
separate information, decisions and execution. [Skitka, Mosier & Burdick
(1999)](https://www.sciencedirect.com/science/article/abs/pii/S1071581999902525)
motivate looking for omitted work even after a green run.

**Measurement and search precedents.** [Klinkenberg et al. (2011)](https://doi.org/10.1016/j.compedu.2011.02.003)
and [Corbett & Anderson (1994)](https://doi.org/10.1007/BF01099821) offer
item-response and knowledge-tracing alternatives to the EMA. [Bengio et
al. (2009)](https://mlanthology.org/icml/2009/bengio2009icml-curriculum/)
is machine curriculum learning, not proof of a human curriculum.
[Yannakakis & Togelius (2011)](https://ieeexplore.ieee.org/document/5740836),
[PCGRL (2020)](https://arxiv.org/abs/2001.09212) and [bot-based difficulty
evaluation (2024)](https://arxiv.org/abs/2409.06349) distinguish generating,
filtering and human assessment. [Hernández et al. (2020)](https://arxiv.org/abs/2006.04419)
and [Roijers et al. (2013)](https://www.jair.org/index.php/jair/article/view/10836)
motivate comparing strategy relationships across objectives instead of
rewarding equal win rates or a single opaque score.

## Opt-in human study proposal (not run)

Hypothesis: earned automation improves independent transfer and perceived
autonomy without increasing frustration. With informed consent and appropriate
review, compare earned recipes against conventional unlocks on identical
towns. Randomize by participant within prior GitHub experience and familiarity
with automation. In separate counterbalanced follow-ups compare fixed vs
adaptive progression, assigned vs selected tasks, constant vs oscillating
demand at equal totals, and static vs adaptive mentoring. Use unseen matched
repositories, log assignment and chosen task, and avoid carryover of saves.

Preregister two primary outcomes: a blinded rubric for diagnosing and
explaining an unfamiliar workflow failure one week later, and perceived
autonomy using appropriately licensed PENS items. Use an immediate matched
task to distinguish acquisition from retention. Secondary: completion,
voluntary continuation and return, enjoyment, competence, fairness,
frustration and ability to explain what ran. Participation and later contact
are separate choices. No retention incentives, real repositories or chat
collection; minimize, de-identify and expire consented action traces.

Pilot for variance, attrition, assistive-technology access and ceiling effects.
Size the confirmatory sample for a prespecified minimally meaningful effect,
80% power and family-wise 5% error accounting for both primaries and loss
to follow-up. Stop at that sample or the preregistered deadline, not a desired
result. Stop immediately for withdrawal, distress or unsafe data collection.
Report assignment-based effects, intervals, missingness and sensitivity to
attrition, language, prior skill, accessibility, novelty, order and time
available. A bot run cannot answer these questions.

## Independently reviewable next phases

1. **Measurement:** add source-specific evidence for the ten unobserved skills,
   cross-attempt local profiles, validated estimates, automation maintenance
   and false-positive/negative costs. Check replay, deletion and no-study writes.
2. **Balance:** broaden the three policies to the proposed expert/novice
   population, add no-action and specialist controls, longer horizons, and
   fixtures for dominant cards, runaway wealth, debt and collapse. Publish
   grader contracts before interpreting choice, fairness or learning.
3. **Director:** add validated, composable 18-axis profiles and optional future
   contracts, logged rejections, pacing experiments and replay of recorded
   decisions. Require no-op, shared-policy and fixed-benchmark equivalence.
4. **Campaign:** extend the responsibility graph to the other career paths,
   cards and island expansion. Split the ten standalone contracts into intake,
   review, CI and agent demand; debt, release and community; multi-team,
   dependency and sustained self-running town studies. Verify accessible
   mentoring, multiple solutions and recoveries for each.
5. **Offline optimization:** reuse policy search for bounded gameplay-only
   grids, random restarts, coordinate and hill climbing. Freeze the candidate
   before held-out paired evaluation, publish deltas and failing seeds, and
   require designer review. Never auto-promote or retune calibration.
6. **Evaluation:** run full campaigns, long-horizon and accessibility checks
   and the separately consented human protocol. Do not label synthetic
   throughput, challenge clears or time spent as satisfaction.
