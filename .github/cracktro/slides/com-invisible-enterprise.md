### Two dashboards. One diagnosis. {#com-invisible-enterprise}

#### Notes

illustrative

#### Summary

Choose which synthetic measurement to buy before diagnosing which of two enterprises carries more hidden security debt. Their initial alert, backlog and coverage dashboards are matched; each observation costs credits and investigator time.

#### Keywords

The Invisible Enterprise, security debt, incomplete observability, capture-recapture, independent audit, value of information, partial identification, synthetic study

#### Captions

- Both dashboards show three alerts and the same backlog. Which enterprise is in worse shape?
- An alert count is not an inventory. You have twenty credits and twelve investigator hours; each extra measurement uses both.
- Pick a randomized audit, an independent provider, expanded telemetry, longer retention or verification of closed repairs.
- Your estimate and uncertainty range change as evidence arrives. Will you buy information or commit with what you have?
- Choose A, B or indistinguishable before the ground truth is revealed.
- A measurement can narrow uncertainty without making the hidden state identifiable. Compare its information with its cost.

#### Reading

[
  {"type":"text","text":"This synthetic challenge begins with two dashboards conditioned to show the same reported alert count, observed backlog and recorded coverage. Their hidden active and unverified condition counts differ. The broad range is an assumption envelope, not a calibrated probability interval."},
  {"type":"text","text":"Choose one or more additional measurements within the shared budget: 20 credits and 12 investigator hours. Each measurement has different cost, coverage, delay and source independence. Selection and results are deterministic for the challenge seed."},
  {"type":"text","text":"The table shows only reports from purchased measurements and estimates updated from those observations. No hidden condition count is available before diagnosis. The displayed range is conditional on the synthetic measurement assumptions and does not guarantee coverage."},
  {"type":"text","text":"Commit A, B or Still indistinguishable. Only then does the worker reveal active plus unverified conditions and whether the diagnosis was correct. Reset restarts the same seeded case."},
  {"type":"text","text":"The registered 182-day study compares observation models, estimators, active sampling, security investment and governance under matched seeds. It includes a separate omniscient benchmark. Synthetic results are not risk estimates for actual repositories."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, intervention
narrative-pattern: contrast, reveal
techniques: table, unit-chart
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels, predict-reveal
continuity: After the Security Governor uses delayed reports to ration work, test whether the same dashboard can identify what remains hidden.

#### Evidence

code: public/cracktro/studies/invisible-enterprise-challenge.js
code: src/engine/ecosystem/invisible-enterprise.js
docs: spec/empirical/invisible-enterprise.md
