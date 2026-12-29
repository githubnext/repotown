# When distrust and delegation coexist

**Exploratory simulation, not a survey or a fitted model.** In the useful,
cheap-to-check arm, all four authors in each of 12 towns delegated voluntarily
more than once while ending with distrust of at least .60. In a different
experiment, enthusiastic reliance on an unreliable producer increased both
delivery volume and defective merges. The experiment does **not** establish
that more delegation reduced net benefit.

[Research](ai-trust-research.md) · [assumptions and measures](ai-trust-parameters.md)
· [ODD](ai-trust-odd.md) · [design](../../public/cracktro/studies/ai-trust-design.json)
· [archived town observations](../experiments/2026-12-21-ai-trust.json)
· [interactive illustration](https://githubnext.github.io/repotown/cracktro/#com-ai-trust)

## Matched rerun (28 December 2026)

**High distrust still coexisted with repeated use.** At revision
`84e69f2cb2f0c4764ba1825af7bb616c5176c70e` (Node 26.15.1), the original
pilot again selected 12 towns. The [new observations](../experiments/2026-12-28-ai-trust.json)
cover all 37 arms on seeds 1101–1112, not a new independent sample.
The four-day interactive example is not the 444-run, ten-day panel.

In E1 mean delegation rose from .086 to .914 (.924 historically) and
mean distrust ended at .845 in the combined arm. All 48 authors there
still met the repeat-use/high-distrust criterion. In E5 defective merges
rose from 2.67 to 11.33, but so did total merges (11 to 24); the net
difference of +7.75 [−26.83, 43.48] does not establish a benefit or loss.

Selected paired changes on the original endpoints, with the same
pointwise 95% intervals as below (no multiplicity adjustment):

| Contrast | Endpoint | Change [95% interval] |
| --- | --- | ---: |
| E1 useful and cheap vs low | Delegation rate | +.828 [.798, .853] |
| E2 late vs early failure | Delegation rate | +.033 [−.009, .070] |
| E3 perceived vs no control | Escapes | +3.33 [1.83, 4.75] |
| E4 long and thorough vs short and weak | Escapes | −4.75 [−5.92, −3.67] |
| E5 excessive vs skeptical | Defective merges | +8.67 [7.00, 10.75] |
| E6 independent review vs no intervention | Post-report use | +.268 [.241, .298] |
| E7 bridges vs isolation | Additional adopters | 0 [0, 0] |
| E8 mandate vs optional | Voluntary use after withdrawal | +.043 [−.015, .108] |
| E9 task-specific vs pooled | Test delegation rate | +.402 [.282, .519] |
| E10 four sessions vs one | Waiting reviews | +.92 [−4.08, 5.67] |
| M task-specific vs M0 | Delegation rate | +.133 [.081, .182] |
| S higher failure weight vs task-specific | Trust | −.090 [−.099, −.082] |

Run all 27 contrasts or recompute them from the new record:

```sh
npm run build
node scripts/ai-trust-study.mjs --jobs 1
node scripts/ai-trust-study.mjs --read spec/experiments/2026-12-28-ai-trust.json
```

## Reviewer capacity sensitivity (28 December 2026)

For a new E10 comparison, hold the four-session `fleet` policy fixed
and increase the reviewer/repair pool from two to four. Keep the 96
arrivals, two runners, 120-minute verification setting, weekly budget
and ten-day cutoff. This changes the roster and its skill mix, not just
available minutes. It does not estimate the effect of a faster AI.

**Review capacity moved the queue more than session capacity here.**
At two reviewers, raising sessions from one to four changed waiting
reviews by +0.92 [−4.08, 5.67]. At four sessions, adding two reviewers
reduced the queue from 56.25 to 46.33 (−9.92 [−14.67, −5.33]) and
raised merges from 9.67 to 19.83 (+10.17 [8.50, 11.75]). Defective
merges also increased from 2.25 to 4.58. Review effort rose by 30.09
hours and gross value by 78.33, but modeled net changed by −18.70
[−55.78, 15.03]. More output is not evidence of a net gain. These
are separate contrasts, not a factorial estimate of their interaction.

After `npm run build`, use the same 12 seeds and analysis as E10:

```sh
node - <<'JS'
import { runTrials } from "./scripts/study.mjs";
import { bootstrap, mean } from "./scripts/policy/statistics.mjs";
const url = new URL("./public/cracktro/studies/ai-trust.json", import.meta.url);
const seeds = Array.from({ length: 12 }, (_, i) => 1101 + i);
const arms = { two: { policy: "fleet", reviewers: 2 }, four: { policy: "fleet", reviewers: 4 } };
const rows = await runTrials({ model: "./ai-trust.js", steps: 10, seeds, arms }, url, 1);
for (const key of ["backlog", "merges", "defective", "reviewHours", "value", "net"]) {
  const [two, four] = Object.keys(arms).map(arm => seeds.map(seed =>
    JSON.parse(rows.find(r => r.arm === arm && r.seed === seed).state.metrics)[key]));
  const delta = four.map((v, i) => v - two[i]);
  console.log(key, mean(two), mean(four), mean(delta), bootstrap(delta, "ai-trust-pairs-v1", 2000));
}
JS
```

## Historical design and uncertainty (21 December 2026)

Source `c542e8f18419257f42cd3e519e30e476d77972de`, Node v26.13.1. Each
ten-day town started Monday 09:00. Four authors in two teams received
one issue per workday (three in E10); two other developers could review
and repair. No drain period. Matched seeds give the same skills, arrival
times and task mix, **not** the same submitted PRs. Eligibility, submission
order, subsequent quality draws, exposure and learning can diverge.

The four E1 pilot differences (seeds 701–704) were .844, .781, .714 and
.900, sample SD .0802. For a target .10 half-width on this fraction,
`ceil(1.96² × SD² / .10²)` gave 3, so the planned 12–32 bound selected 12.
The pilot did not enter the estimates. The panel has **12 independent town
seeds (1101–1112), 37 arms, 444 runs**, not 444 independent replicates.
Seed 7 in the four-day demonstration is excluded. The pilot does not power
other endpoints, especially uncommon or censored outcomes.

Below, differences are treatment minus named reference, averaged over
matched towns. Intervals are pointwise 95% percentile bootstrap intervals
(2,000 draws, `ai-trust-pairs-v1`), resampling whole paired towns with
their developers and teams intact. Rates are means of town rates, not
pooled counts. Use 12 complete pairs unless otherwise noted. The analysis
command reports n, missing pairs, SD, quartiles and interval for every
planned contrast. Null is zero mean difference. A zero or opposing estimate
does not support a directional prediction; intervals crossing zero leave
the sign unresolved. These are 27 exploratory contrasts with multiple
endpoints, **not** multiplicity-adjusted tests. No significance screen,
selection of a winning policy or confirmatory claim. A follow-up would
need fresh towns, specified primary outcomes and multiplicity control.

## Historical contrasts

### E1. High distrust, different costs and benefits

Common initial distrust .85 before individual variation. Compare perceived
usefulness .25 vs .95 and 120 vs 15 productive review minutes per size unit.

| Arm | Delegations / eligible decisions (pooled) | Mean delegation rate | Change vs low [95% interval] | Final mean distrust | Mean verified delegations |
| --- | ---: | ---: | ---: | ---: | ---: |
| Low usefulness, long review | 31 / 354 | .086 | reference | .836 | 1.08 |
| Useful only | 159 / 384 | .414 | +.328 [.290, .361] | .842 | 5.42 |
| Cheap review only | 160 / 384 | .417 | +.330 [.291, .370] | .843 | 8.58 |
| Both | 355 / 384 | .924 | +.838 [.824, .851] | .848 | 17.00 |

For both changes together the paired difference had SD .026 and quartiles
.822, .842, .849. Town mean distrust ranged .810–.893. All 48 authors
in this arm met the repeat-use/high-distrust definition. This is not the
prevalence of a psychological type. Submitted personal coding fell from
8,385 to 855 productive minutes per town; mean verification pay rose from
2.92 to 41.83 coins, and open PRs from 13.17 to 15.58. The time difference
is not time saved on identical delivered changes.

### E2–E4. Timing, perceived agency and real review

| Contrast | Mean paired effect [95% interval] | Interpretation |
| --- | --- | --- |
| E2 late vs early benchmark failure | Delegation +.033 [−.003, .068]; day-7 retention −.073 [−.313, .146] (8 pairs) | Order alone did not resolve the sign. Each sequence contained two passes and one failure; actual PR success was not fixed. |
| E3 perceived vs no control | Delegation +.219 [.177, .260]; escaped defects +3.33 [1.83, 4.83] | Higher perceived agency did not add a gate. More exposure can also produce more escapes. |
| E3 draft and human gate vs no control | Delegation +.708 [.670, .747]; escapes 0 [−1.08, 1.17]; value +6.67 [−12.50, 32.50] | Bundles perceived agency, draft handoff and a human gate; not an isolated effect of editing or reversal. |
| E4 120 vs 15 min, low thoroughness | Escapes −3.00 [−4.33, −1.33]; review hours +24.15 [18.53, 30.09]; value −36.67 [−55.83, −15.83] | Delegation fell .523; fewer escapes do not imply a better detector. |
| E4 higher thoroughness, 15 min | Escapes −3.58 [−5.00, −2.25]; backlog +2.83 [1.58, 4.25]; value −.83 [−15, 15] | Detection can redirect effort to repair and another review. |
| E4 both vs short, low thoroughness | Escapes −4.92 [−6.25, −3.67]; payroll +49.92 [33.25, 66.50]; net −41.78 [−69.42, −12.50] | Mean open pulls rose from 13.83 to 16.75. |

E4 independently sets review time and search thoroughness (35 vs 200);
realized detection still depends on time, skill and change size. Across
the four rows of the factorial design (short/weak, long/weak, short/strong,
long/strong), there were respectively 207, 132, 172 and 122 merges. These
are total organizational outcomes, not conditional per-PR effects.

### E5. What did excessive reliance cost?

Hold Copilot's quality mean at 40 with no human gate. Shift initial
trust/distrust from .25/.85 to .95/.05. Delegation increased .705
[.646, .764]. Defective merges rose from 2.75 to 10.83 per town, **+8.08
[6.67, 9.67]**, SD 2.71, quartiles 6, 7 and 10. Outstanding debt rose
from 43.25 to 206.67 minutes, **+163.42 [113.75, 214.67]**. Merges also
rose by 13.50 [11.33, 15.83]. The net score difference, +19.70
[−21.70, 60.10], depends on the illustrative incident cost and does not
price remaining debt. This is evidence of a quality cost, not an estimate
of economic harm in software companies.

First verdicts on submitted agent heads, pooled to show actual denominators:

| Arm | Accepted correct | Accepted incorrect | Rejected correct | Rejected incorrect | Unknown | Missing verdict |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| E5 skeptical | 4 | 6 | 0 | 0 | 0 | 4 |
| E5 excessive | 84 | 74 | 0 | 0 | 0 | 127 |
| E4 short/weak | 117 | 46 | 0 | 4 | 0 | 133 |
| E4 short/strong | 111 | 20 | 0 | 26 | 0 | 137 |

In E4 short/strong, appropriate acceptance was 111/111, underreliance
0/111, overreliance 20/46 and appropriate rejection 26/46. In E5 acceptance
comes from merges, not independent judgments. Incorrect acceptance increased
by 5.67 [4.17, 7.17] per town, but *conditional* acceptance was already
100% among observed incorrect verdicts in both arms. Missingness is
informative: an original head may still be waiting or may have been
superseded before a verdict. The detector does not manufacture false
positives; zero rejection of correct work is structural here. Relative
reliance is undefined throughout: no conflicting unaided decision was
recorded. No correctness was assigned to tasks never delegated.

### E6. Recovery after an API rollback report

All four authors receive a named synthetic report at hour 24. The
interventions at hour 48 supply a benchmark pass, a remediation report
or an unannounced quality upgrade. The optional extra review route is
instead available **from the start**, so this is a policy comparison,
not a pure post-shock treatment.

| Arm | Voluntary rate after report | Difference vs no intervention [95% interval] | Hours to next use, observed only | No return by cutoff / 48 |
| --- | ---: | ---: | ---: | ---: |
| No intervention | .273 | reference | 54.68 | 7 |
| Benchmark pass | .309 | +.036 [.013, .061] | 52.35 | 6 |
| Independent review available | .530 | +.257 [.225, .292] | 14.02 | 0 |
| Remediation report | .273 | 0 [0, 0] | 54.68 | 7 |
| Better producer | .278 | +.005 [−.002, .015] | 54.68 | 7 |

A remediation report raised mean trust .026 [.026, .027] without changing
post-report use. Recovery here means voluntary use in **any** domain,
not restoration of API beliefs. Times average observed returns within a
town and then across towns; they are not survival-adjusted. For E2, 0/48
early and 1/48 late observations were right-censored for recovery; 22/48
and 37/48 respectively lacked day-7 retention follow-up or a qualifying
opportunity. All 30- and 90-day retention outcomes are unobservable here.

### E7–E10. Diffusion, mandates, task scope and capacity

- **E7:** all three non-seed authors used AI in every arm, including
  isolation: change 0 [0, 0]. One developer received onboarding, not
  exclusive access. Adding team contact raised indirect failure reports
  by 9.42 [7.50, 11.84] per town; cross-team ties raised them by 15.92
  [13.00, 19.33]. The absolute gap between team mean delegation counts
  changed −.125 [−.292, .042] and 0 [−.25, .25]. Exposure spread; the
  ceiling prevents evidence of adoption contagion.
- **E8:** the three-day mandate accounted for 11.83 delegations per town.
  Overall use increased .104 [.063, .146] and verification payroll rose
  5.83 [1.67, 10.34] coins. After withdrawal, voluntary delegation changed
  only +.026 [−.029, .086]; defective merges +.17 [−.92, 1.25]. Compliance
  is not a measure of acceptance.
- **E9:** after the API report, separating domains rather than pooling
  raised test-domain delegation .367 [.261, .472] and database delegation
  .303 [.193, .422]. Half transfer from API to database left the test
  difference at .371 [.274, .470] but reduced the database difference
  to .024 [−.063, .109]. The choice of related tasks is an assumption.
- **E10:** with 96 issue arrivals and two reviewers, one, two and four
  sessions per author produced 60.00, 59.25 and 63.58 delegations and
  55.50, 55.75 and 57.08 waiting reviews at cutoff. Four vs one raised
  review hours 5.21 [.30, 10.16]. The backlog difference was +1.58
  [−3.00, 6.17], SD 8.44, quartiles −5.25, 3 and 7.75. Value increased
  3.33 [−15, 21.67] for two vs one and 13.33 [−5, 31.67] for four vs
  one. Queues are large already at one session. **No precise capacity
  threshold or nonpositive marginal value was identified.**

## Historical comparison: is the added psychology necessary?

Use the same rollback report, workload, review budget and human gate.
M0 is a policy-matched nonlearning control, not an estimate of human behavior.

| Model | Mean use | Use difference vs M0 [95% interval] | Mean value | Overreliance difference vs M0 [pairs] |
| --- | ---: | --- | ---: | --- |
| M0 ordinary scoring | .393 | reference | 89.17 | reference |
| M1 single pooled expectation | .433 | +.040 [0, .068] | 104.17 | −.032 [10] |
| M2 two pooled expectations | .350 | −.044 [−.106, .017] | 107.50 | −.282 [11] |
| M3 task-specific | .529 | +.135 [.081, .188] | 96.67 | +.020 [11] |
| M4 plus contact | .521 | +.128 [.078, .169] | 103.33 | −.056 [11] |

Missing overreliance pairs lack incorrect verdicts in at least one arm.
M3 and M4 had similar use; the added social mechanism was not needed to
produce sustained delegation in these towns. A two-day half-life instead
of no forgetting shifted M3 trust +.084 [.071, .097] and use +.026
[0, .052]. Raising `alphaFailure` from .45 to .85 shifted trust −.091
[−.099, −.082] and use −.043 [−.054, −.031]. Such sensitivity is not a
validation of the encoded directions. With no held-out human decisions,
none of these models can claim superior predictive fit. In particular,
the social ceiling, absent false alarms, short follow-up, synthetic coin
values and stipulations about perceived protection limit generalization.

## Reproduce

From the source checkout, use the build for the revision being tested.
`--read` needs no simulation; `replay` compares every archived observation
to the current implementation. Generic `experiments show` uses its own
single reference; use the study-specific command for the planned contrasts.

```sh
npm run build
node scripts/ai-trust-study.mjs --read spec/experiments/2026-12-21-ai-trust.json
node scripts/experiments.mjs replay 2026-12-28-ai-trust
node scripts/study.mjs public/cracktro/studies/ai-trust.json --jobs 1
```

For a new collection, commit the source first, build, then use
`node scripts/ai-trust-study.mjs --record YYYY-MM-DD-new-slug --jobs 2`
with a fresh dated ID. Do not replace prior observations.
