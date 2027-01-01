# Defect provenance and the native adoption hazard

**The historical agent penalty is a modeling choice, not an observed defect
rate.** In the [adoption Study](agent-adoption-verification.md) the count
model uses a human's current expertise for manual work but averages that
expertise with a simulated engine score for delegated work. Assigning the
engine a lower mean can therefore create more defects **before** review.
There is no single historical agent multiplier. The
[calibration grid](../../src/studies/adoption-calibration.mjs) replaces this
one channel, including scenarios in which the agent is better. It does not
install a new default.

## What the evidence measures

The target is the **expected number of distinct latent defects on an
initial submitted implementation**, comparing producers at the same task,
size, human capability, history and local retry exposure, before external
verification. A submission can have zero or several defects. The Study
distinguishes manual coding from a sponsored agent submission; it has no
separate inline-assistant producer. Agent access is not proof of use, a
co-author tag is not autonomy, and a bot opening a PR does not exclude
human edits.

This is a targeted review of indexed primary-source text, including
preprints and provider reports, not an independent replication or pooled
estimate. Each number below belongs to its source population. **None of
these sources identifies the target ratio.**

| Evidence and population | Result | Why it cannot set the hazard |
| --- | --- | --- |
| Historical human development: [Kamei et al., *A Large-Scale Empirical Study of Just-in-Time Quality Assurance*, Table 2 and discussion](https://das.encs.concordia.ca/pdf/Kamei_TSE2013.pdf), six open-source and five commercial projects | The authors use a 20% average defect-inducing change fraction for the open-source projects; their Mozilla dataset has 5%. | Binary changes inferred from later fixes, not a count on first drafts. The projects predate modern coding assistants but are not randomized human controls for today's tasks. |
| Unaided versus assisted: [Peng et al., Copilot controlled trial](https://arxiv.org/pdf/2302.06590v1), 95 recruited programmers, one JavaScript HTTP server | The estimated difference in task success with access was +7 percentage points (95% interval −11 to +25). | Assignment is informative, but task completion combines correctness, time and noncompletion. The interval includes harm and benefit; the reported speedup among completers is not a quality estimate. |
| Unaided, assisted and autonomous: [HAI-Eval, Table 2](https://openreview.net/pdf?id=pKqt8psClA), 45 students or recent graduates, 45 task templates | Reported overall pass@1 was 18.89% unaided, 31.11% with collaboration (C2) and 0.67% for the standalone agent (C0). | The templates deliberately favor collaboration; people received dynamic tasks and agents a static 450-instance set. Passing a functional battery is not a defect count. |
| Human versus AI co-authored PRs: [CodeRabbit's review study](https://www.coderabbit.ai/blog/state-of-ai-vs-human-code-generation-report), 150 human-only and 320 AI co-authored open-source PRs | 6.45 versus 10.83 review findings per PR; logic/correctness findings were 75% more frequent in the AI group. | Tool findings include style and readability. Normalizing per PR does not equalize changed lines, difficulty, revisions or detection probability. This is not a 1.68× estimate of distinct agent bugs. |
| Human, assisted and agent commits: [Repowise's SZZ analysis](https://repowise.dev/blog/engineering/is-ai-written-code-buggier-than-human-code), 112,382 commits in 28 repositories | Within repositories, adjusting for change size, reported odds ratios versus human were 0.96 [0.69, 1.08] for AI-assisted, 0.57 [0.42, 0.76] for human-driven agents and 0.75 [0.43, 0.95] for bot agents. The stricter B-SZZ linkage moved 0.57 to 0.79 [0.68, 1.01]. | Provider analysis of commits linked backwards from later fixes. Attribution, selection of work and linkage error remain; these are odds of a label, not ratios of mean counts. |
| Autonomous repair: [*Evaluating Agent-based Program Repair at Google*](https://arxiv.org/pdf/2501.07531), 78 human-reported and 100 machine-reported bugs | With 20 trajectories per bug, Passerine produced at least one test-passing patch for 25.6% and 73% respectively; manual equivalence to the reference patch gave 17.9% and 43%. | **Reporter**, not implementer, distinguishes the groups. Changing the task mix and oracle moves success sharply. Best-of-20 is not first-attempt reliability. |
| Agent patches after screening: [*Are “Solved Issues” in SWE-bench Really Solved Correctly?*, RQ1](https://arxiv.org/html/2503.15223) | Across three tools, 7.2–8.4% of benchmark-passing patches failed the full developer suite, e.g. 26 of 311 CodeStory passes on 500 tasks. | This between-tool range is conditional on an earlier pass, not a confidence interval. A failing patch may contain several defects; passes can still hide defects. |
| Agent and human follow-up: [*Not All Agents Are Equal*](https://arxiv.org/html/2609.17598), 26,283 merged PRs with 90 days of follow-up | Revert-style activity was 11.5% for humans, 6.1% for Codex, 12.5% for Copilot and 14.5% for Devin. | The query flags commit messages on the most-changed file. It does not establish which change caused a bug, or that a revert was a bug fix. Only merged survivors enter this comparison. |

The conflicting directions motivate testing both sides of parity, **not**
mapping an odds ratio, failure fraction or review count to a simulation
coefficient. The ratios `0.5, 0.75, 1, 1.25, 1.5, 2, 2.5` span half to
two and a half times the human intensity, with finer spacing near parity.
The endpoints are stress assumptions, not empirical bounds, a probability
distribution, or a claim that every value is equally likely.

## From implementation to a latent count

The following inventory covers the native adoption path. All numeric
choices here are synthetic. See also the [historical parameter
inventory](../agent-adoption-mechanisms.json) and [production
denominators](adoption-production.md).

1. **Origin and opportunity.** [The town](../../public/cracktro/studies/ai-trust-town.js)
   draws `api`, `test` or `db` for each one-region maintenance issue.
   [Submission and first assessment](../../src/engine/playbooks/simulation.js)
   record either `code` (resident author) or `delegate` (Copilot with that
   resident as sponsor). `checkBatch` calls `produce` on the first managed
   assessment. It emits a study receipt only outside previews. Pending
   claims are not clean submissions. A replacement PR can create another
   first assessment on the same issue.
2. **Human baseline.** The town draws domain skill `70 + draw(26)` (70–95)
   by population seed, person and domain. [Expertise](../../src/engine/playbooks/knowledge.js)
   is skill plus `round((100 − skill) × (k + (1 − k) × retrieval × 0.5))`,
   where `k` is retained path knowledge. Both routes use the resident's
   expertise, including practice on opening. The [settings](../../src/engine/playbooks/settings.js)
   give resident retrieval 65% versus 85% for agent actors; the latter is
   **not** used for sponsor ability. The generic missing-profile fallback
   `60 + draw(36)` is not the assigned population.
3. **Historical agent blend.** [Producer sampling](../../src/engine/quality.js)
   rounds a normal draw clamped to 5–100. The town replaces Copilot's
   generic mean/spread 78/12 with **70/10** for both `guarded` and `open`.
   Neither policy uses the optional upgrade. [Native `produce`](../../src/engine/playbooks/quality.js)
   uses `round((ability + health) / 2)` for a sponsored engine, ability
   for a human, and health alone for an unsponsored engine (not an adoption
   arm). Both normal routes add craft −12, 0 or +12 with weights 20/60/20
   and clamp to 0–100. Objective quality, explicit work quality and explicit
   pull health, in that order, can bypass this calculation elsewhere;
   [playbook submissions](../../src/engine/workflow.js) do not supply them.
4. **Size and intensity.** [Coding](../../src/engine/playbooks/coding.js)
   adds 40 lines for one region, 180 for two or three, 650 for four or
   more; a local retry adds one. `intensity` uses the native edited size
   `L`, quality `Q` and mean regional burst score `b`:
   `7 × (L / 100)^0.85 × (1 − Q / 100)^1 × 2^(0.5 × b)`.
   Density 7 replaces the engine default 4. The burst score needs a week
   of history and is zero in the four-day grid. Zero size, zero density or
   perfect quality gives zero intensity. `defectCount` uses a Poisson
   stream (dispersion 0; positive dispersion enables a gamma mixture),
   capped at 64 findings including resolved ones per pull. The engine,
   craft and count draws use distinct keyed streams. Native keys include
   repository, PR, episode and head; count also uses revision.
5. **What the override changes.** [Resolved treatment](../../src/engine/adoption-treatment.js)
   permits `agentHazard` only on matched intake with native defects.
   [Workload attachment](../../public/cracktro/studies/adoption-workload.js)
   passes it to the fresh scientific town's implementation observer.
   For a sponsored engine's initial count, substitute
   `Qhuman = clamp(ability + same craft, 0, 100)` and multiply the resulting
   **pre-cap intensity** by the ratio. Do not multiply the historical
   blended intensity. `tasks.assessments[].initialHazard` records
   `humanIntensity`, `ratio` and `intensity` only on affected submissions;
   `quality` remains the historical producer score, not the count input.
   Human submissions, objective tickets, interface findings, repair draws
   and identities are not rescaled. Omission preserves historical behavior.

For example, at ability 90, health 70 and craft 0, the historical scores
are 90 versus 80: the agent's intensity is twice the human's at fixed
size and history. `agentHazard=1` removes that factor; `0.5` halves the
**human** rate. The multiplier is not a probability ratio: the chance of
at least one Poisson defect is `1 − exp(−intensity)`. When the reference
intensity is zero all ratios give zero. Even at parity, different PR keys,
local edits, learning, dispatch and opportunity sets can yield different
realized counts. In contrast, `defects=matched` uses the issue key, initial
competency and nominal region size, and suppresses the initial agent
assumption flag. That bundled intervention is not the parity cell.

## What is not another initial defect multiplier

| Path | Coefficients and consequences |
| --- | --- |
| Traits and repair burden | [Domain mix](../../src/engine/playbooks/defects.json), severity weights 60/30/10 for levels 1/2/3, 80% blocking, and [repair categories](../../src/engine/playbooks/settings.js) are shared across origins. Breadth, coupling, debt and scope terms (0.15, 0.1, 1, 0.1) scale repair minutes, **not** arrival intensity. |
| Author provenance | [`produceTestingDefects`](../../src/engine/playbooks/testing.js) attaches an `alpha` bill of materials to defects on engine PRs. A native agent PR has a 0.42 draw per new defect for `authorAssumptionFault`; humans have no such flag. It labels existing defects, **not** an additional 42% of submissions. Later regressions can inherit the PR's origin label even if a human repaired it. Use the repair identity for causal attribution. |
| Correlated detection | [`computeAssumptionCorrelation`](../../src/engine/testing-model.js) is zero without both bills. Otherwise it starts at 0.78 times [ten-field overlap](../../src/engine/technology.js). Multiplicative reductions when enabled are 0.22 separate agents, 0.38 different families, 0.42 independent specifications, 0.35 times human rigor (default enabled, 0.72), 0.32 property validation and 0.24 historical replay; correlation is capped at 0.98. A qualifying blind spot scales oracle power by `clamp(1 − 0.68 − 0.26 × correlation, 0.02, 0.45)`; an incorrect encoded behavior adds a factor of 0.08. Generated/model-assisted evaluation can qualify without the author flag. Seeded traditional CI has no agent bill. The separate 0.35 organization-fault draw in `invest` belongs to **test generation**, not implementation. |
| Review and feedback | [Review quotation](../../src/engine/playbooks/review-quotation.js) overrides minutes only for engine submissions under `legacy`/`verification`, not under the grid's `baseline` or `fixed` policies. `findDefects` uses reviewer expertise, familiarity, type notice, a 0.9 functional modifier, size-dependent effort and a 0.99 cap. [Exploration and checks](../../src/engine/playbooks/testing.js) also depend on reach, observation and recognition. [Sponsor feedback](../../src/engine/playbooks/ai-metrics.js) uses severity divided by three and credibility 0.9 for review or 0.85 for test findings. This can change subsequent delegation, not the past draw. |
| Repairs | [`revise`](../../src/engine/playbooks/quality.js) tests each target against fixer ability times type repair percentage (85/90/100/100/95 for performance/security/correctness/UX/configuration). A failed fix retains the same defect. Regression intensity uses changed code lines and fixer ability; non-code repairs expose zero lines. A [policy](../../src/engine/playbooks/board.js) of `agent` would use job quality or 75 instead of configured repair quality or human expertise. The Study's standard `town.repair` is not that policy. |
| Different generator | The separate [testing study](../../src/engine/testing-study.js) adds `0.12 × 0.28` to its first-slot probability before clamping to 0.12–0.92, scales a second slot by `0.26 × regressionCoupling`, and uses an agent assumption flag of 0.44. Those coefficients do not run in native adoption. |

## Identification and interpretation

* **Complexity versus size:** block on repository, task type, acceptance
  criteria, prior familiarity and expected difficulty *before* assignment.
  Record realized churn, files and coupling separately; size can be a
  consequence of delegation. Report both the assigned-policy outcome per
  offered task and a size-standardized comparison on common support. The
  latter is not the total policy effect. The one-region tape does not
  validate extrapolation to difficult migrations.
* **Attempts versus selection:** randomize access or route within blocks
  where possible. Keep refusals, starts, unfinished work, abandoned PRs,
  replacements, local edits and agent trajectories. Distinguish the first
  submitted head from best-of-many candidates, CI reruns, and repair
  revisions. Count distinct introductions by origin revision, including
  zero-defect assessments; never assign zero defects to an unobserved head.
  A comparison among merged changes alone conditions on selection by review.
* **Detection versus incidence:** freeze submitted heads, blind assessors
  to authorship, apply common independent tests and manual adjudication,
  and audit a sample of passes as well as failures. Deduplicate overlapping
  findings; estimate missed and spurious detections by route. In a simple
  no-false-positive model observed counts scale with both true intensity
  and detection probability, so unequal sensitivity alone can mimic an
  origin effect. Track repair regressions and later incidents separately
  with equal follow-up and explicit censoring.
* **Reading the sweep:** compare access with manual within each seed,
  review policy and staffing level, then compare those contrasts across
  ratios. Retain non-use and report actual delegated assessments; the
  same manual control repeated across ratios is not new replication.
  Carry initial defects per assessment, repair introductions per attempt,
  clean merges, open work and unresolved defects together. See the
  [falsification protocol](adoption-falsification.md) for decision rules.
  A sign change locates sensitivity in this model, not an empirical
  crossover for a particular product or workplace.
