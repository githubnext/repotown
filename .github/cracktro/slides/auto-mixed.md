### Give the factory’s fix a second reviewer {#auto-mixed}

#### Notes

illustrative

#### Summary

A factory can open a pull request, but this town needs two residents to approve it before it can merge.

#### Keywords

agentic workflow, issue event, safe outputs, review playbook, staffing, quorum, adoption, Value, issue closure

#### Captions

- Platform three is missing from the map. Who picks up my report?
- Map repair sends over a proposed fix. Open the pull request and check what happened after Jo reviewed it.
- Jo approved, but that’s only one vote. Would another day help?
- Try it. Jo only gets one vote, so give Sam a turn with the same playbook.
- Now that it merged, what happened to my report?
- The merge closed it. Inspect the issue now, then advance a day. Its lot disappears, but the pull request stays.

#### Reading

[
  {"type":"text","text":"In this simulated town, filing “Station map hides platform 3” starts Map repair. Its courier delivers a linked pull request. No CI checks are configured. Only Jo starts with the review playbook."},
  {"type":"table","caption":"Review decisions in this scenario","columns":["Action","Approvals","Pull request","Value"],"rows":[["Deliver pull request","0 of 2","Open",0],["Advance one day","Jo: 1 of 2","Open",0],["Wait another day","Jo: 1 of 2","Open",0],["Assign Sam and advance one day","Jo and Sam: 2 of 2","Merged",10]]},
  {"type":"text","text":"The merge closes the linked issue as completed. Inspect the report before advancing another day. Closed issue lots expire one game day after closure by default (closedIssueRetentionDays). The merged pull request remains available for inspection."}
]

#### Evidence

verified: 58eb61f6fc969b907a3f39fdbfd06f89881addd9 2026-12-13
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/economy.js
code: src/engine/world.js
code: src/engine/model.js

#### Rank

total: 78.8
scores: thesis 2, arc 3, focus 2, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: b72973bbd637
rubric: 1
ranked: 2026-12-18
why: Waiting is a false lead and assigning Sam demonstrates the rule; the lot disappearing is release, not peak.
fix: Highlight the second approval after Sam uses the same instructions. Title: Assign Sam: waiting won't earn a second approval.

