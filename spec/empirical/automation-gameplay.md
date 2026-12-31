# Automation gameplay calibration

## Overview

**Purpose.** Separate the value of automating one job from business survival,
delivery and playability. Does a policy improve a prespecified endpoint on
the same synthetic towns? Which problems persist across players? A positive
return is not sufficient to accept a game. No participants were studied.

**Entities and time.** All games use [the same portfolio, delivery model,
pressures and schedule](going-viral.md#overview), [game declarations](../../src/engine/gameplay.contributes.json)
and [one Studies worker](../../public/cracktro/studies/going-viral.js).
One step is 40 working hours, not a player's wall-clock minute. The historical
comparison below uses the original revision, not the current model.

## Reproducing #589 before calibration

Use a clean checkout of `14a029ba84e9420e3683cf6d06293f5d14148597`,
Node 26.15.1, `npm run build`, `./repotown studies list`, then:

```sh
./repotown studies run going-viral --jobs 2 --budget-seconds 180
./repotown studies results RUN_ID --json
./repotown studies verify RUN_ID --jobs 1
```

Going Viral **v1**, 16 weeks, seeds 7, 19, 23, 31, 43, 53. All 42 rows
replayed exactly. Means, without rounding before aggregation:

| Policy | Points | Pending product | Upkeep h | Incidents |
|---|---:|---:|---:|---:|
| Manual | 299.83 | 10.83 | 0 | 0 |
| Central | 262.00 | 13.17 | 98.00 | 2.17 |
| Early discovery | 243.33 | 15.33 | 125.33 | 3.50 |
| Selective | 236.17 | 16.33 | 123.67 | 4.50 |
| Random | 217.60 | 15.17 | 50.83 | 2.83 |
| Local | 211.33 | 17.50 | 130.50 | 3.67 |
| Agentic | 162.00 | 22.67 | 227.00 | 7.17 |

Manual and automated duties each earn **one** point. Of the 63.67-point
Selective deficit, 55 points are 5.5 fewer product completions at ten
points each. The rest includes unfinished duties, changing intake and
residual debt. Removing the score would not remove that delivery loss.
Manual has no workflow incidents by construction. The v1 score assigns
no value to faster response, repeatability or service availability; v1
does not establish those benefits. Do not infer manual defect rates from
their absence. The [current PR testing study](going-viral.md) is not v1.

### Matched sensitivity, same revision

Use a Studies JSON variant with `id: "viral-ablation"`, `template:
"going-viral"` and `arms` containing `Manual: {}`, `Selective: {}` and the
six cells below. For each pair set `gameVersion: 1`, `policy: "manual"`
or `"optimize"` and `definition` to the JSON-encoded first contribution
with **only** the indicated `game.scenario.automation` changes. Validate,
estimate and run that file with the same commands. Compare within pairs,
not against the global reference. 48/48 completed.

| Change | Manual points | Selective points | Pending product, manual / selective | Selective upkeep h |
|---|---:|---:|---:|---:|
| churn=0, evolution=0 | 299.83 | 283.33 | 10.83 / 12.83 | 38.83 |
| complexity=1 | 299.83 | 267.67 | 10.83 / 13.50 | 103.67 |
| frequency=100 | 284.50 | 241.17 | 13.33 / 16.83 | 109.17 |

Suppressing external change removes **84.84 h** of mean upkeep (difference
of displayed means), but not failures or the deficit. Simpler workflows
also reduce failure risk, not just build time. More frequent base duties
narrow the gap without reversing it. These interventions do not isolate a
single price elasticity. Selective sees at most 14 weeks after two repeats,
often fewer for newly discovered work. At three hours per request, even
its optimistic 16-hour build estimate needs eight requests after a one-hour
handoff, before independent review, repair or deployment delay. It extrapolates
early counts, repairs every backlog first and does not price these risks.
Agentic adds supervision, inference and more dependency pins. The same
people review and implement changes; Selective had 5.33 weeks with queued
reviews/runners vs 3.83 manual, but Local only 2.67 despite worse delivery.
Queue counts alone cannot attribute the loss to verification. Early discovery
buys one week, not a long-horizon counterfactual. These are bundled policies
on six synthetic towns, not evidence against automation in general.

## Prospective second panel

Freeze the policies and gates in `strategic-diversity` before the next
comparison. The first held-out seasonal business had no viable arms; retain
that result. Test **a different question**, transfer to an established
customer base, not a replacement or retry of the original. Use seeds
2011, 2017, 2027, 2029, 2039, 2053, all 16 weeks, both market profiles
starting with 800 instead of 80 customers, and manual, conservative,
disciplined and reliability. No further selection. Require three distinct
policies to pass all gates on at least half the seeds in each profile.

## Design concepts

### What is being bought?

Each week the player observes requests, completed deliveries, owners, queues,
current money and asset histories, then spends up to the configured number of
decisions. No command means continue existing assignments. Hiring registers
an actor with eight hours of transition, paid when working. Simplification is
a reviewed change costing the current duty's effort; on completion future
work takes half the author hours rounded up. Neither deletes queued work.
AI assistance uses 50 credits and 75% of manual effort rounded up. Outsourcing
buys vendor hours, not a free worker. A workflow requires design, implementation,
review, validation and deployment. A shared caller needs a working template.
Shadow still delivers manually; canary routes 25% of requests. Disabling or
retiring an asset and failing a run do not extinguish demand.

Quotes extrapolate observed requests/week, not future draws. Lifetime is
remaining weeks, truncated for the digest's scheduled week-27 obsolescence;
rare residual requests may still arrive. Standard production quotes assume
a clean installation, default read-only jobs and no debt. They include the
first template when needed, supervision, independent verification, runner
service and an upper bound on inference. Weekly upkeep approximates exposure
to process change and dependency releases times one repair bill. It cannot
anticipate retries, manual fallbacks, correlated outages or custom job costs.
Payback allows a week to deploy; delay is the positive forecast lost by
waiting one week, capped at remaining projected net value. `opportunityCost`
sums the best forgone estimate per turn, **not** a debit or a causal effect.

Realized labor value uses the existing Automation Tax measure: $60 times
manual-equivalent hours avoided by accepted work minus attributed workflow
costs. Capacity subtracts actual workflow human hours. ROI divides net value
by attributed cost. Asset payback is elapsed time to first nonnegative return
after use; portfolio `paybackWeeks` is the first such calendar week. A later
repair can erase the gain. No investment means missing ROI, not zero; a paid
installation without deliveries has ROI −1. Shared overhead belongs in the
portfolio even if a caller alone looks cheap.

Operating profit instead uses customer receipts prorated by available hours
minus actual payroll (including vendors), runner service and credits/100.
Do **not** add asset or vendor costs again, or add avoided labor to receipts.
Cash is starting capital plus cumulative profit. Insolvency records **any**
negative weekly close; simulation continues so recovery can be studied. This
is a synthetic metered-cost model, not salaried headcount, financing or a
credit limit. `responseHours` measures completed duties including time lost
before manual recovery. Report outstanding work alongside it. `withinShift`
counts deliveries within eight hours over **all** requests. Check defect
escapes, uptime and working features separately: consistency isn't a bonus.

### Controls and inference

Use common calendar seeds within scenario, separate policy randomness and
the ordinary Workshop command validator. `manual` takes no new actions, even
on inherited assets. `conservative` simplifies repeated work under pressure;
`growth` hires, outsources or assists; `enthusiast` favors agents;
`disciplined` looks for affordable positive returns; `reliability` repairs and
tests; `flow` targets congestion; `adaptive` changes staffing and investments
with load and cash. `random` samples legal duty choices. `adversarial` pursues
published score incentives, including bad ones. `hybrid` splits ownership by
repository. `focused` and `focusedAgent` isolate high-effort duties (at least
eight hours) and their repairs. None sees future shocks. Random's action
space now includes new commands where enabled; don't pool across revisions.

Compare policy competence before changing physics. Replay legal decisions
on the same game, vary one input, and look at throughput, cash, service and
decision logs as well as score. Preserve policy failures. Dominance requires
beating every other policy on **both** uptime and working feature velocity
on a seed. Viability counts objectives reached on at least half the seeds;
`gatePasses` counts attempts meeting every configured threshold. Use both.
Failure of any required check vetoes acceptance; missing evidence cannot
pass. Partial horizons are not terminal failures. The regression fixtures
exercise repeated administrative work, rewarding vendor spend and an
unreachable objective despite positive scores. These tests detect particular
failure modes; they do not prove an absence of exploits or boredom.

## Details

### Matched investment results

Revision `ac8baab3a055de5a9f6178df6f7c4ee55e71557e`, Node 26.15.1,
measurement v3, gate and policy v1. The six economic/diversity runs below
replayed with one worker after execution with two (288 trials). Each cell
is a mean over six seeds. Use the original six development seeds for economic
panels. All dollar values are synthetic. No prices, payoffs or failure
probabilities depend on the identity of the player.

`automation-break-even`, 16 weeks, adds a 14-hour integration at 10% (Rare)
or 95% (Recurring) weekly incidence. Mature bundles a 32-hour integration
at 95%, four developers, complexity 4, capability 98 and 4% churn and
evolution. It is **not** an isolated effect of capability.

| Market / choice | Net labor $ | Net hours | Operating profit $ | Product changes | Upkeep h | Response h |
|---|---:|---:|---:|---:|---:|---:|
| Rare / manual | 0 | 0 | −7,679 | 14.33 | 0 | 13.73 |
| Rare / Actions | −625 | −10.33 | −7,719 | 14.00 | 6.67 | 14.50 |
| Rare / agentic | −668 | −11.00 | −7,713 | 14.00 | 10.67 | 14.22 |
| Recurring / manual | 0 | 0 | −9,378 | 9.67 | 0 | 15.78 |
| Recurring / Actions | 3,735 | 63.00 | −9,458 | 11.50 | 32.17 | 17.41 |
| Recurring / agentic | −4,194 | −68.83 | −9,862 | 9.00 | 80.50 | 21.92 |
| Mature / manual | 0 | 0 | −49,831 | 20.17 | 0 | 12.97 |
| Mature / Actions | 15,184 | 253.67 | −45,173 | 23.83 | 19.00 | 11.30 |
| Mature / agentic | 2,733 | 46.33 | −53,333 | 21.50 | 63.33 | 14.52 |

Manual avoids premature investment on infrequent work. Recurring Actions
releases capacity (paired 95% bootstrap interval for net dollars vs manual:
$1,647 to $5,747), but fewer requests finish within a shift (22% vs 30%).
The downstream queue declines from 19.67 to 17.83. Mature agentic is labor
positive on five seeds (interval $260 to $4,887), yet **every** Mature arm
exhausts opening capital. Six-block intervals are exploratory, not adjusted
for multiple comparisons. Do not equate a positive return with solvency.

**Horizon sensitivity.** Create `duration-check` from `automation-break-even`
selecting the three `Mature/` arms. Restore the default 52-week horizon and
chapters in each encoded definition and set `steps: 52`. Duplicate those
arms as `Established/` with 1,000 initial customers, zero growth and $100,000
capital. Run with `--steps 8` and again to 52, same inputs; the cutoff is
not an eight-week terminal gate. On Mature, Actions net labor dollars rise
from $4,784 to $62,340 and agentic from $1,790 to $21,844. The longer horizon
does not undo earlier insolvency. This tests amortization on the current
model, **not** a counterfactual year of v1.

| Established | Week 8 net labor $ / profit $ / products | Week 52 net labor $ / profit $ / products |
|---|---:|---:|
| Manual | 0 / 5,414 / 8.67 | 0 / 98,024 / 75.50 |
| Actions | 4,333 / 4,822 / 10.83 | 53,811 / 101,493 / 94.00 |
| Agentic | 3,812 / 4,921 / 10.17 | 31,656 / 86,112 / 89.67 |

For a capacity-constrained operator, the clean quote is **$1,326 agentic
vs $1,806 Actions** ($243 vs $182 per subsequent request). Under an
illustrative $1,500 initial approval ceiling, agentic releases 63.83 hours
by week eight, with positive net labor value on all six seeds and no
insolvency. This is a **post-hoc decision rule**, not a simulated spending
cap or a claim of agentic superiority. Cash alone favors manual early;
unconstrained annual economics favor Actions. Only 1/6 annual agentic
attempts passes all gameplay gates. A second, short-commitment sensitivity
used the original Mature market, complexity 5, eight weeks and a week-8
target of eight product changes after Launch: $0 / $3,125 / $1,410 net
labor respectively. The shorter commitment does not reverse the ranking.

### Held-out strategy diversity

The first `strategic-diversity` block used seeds 1009, 1031, 1061, 1091,
1103, 1117, four developers, $65,000 capital, 80 customers and a no-insolvency
objective. The seasonal profile oscillates by 80 over eight weeks. Surge
adds 120/week after four elapsed weeks. The second block follows the
[frozen transfer protocol](#prospective-second-panel) committed in `739a260`.
All 144 attempts had zero accounting violations.

| Policy | Original seasonal passes | Original surge passes | Established seasonal passes | Established surge passes |
|---|---:|---:|---:|---:|
| Manual rotation | 0 | 5 | 5 | 5 |
| Conservative simplification | 0 | 5 | 6 | 6 |
| Disciplined investment | 0 | 5 | 3 | 3 |
| Reliability / PR testing | 0 | 5 | 6 | 6 |
| Growth, adaptive, adversarial (each) | 0 | 5 | not run | not run |
| Random | 0 | 1 | not run | not run |

All original seasonal policies became insolvent, including the best mean
profit (−$73,527). Treat this as an unresolved design weakness, not a reason
to discard seeds. The established transfer criterion was met in both
profiles. Manual, simplification and test-first strategies pass at least
five times each. Disciplined passes exactly half even though its mean labor
return is negative in both. This is evidence of alternatives under specific
conditions, not evidence of universal balance or enjoyment.

### What the other families exposed

Development panels at `8ecec90` used the six development seeds (198 more
trials). These are diagnoses, not independent confirmation.

| Study | Observation | Question for the next design |
|---|---|---|
| Viral growth | Manual delivered 0.43 features/week vs 0.79 for growth, flow and adaptive. | Which part of the staffing bundle matters? |
| Bottleneck migration | Local automation had 2.67 queue migrations with one runner and 2.50 with four; flow had zero in both. | Check review and labor limits before buying runners. |
| Automation portfolio | No new decisions averaged 61 upkeep hours but never cleared the gates. Hybrid passed 1/6; disciplined 2/6. | Does earlier retirement help more than repair? |
| Financial survival | Growth reached the final objective 6/6 with either budget, but went insolvent 6/6 with $12k and 0/6 with $60k. | Can staged hiring avoid an early cash deficit? |
| Gameplay pacing | No forced waiting in either setting. Adaptive rose from 0.91 to 1.77 decisions/week and 233 to 377 upkeep hours. | Count repeated repairs and recovery options, not just idle weeks. |

The financial run uncovered a gate omission: a founder could recover to
positive final profit after running out of cash. From Zero now requires
`financialSurvival` independently of the terminal objective. This changes
acceptance, not spending, demand, command availability or policy behavior.
The 32-trial `optimize going-viral` example at the same revision rejected
one decision per week and discovery after four requests, despite a positive
development score. No challenger cleared all development gates and the
frozen diagnostic vector failed uptime bounds on both unseen panels.
Replaying the proposal with one worker gave the same rejection. Do not
promote this configuration.

### Reproduction and optimization loop

Use `./repotown studies list`, then `describe`, `schema`, `plan` and
`estimate` before running a family. The [recipe](../../public/cracktro/studies/going-viral.json)
defines the matched factors. Each is a preset of `going-viral`, not a new
worker. As in other Studies, select distinct arm names in the order you
want them compared. Use `Scenario/policy` names; the first selected policy
**inside each scenario** is its default reference. Don't pool a reference
across markets.

| Family | Factor or comparison | First measure to inspect |
|---|---|---|
| `automation-break-even` | workload × implementation | net labor value |
| `viral-growth` | delayed surge × staffing | working features/week |
| `bottleneck-migration` | one vs four runners | queue migrations |
| `automation-portfolio` | local, shared, hybrid and repair choices | maintenance hours |
| `financial-survival` | founder capital × investment | survival |
| `gameplay-pacing` | one vs three slots | forced waiting, then actions and recovery |
| `strategic-diversity` | seasonal vs surge | reachability, gate counts and dominance |

```sh
./repotown studies run automation-break-even --jobs 2 --budget-seconds 300
./repotown studies results RUN_ID --json
./repotown studies compare RUN_ID --arm-a Mature/manual --arm-b Mature/focusedAgent --metrics savings,profit,responseHours,withinShift --json
./repotown studies verify RUN_ID --jobs 1
./repotown studies create established-transfer --from strategic-diversity \
  --seeds 2011,2017,2027,2029,2039,2053 \
  --arms Seasonal/manual,Seasonal/conservative,Seasonal/disciplined,Seasonal/reliability,Surge/manual,Surge/conservative,Surge/disciplined,Surge/reliability \
  --out established.json
```

For the transfer file, decode each `arms[name].definition`, change only
`game.scenario.customers` to 800 and encode again. Validate and plan the
file before `run established.json`. For new work choose **new** held-out
seeds. Keep the normalized spec and run ID, manifest, trial rows, results,
revision, seed manifest and worker/recipe fingerprints together. The
manifest's `protocol.gameplay` pins policy, gate and individual grader
versions; the arm carries the exact contribution and overrides.

1. Author variants with `studies create NAME --from FAMILY`, including
   deliberately bad controls. Prespecify hard gates and guardrails. Vary
   parameters on development seeds only, preserving common calendars.
2. Inspect per-seed grades, weak cohorts, pressure curves and command logs.
   Propose one falsifiable change: e.g. if repair decisions crowd out
   product work, vary decision slots with the same shocks. Do not weaken
   the accounting rules, fabricate repairs or optimize a score alone.
3. Run `./repotown studies optimize going-viral --jobs 2 > proposal.json`.
   Inspect `history`, one-factor `sensitivity`, `pareto`, `proposal.diff`,
   paired intervals, gate failures and warnings. A custom optimization JSON
   can pin other `inputs.scenarios` via `definition` and select supported
   populations. Freeze a challenger before validation and held-out evaluation.
   Use `./repotown studies optimize --replay proposal.json --jobs 1`.
   A rejected vector is a diagnostic, **not** a patch to install.
4. In MCP use `study_validate`, `study_plan`, `study_run`, `study_results`,
   `study_compare`, `study_verify`, `study_advanced` with
   `{"operation":"optimize","params":{"target":"going-viral","jobs":2}}`
   and `study_workshop`. In Clover use `/studies create`, `plan`, `run`,
   `results`, `compare`, `explain`, `optimize` and `workshop`. In **Studies**
   choose a family, inspect attempts and **Strategy viability and quality
   gates**, then **Optimize variants** or play a specific scenario. Keep
   participant observations local, not in prompts or links.
5. Only send surviving candidates to human evaluation. Use the findings to
   author new variants and reserve new independent confirmation blocks.

### Human evaluation protocol

Freeze the exact contribution, seeds, policy and grader versions, decision
thresholds, sample size, exclusions and stopping rule before recruitment.
With informed consent, randomize baseline/candidate order in balanced AB/BA
blocks within experience strata. Use equivalent unseen seeds, rotating seed
and order independently. Start fresh attempts, no policy replay. Give the
same goal and time target: Going Viral 15 minutes, From Zero 30, Automation
Overload 15. Record elapsed time, abandonment and every facilitator hint;
do not force completion, hide losses or exclude slow players. Stop on request.

Before a decision, record the predicted effect on cost, service and queue.
Afterward score causal explanations against the replayed events (one point
per correct direction and mechanism, same rubric for both conditions).
Use equivalent pre/post probes and a new transfer case. Offer a neutral
choice to stop or replay without incentives. Record `voluntaryReplay` and
`unaidedCompletion` as booleans only when observed. Administer and score
[GUESS-18 and PENS](going-viral.md#participant-evidence) separately under
their published protocols. Export de-identified traces outside the checkout;
store protected locally. Add `policy: "human"`, the matching `runId` and
`evidence` to the trace for `./repotown studies workshop TRACE.json --json`.
Compare only matched game/settings/seed/cutoff rows. Report denominators,
missingness, order effects, paired participant differences and uncertainty
by dimension. Never average questionnaire dimensions into policy scores,
substitute simulated actions for participants, or infer enjoyment here.
