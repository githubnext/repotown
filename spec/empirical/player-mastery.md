# Player mastery: yesterday's gameplay becomes tomorrow's automation

The unit of evidence is a consequential decision on an opportunity, **not**
a click, elapsed time, a challenge win or an NPC's productivity. A player
can supervise a successful team while their own coding ability remains
unknown. No stage changes demand, rewards, eligibility or NPC behavior.
See [gameplay progression](gameplay-progression.md) for the challenge,
[synthetic validation](player-mastery-study.md) for the limits of this model
and [authoring](../../skills/repotown/references/design.md#design-for-mastery)
for adding evidence.

## Construct and coverage

The [versioned ontology](../../src/engine/mastery.contributes.json) is the
source of truth for objectives, prerequisite edges, observable opportunities,
positive and negative criteria, difficulty, transfer tasks and handoffs.
Prerequisites describe relationships, not locks. The campaign's six proof
IDs still gate its own role graph, independently of estimates.

| Domain | Skills |
| --- | --- |
| Software development | `issue-authoring`, `requirements`, `programming` |
| Quality and verification | `code-review`, `testing`, `debugging` |
| Delivery and operations | `ci-cd`, `incident-response` |
| Collaboration and management | `resource-allocation`, `coordination`, `community-management`, `delegation` |
| Automation and agent governance | `automation`, `agent-governance` |
| Architecture and systems thinking | `technical-debt`, `systems-thinking` |

Each skill has seven independent records. No projection from system throughput
to human skill is allowed. The following are the current observation contracts;
ontology criteria without an observer are design targets, not inferred data.

| Dimension | Evidence used today | What it cannot establish |
| --- | --- | --- |
| Knowledge and understanding | Review Gauntlet's final, blinded adjudication of a player merge, rejection or change request. Correct vs escaped/needless is a proxy. | An explanation or reasoning process. No marks before the round ends. |
| Execution | A guided tutorial issue filed with a body at the selected lot; manual intake classification; manual approval and merge on a labeled, linked change. | Quality of prose, code or review. The guide needs `documentation`; subsequent requests only demand a label. |
| Diagnosis and recovery | Success following a retained failure on the same opportunity, e.g. correcting the guide label. | Knowing why the fix worked. A resident fixing CI is not personal recovery. |
| Delegation | Enable the review playbook, then an assigned reviewer approves the head the team lands. | That every later team merge is a new human decision. |
| Automation | Set up an Issues workflow and observe its triggered label delivery. An installed recipe counts as assistance. | That delivery alone demonstrates configuration skill. |
| Supervision and governance | After the reply policy starts, change a tracked Issues workflow from no comment to comment; observe its reply, automated classification and tested team merge. | Vigilance, or that failure to edit an already adequate policy is a mistake. |
| Transfer | First retained encounter with a domain is an unaided success after an unaided success elsewhere on that activity. | Far transfer or retention. Failure, correction or a hinted first encounter is not transfer. |

Configuration attribution is a **proxy** confined to a single-operator
scenario: playbook-enable and workflow-change events lack a human identity.
Require a matching result, and count setup in the `policy` domain, not once
per downstream domain. Do not apply that inference to rooms, seeded policies
or live repositories. The separate system record contains resident merges,
test successes or failed checks, delivered labels and composite policy
outcomes. A red check is not a personal failure. Direct evidence means an
observable action/result, not necessarily a direct measure of cognition.

In [The Automation Dividend](organizational-leverage.md), Pip's initial
assignment and Intake's inherited labels are system work, not player setup.
Adding replies before day six can improve delivery without demonstrating a
response to changed requirements. A later no-reply to reply change needs a
matching hands-off tested delivery. Bind assistance at configuration time,
not when the courier arrives. Both campaigns use the same local profile;
the shadow director sees only the current attempt. An audit alone adds no
personal mastery.

## Ledger and estimation

[The reducer](../../public/mastery.js) has no clock, RNG, world or storage.
`createMastery({catalog, update, onRecord})` returns `record(input)` and a
detached `snapshot()` with `{estimates, evidence}`. Inputs are activity,
target, simulation tick, attempt number, work domain, difficulty, explicit
assistance (`null`, `hint`, `guide`, `recipe`), success and consequence.
The registry supplies skill, dimension, actor, source event(s) and quality.
The reducer adds opportunity ID, mode, novelty, transfer and recovery.
Store IDs and result codes, not chat, source code or issue text. A setup
target names the workflow or playbook; otherwise it names the issue or PR.
Hints follow the focused issue or PR through correction, not other items.
For setup, bind a requested hint to the corresponding configuration.
Ambient instructions and help outside the game are not detected.

1. Keep at most one failure followed by one correction per
   `(attempt, activity, target)`. Success closes it. A correction cannot
   silently lose assistance or change context.
2. Also cap each `(activity, domain, difficulty, assisted?, outcome)` at
   one retained observation across the ledger, including across saved
   attempts. Replaying a seed, renaming an item or toggling labels cannot
   generate unlimited observations. Moving from assisted to unaided work
   is observable on a new opportunity. This conservative filter can discard
   genuine repetition, repeated errors and later recovery. It is not
   anti-cheat protection against edited saves.
3. Update only the named player dimension and applicable recovery/transfer
   projections, or **only** the system measure. The top-level per-skill
   fields mirror execution for consumers of the original attempt API, never
   a pooled score. Unobserved means `estimate: null`, confidence 0 and no
   outcomes. Record counts, last five binary outcomes, distinct activities
   and domains, independent successful domains, and separate assisted and
   independent observation and success counts.

For binary outcome `y`, start from `p = 0.5` only on first observation.
Set `w = (0.1 + 0.1 × difficulty) × assistanceFactor × qualityFactor`.
Halve the weight for assistance and independently halve it for a proxy;
otherwise the factors are one. Update `p ← p + w × (y − p)`. For `n`
retained observations, `confidence = n / (n + 3)`. This is an exposure
index, **not** a credible interval or an estimate of independence. It can
be high even when all work is assisted. Interpret it with the counts.
Difficulty is 1 for the guide and small contributions, 2 at size 25 or
above, 3 under the additional reply requirement; the latter takes priority.
Guided filing is 1, adjudication and setup 2, policy adaptation 3. These
ordinal stakes give *both* success and failure more influence. They are
not calibrated item difficulties. There is no time decay or XP.

Evaluate each player dimension after every observation, highest applicable
stage first. There is no required path and stages can fall:

| Stage | Descriptive rule |
| --- | --- |
| Expert | Estimate ≥ .85, at least five unaided successes in at least four domains, at least three transfers |
| Proficient | Estimate ≥ .70, at least three unaided successes in at least two domains |
| Independent | At least one unaided success and estimate ≥ .50 |
| Assisted | Assisted success and no unaided success |
| Discovering | Other observed cases |
| Unobserved | No retained evidence |

These conservative thresholds are authoring hypotheses, not certified
expertise. The current single policy context cannot establish breadth.
`update(previousEstimate, event)` replaces the numeric step; the ordered
ledger can also be replayed into a stateful model, keyed by skill and axis,
with separate item parameters. Validate on held-out human outcomes before
interpreting a Bayesian posterior, fitting item difficulty or changing play.

## Local profile and boundaries

`playLevel` creates a fresh attempt; the browser's normal, top-level campaign
host alone passes an evidence sink. The [profile API](../../public/mastery-profile.js)
`openProfile(storage, catalog)` provides `beginAttempt()` (returns a sink),
`snapshot()`, `export()`, `import(json)` and `reset()`. One local player per
browser storage origin, key `repotown:mastery`, no account, cloud, leaderboard
or synchronization. Only the next accepted observation is written, not a
replayed attempt history. A stale tab cannot replace an observed newer save.
Storage failure is reported without changing the challenge. Use **Player
mastery** in the campaign menu to inspect, download, replace or delete the
profile. `/mastery profile [skill]` and `/mastery evidence [skill]` inspect
local summaries and the last ten matching outcomes. `/mastery` in the
orchestrator still describes this attempt. Reset does not revoke wins or
clear the current round.

The portable JSON envelope is `{version: 2, evidence: [...]}` with the
ordered raw observations above. Version 1 uses `frame` instead of `tick`;
migration renames it before replay. Prior attempt-only estimates were never
saved and cannot be recovered. Import validates the full ledger before
replacement, rejects unknown versions, fields, activities, duplicates and
invalid ranges, and recomputes all derived data. Treat files as personal and
unverified; validation does not authenticate an author.

Studies, practice, embedded demos, manual clocks, diagnostic runs, replay
viewers and synthetic policies do not open the personal profile. Playing a
campaign again as a human is a new attempt, not a recorded replay. Study
workers and Cracktro use the same reducer with no persistence capability.
Neither the simulation state nor its seed contains the personal ledger.

## Academic basis and bibliography

The baseline is an auditable weighted moving average, not a claim that
probabilistic models are nondeterministic. They too can run deterministically;
we lack calibrated items, response histories and external outcomes to justify
their parameters. The following design interpretations are not replications.

1. Corbett, A. T., & Anderson, J. R. (1994, [issue date](https://link.springer.com/journal/11257/volumes-and-issues/4-4)).
   [Knowledge tracing: Modeling the acquisition of procedural knowledge](https://doi.org/10.1007/BF01099821).
   *User Modeling and User-Adapted Interaction, 4*(4), 253–278.
   Bayesian knowledge tracing updates latent mastery after a response with
   slip, guess and learning probabilities. Use the opportunity sequence;
   don't guess transition probabilities for composite engineering tasks.
2. van der Linden, W. J., & Hambleton, R. K. (Eds.). (1997).
   [Handbook of Modern Item Response Theory](https://doi.org/10.1007/978-1-4757-2691-6).
   Springer. IRT separates ability from item characteristics; repeated,
   dependent actions in one town are not a calibrated item bank.
3. Klinkenberg, S., Straatemeier, M., & van der Maas, H. L. J. (2011).
   [Computer adaptive practice of Maths ability using a new item response model for on the fly ability and difficulty estimation](https://doi.org/10.1016/j.compedu.2011.02.003).
   *Computers & Education, 57*(2), 1813–1824. Elo-style response residuals
   can update both learner and item ratings online. Keep incremental updates,
   not a moving shared item population or automatic task selection.
4. Bloom, B. S. (Ed.). (1956). [Taxonomy of educational objectives:
   The classification of educational goals. Handbook I: Cognitive domain](https://catalogue.nla.gov.au/catalog/2299439).
   David McKay. Use observable objectives distinguishing application from
   analysis and evaluation; a successful merge does not prove understanding.
5. Dreyfus, S. E. (2004). [The five-stage model of adult skill acquisition](https://doi.org/10.1177/0270467604264992).
   *Bulletin of Science, Technology & Society, 24*(3), 177–181.
   Situated performance motivates breadth of context. Our six labels are not
   the five Dreyfus stages or an inference of intuition.
6. Wood, D., Bruner, J. S., & Ross, G. (1976). [The role of tutoring in
   problem solving](https://doi.org/10.1111/j.1469-7610.1976.tb00381.x).
   *Journal of Child Psychology and Psychiatry, 17*(2), 89–100.
   Scaffolding enables work beyond unaided performance; annotate the task helped.
7. Renkl, A., Atkinson, R. K., & Große, C. S. (2004). [How fading worked
   solution steps works – A cognitive load perspective](https://doi.org/10.1023/B:TRUC.0000021815.74806.f6).
   *Instructional Science, 32*(1–2), 59–82. Look for later independent
   performance instead of treating repeated guided completion as transfer.
8. Parasuraman, R., Sheridan, T. B., & Wickens, C. D. (2000).
   [A model for types and levels of human interaction with automation](https://doi.org/10.1109/3468.844354).
   *IEEE Transactions on Systems, Man, and Cybernetics, Part A, 30*(3),
   286–297. Distinguish acquisition, analysis, decision and action; handing
   off execution is not equivalent to supervising it.
9. Bainbridge, L. (1983). [Ironies of automation](https://doi.org/10.1016/0005-1098(83)90046-8).
   *Automatica, 19*(6), 775–779. Automation can leave the operator rare,
   difficult interventions while removing opportunities to practice. Report
   system success, recovery and personal evidence separately; do not infer
   skill loss from inactivity.
