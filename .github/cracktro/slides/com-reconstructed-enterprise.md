### A forecast can start right and still go wrong {#com-reconstructed-enterprise}

#### Notes

illustrative

#### Summary

Resume three changes or restart them. Then test a forecast against two repositories that start at the same pace. A model can recover today’s queue and still miss the future cost of maintaining automation.

#### Keywords

The Reconstructed Enterprise, GitHub Actions, runners, queue, approvals, reconstruction accuracy, predictive validity, causal validity, forecast degradation, automation maintenance, delivered value, synthetic study

#### Captions

- We left three changes open. Is that enough to pick up where we left off?
- One check still needs two hours on the only runner. The next check has to wait. But someone already approved the third change.
- What if I just start all three over?
- Predict which run will finish more changes in four hours. Then step one hour. Can a change finish before anyone casts a new vote?
- Suppose we recover that queue perfectly. Can we predict what ships in twelve weeks?
- Choose Forecast. Two synthetic repositories start at the same pace. One has a single automation, the other five. Compare the first week with the last.
- Where did the forecast lose track of the team’s time?
- Choose Diagnose. The forecast leaves out upkeep. Repair tickets compete with product work, and some repairs are still waiting.
- Does that mean removing automation would make a real team faster?
- No. Matching the start tests reconstruction. Predicting later deliveries tests the forecast. To test cause and effect, we need evidence about changing the automation itself.

#### Reading

[
  {"type":"text","text":"The Reconstructed Enterprise starts with three synthetic changes and one GitHub Actions runner. One check has two hours left on the runner, a second check is waiting and the third change already has approval. No new work arrives."},
  {"type":"text","text":"Reconstructed resumes work in progress. Simplified restarts the same three changes from scratch. Predict which will finish more by hour four: Resume, Tie or Restart."},
  {"type":"text","text":"Step 1 hour advances both workers on seed 7. Compare changes finished and still open. New approvals count only votes cast since the start. A change that already had approval can finish without a new vote. Reset starts the workers and town over."},
  {"type":"text","text":"In the live town, choose Dispatch CI to put two jobs on one runner. Step jobs to see which waits. Play enters town and Shift+Esc returns. This separate clock does not drive the table."},
  {"type":"text","text":"Forecast opens a separate recorded synthetic comparison. Two repositories start with identical throughput, staffing and incoming requests. One has a single automation and the other has five. Does one forecast fit both?"},
  {"type":"text","text":"Move the week slider from 0 to 12. Compare product tasks finished this week with total delivered value. Each finished product task counts for ten points. A positive gap means the forecast promised more points than the repository delivered."},
  {"type":"text","text":"Diagnose opens week 12 and reveals what the forecast leaves out. Automations need maintenance. Upkeep tickets compete with product work for the same team. Compare total tickets received with hours of upkeep still outstanding. Move back to see when the forecast first missed."},
  {"type":"text","text":"Reconstruction accuracy asks whether the starting state matches the evidence. Predictive validity asks whether forecasts match later outcomes the model never saw. Causal validity asks whether changing the automation would change delivery. This synthetic comparison cannot establish that effect in a real repository."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Recover the work already on the runner, then look for work the forecast never put on the queue.

#### Evidence

code: public/cracktro/studies/reconstructed-enterprise.json
code: public/cracktro/studies/reconstructed-enterprise.js
code: public/cracktro/studies/continuation-model.js
code: public/adequacy-demo.json
docs: spec/empirical/reconstructed-enterprise.md
