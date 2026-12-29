# The Cost of Automation

[Studies](https://githubnext.github.io/repotown/studies.html#cost-of-automation) ·
[Cracktro](https://githubnext.github.io/repotown/cracktro/#com-cost-of-automation) ·
[recipe](../../public/cracktro/studies/cost-of-automation.json) ·
[worker](../../public/cracktro/studies/cost-of-automation.js) ·
[model](../../src/engine/automation-study.js) ·
[analysis](../../scripts/cost-of-automation.mjs)

## ODD: purpose and patterns

Does allocating a fixed automation budget across repositories improve **net clean
deliveries** relative to allocating it locally? More proposals, or more AI merges
offset by lost human work, need not help. Look for negative effects, reversals
with budget, concentration in a few teams, displaced review and queues that
persist after suspension. This is a synthetic mechanism experiment, not a
forecast of GitHub, measured Copilot performance or a production recommendation.

## Entities, state and scales

One seed generates one enterprise. The full design has 500 boards of two
five-person teams, 50,000 catalog entries, 9,000 enrolled repositories (eight
exclusive per team and two shared per board), ten opening PRs and forty issues
per board. The [historical AW study](enterprise-aw.md) retains its own frozen
design and archive. We reuse its roster, skills, repository mix, region sizes
and two passes of intake, **not** its treatment or its independent-board
estimand. Here all boards compete for one AI wallet, dispatch and concurrency
limits. Within a board they share reviewers and a real Actions pool; an idle
runner cannot serve another board. The control job uses a board selected by
orchestration ID modulo board count. Study worlds never touch GitHub.

## Processes and scheduling

Start Monday 09:00. On each 15-minute interval release due demand and discovered
incidents, advance native towns (calendars, meetings, NPC claims, work, CI,
review, merge), drain their events, then settle completed Actions jobs in
dispatch order. Evaluate thresholds and start due campaigns at the boundary.
An orchestrator observes only after it runs. Stopping closes admission, not
already dispatched work. Waiting and service continue overnight and on weekends;
no agent makes a human available. Report snapshots every six hours. The
interactive screen uses four teams, 12 hours of warmup, intervention in
[12,72), and recovery through hour 96. The full design uses [24,240) and
observes through hour 288. Recovery is queue at stop minus queue at cutoff;
ongoing intake may make it negative.

## Decisions and emergence

| Arm | Decision |
| --- | --- |
| Human | No campaign. Same ordinary CI, architecture, fatigue and NPC rules. |
| Local | Independent scheduled subscriptions activate applicable workers from their own repository. Fixed seeded registration order breaks simultaneous requests against shared limits. No ranking service or orchestrator charge. |
| Random | Shuffle eligible repositories by a seeded ticket each run. |
| Round robin | Continue after the last selection in inventory order. |
| Evidence | Rank blocked owned PRs, unlabelled issues, well-specified fixes, concrete debt weighted by low coverage, and recent review activity. |
| Capacity | Also subtract 8 times the board's unapproved queue per configured reviewer (denominator at least one). |
| Optimized | Frozen development challenger, retained even if validation rejects it. Never retune from evaluation results. |

Policies get cloned, frozen current signals: open work, public classification,
scope, context, linked PRs, blockers, observed activity and test/queue proxies.
Workers recheck target and head at write time. Private fit, future issues,
defects, trust, held-out outcomes and reference-arm decisions are not policy
inputs. The same enterprise seed keys workload, developer and defect draws.
Worker tickets include repository, target and execution start; common shocks use
six-hour windows. Different start times or interventions can change later
decisions and tickets. This is not perfect pathwise coupling.

## Initialization

Permute names once per population, then allocate disjoint active slices.
Inert repositories have no demand and no board. Each active component starts
with 30 to 90 minutes of debt determined by complexity, independently of future
intake. Opening pulls are human. Intake hours are 0, 8, 32, 56, 80, 104,
176, 200, 224, 248. Move the next `backlog` batches to zero without adding
demand. A generated repair incident is additional endogenous work. The
denominator includes only arrivals by cutoff, not the future tape.

## Inputs and calibration

Only the workflow structure and control semantics below are sourced from
[gh-cao at 2f937ff](https://github.com/githubnext/gh-cao/tree/2f937ff7fbe657676667bc020a0a155b70e562e3).
All other numbers are design assumptions, **not empirically calibrated**.

| Parameter | Default / units |
| --- | --- |
| `teams`, `reviewers`, `runners` | 4 (even, 2–1,000), 3 of 5 per team, 2 runners per pair |
| `trust`, `heterogeneity`, `maintenance`, `backlog` | 60% initial trust, 80% spread of maturity/complexity/coverage around 0.5, 45% maintenance (10% security), 3 batches |
| `start`, `stop`, `every`, `cooldown` | 12, 72, 6, 0 elapsed hours |
| `budget`, `allocation`, `concurrency` | 60 AI Credits per pair pooled, campaign ceiling defaults to wallet, 3 outstanding runs per pair pooled |
| `dispatches`, `repositories`, `rollout` | 4 attempts and 2 repositories per pair per run, 100% rollout; common enterprise ceilings, not guaranteed consumption |
| `outstanding`, `threshold`, `capability` | 2 open agent PRs per repository, 55/100 specificity, 75/100 worker ability |
| `fix`, `triage`, `debtWeight`, `pressure` | 5, 4, 3, 0; upkeep weight 8, activity 1 |
| `pauseAt`, `resumeAt` | Optional high/low water marks in waiting PRs, evaluated on cadence |

## Submodels, interfaces and limits

[`createCAO`](../../src/engine/cao.js) compiles serializable v1 definitions.
[`repoAssist()`](../../src/engine/repo-assist.js) supplies source revision,
schedule, policy, profiles and weights. Its default is **review**, one
repository, three dispatches every six hours. The study explicitly uses live
routing and wider limits to stress contention. Importers can translate a
`cao.json` campaign into `policy`, substitute worker profiles, or register a
model with `validate`, `plan`, `outcome`, `apply`. Only trusted simulation
code implements adapters; policies are data, not executable user code. A
decision model or recorded empirical table can replace the statistical kernel
without exposing an inference service to Monte Carlo runs.

The same API runs independently of the browser or deck:

```js
import town from "../../src/engine/index.js";
const sim = town.createAutomation(41, { policy: "evidence", teams: 4 });
for (let i = 0; i < 16; i++) sim.step();
console.log(sim.read(), sim.trace().truth.campaigns);
const review = town.repoAssist({ id: "preview", stop: 72 });
const live = town.repoAssist({ id: "repair", mode: "live", stop: 72 });
console.log(town.campaignFactorial(41, { policy: "evidence" }, [review, live], 16));
```

Follow the [routing contract](https://github.com/githubnext/gh-cao/blob/2f937ff7fbe657676667bc020a0a155b70e562e3/docs/rollout-and-routing.md):
numeric ID order, bounded scan then modulo cell and fixed batch, case-insensitive
exact overrides, worker ceilings, enabled switches and integer rollout. The cap
is the minimum of repository maximum, rounded-up batch fraction, and dispatch
budget divided by enabled width (width capped by dispatches, round down).
At most three distinct workers per repository per run. The first batch in
the study spans active IDs. Enrollment is fixed for the run. Review spends
runner time and credits but routes **descriptive evidence**, not a real patch,
to the control repository. No manual overrides, API pagination, secrets,
permissions, model calls, network faults, real code or remediation of review
bundles are simulated. Local AW uses the same worker contract and Actions jobs,
not the historical AW factories. A fixed order can itself induce selection
bias. Compare Random with Evidence for ranking alone, and Local with Evidence
for the joint effects of routing, selection and orchestration overhead.

* Orchestration, triage, issue fix, maintenance and upkeep use respectively
  15/1, 15/2, 60/10, 45/8 and 90/6 runner minutes/AI Credits. Reserve at
  admission, charge on completion with service, including failures. Pending
  reservations, observed service and CI are separate. Downstream CI uses the
  native queue. AI Credits are not runner minutes.
* Conditional sequential failure, no-op and partial probabilities start at
  8%, 8%, 15% for skill 75 and scale with remaining error. Persistent fit,
  specialization, a common 8% outage shock, maturity, complexity, coverage,
  debt, specificity, trust, competing work and pressure shift skill. Partial
  proposals lose 20 quality points. Capability 100 removes statistical errors
  but not races, native tests, approval requirements or conflicts.
* Triage can label, clarify and assign. Fixes touch at most two regions;
  maintenance requires a one-region debt repayment request. Both open native
  PRs, not delivered value. Upkeep needs a blocked owned head and bounded
  repair; it cannot approve, merge or reroll a transient check. A competing
  claim can waste a run. Humans may request changes; distinguish this from
  closure, and open work from rejection. The study does not force rejection.
* Normal playbook review and repair consume time and attention. Four productive
  review hours fill a resident's fatigue load, which halves per four non-review
  hours. Load reduces effective defect-finding effort by up to 30% without
  refunding time. Trust updates through native sponsored PR outcomes. An
  escaped original change has a 40% chance of one incident after 12–72 hours;
  repair issues do not recursively spawn incidents.
* Value is one per distinct clean original delivery minus observed incidents.
  It is not money. Never count repair deliveries or repeated contributions
  twice. The inspector divides descriptive credit equally among successful
  touches; **only matched differences are causal within the model**. Report
  unreviewed PRs, unresolved demand, elapsed times capped at cutoff, completion
  time conditional on merging, and merges with under 72 hours of follow-up.
  First review measures through the first completed human verdict; capture
  opening times at board tick resolution. Six-hour queue peaks can miss spikes.

## Analysis plan and reproduction

```sh
npm run build
node scripts/study.mjs run cost-of-automation --jobs 2
node scripts/study.mjs forecast automation --jobs 2
node scripts/study.mjs optimize automation --jobs 2
node scripts/cost-of-automation.mjs screen
node scripts/cost-of-automation.mjs full 601 > enterprise-601.jsonl
node scripts/cost-of-automation.mjs full 602 > enterprise-602.jsonl
node scripts/cost-of-automation.mjs compare enterprise-601.jsonl enterprise-602.jsonl
```

The [slide](../../public/cracktro/deck/com-cost-of-automation.js) reruns Local
and Evidence, seed 41, step 16; the playable town illustrates review separately.
Use Explore on any attempt to inspect operational decisions and a separately
labelled truth ledger. For two simultaneous campaigns use `campaignFactorial`
with distinct IDs and shared ceilings: report both minus each alone plus neither.

Screen budget first at 0, 60, 120, 180 and 240 credits; add independent
replications around the largest adjacent change in the Evidence–Local gap.
Keep exploratory refinement separate. The [forecast](../../public/forecast/examples.json)
varies capability, reviewer count, cadence, maintenance and heterogeneity.
The [optimizer](../../public/cracktro/studies/optimize-automation.json) probes
weights then hill-climbs, with separate population and workload streams for
development, validation and evaluation. Track the Pareto set before scalar
selection; use only net deliveries to pick a development challenger. Reject
unless validation **and** independent held-out paired 95% bounds improve value
without worsening escapes, credits or bottom-decile value, adding over two
waiting PRs at peak or over four runner hours. No automatic deployment.

Evaluate all seven arms on a separate eight-seed pilot (501–508). Use paired
enterprise differences and percentile bootstrap intervals resampling whole
enterprises, never repositories or teams. Summarize the fraction of teams
gaining and mean of the lowest rounded-up decile of paired team differences
inside each replication. Keep realized spend, value, quality, inequality and
congestion separate; do not divide by zero or negative incremental acceptances.
Report matched ceilings even when spend differs. This small screening panel is
exploratory, not powered inference or evidence about 1,000-team effects. Full
scale runs are much slower; repeat with distinct seeds before generalizing.

## Refresh: competition for a single runner

Engine `84e69f2`, Node 26.15.1:

```sh
node scripts/build.mjs
node scripts/study.mjs run cost-of-automation --jobs 1
node scripts/automation-sensitivity.mjs cost-of-automation
```

On the four catalog seeds, mean net value was 17.25 Human, 17 Local,
16.5 each Random and Round robin, 16 Evidence, 16.75 Capacity and
16.25 Optimized. Do not compare these directly to the different seeds
in the pilot. Replaying all 56 pilot trials matched the archived metrics
exactly (see [replay commands](#replay-the-pilot-and-policy-studies)).
The **new** panel pairs the pilot's Local and Evidence arms
on seeds 501–508, changing only runners per team pair from two to one.
It checks matched external demand and reports seed pairs in that order.

| Mean per enterprise | Net value | AI Credits | CI wait (h) | Review (h) | Escapes |
|---|---:|---:|---:|---:|---:|
| Local, two | 16.875 | 120 | 11.69 | 87.35 | 4.375 |
| Evidence, two | 16.375 | 119.75 | 10.81 | 90.40 | 3.625 |
| Local, one | 16.750 | 119.75 | 44.33 | 89.03 | 2.875 |
| Evidence, one | 16.875 | 119.75 | 37.92 | 99.00 | 3.250 |

Under scarcity Evidence saved 6.41 aggregate CI wait hours relative to
Local but used 9.97 more review hours. The value gap changed sign from
−0.50 to +0.125; the latter differences were −4, +6, +3, +3, +2, −4,
−5 and 0. That is not a reliable win. This rerun did not repeat the
ceiling screen, optimization, forecast or 1,000-team run.

## Pilot findings

**Evidence did not reliably beat Local.** On the [frozen pilot](../experiments/2026-12-28-cost-of-automation.json),
the mean paired difference was **−0.50** net clean deliveries per enterprise
(95% bootstrap interval −2.125 to +1.125). Even human-only had a slightly
higher point estimate than Local. Do not treat these rankings as precise.

| Arm | Net value | Merges | Human merges | AI Credits | Review hours | Escapes | Teams gaining vs Local |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Human | 17.000 | 19.750 | 19.750 | 0 | 91.78 | 3.125 | 25.0% |
| Local | 16.875 | 20.875 | 19.875 | 120 | 87.35 | 4.375 | — |
| Random | 17.125 | 20.500 | 19.500 | 117.5 | 89.08 | 3.500 | 28.1% |
| Round robin | 17.125 | 20.000 | 19.250 | 116 | 91.28 | 3.750 | 25.0% |
| Evidence | 16.375 | 20.000 | 19.375 | 119.75 | 90.40 | 3.625 | 31.3% |
| Capacity | 16.875 | 20.375 | 19.500 | 119.5 | 91.82 | 3.625 | 34.4% |
| Optimized | 16.125 | 20.250 | 19.625 | 102.875 | 94.35 | 4.625 | 28.1% |

Evidence lost 0.50 human and 0.375 automated merges, used 0.57 additional
runner hours and 3.06 additional review hours, but had 0.75 fewer escaped
defects. No positive incremental AI acceptance denominator exists. Of 32
paired team observations, 10 gained and 11 lost; mean bottom-decile change
was −0.875 (one team per enterprise). Seven pairs spent exactly the same
credits; their mean difference was −0.143. Conditioning on realized spending
is descriptive, not a randomized contrast. Coverage is **selection**, not
delivery: Local activated more repositories (52% vs 19%), including requests
later refused. Evidence averaged seven duplicate outcomes vs 5.5 for Local.

The three-seed ceiling screen (401–403) gave Evidence gaps of 0, +1, +1.33,
+0.33 and 0. Refining the first tied steepest interval with seeds 411–414
gave −1.5 at 30 and +0.25 at 60 credits, both intervals crossing zero. This
suggests a possible reversal, not an identified saturation point. The
[four-block forecast](forecast/v1/automation.json) at 120 credits estimated
+0.0083 value per additional credit, +1.75 for one more reviewer per team,
and zero mean change for capability 75→85 or cadence 6→3 hours.

The [38-trial search](optimization/v1/automation.json) selected vector 6
(fix weight 9, suspend at 30 waiting PRs and resume at 12). It gained 1 on
development, lost 0.33 on validation, and gained 1 on held-out enterprises
(interval 0 to 2). **Rejected**: both panels failed the positive lower bound
and credit guardrail; validation also failed value and quality limits. The
Optimized row measures this failed challenger rather than deploying it.
Full-scale suspension thresholds scale by board count; use `full 601 Evidence`
to run just one full-size arm.

## One full-scale matched enterprise

The [raw pair](cost-of-automation-601.jsonl) uses the same model as the pilot,
seed 601, 25,000 original work items and 1,000 teams over 288 hours. Both
arms spent **30,000 AI Credits**. Evidence delivered 9,891 net units vs
9,935 for Local (**−44**). It merged 60 more human PRs but 245 fewer agent
PRs. It used 88 fewer runner hours, with 100 fewer escaped defects and 51
fewer observed incidents. This is not a comparison of final defect rates:
3,968 Evidence merges and 4,040 Local merges had incomplete follow-up.

392 teams gained, 397 lost and 211 were unchanged. The lowest decile of
paired team differences averaged −4.83. Evidence had a smaller sampled
queue peak (6,570 vs 6,923) but finished with 79 more waiting PRs. Despite
suspension the queue grew by 252 vs 235 during recovery. Local continued
to request work after exhausting credits; Evidence could no longer fund
discovery. Selection counts therefore include different opportunities to
request service and do not measure delivered coverage.

This is **one** enterprise pair, not 1,000 independent replications. The
interval is undefined. Do not pool this result with the shorter pilot.

```sh
node scripts/cost-of-automation.mjs compare spec/empirical/cost-of-automation-601.jsonl
node scripts/cost-of-automation.mjs full 601 Local > paired-601.jsonl
node scripts/cost-of-automation.mjs full 601 Evidence >> paired-601.jsonl
cmp paired-601.jsonl spec/empirical/cost-of-automation-601.jsonl
```

## Replay the pilot and policy studies

```sh
node scripts/experiments.mjs show 2026-12-28-cost-of-automation
node scripts/experiments.mjs replay 2026-12-28-cost-of-automation
node scripts/study.mjs optimize --replay spec/empirical/optimization/v1/automation.json --jobs 2
node scripts/study.mjs forecast --replay spec/empirical/forecast/v1/automation.json --jobs 2
node --test test/cao.test.mjs
```

The pilot records the checkout base plus a source digest, not a claim that
the base alone contains CAO. Rebuild from this change before replay. For
the historical AW experiment use its recorded revision `655efd31bc8193a4b45124096234def32db7b4dd`:
the current shared Actions scheduler already accounted for CI service
differently before CAO. The original archive and its exact comparator remain
unchanged; do not silently accept new CI-minute counts as historical ones.
