### Who should pick the next task? {#com-cost-of-automation}

#### Notes

illustrative

#### Summary

Give a central Repo Assist and independent repository automation the same AI Credits and runners. Compare the value they deliver, then check what happens to the review queue and to human pull requests.

#### Keywords

The Cost of Automation, Repo Assist, centralized automation, local automation, Evidence, AI Credits, runners, review queue, human pull requests, synthetic study

#### Captions

- A runner just freed up. Which repository gets the next job?
- Local automation acts in each repository. Repo Assist can rank repositories using clues like blocked pull requests. Which approach do you think will deliver more value?
- Can I give Repo Assist an extra runner?
- Keep the runners and AI Credits the same. Step six hours at a time and watch the proposals arrive.
- If we get more pull requests, have we saved the team time?
- Someone still has to review them. Watch the developers in town. Then check how much human work landed in each simulation, even after automation stopped.

#### Reading

[
  {"type":"text","text":"The Cost of Automation is a synthetic comparison. Local automation acts independently in each repository. The Evidence policy lets a central Repo Assist rank work across repositories. Both have the same AI Credits and runners."},
  {"type":"text","text":"Predict which policy will deliver more value by hour 96, or pick a tie. Step advances both workers by six hours on seed 41. Run continues to the end. Stop pauses the pair, Rerun repeats it and Reset clears your prediction and restarts the town."},
  {"type":"text","text":"The first 12 hours warm up the workload. Automation runs from hour 12 to hour 72. Follow the review queue for another 24 hours of recovery. Compare the value delivered and credits spent with how many human pull requests merged. A proposal is not a merge."},
  {"type":"text","text":"The live town has its own clock. Two developers start with eight Copilot pull requests to review. Choose Play to inspect a proposal and Shift+Esc to return. The town illustrates the work of reviewing, not the numbers in the table."},
  {"type":"text","text":"A separate comparison cut the runner pool from two to one on the same pilot workloads. Both policies spent much longer waiting for checks. The small average lead in net value switched sides, but neither policy showed a reliable advantage."},
  {"type":"text","text":"This one seed is an illustration, not a study estimate. Open The Cost of Automation in Studies to run the other policies. The study design in spec/empirical/cost-of-automation.md documents the assumptions and limits."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, intervention
narrative-pattern: contrast
techniques: table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After comparing shared and isolated runners, hold the runner supply fixed and change who decides where to send work.

#### Evidence

code: public/cracktro/studies/cost-of-automation.json
code: public/cracktro/studies/cost-of-automation.js
code: public/cracktro/studies/review-town.js
code: src/engine/repo-assist.js
docs: spec/empirical/cost-of-automation.md
