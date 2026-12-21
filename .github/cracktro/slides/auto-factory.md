### The check starts green; Copilot adds one comment, not an approval {#auto-factory}

#### Notes

illustrative

#### Summary

Synthetic pull request #18 already has a green Shortcut checks run, set when the town loads. Pressing Run dispatches the Keyboard review agentic workflow once: Copilot with a shortcut-conflict prompt; add-comment is its only write to the pull request, and repo-memory notes go to the memory/shortcuts branch. The run succeeds, a courier carries the comment across the town, and one comment event lands on #18. The check and the review do not change. A passing check and a workflow comment are different outcomes, and neither approves the pull request.

#### Keywords

agentic workflow, GitHub Actions, check run, safe outputs, add-comment, workflow dispatch, pull request review, Copilot, keyboard shortcut, paused clock

#### Captions

- This pull request's check starts green; the demo set it that way and never runs it. So what is left for a factory to do?
- Run a different kind of factory. Keyboard review gives Copilot a prompt about clashing shortcuts, and its only write to the pull request is a comment.
- Its run just went green. Is the comment on the pull request yet?
- Not yet. It rides a courier and lands a moment later. Follow it across town to the pull request: only the comment count moves; the check stays put.
- So a green check plus one comment event means it's approved?
- No. They're different outcomes, and neither approves. The agent could only comment on the pull request because that's all we allowed. So what lets a factory produce a comment but not a review?

#### Steps

- Run dispatches Keyboard review; the agent starts working while the check stays green.
- The run succeeds; one courier leaves with add-comment for PR #18 and another with a repo-memory note for memory/shortcuts. PR #18 still has no comment.
- The add-comment courier reaches PR #18 in the town and the Comments row changes to one; the Check row is unchanged.
- A green check and a Copilot comment still leave the approval empty: an Approval row appears, empty, because the comment couldn't fill it and the check was green before Run.

#### Reading

[
  {"type":"text","text":"SYNTHETIC recorded run, demo/shortcuts, seed shortcuts, paused clock. The Shortcut checks run is green when the town loads; this demo never executes it. Pressing Run dispatches Keyboard review once; replay the slide to recompute every time live."},
  {"type":"table","caption":"Recorded run · game seconds after Run","columns":["Time","Keyboard review","PR #18 check","PR #18 comments","PR #18 review"],"rows":[
    ["Before","Idle","Success (set at load)","0","None"],
    ["0.0","Dispatched, running","Success","0","None"],
    ["4.5","Succeeded; couriers leave with add-comment for PR #18 and repo-memory for memory/shortcuts","Success","0","None"],
    ["6.1","Succeeded","Success","1 (event only; no text simulated)","None"]
  ]},
  {"type":"text","text":"The engine records the comment as an event on the pull request; it carries no text or verdict and does not approve, request changes or change the check. On GitHub, an agentic workflow's safe-outputs job posts the comment after the agent job finishes; the courier models that handoff. add-comment is its only write to PR #18. At 4.5 the run also sends a separate repo-memory courier toward the memory/shortcuts branch; it is still on its way at 6.1, and its note never touches PR #18."},
  {"type":"table","caption":"Optional configuration · the two simulated factories","columns":["Setting","Shortcut checks: GitHub Actions","Keyboard review: agentic workflow"],"rows":[
    ["Trigger","pull_request, workflow_dispatch","pull_request (dispatched by hand here)"],
    ["Runner or engine","Ubuntu","Copilot"],
    ["Tools","Node.js and npm","GitHub and repo memory"],
    ["Output","Pass or fail","add-comment only on the PR; repo-memory notes on its own branch"],
    ["Permissions","Read contents, 10-minute timeout","Read pull requests and contents, 5-minute timeout"],
    ["Dependencies","Test needs Lint to pass","Repo memory uses the memory/shortcuts branch"]
  ]}
]

#### Visualization

slide-type: diagram
techniques: table, map, timeline
composition: juxtaposed
animation: progressive-reveal
continuity: Answer the band's question with a factory you can run, then ask what lets a factory comment but not review, which the crafting table answers next.

#### Evidence

verified: 1bf837fee6cdf18379bf95af820fdf4c9802464c 2026-12-18
code: src/engine/workflow.js
code: src/engine/world.js
code: src/engine/actions.js
docs: skills/repotown/references/city.md

#### Rank

total: 89.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: 1952c8d4d755
rubric: 1
ranked: 2026-12-18
why: The courier and before-and-after ledger make the delayed comment and unchanged approval memorable, but the two departure callouts converge and exports repeat the takeaway.
fix: Label the two couriers once they visibly separate and trim the repeated export takeaway.

