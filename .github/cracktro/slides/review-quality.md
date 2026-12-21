### Do two workflow reviews mean fewer weak merges? {#review-quality}

#### Notes

illustrative

#### Summary

Two matched synthetic towns file the same 32 issues on one shared clock. Only Town B adds two review workflows, so each of its pull requests gets two review comments before a human approves and merges it.

#### Keywords

agentic workflow, pull_request trigger, safe outputs, review comment, human review, matched towns, shared seed, floor health, merged quality, modeling assumption

#### Captions

- Same residents, same issues, same clock. Town B just adds two review workflows. Does that really change what gets merged?
- It can. Every B pull request waits for a Code review comment and a Tests review comment before its human reviewer approves it.
- Hold on. Does a workflow comment approve the pull request, or fix it?
- Neither. It's only a comment. We assume the author answers a comment on a weak pull request with one repair attempt.
- So the gain comes from that assumption, not from evidence?
- Right, it's illustrative. And when a workflow run fails, nothing posts until the reviewer re-runs it.
- Watch the peak: B's average merged quality ends higher and fewer of its pull requests merge below 85.

#### Reading

[
  {"type":"text","text":"ILLUSTRATIVE. Two synthetic RepoTown towns share one seed: eight teams of four Mona and Ducky residents, 32 issues, the same authors, reviewers and a schedule on one paused clock that the slide advances for both towns together."},
  {"type":"table","caption":"What differs between the towns","columns":["Step","Town A","Town B"],"rows":[["Issue filed","A teammate files it","Same"],["Draft opened","The author drafts and marks it ready","Same; the pull_request event starts Code review and Tests review"],["Workflow output","None","Two review comments, one from each workflow; a failed run posts nothing and the reviewer re-runs it"],["Final review","Below 85: the reviewer asks for changes and the author repairs once; then approve and merge","Same, but only after both workflow comments arrive"]]},
  {"type":"text","text":"Modeling assumption, not measured evidence: when a workflow comment lands on a pull request below 85, its author makes one repair attempt, keeping the better of the old and new health draw. A workflow comment is never an approval or a repair. Repairs consume later random draws, so the slide also shows first-draft quality for both towns. Metrics: average merged quality, merged pull requests below 85, issues filed, pull requests merged, workflow comments and failed runs re-run. In the recorded run both towns merge all 32; Town B averages 88.4 against 83.0 and merges 10 below 85 against 16."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast, accumulation
techniques: strip-plot, dot-plot, map, flow-diagram
composition: juxtaposed
animation: playhead
devices: highlight, annotation, reference-line
continuity: follows the second-reviewer quorum in #auto-mixed with workflow reviewers before the human one

#### Evidence

docs: spec/review-simulation.md
docs: skills/repotown/references/city.md
code: src/engine/workflow.js
code: src/engine/quality.js
code: src/engine/world.js

#### Rank

total: 87.9
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 2, voice 3, memorability 2
fingerprint: 6e2d0f53869a
rubric: 1
ranked: 2026-12-18
why: Matched towns establish the comparison; first dots teach the 85 threshold, later merges build the distributions and 12 versus 5 lands before Restart. The first contrast doesn't establish repair causality, and the chart says ILLUSTRATIVE, not SYNTHETIC.
fix: Mark the first contrast as one merge per town, then spotlight the final counts under SYNTHETIC · ONE SEED. Title: Town B merges fewer weak PRs when the model assumes one repair attempt.

