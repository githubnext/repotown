# What is evidence, and what is a knob?

No behavioral coefficient is estimated. **Measured** sample sizes, contrasts
and survey marginals belong to the [bibliography](ai-trust-research.md) and
[developer studies](ai-trust-developers.md), not the engine. A **direction**
is a relationship suggested in the original context. Applying it to PRs is
an **inference**. All functional forms, priors and numeric defaults below
are **unvalidated assumptions**. Scenario levels, the six population
presets, benchmark reports and coin conversions are **pedagogical**.

| Evidence | Direction or distinction | Inference tested here | Not justified |
| --- | --- | --- | --- |
| R1 Lewicki; Scharowski | separate positive and negative expectations | two state variables versus one, M1/M2 | independence or fixed negative correlation |
| R2 Lee; Hoff; Glikson | disposition, situation and learned expectations differ | profile, stakes and evidence memory | a universal forgetting curve |
| R3 Dietvorst; Logg; Qin | errors, agency and comparative capability can change choices in different directions | failure order, perceived control, task fit, E2/E3/E9 | transferring forecasting effect sizes to PRs |
| R4 Kelly; Unveiling Trust | usefulness, ease, expected performance and context are candidates | vary usefulness separately from checking effort, E1/E4 | causal weights from intention surveys |
| R5 Schemmer; Buçinca; Zhang | reliance needs denominators; deliberation costs effort | paid review, four verdict cells, E4/E5 | treating all approvals as calibrated, or attributing switches without a first answer |
| R6 Wang; Choudhuri; Shah; Chen | goal alignment, competence, divergent learning and active human time | domain-specific beliefs and actual review work, E6/E10 | developer-wide causal response rates |
| R7 Gillespie; Stack Overflow | use and reservations can coexist in populations | measure use separately from negative expectation, E1/E8 | individual joint prevalence from two marginals |
| No direct estimate in this set | one-hop peer influence, mandate withdrawal | communication and policy experiments E7/E8 | observed contagion or real mandate effects |

**Future calibration targets**, not fit criteria here: collect linked voluntary
eligible choices, independent outcomes at the same head, actual effort,
repeated two-factor ratings and pre-advice judgments. Hold out entire teams
and later time intervals. Compare out-of-sample choice log loss, conditional
verdict rates and error-recovery survival curves against simpler models.
Survey question wording and sampling frames preclude pooling yearly totals.

## Learning contract

For a witnessed report, let `P = positive × attribution × credibility` and
`N = negative × severity × attribution × credibility`. With rates `a,b,c,d`
and individual success/failure sensitivities `s,f`, update simultaneously:

```
T' = clamp(T + a s P (1-T) - b f N T)
D' = clamp(D + c f N (1-D) - d s P D)
```

Clamp to [0,1]. The request's proposed equations are a bounded prediction
error heuristic, not equations from the reviews. Early evidence can matter
through saturation, ordering and subsequent selection. Recovery need not
mirror loss. Between observations relax toward the individual's prior by
`2^(-elapsedDays/halfLifeDays)`; zero half-life disables relaxation. Compute
on read without writing. A Beta(1,1) posterior mean for **independently
labelled binary benchmark outcomes** is a separate reliability comparator;
finding counts, approval and indirect reports are not Bernoulli trials.
It ignores severity and order, unlike this psychological model. Compare
against no psychology, a single expectation, task pooling and social
ablations. Differences in synthetic behavior are not predictive validation.

## Parameter catalogue

Omit `game.simulation.aiTrust` to leave the ordinary board alone. `{}` enables
the defaults below. `developers.<id>.aiTrust` overrides fields of the common
`disposition` (a supplied `experience` replaces that map). These are synthetic
starting points, **not** categories inferred from people.

| `preset` | initialTrust | initialDistrust | autonomy | verification | experimentation |
| --- | ---: | ---: | ---: | ---: | ---: |
| enthusiastic | .80 | .25 | .80 | .25 | .90 |
| cautious (default) | .50 | .55 | .45 | .70 | .60 |
| skeptical | .35 | .80 | .30 | .80 | .30 |
| professional | .70 | .65 | .50 | .95 | .50 |
| resistant | .15 | .85 | .10 | .30 | .10 |
| inexperienced | .90 | .10 | .95 | .05 | .80 |

Each field is independently overridable in [0,1]. Other profile defaults:
`successSensitivity=.8`, `failureSensitivity=.9`, `social=.6`,
`usefulness=.6`, `familiarityAI=.5`. Existing `proficiency`, domain `skills`,
`riskAversion`, `familiarity`, `team`, `buddies` and `communicationPercent`
still govern actual work and contact. The preset does not change skills.

