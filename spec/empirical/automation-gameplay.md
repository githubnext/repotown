# Automation gameplay calibration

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
