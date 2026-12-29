### What happens if we restart all three changes? {#com-reconstructed-enterprise}

#### Notes

illustrative

#### Summary

Three open changes can hide a busy runner, a waiting check and an approval. Resume work or restart it from scratch, then compare how many changes finish by the same deadline.

#### Keywords

The Reconstructed Enterprise, GitHub Actions, runners, queue, approvals, work in progress, reconstruction, synthetic study

#### Captions

- We left three changes open. Is that enough to pick up where we left off?
- One check still needs two hours on the only runner. The next check has to wait. But someone already approved the third change.
- What if I just start all three over?
- Predict which run will finish more changes in four hours. Then step one hour. Can a change finish before anyone casts a new vote?
- Can I watch those two checks compete for the runner?
- Dispatch two jobs in the live town. It has its own clock. The table comes from the paired simulation, not the town or a real forecast.

#### Reading

[
  {"type":"text","text":"The Reconstructed Enterprise starts with three synthetic changes and one GitHub Actions runner. One check has two hours left on the runner, a second check is waiting and the third change already has approval. No new work arrives."},
  {"type":"text","text":"Reconstructed resumes work in progress. Simplified restarts the same three changes from scratch. Predict which will finish more by hour four: Resume, Tie or Restart."},
  {"type":"text","text":"Step 1 hour advances both workers on seed 7. Compare changes finished and still open. New approvals count only votes cast since the start. A change that already had approval can finish without a new vote. Reset starts the workers and town over."},
  {"type":"text","text":"In the live town, choose Dispatch CI to put two jobs on one runner. Step jobs to see which waits. Play enters town and Shift+Esc returns. This separate clock does not drive the table."},
  {"type":"text","text":"This is one synthetic example, not a forecast. Open the reconstruction dashboard in Studies to examine forecasts separately."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast
techniques: table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After asking who supplied the runners, ask what work they already hold when the simulation starts.

#### Evidence

code: public/cracktro/studies/reconstructed-enterprise.json
code: public/cracktro/studies/reconstructed-enterprise.js
code: public/cracktro/studies/continuation-model.js
docs: spec/empirical/reconstructed-enterprise.md
