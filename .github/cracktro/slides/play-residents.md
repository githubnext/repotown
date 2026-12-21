### People, Copilot agents and automation share one town, and people stay in charge {#play-residents}

#### Notes

illustrative

#### Summary

Human residents, Copilot agent sessions and automated workflows work side by side in one town, and only human reviews let agent pull requests merge.

#### Keywords

NPC residents, playbooks, delegation, coding agent, R&D lab, task agent, agentic workflow farm, Actions factory, safe outputs, human oversight, sponsor, simulated clock

#### Captions

- So who actually lives in this town: people, bots, or both?
- Both. Residents pick up issues and reviews on their own, one of them hands issues to Copilot, and a scheduled workflow farms new issues in the background.
- If Copilot is writing pull requests, who decides what ships?
- The people do. Every agent pull request has a human sponsor who briefs and verifies it, and it only merges after residents approve it.
- And I can watch that happen without waiting all week?
- Run the clock or jump a day, and you can see the labs, the farm and the reviews move in step.

#### Reading


[
  {"type":"text","text":"A synthetic town with three residents on starter playbooks, one queued simulated Copilot session lab, a scheduled agentic workflow farm, an issue-labeling workflow and a running CI factory. Run the clock or advance an hour or a day to watch the work move."},
  {"type":"table","caption":"Who does what","columns":["Actor","In town","Role"],"rows":[["Human resident","Walking resident running playbooks","Codes, reviews; approvals merge pull requests"],["Supervisor resident","Resident with the delegate playbook","Briefs Copilot on an issue, steers and verifies the result"],["Copilot agent session","R&D lab with a walking task agent","Opens pull requests a resident sponsors; never reviews or merges"],["Automation","Farm (scheduled agentic workflow) and factory (Actions run)","Reacts to triggers and ships only declared safe outputs"]]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/model.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 69.7
scores: thesis 2, arc 2, focus 2, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 5a995b577bae
rubric: 1
ranked: 2026-12-18
why: The PR counter moves before the human approval point lands.
fix: Show a before and after from Copilot's draft to a resident's approval; define playbook when needed. Title: Copilot opens the PR; a resident decides if it ships.

