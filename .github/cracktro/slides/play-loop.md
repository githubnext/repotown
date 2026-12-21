### One issue becomes a merged pull request through stages you can watch and steer {#play-loop}

#### Notes

illustrative

#### Summary

The player assigns an issue to Copilot or lets a resident claim it, then chooses who reviews the pull request. By default, the town merges after approval if checks pass or none are reported.

#### Keywords

gameplay loop, issue to merge, assign to Copilot, coding agent, draft pull request, CI checks, code review, approval, auto-merge, Code an open issue, Review open PRs, Repair findings, edit issue, paused clock, step through

#### Captions

- Walk me through one piece of work, start to finish. Where does it begin?
- With an issue staked out as an empty plot. You hand it to Copilot, or let a resident's playbook claim it, and someone walks over to start.
- Then the pull request starts going up as a building?
- Yes. Copilot opens a draft and marks it ready, or Ada edits simulated files on a branch and opens a pull request. This town has no pull request workflow, so a resident can review without waiting for CI.
- And who presses merge?
- Nobody has to. By default, checks must pass if present. Once a resident approves here, the pull request merges, the issue closes and the building lights up.

#### Reading


[
  {"type":"text","text":"A synthetic town with one open issue and two residents on a paused clock. Each step runs simulated time until the next stage of the loop and selects the item involved. Two variants: the player assigns the issue to Copilot, or a resident's Code playbook claims it."},
  {"type":"table","caption":"Stages of the loop and the player's move","columns":["Stage","What the town shows","Player's move"],"rows":[["Issue","A zoned plot: planned work","File issues with I or a free lot's build menu"],["Assign","Copilot's coding agent, or a resident, walks to the plot","Edit issue and set the assignee to Copilot, or give a resident the Code an open issue playbook"],["Build","Copilot opens a draft, or Ada edits simulated files on a branch and opens a pull request linked to #7","Select it to follow progress; comment on the issue"],["Checks","The PR is open for review. By default, checks must pass if present. This town has no PR workflow.","On failure, enable Investigate failing PRs or Repair findings"],["Review","A resident arrives at the construction to review the PR","Choose reviewers with the Review open PRs playbook"],["Merge","After approval the PR merges, closes #7 and lights up the building","Automatic in this synthetic town; a Merge button exists only for a live repository"]]},
  {"type":"text","text":"In this synthetic town, merging closes linked issue #7 as completed but does not ship a release."}
]

#### Evidence

verified: 3b008ec48f019377230ba559a3e97340ac3dcc0a 2026-12-13
code: src/engine/actions.js
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/manifest.js
code: src/engine/issue-form.js
code: src/engine/view.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 95.5
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: f5e64131162a
rubric: 1
ranked: 2026-12-18
why: The lit building pays off the loop; narration explains why this town merges without CI.
fix: Spotlight one player decision per stage in the process diagram. Title: Assign an issue and watch it become a building.

