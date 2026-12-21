### Start a check by hand or let the clock do it {#auto-triggers}

#### Notes

illustrative

#### Summary

A manual run and a daily schedule can each open an issue that starts the same event-driven workflow.

#### Keywords

agentic workflows, automation, triggers, workflow_dispatch, schedule, issues, triage, export

#### Captions

- I asked for one spot check. Why did two factories run?
- Your check filed a report. Triage watches for new issues, so it picked up that report and added a comment.
- What if I leave the next check to the clock?
- Advance a day and watch the counts. The daily check takes its turn, and Triage handles that report too.

#### Reading

[
  {"type":"text","text":"The simulated town starts with three idle factories. Run spot check advances half a game day. Advance one day moves the clock without a manual dispatch."},
  {"type":"table","caption":"Completed runs after each turn, starting from Reset","columns":["Factory","Trigger","After Run spot check","Then Advance one day"],"rows":[["Spot check","workflow_dispatch","1","1"],["Daily check","schedule","0","1"],["Triage","issues","1","2"]]},
  {"type":"text","text":"Other simulated events are pull_request (opened), issue_comment, push (merged pull request), pull_request_review and workflow_run (finished check). The slash_command, discussion, discussion_comment and release triggers export but do not fire in town. Those workflows can still run manually."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
code: src/engine/catalog.js
code: src/engine/workflow.js
code: src/engine/economy.js

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 1ab31860434e
rubric: 1
ranked: 2026-12-18
why: Two event inventories and a counter table obscure the second factory's effect.
fix: Use a converging flow diagram and reveal manual and scheduled paths in turn. Title: Start a check two ways; watch both reports reach Triage.

