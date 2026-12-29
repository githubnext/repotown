### How long can the team deliver without you? {#com-organizational-leverage}

#### Notes

illustrative

#### Summary

Count consecutive days when the team delivers tested pull requests without player help. Compare that streak with total deliveries, test results and AI Credits spent.

#### Keywords

organizational leverage, player actions, autonomy, pull requests, testing, automation, delivery streak, AI Credits, matched seeds

#### Captions

- If I stop touching the queue, will my team keep shipping?
- Pick a favorite before we start. The three approaches face the same pull requests, and setting up the team counts as work.
- Does a quiet day count toward my streak?
- Only if the team delivers. A pull request needs a label, a reply, a merge and passing tests on the version that landed.
- So the longest streak wins?
- Look at the rest of the queue first. How many requests made it through, and how many AI Credits would you have left for tomorrow?

#### Reading

[
  {"type":"text","text":"Predict which approach will keep delivering tested pull requests for the most consecutive days without player help. Compare Manual, Automated and Expert on the same synthetic workload."},
  {"type":"text","text":"Step 1 day advances all three workers and the live Expert town. Inspect the town to see the team at work. Finish runs the remaining days. Reset study repeats the same seed. The table shows one worker run per approach, not averages across the full study."},
  {"type":"text","text":"In the matched reference runs, Expert didn’t always save enough player actions to cover setup. Compare that investment with doing each task manually. Even a long hands-off streak doesn’t prove the setup paid for itself."},
  {"type":"text","text":"Compare incoming pull requests with those merged with the required label and reply (Done). Passed counts the subset whose final revision passed tests. Streak is the longest run of days with at least one such team delivery each day and no player actions. Count setup among player actions and check AI Credits spent and left. Few actions alone could mean work sat untouched."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Check what the team can sustain on its own before building automation in the next band.

#### Evidence

code: public/cracktro/studies/organizational-leverage.json
code: public/cracktro/studies/organizational-leverage.js
code: public/cracktro/studies/organization-town.js
docs: spec/empirical/organizational-leverage.md
