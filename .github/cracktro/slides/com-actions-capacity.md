### Twice the runners, half the backlog? {#com-actions-capacity}

#### Notes

illustrative

#### Summary

Dispatch three Pinball CI jobs onto two runners. Then double the Linux runners for eight synthetic repositories and compare unfinished workflow runs, job waits and spending at the same cutoff.

#### Keywords

GitHub Actions, runners, CI, workflow dispatch, jobs, capacity, backlog, queue time, cost, matched seeds

#### Captions

- The pinball team just added a bonus round. Can we check the code, build the game and run the tests all at once?
- Dispatch Pinball CI. Each runner takes one job. Step the town to see which job has to wait for a free runner.
- What if eight repositories shared the machines? Would twice as many runners cut the backlog in half?
- Try the two pools on the same stream of work. Count unfinished runs after two hours, then check what the extra capacity cost.
- Can I just compare how long jobs waited?
- That clock only tells us about jobs that started. A job still waiting at the cutoff is missing from that statistic.

#### Reading

[
  {"type":"text","text":"Live town: Dispatch CI in demo/pinball, then step the jobs. Lint, build and test are independent, but only two runners can work at once. This playable illustration has its own clock and never supplies the table."},
  {"type":"text","text":"Synthetic worker rerun: Will four Linux runners leave at most half as many runs unfinished as two? Step 30 minutes or finish two hours on seed 41. Eight repositories share each pool. Incoming work averages 31 events per half hour. Both arms also have a dedicated GPU runner. Reset study starts over."},
  {"type":"text","text":"Backlog counts unfinished workflow runs, not individual jobs. The 95th percentile wait covers only jobs that started. Runner costs use synthetic prices and exclude the separate inference charge. Utilization includes the GPU runner."},
  {"type":"text","text":"Separate recorded forecast: Around four Linux runners, the estimated mean change was −31.9 unfinished runs per additional runner after two hours (6 randomized blocks, block-normal 95% interval −44.9 to −18.9). This local estimate is not the two-versus-four rerun or GitHub production data."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, map
composition: juxtaposed
animation: progressive-reveal
continuity: After the retry storm, hold incoming work fixed and change how many jobs can run at once.

#### Evidence

code: public/cracktro/studies/actions-capacity.js
code: public/cracktro/studies/actions-capacity.json
code: public/cracktro/studies/actions-workload.js
code: spec/empirical/actions-forecast.json
docs: spec/empirical/actions.md
docs: spec/empirical/actions-validation.md
