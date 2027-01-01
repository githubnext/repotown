# Phase 2G.3b — structural falsification

The [#644 receipt](fixtures/agent-adoption-calibration-v1.json) at
`9ee952b43349a63605895b5f74e81634aea0267b` is the historical control
(file SHA-256 `fcc80509060ce5db1aeff09672eb10388699eb27612364f68c7b4a7775ffed5f`).
All its observations, **including** seeds 830101–4, are development data.
Neither replay nor a new treatment on these towns restores independence.

## Pre-analysis contract

* Reapply the frozen five-point synthetic population, not inference, to the
  paired E−A, F−B, G−C and H−D staffing changes. Keep the original six
  endpoints and count a miss if either target town falls outside the
  predictive interval. Report signed residuals in native units; don't pool
  hours with counts. Preserve failed forecasts and zero uptake.
* Reuse the full seven-hazard, two-quote factorial and whole-town bootstrap.
  Compare four daily batches of four to 4/8/0/4, moving the third batch
  forward without changing its owners, domains, regions or order. This tests
  **timing pressure**, not increased total demand. Keep ties, all crossings
  and absent crossings. No interpolation or recalibration.
* Compare downstream rankings only on the identical fixed review ledger.
  A public PR opening is not task intake. A detectable seeded fault is not
  an independent field detection. A replayed training trace is not a forecast.
* No history matching or ABC-SMC until structural falsifiers pass and
  compatible independent evidence exists. Never fill an empty feasible
  set with a least-bad parameter vector.
