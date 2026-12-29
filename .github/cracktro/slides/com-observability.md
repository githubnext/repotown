### A page is not a recovery {#com-observability}

#### Notes

illustrative

#### Summary

Compare three ways to collect evidence about the same service incident. Let the team respond, then check failures and spend rather than counting pages alone.

#### Keywords

observability, production, traces, sampling, telemetry, incident, alerts, recovery, matched experiments

#### Captions

- The pager went off. Did we save anyone's request?
- First, leave the team in observation mode. You can collect different clues about exactly the same failures.
- What changes if the team can act?
- Replay that incident with a response policy. Look for fewer failed requests, then check what collecting those clues cost.
- Can I use one replay to choose a policy?
- No. Inspect the matched seeds in the study. Even those are synthetic incidents, not a forecast for your service.

#### Reading

[
  {"type":"text","text":"Predict which collection policy will produce the most alerts. Step the workers forward or run eight simulated hours. In passive mode, the team observes but cannot act. Switch to closed loop to replay the same seed with a response policy."},
  {"type":"text","text":"Compare the observed error rate with the service's actual error rate. Check pages, failed requests and collection spend. The separate live town illustrates the dashboard, not the worker trial."},
  {"type":"text","text":"Across eight matched synthetic incidents with response enabled, targeted collection averaged 693.5 fewer failed requests than minimal collection in eight hours (95% paired interval: 683 to 704 fewer). In a separate dependency fault test, the service recovered under minimal collection even though the team never identified the cause correctly."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, map
composition: juxtaposed
animation: progressive-reveal

#### Evidence

code: public/cracktro/studies/observability.js
code: public/cracktro/studies/observability.json
code: src/engine/observability-trial.js
docs: spec/empirical/observability.md
