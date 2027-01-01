# D5: Which review decisions survive aggregation?

**The staffing direction transfers under heavy intake; the size of the
benefit and the full completion ranking do not.** This is a conditional
synthetic comparison of review service. D5 remains open for adoption,
quality and clean delivery. No workplace effect is estimated.

## Matched opportunities

Use the `transfer` point of [Phase 2G.2](../../src/studies/adoption-panels.mjs):
`cross-model-convergence` measurement v1, seeds 950101–950104, all A–D
cells. The letters here **are not** the A–H adoption treatments. Each seed
supplies eight keyed, green, review-ready heads. The first four form the
low intake. One independent reviewer supplies six hours; two supply twelve.
All arrive at Monday 09:00, the only shift closes at 15:00, and the week
closes at hour 168 without a drain. The author is excluded. See the
[convergence protocol](cross-model-convergence.md) for the exact clocks.

| Panel | A | B | C | D |
| --- | --- | --- | --- | --- |
| Admissions | 4 heads, 1 reviewer | 8, 1 | 4, 2 | 8, 2 |
| Size, all 8 heads | mixed, 1 reviewer | small, 1 | mixed, 2 | small, 2 |

Mixed quotes are one or two hours. Size A/C reuse admissions B/D. Size
B/D use the recorded native `small` treatment and replay its eight
one-hour quotes through both aggregate services. Offered demand changes
from 13, 13, 10, 11 hours respectively to eight, with identities,
eligibility and calendars fixed. This changes native PR size too; it is
not a verification-minutes intervention or a claim that real changes can
be shrunk for free. These panels share observations, not independent
replicates. Neither admission nor size is an instrument for adoption.

The [reducer](../../src/studies/adoption-transfer.mjs) accepts verified
Studies trial records, rejects incomplete blocks, checks exact inputs and
qualified receipts as well as digests, and reconstructs service from the
receipts. It does not rerun native towns. Read `observations` for admitted,
started and completed counts, supplied, offered and delivered hours, and
residual demand. Compare:

* Native first verdict (including rejection) versus fully serviced quote.
  Neither implies merge, acceptance or equal scrutiny.
* Unfinished quote hours including partial and unstarted work. Aggregate
  charges proxy inspection, **not** occupied human time.
* Cumulative request-hours from eligibility to first assignment or
  cutoff. The twin's first charge proxies assignment. The portfolio has
  weekly charges only: its `waitingHours` estimate and errors are null.

The [twin](../../src/engine/enterprise-twin.js) pools reviewer capacity
even on a single request. The [portfolio](../../src/engine/campaign-portfolio.js)
shares a weekly team allocation in the ownership queue. Each uses the
[existing service adapter](../../src/engine/convergence-aggregate.js).
Both see the same ordered batch, not realized native dispatch. All quotes
are multiples of the portfolio's quarter-hour quantum. Identical aggregate
counts and remaining hours here are therefore not independent validation.

## Results

Use within-seed differences, including `(D−C)−(B−A)`, then aggregate.
Errors are aggregate minus native. The [paired reducer](../../src/studies/convergence.mjs)
uses 1,000 deterministic whole-seed bootstrap draws and pointwise 95%
intervals with a minimum of four seeds. Margins are 0.25 completions,
0.25 unfinished hours and one cumulative request-hour. Numerical
equivalence requires containment of both signed and absolute error
intervals. Mean ranks include exact ties. Of the six pairwise arm choices,
an agreement or reversal needs a preference beyond the margin in **both**
models with interval support. An interaction is not a seventh choice.
This is a small exploratory screen, not multiplicity-controlled inference.
Native completions were **constant within every arm** across the four
seeds in both panels (`constantArms`). Their point intervals are degenerate:
agreement on that endpoint describes this design and calendar, not
independent sampling support. Changing travel changes that ceiling.

| Panel / endpoint | Native means A, B, C, D | Aggregate means A, B, C, D | Agreements / 6 |
| --- | --- | --- | ---: |
| Admissions / completions | 2, 2, 4, 4 | 4, 4.25, 4, 7.5 | 2 |
| Admissions / unfinished h | 2.34, 8.84, 0, 5.86 | 0, 5.75, 0, 0.50 | 3 |
| Admissions / waiting h | 165.09, 801.09, 4.06, 330.92 | 8, 528.5, 4, 19.5 | 6 |
| Size / completions | 2, 2, 4, 4 | 4.25, 6, 7.5, 8 | 4 |
| Size / unfinished h | 8.84, 5.09, 5.86, 2.17 | 5.75, 2, 0.50, 0 | 4 |
| Size / waiting h | 801.09, 801.09, 330.92, 330.17 | 528.5, 333, 19.5, 14 | 4 |

Waiting rows are twin only. Other rows apply separately to each aggregate.
No interval-supported reversal occurred; remaining choices were inconclusive
or, for portfolio waiting, unsupported. The full ordering matched only
for twin admissions waiting, despite a D error of −311.42 request-hours.

* Adding a reviewer at high intake raised completions by 2 native vs
  3.25 aggregate. At low intake the gains were 2 vs 0. The interaction
  error was **+3.25 [3, 3.75]**; the D level error was **+3.5 [3, 4]**.
* Reducing size raised native completions by zero at either staffing
  level, versus +1.75 and +0.5 aggregate. Interaction error:
  **−1.25 [−1.75, −1]**. For unfinished hours the mean preference between
  smaller work alone and more staff alone flipped: B−C was −0.77
  [−1.96, 0.41] native vs +1.50 [1, 2] aggregate. The native interval
  does not resolve this choice; a mean flip is not a supported reversal.

## Structural limits

The `omitted` probes hold aggregate inputs fixed. Switching only native
reviewers from legacy travel to remote review changed mean completions by
+1.75, +2.5, 0 and +2.5 in A–D. Suppressing preparation changed them by
zero in all four arms **despite recorded bypasses**. Neither switch exists
in the aggregate adapters. An unchanged projection cannot distinguish an
active mechanism with no observed count effect from one that changes
service substantially. Both aggregate intervention effects are unsupported,
not measured zeros. These are reviewer-only probes, not the full native
adoption movement or preparation policies.

The complete enterprise hosts have other output processes: the twin can
sample proposal, acceptance and sustained outcomes, and the portfolio can
validate, reject, adopt and repair campaign work. Those are not matched
opportunities for native delegation, implementation, defect introduction,
test generation, independent verification or economic return. The fixed
projection omits their denominators and feedback. Different upstream
histories can give identical review inputs. A clean-merge interaction or
ranking cannot be recovered by rescaling these counts or matching seeds.
That would require shared upstream tasks, effective intervention exposure,
quality and cost receipts through the same horizon, then separate empirical
and intervention validation.

## Reproduction

```sh
./repotown studies adoption-panels --point transfer --json --out transfer.json
./repotown studies validate transfer.json
./repotown studies run transfer.json --jobs 1
./repotown studies verify RUN_ID
```

Include that verified run in the complete `./repotown studies adoption-panels
--runs ID1,ID2,... --json` reduction. Inspect `admissions`, `size` and
`omitted` in its transfer result. The ordinary convergence results alone
do not include the resized aggregate counterfactual.
