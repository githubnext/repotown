# Composable NPC skills (ODD+D)

Can residents reuse separately learned preferences in a new town, and
coordinate recovery when the steps were never trained together? Test
behavior against utility, not just agreement with the teacher. The primary
comparison is composition (F) minus utility (A): more merges without more
escaped defects or unresolved CI at 96 hours, and less customer exposure
without a larger release backlog on Friday. Treat mixed outcomes and
intervals spanning zero as insufficient evidence of improvement. This is
an exploratory screen, not deployment qualification.

## Purpose and adaptation

[Jiang et al., Agent Priors-guided Policy Learning](https://arxiv.org/abs/2609.35690)
and the [authors' implementation](https://github.com/Agentics-robotics/Agent-Priors-guided-Policy-Learning)
motivate using a construction-time prior as a runtime interface. Here,
demonstrations are choice menus rather than robot trajectories. Relative
workload, time, social context and repository locality replace geometry.
A small learned preference changes the order of ordinary playbook actions;
there is no low-level motor controller, robotics dependency, autonomous
prompt loop or replacement simulator. The proposals are human-authored;
offline assistants can propose the same bounded JSON, not executable code.

Following [Sutton, Precup and Singh (1999)](https://doi.org/10.1016/S0004-3702(99)00052-1),
an option has an initiation set, intra-option policy and termination rule.
An eligible offer starts the option only after arbitration. A commitment
persists across work and checks, including interruptions. Duration is
engine time, not a fixed number of decisions. The high-level policy is
local ranking, not a learned semi-Markov value function or a claim of
optimality. A successful review means a verdict, not necessarily approval;
a successful delegation means assignment or submission, not delivery.

## Entities, state and activation

The [contracts and priors](../../src/engine/playbooks/skill-priors.js)
bind a resident, repository and issue or pull. A [library](../../src/engine/playbooks/skills.js)
contains contracts, policies, training references, qualification inputs
and evidence. The host checks the canonical SHA-256 of the whole artifact
against a separately pinned address, then each policy digest, schema,
provenance and gate. A digest identifies bytes, not a trustworthy issuer.
Use one controller per world; share the frozen weights, not mutable state.

```sh
node scripts/npc-skills.mjs freeze /tmp/skills.json
node scripts/npc-skills.mjs pilot
```

From a checkout with Node 26.15.1+, supply the trusted address printed at
construction as `SKILL_ADDRESS` in this example:

```js
import { readFileSync } from "node:fs";
import { loadSkills } from "./src/engine/playbooks/skills.js";
import { scenario, simulate } from "./scripts/policy/simulator.mjs";

const input = scenario("inspect-skills", "mixed", 6, 0);
const library = await loadSkills(JSON.parse(readFileSync("/tmp/skills.json")), process.env.SKILL_ADDRESS);
const owner = input.meta.people[0];
const skills = library.controller({
  organization: ["oldest", "mentor", "release", "capacity"],
  town: ["oldest", "mentor", "release", "capacity"],
  residents: { [owner]: { preferences: { mentor: 1 }, familiarity: { oldest: .4 },
    proficiency: { review: .8 }, goals: { ci: 2 } } },
  onTrace: row => console.log(row.time, row.owner, row.summary),
});
simulate(input, { horizons: [96], skills });
console.log(skills.inspect(owner));
```

In a local synthetic viewer pass `{ experimentalSkills: skills }` as the
third argument to `RepoTown.createWorld` and enable the usual playbooks.
Select a resident to inspect the last choice or exit, assumption, projected
inputs, rejected variants and current commitments. `playbook:claimed`
includes `skill`; `playbooks.snapshot().skillTrace` retains 256 transitions.
Use `onTrace` for the full stream, including fallback and timeout. The
host option is absent by default, incompatible with live, history and
replicated boards, and not read from game JSON. Ordinary saves have no new
requirement. An experimental controller is not checkpointed: reproduce it
from the frozen artifact, original inputs and event sequence, not by
attaching a new controller to a mid-episode save.

## Decisions, sensing and interaction

Organization, town and optional resident `enabled` lists intersect. An
omitted list imposes no further restriction. Acquisition fixes the weights;
selection ranks supported variants by normalized projection, individual
preference, familiarity, capped successful experience and continuity, with
name as final tie-break. Proficiency scales the residual. These per-resident
inputs range from zero to one; goal priorities range from -2 to 2.
Experience counts confirmed successes; it never retrains a policy or edits
personality. The latter stays in the existing developer and utility model.

| Family | Competing hypotheses and observable proxies |
| --- | --- |
| Review | Oldest first; ownership via domain skill, retained knowledge and request; reciprocity via rapport and requests; risk via breadth, conflicts and urgency; unblocking via public links, votes and conflicts; mentorship via skill and low familiarity or rapport. |
| CI | Familiarity and failed status; time and switch cost; queue pressure per runner and investigation; existing escalation or assisted repair offers; urgency and age. |
| Delegation | Relative weakness and affinity; sessions per limit, pay per available coin and effort; own Copilot trust and familiarity; planning responsibility, assignment and urgency; proficiency, skill and breadth as learning opportunity. |

These are proxies, not measurements of actual mentorship, downstream
impact or another resident's private competence. The controller cannot
invent a recipient, retry a check or assign work on the player's behalf.
It only ranks offers left by rules, permissions, willingness, seats and
payroll. Published assignments, submissions, requested changes and passing
checks link subsequent work; an addressed handoff applies only to its
recipient. Following such a link does not prove the bonus caused the action.

The same `project` function filters training menus, qualification probes
and live offers. It checks the action, finite inputs, ranges and positive
denominators, takes relative values, saturates at the absolute scale and
averages signed coordinates in [-1, 1]. The monotone tanh head learns gain
and offset, contributing at most four utility points. Qualification adds
an observed scalar interval, not a guarantee of joint feature support.
Missing evidence, failed gates, unseen coordinates and capacity limits
fall back to playbook ordering (plus any separately enabled advice).
The combined adjustment, including urgency, continuity and handoff bonuses,
is clamped to eight points either way in units of 1/1024. The board still
uses exact rational comparisons. At most 32 variants and the first 128
eligible offers receive skill evaluation; omitted offers stay eligible.

The controller looks one decision ahead, with at most eight commitments
per actor, three claims per option, a 72-hour deadline and a one-hour
cooldown after unsuccessful termination. A failed check on a submitted
head permits replanning; a different head cancels attribution. Investigation
without a rerun needs another step. Competing work may suspend an option;
returning to its target or resuming parked work records resumption. Timeouts
end the preference, not the underlying job. The engine alone settles work.

## Construction, invariance and independent evidence

The [offline pipeline](../../scripts/policy/skills.mjs) accepts `demonstrations`
from `study` runs, normalized `player`, `model` and `playbook` events or
`history` exports. Event rows need actor, time, action and target. Split at
episode, goal, role, action, target, state, head and settlement boundaries.
History uses human decisive reviews before the development boundary.
Without an attributed, contemporaneous menu and selected index these rows
describe sequences only. Never infer negative alternatives from later
repository state. The registered teacher is synthetic, not human.

Pass a JSON array shaped like `priors` to `fitSkills(segments, proposals)`
for an offline proposal. `validatePrior` rejects unknown fields, out-of-schema
observations and conflicting invariances. Each family trains only on
within-family choices with at least two applicable offers. The full-feature
ablation uses the existing neural trainer without hidden layers. Projected
policies use three SPSA iterations (ten loss evaluations) of conditional
choice imitation. No cross-skill sequences, Friday data or outcome labels
are optimized. These are separate fits on mixed towns, not independent
environments for each action. For one-decision counterfactuals, use the
existing simulator's `counterfactual` with a logged eligible alternative;
that intervention is distinct from learning and from whole-town effects.

`qualifySkills` reruns each candidate alone and utility on three separate
towns. Reject shared groups, episodes or repositories. Require nonconstant
projected support, an observed completion with nonzero adjustment (for
CI, a passing first terminal check on the published head), no accounting
or eligibility violations and paired mean guardrails: at most 0.5 extra
escapes and at most two lost merges. Keep all passing variants, not just
the highest score. These permissive experimental gates do not satisfy
[registry qualification](../Policy.md), promote any model or certify safety.

Omissions in `irrelevant` are hypotheses. `perturb` changes each separately
on up to 16 applicable qualification offers, holding eligibility fixed.
`evidence.verified` refers only to unchanged projection and quantized
residual on those probes. It does **not** establish outcome invariance,
invariance of board utility, or robustness to combinations of changes.

## Initialization, schedule and observations

The [registered runner](../../scripts/npc-skills.mjs) uses six training
episodes (`skills:train:0` through `5`), three qualification episodes
(`skills:qualification:0` through `2`), development pilot 610 and transfer
seeds 711–716. Each phase has distinct seeds, repositories and resident
identities. The first two phases use six residents, one repository and
three runners. Transfer uses four residents, two repositories, one runner,
28 rather than 18 issues, an eight-issue burst, fewer reviewers, pause and
resume, extra meetings, alternating manager presence, longer builds and
55% rather than 25% flakiness. These are joint shifts, not isolated effects.

| Arm | Treatment |
| --- | --- |
| A | Utility playbooks |
| B | Shared neural residual |
| C | Resident-slot and town playbook selectors |
| D | Full-feature neural specialists |
| E | Projected specialists without goal and handoff bonuses |
| F | E with commitment, goal and handoff ranking |
| G | F with event-driven local prioritization, delegation and interruption advice |

All use the same town per seed, 96 hours, no warm-up and no extra scored
drain tick. B–E share teacher episodes and small per-model budgets (ten
epochs or evaluations), not equal total FLOPs, parameter counts or
architectures. D and E retain lifecycle tracking and experience. G yields
between steps, never requests a model per tick, and caps local inference at
128 requests, 256 questions and 500,000 tokens with a one-hour cooldown.
No paid external provider is tested. Wall milliseconds are printed outside
deterministic data. They include observation and logging overhead.

Measure top-choice agreement and Brier score of softmax confidence on
held-out multi-offer contextual teacher decisions (A–E). F/G require
unobserved histories, so their one-step scores are null. Compare two
versus six training episodes on matched projected probes, including
diagnostic variants that failed the use gate. Measure action entropy,
largest actor share, payroll, open work, escapes, unresolved CI, time to
first completion after disruption and option transitions. `starts` counts
skill-backed claims including repeat service, not distinct goals.
`interruptedSuccesses` requires an earlier suspension; `resumed` also
counts a renewed claim. Entropy is not evidence of human realism.

### The Friday Release

Run A/E/F on both [Friday](friday-release.md) twins using the existing
cutoff calendar, two warm-up weeks, ten measurement weeks and two follow-up
weeks. The real scheduler supplies dependency updates, stochastic build
failures, shared runners, off-duty staff, competing releases, security
authorization and recovery work. Only arrived, authorized human choices
can be reordered within incident and focus precedence. The adapter knows
age, effort, approvals, incident urgency, local knowledge and dependencies,
not hidden tests, case labels or future events. Missing context rejects
incompatible priors. No Friday-specific sequence or oracle is supplied.
Incident repair followed by CI and another actor's review tests transfer;
fixed bot dispatch is **not** learned delegation. B/C/D/G lack comparable
portfolio observations and are not scored here. Measure customer-minutes,
backlog in both twins, labor, interruptions, recovery and handoff-linked
action changes. Skill trace counts span the full run; exposure uses Friday's
measurement window.

## Reproduction

Run `node scripts/npc-skills.mjs record` once from clean committed sources
to create the archive (never overwrite an existing experiment). For the
published run use:

```sh
node scripts/experiments.mjs show 2026-12-28-npc-skills
node scripts/experiments.mjs replay 2026-12-28-npc-skills
```

Replay checks the library address, final town state and skill trace digests
(including both Friday streams), and all paired measurements. For raw
transition inspection use `await studySkills(undefined, row => { ... })`
from the runner, filtering by `row.arm`, `row.seed` and `row.scenario`.
Resample whole seed pairs using the existing `contrast` bootstrap (1,000
draws, 95% intervals). Six pairs and many exploratory outcomes cannot
support confirmatory or real-world claims.

## Observed results

**The [six-pair archive](../experiments/2026-12-28-npc-skills.json) does
not support better generalization than utility.** The construction run
produced 19 policies. All three full-feature specialists and 13 of 16
projected variants passed the experimental gate. `familiar`, `interruption`
and `runners` each averaged 0.67 more escaped defects than utility on
qualification towns, over the 0.5 margin. They remain inspectable but
unavailable. All 12,640 single-observation perturbations preserved the
tested coordinates and residuals. That did not prevent worse outcomes.

Means across matched seeds; dashes indicate unmeasured quantities.
Milliseconds are approximate per ordinary town on the recording host,
excluding training, prediction scoring and the Friday pair.

| Arm | Top choice | Brier | Merges | Escapes | Unresolved CI | Action entropy | First completion (h) | ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | .983 | .167 | 1.83 | .17 | 25.67 | 1.85 | 2.32 | 691 |
| B | .802 | .129 | 1.33 | 0 | 24.17 | 1.79 | 2.23 | 700 |
| C | .983 | .167 | 1.83 | .17 | 25.67 | 1.85 | 2.32 | 693 |
| D | .837 | .115 | 1.17 | 0 | 26.67 | 1.83 | 2.23 | 723 |
| E | .931 | .190 | 1.83 | .33 | 25.50 | 1.84 | 2.23 | 711 |
| F | — | — | 1.50 | .17 | 25.33 | 1.85 | 2.45 | 688 |
| G | — | — | 1.33 | 0 | 26.50 | 1.84 | 2.70 | 1,119 |

F minus A: -0.33 merges (paired 95% interval -1.17 to +0.33), zero
additional escapes (-0.50 to +0.50) and -0.33 unresolved CI episodes
(-2.67 to +1.83). E beat D by 9.38 percentage points of agreement but
had a worse Brier score by .075. E averaged 0.67 more merges and 0.33 more
escapes than D. The teacher itself mostly agreed with utility. Two versus
six episodes changed mean matched probe accuracy from .915 to .918,
insufficient to claim sample efficiency. G exhausted 128 local requests
on every seed, at zero external cost, without a clear benefit. The small
timing difference between F and A does not establish a speedup.

F recorded 197 skill-backed claims, 149 confirmed exits, 24 suspensions,
19 resumptions, 24 replans, three successes after suspension, 17 timeouts,
20 cross-actor handoffs and 33 handoff-linked action changes. These are
event counts, not a completion rate: work may span claims or the cutoff.
Only three or four variants were used per transfer town. The experiment
does not show that the full library is useful, that observed choices are
human-like, or that any individual staffing change caused these results.

On Friday, F recorded 119 cross-actor action changes across the six
incident runs, yet E and F had identical exposure and pending work on
every seed. Compared with A, F averaged **1,170,000 more customer-minutes**
(-52,500 to +2,425,000) and **four more pending items** (-0.33 to +8.17).
Mean human effort rose from 1,237 to 1,239.33 hours, while benign backlog
fell from 160.83 to 157.17. A visible chain of handoffs is not evidence
that scoring those handoffs improves releases. Keep the feature opt-in.