| Setting | Default, range and meaning |
| --- | --- |
| `spread`, `correlation` | .1 [0,1], 0 [-1,1]. Add spread times a keyed discrete uniform draw on [-1,1] to each trait and clamp. For initial distrust substitute `rho*zTrust + sqrt(1-rho²)*zDistrust`. Clipping changes the realized correlation. Use zero spread for exact profiles, or supply a joint distribution as a roster of individual overrides. |
| `experience` | Empty. For each agent overlay `general`, then the executable domain, on the profile. Supply any of `trust`, `distrust`, `usefulness` in [0,1]. Prior experience is not a counted observation. |
| `model` | M3. M0 keeps policy, observation of choices and the common review budget but no psychological utility/learning. M1 pools tasks and ignores distrust in scoring and learning. M2 pools tasks but learns both. M3 separates tasks. M4 adds peer contact. |
| `rates` | `alphaSuccess=.24`, `alphaFailure=.45`, `betaFailure=.5`, `betaRecovery=.09`, each [0,1], respectively a,b,c,d above. Perceived usefulness follows the T equation from its own baseline; verification preference follows D from its own baseline (fixed in M1). They are not independently fitted effects. |
| `halfLifeDays`, `transfer` | 0 whole days [0,3650], 0 fraction [0,1]. Transfer only discounted psychological evidence to one neighbour: `api`/`db`, `test`/`ci`, `ui`/`a11y`, `release`/`ops`. Never transfer a benchmark count or relay recursively. |
| `domains`, `draftOnly` | All eight domains above, false. Allow-list applies to issue delegation; `[]` permits none. Draft-only needs a draft playbook; ready remains a separate action. These switches do not regulate other Actions jobs. |
| `mandatoryDays` | 0 whole days [0,3650] from board start. Remove personal issue work in allowed domains; unavailable or unwilling residents may still wait. No AI sessions or votes are created. |
| `control`, `additionalReview` | .5 [0,1] perceived agency, true offers stronger gates up to two independent votes given enough potential reviewers. Neither reserves review time. |
| `verificationMinutes` | 60 whole productive minutes per size unit [1,1440]. Sets the perceived delegation cost and, by default, the actual review work budget for agent submissions; setup, delay, interruptions, conflicts, checks, availability and pay stay with the engine. |
| `reviewEffort` | `"verification"` by default. Set to `"baseline"` to use the review playbook's sampled work-duration distribution and size scaling for agent submissions, as for human submissions. Perceived delegation cost and required approvals stay unchanged, but offer scoring, willingness, assignments and completed review counts may change. Sampling is keyed by work item, so equal policies do not imply identical realized durations across different items. Study H's default review playbook samples 120, 180 or 420 minutes per size unit (mean 186), compared with its 15-minute verification base. |
| `visibility`, `sharing` | 1, .5 in [0,1]. Attribution of native evidence and M4 contact probability multiplier respectively. Scenario reports have explicit attribution, independent of `visibility`. |
| `observations` | Empty. At most 128 reports, ordered by integer `hour` [0,87600] since start. Supply `observers`, `agent`, `task`, `work`, integer `revision` [0,100000], `outcome`, `severity`, `attribution`, `credibility` (last three [0,1]). No retroactive playback for absent recipients. |

### What a resident can learn

Only a completed, unopposed independent review with no attributable findings
provides `verified` evidence (.45, credibility .8); this can be a miss.
For an agent repair the corresponding signal is `remediation` (.6).
Native negative evidence comes from revealed findings with severity divided
by three and credibility .90 for review or .85 for tests. Identical finding
IDs within the same PR episode cannot teach the same observer twice through
reruns, repairs or social reports. No penalty just for waiting, merging,
flaky CI, or a defect visible only to the evaluator.

Scheduled positive weights: `benchmarkPass` 1, `remediation` .6,
`recommendation` .3. Negative weights: `benchmarkFail`, `incident` and
`scopeViolation` all 1 before severity. Only direct benchmark observations
with attribution and credibility both 1 increment the Beta counts. For M4,
each direct witness may reach teammates and buddies with probability
`sharing * communicationPercent / 100`. Multiply credibility by the listener's
`social`, by `.4 + .4 * sourceSkill/100` and by .7 for teammates who are not
buddies. A report can travel just one hop. Contact is a simulation of
communication, not language inference from issue text or a public broadcast.

