# Tuning game NPCs: what to optimize, what to measure, and what to leave to players

Literature review and RepoTown experiments, 14 December 2026. For the commands
and output fields, see the [playbook study guide](../skills/repotown/references/playbooks.md#read-a-paired-study).
The [experiment archive](experiments/README.md) preserves the policies, seeds
and raw measurements. See the [sample-size calculation](experiments/README.md#statistical-review-and-fixed-sample-plan)
and [delegation results](experiments/README.md#delegation-results) for the
ten fixed-sample comparisons of simulated developer and agent work.

## Executive summary

**Tune for the experience of playing alongside the NPC, not for the NPC’s score in isolation.** In cooperative *Overcooked* research, agents that worked well with copies of themselves struggled with different partners, and average reward did not reliably predict success on targeted coordination tests.[^coord][^robust] Start with explicit decision rules, then use paired simulations to find several viable trade-offs rather than declaring one configuration best.[^utility][^pareto][^study] For RepoTown, the first experiment should compare review incentives and budgets on the same workloads, tracking unfinished work and escaped defects alongside merges.[^study] Reserve the final decision about understandable behavior and player control for human playtests.[^needs][^coord]

## Why a single score misleads

The [githubnext/repotown](https://github.com/githubnext/repotown) study illustrates the problem. Its production-engine simulation used ten fictional developers, 20 initial pull requests, 24 issues, and the same 16 seeds across 14 scenarios, from Monday 09:00 to Saturday 09:00. These are synthetic workloads, not estimates of real developer productivity.[^study][^driver]

| Policy | Reviews per run | Merges per run | Escaped defects per 100 merges |
|---|---:|---:|---:|
| Baseline | 27.50 | 26.13 | 5.26 |
| Five coins per review | 17.75 | 16.94 | 4.06 |
| Two required reviewers | 29.75 | 5.69 | 0.00 |

Source: selected rows of the documented study. Counts are means; the defect rate pools defects and merges across runs.[^study]

**Two reviewers would win on both review count and observed escape rate, yet leave 38 pull requests open.** A defect cannot escape through an unmerged change. The five-coin policy attracted earlier reviews but used 138.75 of 140 coins on average, versus 110.56 at baseline. Raising the budget alone left merges unchanged; changing both price and budget mattered. These are reasons to measure delay, resource exhaustion, and exposure together, not reasons to prescribe one reviewer or a specific price.[^study][^validation]

## Design rules before automated search

| Rule | Evidence | Practical application and failure signal |
|---|---|---|
| Separate eligibility from preference. | RepoTown distinguishes eligibility and willingness from an additive score combining priority, preference, affinity, relationship, and urgency.[^rules] | Exclude forbidden actions first. Log the eligible alternatives and winning score components. If a valid task never wins, inspect contribution ranges before increasing every priority. |
| Tune the shape of a preference, not just its weight. | Utility systems normalize inputs and apply response curves; some combine considerations by multiplication.[^curves][^utility] | Compare the score at low, typical, and extreme inputs. A zero factor vetoes a product; reserve that effect for intended vetoes. Do not replace an additive model merely to imitate a published example. |
| Reward commitment without making the NPC unresponsive. | Graham describes oscillation between near-equal actions and countermeasures including a current-action bonus, cooldown, or commitment through completion.[^utility] | Replay near-ties and urgent interruptions. Tune the smallest bonus or hold time that reduces reversals **without** delaying necessary interruptions. Exempt invalidated actions. |
| Tune pacing separately from individual choices. | Valve’s Director estimates group intensity and moves through build-up, sustained peak, fade, and relaxation. It changes population pressure, not individual action scores.[^director] | For a management game, test bursts of incoming work followed by recovery. Measure time under pressure and recovery time. Do not copy timing constants from an action game. |
| Test the partner and environment, not just the policy. | Self-play coordination did not transfer cleanly to other partners. Changing layouts altered team fluency even with the same planner.[^coord][^environment] | Cross each candidate with different player habits, team compositions, and bottlenecks. Retain separate results for the worst combinations. |
| Treat assistance and player agency as distinct outcomes. | Perceived autonomy and competence were associated with enjoyment in player-experience research; these are perceptions of the player, not ratings of NPC skill.[^needs] | Compare a less proactive and a more proactive NPC. Ask what players could still decide, and whether they understood and could redirect the NPC. |

The application column is a design proposal, not a set of experimentally validated thresholds. In particular, an apparent stall may be a legitimate wait for eligibility, resources, or a partner.[^rules][^robust]

## A scorecard for tuning

The following operational definitions are proposed for a cooperative simulation. They translate the literature’s distinctions between reward, coordination, robustness, and experience into measurable outcomes. They are **not** claims that the engine already emits every field.[^robust][^coord][^environment][^needs][^study]

| Question | Suggested calculation | Read it alongside |
|---|---|---|
| Is useful work getting done? | Completions per fixed simulation window; fraction of a fixed starting cohort completed by the deadline. | Arrivals, remaining backlog, and age of the oldest open item. Separate starting work from new arrivals. |
| Is work being neglected? | Median and 95th percentile of time from eligibility to first meaningful action; fraction still waiting at the deadline. | Report waits for served items separately from the ages of unserved items. Break down by task class and role. |
| Is quality actually improving? | `100 × sum(escaped defects) / sum(merges)`; also report raw counts, defects removed before merge, and pending work. | Mark zero exposure as **undefined**, not perfect quality. A pooled rate weights high-volume runs more heavily.[^study][^validation] |
| Is the NPC indecisive or stuck? | `A → B → A` reversals within a declared time window per 100 eligible choices; time idle **while eligible work exists** divided by time available. | Interrupted tasks, invalidations, and time to respond to a genuinely urgent event.[^utility][^rules] |
| Is the team cooperating? | Duplicate starts per 100 tasks, handoff delay, blocked time, and workload shares by role. | Compare role-adjusted opportunity, not just equal shares. Check solo, familiar-partner, and unfamiliar-partner results.[^coord][^environment] |
| Does the economy sustain the behavior? | Budget consumed, time until exhaustion, eligible requests denied for lack of funds, and completions per coin spent. | Free actions and end-of-window demand. A policy can look efficient by declining difficult work.[^study] |
| Does it recover from surprises? | Pass fraction by test family and time to recover after a disruption; record every invariant violation separately. | Ordinary reward and the worst scenario. Never average away a prohibited action.[^robust][^validation] |
| Does the player retain control? | Player-reported autonomy and competence, plus prediction accuracy for the next NPC action and successful redirections per attempt. | Enjoyment, observed interventions, and players’ explanations. The last two behavioral measures are proposed diagnostics, not validated scales.[^needs][^coord] |

**Minimal proposed decision trace:** revision, scenario, seed, simulated time, actor, task, eligible alternatives, exclusion reasons, score components, chosen action, prior action, outcome, and resource change. Preserve ordered external inputs for replay. Use this trace to explain a surprising aggregate with a concrete decision sequence.[^rules][^validation]

## Choosing an automated approach

| Approach | Use when | What the evidence supports and where it stops |
|---|---|---|
| Paired sweeps and small factorial experiments | Few interpretable knobs; a designer needs to understand causality within the model. | The local study demonstrates same-seed comparisons and an incentive–budget interaction. Start here before introducing learning.[^study][^validation] |
| Multi-objective evolutionary search | Many interacting parameters and conflicting outcomes. | *Top Trumps* balancing approximated a Pareto front by simulation. Other evolutionary work adjusted game parameters in *Ms PacMan* and *StarCraft*. These establish relevant methods, **not** proof that an evolved companion is more enjoyable.[^pareto][^evolve] |
| Bayesian optimization | Each candidate is expensive and the search space is modest. | *RuleSmith* describes a Gaussian-process model with expected improvement and independent evaluations of candidate rules. This is preprint evidence from a small faction-balancing game, not a head-to-head NPC tuning benchmark.[^bayes] |
| Procedural personas | A single automated player hides play-style differences. | Evolved tree-search heuristics produced play styles such as Runner and Completionist. Use distinct goals to probe policies; do not interpret artificial personas as measured player demographics.[^personas] |
| Quality-diversity search | The problem is finding **different ways to fail**, not finding one best configuration. | An *Overcooked* study searched solvable layouts and kept examples across coordination behaviors. For RepoTown, archive scenarios by workload concentration and blocked time; retain a challenging reproducible example in each cell.[^environment] |
| Online dynamic scripting | Adaptation during play is itself a design goal. | Spronck and colleagues generated behavior from an adaptive rulebase for opponents. This differs from offline tuning. Compare with a frozen policy and record changes before considering it for teammates.[^dynamic] |
| Human-aware policy training | Learned agents coordinate well with themselves but poorly with unfamiliar players. | Training with a behavior-cloned human model improved coordination in several layouts; the human-study pattern was weaker and the proxy itself performed poorly in some settings. Keep human evaluation independent.[^coord] |

**Selection rule:** First reject candidates that violate hard rules. Among the remainder, retain configurations for which no other candidate is at least as good on every declared objective and better on at least one. This is the Pareto set. Show designers a small selection with different trade-offs, including the baseline. For expensive automated search, compare against a simple sweep or random search under the same simulation budget, then reevaluate finalists on untouched cases.[^pareto][^environment][^bayes]

## A first experiment for RepoTown

1. **Specify the decision.** Can a higher review incentive shorten first-review waits without starving later work? Keep eligibility, approval rules, and workload fixed. Decide acceptable changes to backlog, quality, and player control before seeing results. No reviewed source establishes universal cutoffs.[^rules][^study][^needs]
2. **Run a paired 2 × 2 comparison.** Cross one versus five coins per review with baseline versus increased weekly budget. Compare each change separately and together. For each seed, calculate the price effect at each budget and subtract the two effects to expose the interaction. Keep the two-reviewer policy as a separate stress case.[^study][^driver]
3. **Preserve per-run records.** Reuse the documented study as the starting point, not as a held-out benchmark. Pin engine revision, seed, identities, initial data, input order, and horizon. Retain the driver’s individual scenario–seed rows for uncertainty analysis rather than attempting to recover them from means.[^driver][^validation][^stats]
4. **Build a small regression suite.** Test unusual states (no eligible reviewer, budget exhausted), unusual partners (delayed or competing reviewers), and history-dependent cases (a partner changes course after a handoff). Specify expected behavior and a deadline for each. Report the three families separately from routine throughput.[^robust][^rules]
5. **Quantify uncertainty.** Compute candidate-minus-baseline differences on matched seeds. For a proposed 95% interval, resample seed pairs together within scenarios; if one seed spans multiple scenarios, resample its whole block to preserve dependence. Recompute pooled ratios on each resample. Report counts and intervals, not just ranks. If the interval spans both useful and harmful effects, plan a separate replication on fresh seeds rather than extending the study until it looks decisive. This paired procedure adapts, rather than reproduces, published stratified-bootstrap guidance.[^stats][^validation]
6. **Test transfer, then playtest.** Freeze finalists before trying new seeds, different workloads, and player styles. Compare them with the baseline in counterbalanced play sessions. Ask players to predict a decision, explain it afterward, and redirect the NPC. Record task outcomes separately from autonomy, competence, and preference. Treat custom questions as exploratory.[^coord][^personas][^needs]

**Decision example:** If a candidate reduces first-review delay but exhausts the weekly budget early, inspect late-week waits before accepting it. If the aggregate improves but one partner type repeatedly stalls, preserve that case as a regression test. If simulation winners disagree with player preference, report the disagreement rather than hiding it in a weighted score.[^study][^robust][^needs]

## Follow-up studies: does priority need a larger budget?

These are RepoTown results, separate from the literature. Three studies used
32 fresh seeds each, with four policies per seed (384 simulated weeks).
At one coin per review, compare priority 5 with 12 at 140 weekly coins.
Then keep priority 12 and **separately** raise the budget to 350 or set
every test profile to 90% reach and 90% assertion at the original budget.
The table shows paired changes with 95% bootstrap intervals.[^driver][^analysis]

| Workload | Extra merges per week from priority 12 vs. 5 | Change in escapes per 100 merges from stronger tests vs. priority 12 alone |
|---|---:|---:|
| Standard | +2.97 [1.72, 4.25] | -2.09 [-2.99, -1.30] |
| Delayed reviewers and slow CI | +1.06 [0.22, 1.88] | -2.79 [-4.12, -1.69] |
| Concentrated changes | +3.06 [2.25, 3.84] | -3.88 [-5.61, -2.30] |

Raising the budget added no merges on any seed. Priority alone left more
defects pending in all three workloads. Stronger tests reduced escapes but
added 2.46 hours to the average capped first-review wait under standard
conditions and 1.45 hours under delayed review. The burst study did not
measure waits. The candidate for human playtesting is priority 12 at 140
weekly coins with stronger tests, **not** an automatic change to defaults.[^study][^analysis]

To reproduce, use `run(seed, options)` at the pinned revision with the four
policies above. Use `followup-<workload>-<i>` for `i` from 0 through 31.
These are the workload IDs and overrides:[^driver][^analysis]

| Workload ID | Overrides |
|---|---|
| `standard` | None |
| `delayedSlow` | `delayedReviewers: true, buildMinutes: 20, flakePercent: 50, conflictPercent: 60` |
| `bursts` | `experiment: "live", fixed: true, burstStrengthPercent: 100` (seven-day [warm-up](change-risk.md#measure-and-challenge-the-model)) |

Pass matched `{ seed, metrics }` rows to `contrast` in reference, treatment
order. For bursts, attach the seed to each returned row, verify that all
measured merges are managed and omit the per-run `escapesPer100` field.
The comparison recomputes the pooled rate from counts on each resample.
Do not compare absolute levels across these studies as if they used the
same seeds or differed in only one setting.[^analysis]

## Confidence assessment

- **High for reproducibility within the simulated workloads:** the 16-seed study and the three follow-ups ran at the revision linked below. Intervals describe variation over seeds, not the effects on real teams or how enjoyable players find a policy.[^study][^driver][^analysis]
- **Moderate for literature findings:** this is a targeted narrative review, not a systematic review or meta-analysis. External full-text retrieval was blocked; the researchers relied on indexed abstracts and search excerpts. The report therefore avoids unconfirmed sample sizes, table numbers, and numerical effect estimates from external studies. Practitioner guidance, peer-reviewed studies, and a preprint are distinguished where material.[^utility][^director][^coord][^bayes]
- **Provisional for transfer:** the working assumption is a cooperative management game with observable, configurable NPCs. Opponent adaptation, deck balancing, and layout generation supply methods, not calibrated parameters. The scorecard, paired analysis, and release criteria are proposals requiring local validation; no universal win rate, cooldown, or seed count is recommended.[^dynamic][^pareto][^environment][^stats]

## Footnotes

[^study]: [skills/repotown/references/playbooks.md:966–1046 — paired study, results and caveats](https://github.com/githubnext/repotown/blob/8e6f2b0f5bce189824346b231bc12dc2a3a004e2/skills/repotown/references/playbooks.md#L966-L1046).
[^driver]: [scripts/playbook-study.mjs:1–190 — synthetic workload, settings and measurements](https://github.com/githubnext/repotown/blob/8e6f2b0f5bce189824346b231bc12dc2a3a004e2/scripts/playbook-study.mjs#L1-L190).
[^analysis]: [scripts/playbook-study.mjs:205–255 — pooled rates and paired bootstrap](https://github.com/githubnext/repotown/blob/8e6f2b0f5bce189824346b231bc12dc2a3a004e2/scripts/playbook-study.mjs#L205-L255). The follow-up workloads and policy combinations are specified above, not part of the default CLI run.
[^rules]: [githubnext/repotown](https://github.com/githubnext/repotown), [skills/repotown/references/playbooks.md:405–455 — willingness, scoring and capacity](https://github.com/githubnext/repotown/blob/67990d913f31e00b101c11f199d942f25769acdc/skills/repotown/references/playbooks.md#L405-L455).
[^validation]: [githubnext/repotown](https://github.com/githubnext/repotown), [skills/repotown/references/playbooks.md:901–942 — layered validation and deterministic replay](https://github.com/githubnext/repotown/blob/67990d913f31e00b101c11f199d942f25769acdc/skills/repotown/references/playbooks.md#L901-L942).
[^utility]: Graham, [“An Introduction to Utility Theory,” *Game AI Pro*, ch. 9](https://www.gameaipro.com/GameAIPro/GameAIPro_Chapter09_An_Introduction_to_Utility_Theory.pdf), response curves, action selection and inertia.
[^curves]: [“Choosing Effective Utility-Based Considerations,” *Game AI Pro 3*, ch. 13](https://www.gameaipro.com/GameAIPro3/GameAIPro3_Chapter13_Choosing_Effective_Utility-Based_Considerations.pdf), §13.2, architecture and input normalization.
[^director]: Mike Booth, Valve, [“The AI Systems of Left 4 Dead,” AIIDE 2009 keynote](https://archive.org/download/valve-publications/2009/ai_systems_of_l4d_mike_booth.pdf), “Adaptive Dramatic Pacing.”
[^coord]: Carroll et al., [“On the Utility of Learning about Humans for Human-AI Coordination,” NeurIPS 2019](https://arxiv.org/abs/1910.05789v2), self-play, human models and human partners.
[^robust]: Knott et al., [“Evaluating the Robustness of Collaborative Agents,” AAMAS 2021](https://arxiv.org/abs/2101.05507), state, partner and memory tests versus validation reward.
[^needs]: Ryan, Rigby and Przybylski, [“The Motivational Pull of Video Games: A Self-Determination Theory Approach,” *Motivation and Emotion*, 2006](https://rd.springer.com/content/pdf/10.1007/s11031-006-9051-8.pdf), player experience of need satisfaction.
[^pareto]: Volz, Rudolph and Naujoks, [“Demonstrating the Feasibility of Automatic Game Balancing,” GECCO 2016](https://ar5iv.labs.arxiv.org/html/1603.03795), multi-objective simulation of *Top Trumps*.
[^evolve]: Morosan and Poli, [“Automated Game Balancing in Ms PacMan and StarCraft Using Evolutionary Algorithms,” EvoApplications 2017](https://link.springer.com/content/pdf/10.1007/978-3-319-55849-3_25.pdf), game-parameter search.
[^bayes]: [“RuleSmith: Multi-Agent LLMs for Automated Game Balancing,” preprint, v2](https://arxiv.org/abs/2602.06232v2), Bayesian search and independent game evaluations.
[^personas]: [“Automated Playtesting with Procedural Personas through MCTS with Evolved Heuristics”](https://arxiv.org/abs/1802.06881), persona-specific utility and search.
[^environment]: [“On the Importance of Environments in Human-Robot Coordination”](https://arxiv.org/abs/2106.10853), quality-diversity layout search, workload distribution and team fluency.
[^dynamic]: Spronck et al., [“Adaptive Game AI with Dynamic Scripting,” *Machine Learning*, 2006](https://link.springer.com/article/10.1007/s10994-006-6205-6), adaptive rulebases for opponents.
[^stats]: Agarwal et al., [“Deep Reinforcement Learning at the Edge of the Statistical Precipice,” NeurIPS 2021](https://arxiv.org/abs/2108.13264), stratified bootstrap intervals, performance profiles and robust aggregates.
