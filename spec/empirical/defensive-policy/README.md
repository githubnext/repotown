# Defensive capacity refresh · 2026-12-28

Node 26.15.1, simulation revision `84e69f2cb2f0c4764ba1825af7bb616c5176c70e`.
From the repository root, run `npm run build` once, then, for example:

```sh
id=shared-build
node scripts/study.mjs run "$id" --jobs 1 |
  node scripts/defensive-policy.mjs "$id" |
  diff - "spec/empirical/defensive-policy/$id.json"
```

Use any report's filename without `.json` for `id`. The first command runs
the complete catalog recipe. The [second](../../../scripts/defensive-policy.mjs)
checks the arm, configuration, seed and cutoff of every row, then runs only
the extra arms with one worker. They inherit the named `base` policy, seed
order, horizon and any clean twin. No trial drains past cutoff.

Across 672 original trials, the governor and arms-race panels reproduced
the common terminal fields of their historical reports at five decimals;
the marketplace summary reproduced `market-observations.json` byte for byte.
The other three panels matched all archived measurements after converting
worker `-1` to registry `null` for undefined observations. The two human
decision studies use the corrected archives. This checks the main panels,
not the separate forecasts, optimization searches or overload experiments.

The 124 additional trials are **exploratory**, not replacements or held-out
replications. `original` and `extension` give arm means in `metrics` order.
`effects` gives each variant minus its base for the first metric, in seed
order, then the mean and a 95% percentile interval (2,000 paired bootstrap
draws of whole enterprises, seed 7129). No multiplicity adjustment. These
small synthetic samples measure sensitivity to the model's inputs, not
real incident rates, financial returns or evidence of policy equivalence.
