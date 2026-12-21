### Too few reviewers and the review queue grows {#com-bottleneck}

#### Notes

illustrative

#### Summary

Changing who codes and who reviews in the same simulated town shows how pull requests pile up when residents open them faster than they merge them.

#### Keywords

developer communities, emergent bottleneck, staffing, review capacity, Code, Repair, Review, playbooks, setAssignments, approvals, work in progress, WIP, throughput, Little's law, steady state, mean wait, backlog, Review queue map layer, simulation

#### Captions

- If everyone is busy, how can the team keep falling behind?
- Six residents are reviewing work from thirty-eight coders. Each pull request needs two different people to approve it.
- Could we catch up without bringing anyone new into town?
- Try moving twenty-four coders to review on Wednesday. Compare that with giving them the same assignment on Monday, before the queue forms.
- How do I tell if the queue is shrinking?
- Look for days when the town merges more pull requests than it opens. Then check how many are still open, because those waits are missing from the average for completed work.

#### Reading

[
  {"type":"text","text":"The synthetic town demo/review-jam starts Monday at 09:00 with 44 residents on one team, 180 open issues and no pull requests. Each pull request needs two distinct approvals. The residents, skills, issues and seed stay the same. Only the playbook assignments change."},
  {"type":"table","caption":"Residents assigned to Code and Repair versus Review","columns":["Run","Monday: coders / reviewers","Wednesday at 09:00: coders / reviewers","Line and day markers"],"rows":[["Bottlenecked","38 / 6","38 / 6","Solid, circles"],["Balanced","14 / 30","14 / 30","Long dashes, squares"],["Recovered","38 / 6","14 / 30","Short dashes, triangles"]]},
  {"type":"text","text":"Run 1 day advances eight working hours. Run 2 weeks advances to the second Friday at 17:00. Pause stops after the current hour. In Recovered, the vertical marker on the first Wednesday marks the switch: 24 residents replace Code and Repair with Review. Comparing Recovered with Balanced isolates the cost of starting with fewer reviewers."},
  {"type":"text","text":"The line chart compares hourly work in progress across runs. It counts all open or draft pull requests, not just those ready for review. On the Map, the Review queue layer highlights open pull requests without approval and shows merged ones faintly. The bars show the selected run only: hatched bars count new pull requests each working day and solid bars count merges."},
  {"type":"table","caption":"First three simulated working days: open pull requests at 17:00 and Wednesday's flow","columns":["Run","Monday open","Tuesday open","Wednesday open","Opened Wednesday","Merged Wednesday"],"rows":[["Bottlenecked",30,62,96,36,2],["Balanced",9,19,29,19,9],["Recovered",30,62,87,29,4]]},
  {"type":"text","text":"Moving coders to review slowed the growth of the queue on Wednesday, but did not clear it. Recovered ended the day with 87 open pull requests, nine fewer than Bottlenecked but 58 more than Balanced."},
  {"type":"text","text":"In one simulated two-week Bottlenecked run, the team opened 180 pull requests and merged 22, leaving 158 open. Once each issue had a pull request, new arrivals stopped and the queue began to shrink. These results describe this simulation, not a real development team."},
  {"type":"text","text":"Little's law relates average work in progress L, throughput λ and average time in the system W: L = λW. Here L averages the hourly counts and λ counts merges per eight-hour working day. In that run, L was 121.4 and λ was 2.2 per day, giving L/λ of 55.2 working days. With a growing backlog, this ratio is not a steady-state estimate of the eventual mean wait and can err in either direction."},
  {"type":"text","text":"The measured mean was 4.4 working days for the 22 merged pull requests. It counts working hours from the first sample showing each pull request to the first sample showing it merged. The other 158 waits were unfinished, so the measured mean cannot tell us how long all 180 will take."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/workflow.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md
docs: skills/repotown/references/contributes.md

#### Rank

total: 95.5
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 9682dc80bf7d
rubric: 1
ranked: 2026-12-18
why: The reassignment gives the queue a turning point, and opened versus merged explains backlog growth.
fix: Annotate Wednesday's reassignment and the first day merges exceed openings. Title: Move coders to review and watch whether the queue drains.

