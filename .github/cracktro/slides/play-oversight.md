### Agents propose; you decide what is sent, what merges and what it may spend {#play-oversight}

#### Notes

illustrative

#### Summary

A paused synthetic town with five pending decisions opens the real dialogs where the player briefs Copilot, assigns work, sees an agent pull request wait for human approval, caps workflow spending and sets residents' playbooks.

#### Keywords

human in the loop, oversight, agent session, task dialog, editable prompt, assign to Copilot, sponsor, human approval, AI Credits, max-ai-credits, max-daily-ai-credits, budget, playbooks, paused clock, It's for real

#### Captions

- If agents can write code here, where do I actually get a say?
- At every decision. Brief Copilot opens a draft prompt you can rewrite, and nothing runs until you press Start session.
- And Copilot's pull request just merges itself?
- No. It stays blocked until a developer approves, and Ada sponsored it, so she can't. Jump a day and Bo reviews and approves it.
- What stops a workflow from burning through credits?
- Its limits. Each run and each day has an AI Credits cap, the town has a monthly budget, and on a real repository your first write still asks "It's for real!"

#### Reading


[
  {"type":"text","text":"Synthetic town demo/ferry on a paused clock with a Copilot pull request sponsored by Ada, two open issues, a scheduled agentic workflow capped at 20 AI Credits a day and two residents on the review playbook. Each card opens the real dialog for one decision; advancing a day lets Bo approve the pull request."},
  {"type":"table","caption":"Agents may / Only you decide","columns":["Agents may","Only you decide"],"rows":[["Suggest a session prompt you edit","What is sent and who works on it"],["Open pull requests from work you start, assign or schedule","What merges: a human approves, never the sponsor"],["Spend AI Credits within your caps","Budgets, caps and residents' playbooks"],["Write only through declared safe outputs","When time runs, and each live write (asks \"It's for real!\", live mode only)"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/task-dialog.js
code: src/engine/view.js
code: src/engine/issue-form.js
code: src/engine/workflow.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 62.1
scores: thesis 3, arc 1, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: 8b7f4c9e575f
rubric: 1
ranked: 2026-12-18
why: Five cards and two lists compete, and the build ends on inventory instead of the promised approval.
fix: Show the sponsor unable to review, then advance to the other reviewer's approval. Title: Copilot opens the PR, but its sponsor can't approve it.