### What an offer costs

Each signed term below adds rounded **board points** to the existing offer
before willingness and seat arbitration. Weight values are defaults; each
`weights` entry ranges from 0 to 100. Let `r` be human votes requested,
`h` = 0, .65 or .85 for zero, one or more votes, and `R` the posterior mean
`(1+passes)/(2+passes+failures)`. `h` is *perceived* protection, never the
engine's probability of catching a defect.

| Weight | Contribution before rounding magnitude |
| --- | --- |
| `productivity` 10 | `10 * (usefulness - .5)` |
| `trust` 8 | `8 * (T - .5)` |
| `control` 4 | `4 * (control + .25 * draft + verification * h)` |
| fixed novelty | `2 * experimentation` until the first item of evidence for that belief |
| `risk` 5 | `-5 * (1-R) * (1 + riskAversion/5 + securityPriority) * (1-h)` |
| `distrust` 9 | `-9 * D * (1-h)` |
| `reviewCost` 4 | `-4 * r * verificationMinutes/60` for an expected unit-sized change |
| `supervision` 2 | `-2 * (1-autonomy) * (1-familiarityAI)` |

Supervision represents preference, not another bill for the sponsor's time.
Reviewer cost here is an externality, not a second payroll entry. Set
`requiredReviewers`, `agentReviewRoute`, `runnerSlots`, workflow jobs, coverage,
reviewer playbooks and `repair.thoroughness` in the normal scenario. They are
actual protections. `game.quality.copilot` controls production, not beliefs.
Optional `simulation.agentUpgrade: { "hour": 48, "mean": 98 }` changes the
Copilot sampling mean (0–100) after that offset, not an existing head or
any resident's rating. Assignment edits, cancellation on invalidation and
repair retain their normal semantics. A stronger human gate keeps a configured
bot comment. In a deployment town, configure `rollback` and `allowFix` in
the [on-call policy](../../skills/repotown/references/contributes.md#on-call-coverage)
to control actual version rollback and emergency fixes independently.
A version can contain several changes: the board does not attribute such
incidents to an agent without an explicit report. There is no new automated
PR revert; an external rollback report is not a simulated reversal.

## Measurement dictionary

- `world.playbooks.aiTrust()` is a read-only snapshot. A resident's sparse
  ledger retains the last 32 reports, 12 decision comparisons, cumulative
  counts, deduplication keys and choice history. Saves serialize sets/maps as
  arrays; restoring reconstructs the profile from the seed and settings.
  The sample series stores up to 91 daily points plus the current observation.
  Choice, outcome and deduplication storage grows with work, not elapsed ticks.
- Count an opportunity when an eligible delegation competes for the selected
  issue, or when the resident postpones a feasible offer. Later action replaces
  the pending postponement for that issue episode. Do not count blocked
  sessions as refusals. `delegatedFraction` divides by eligible opportunities;
  `workFraction` instead divides all claimed delegations by all implementation
  claims, including personal work without an AI alternative.
- Rolling use covers `(now - 90 days, now]`. A completed human review, even a
  rejection, counts once per delegation. Unverified includes unfinished work.
  Two voluntary uses indicate repetition. Three consecutive eligible voluntary
  non-uses after trial indicate discontinuance; a later use counts as return.
  Retention requires another voluntary opportunity in the day ending 7, 30 or
  90 days after first voluntary use. No exposure or insufficient follow-up is
  `null`, not a negative. Resident recovery times start at the latest observed
  failure; the study separately follows the first designated direct shock.
- Reliance counts the first human verdict on an original submitted agent head,
  or an unreviewed merge as organizational acceptance. Join that verdict to
  simulated defect presence **only in evaluation**. Unlabelled verdicts are
  `unknown`; absent verdicts `missing`. Divide accepted and rejected correct
  heads by all labelled correct heads; divide accepted and rejected incorrect
  heads by all labelled incorrect heads. No outcome is imputed to personal
  work. Relative reliance needs a conflicting, independently recorded first
  judgment; the normal board supplies none.
- `verificationPayroll` is pay for completed reviews of agent PRs, `reworkPayroll`
  covers all paid repair. `humanMinutes` is productive personal implementation
  time on submitted changes, **not** time saved. Infer differences only between
  paired arms. `net = teamValue - paidPayroll - tokenCost/100000 - 10*defectiveMerges`.
  The final term is an illustrative incident liability, not actual outages.
  Debt principal (minutes), unfinished work, CI capacity and reviewer time are
  reported separately rather than silently converted into coins.
