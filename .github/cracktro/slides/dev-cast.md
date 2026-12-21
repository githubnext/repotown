### Each resident is a profile plus the playbooks it holds {#dev-cast}

#### Notes

illustrative

#### Summary

A resident's scenario profile sets its skills and attention budget. The developers in this example use five playbook verbs: code, review, repair, delegate to Copilot or investigate a failing pull request.

#### Keywords

cast, NPC, archetype, game.simulation.developers, skills, affinity, team, buddies, sessionLimit, proficiency, riskAversion, minimumScore, switchCost, starter templates, RepoTown.playbooks, town.code, town.review, town.repair, town.delegate, town.triage, verb, action, strategy, refactor, personal priority, inspector, Doing, To do, Last outcome, phase, agent session, scripted reviewer, avatar

#### Captions

- So every person in this town is running a different program?
- Pretty much. The scenario gives each resident skills, a team and how many agent sessions they can watch, and the playbooks they hold decide what work they'll even offer to take.
- What kinds of work can a playbook ask for?
- The developers here write code for an issue, review a pull request once any required checks pass, repair a finding, hand an issue to Copilot or investigate a red build. Click anyone to see their job, its phase and what's next.
- And someone with no playbook?
- They just follow a built-in script, like the reviewer who walks over to approve green pull requests. Give them a book and they join the shared work board.

#### Reading


[
  {"type":"text","text":"One synthetic town, demo/cast, paused at Monday 11:00 after two simulated hours. Cards select a resident and open its inspector; the readout combines its scenario profile with live board status. All work and outcomes are simulated."},
  {"type":"table","caption":"The cast","columns":["Resident","Avatar","Profile","Playbooks"],"rows":[
    ["Ada","Mona","ui 90, api 70; team web; buddy Bo; experienced","town.code"],
    ["Bo","Ducky","ui 80, a11y 85, test 70; team web; risk aversion 3","town.review at personal priority 12"],
    ["Cy","Mona","api 85, db 80; team platform; 3 agent sessions; experienced","town.delegate"],
    ["Dee","Ducky","ci 90, test 80, a11y 60; no agent sessions","town.triage"],
    ["Eli","Mona","api 88, db 75, ui 65; switch cost 10","town.repair and town.review"],
    ["Fay","Ducky","ops 90, api 70; learning; minimum score 5","custom team.security: code security issues with the refactor strategy, priority 30"],
    ["Gus","Ducky","none","none; reviewer script"]
  ]},
  {"type":"table","caption":"Developer verbs in this example","columns":["Verb","Target and result","Starter and base priority","Pay in coins"],"rows":[
    ["code","open issue, own pull request","town.code, 7","5"],
    ["review","approve or request changes once required checks pass; optional checks do not block review","town.review, 5","2, plus 1 after 12 hours"],
    ["repair","finding, change request or conflict, new head","town.repair, 7","4"],
    ["delegate","open issue, Copilot session and verified pull request","town.delegate, 7","0"],
    ["investigate","failing pull request, investigated, inconclusive or blocked","town.triage, 10 when more than 25 percent of open PRs fail","0"]
  ]},
  {"type":"text","text":"PM playbooks have four separate planning actions. createIssue opens an issue. createEpic opens an epic with two child issues. place adds a backlog issue to the map without assigning it. assign gives a placed open issue to a specific resident."},
  {"type":"table","caption":"Resident fields in game.simulation.developers","columns":["Field","Range and default","Effect"],"rows":[
    ["skills","domain to 0-100; omitted map gives 60-95","eligibility and competence"],
    ["affinity","-100 to 100","willingness, not skill"],
    ["team, buddies","ids","+2 teammate or +4 buddy on reviews"],
    ["sessionLimit","0-8, default 2","concurrent agent sessions to supervise"],
    ["proficiency","learning, practiced (default), experienced","briefing, steering and verification time"],
    ["riskAversion","0-10, default 1","penalty for large or conflicted pull requests"],
    ["minimumScore","-100 to 100, default 0","below it the resident stays idle"],
    ["switchCost","0-100, default 0","penalty for delegating while busy"]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/manifest.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/table.js
code: src/engine/scripts.js
code: src/engine/world.js
code: src/engine/view.js
code: public/play.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/city.md

#### Rank

total: 62.1
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 2, memorability 2
fingerprint: e0f095274dc3
rubric: 1
ranked: 2026-12-18
why: Seven residents and a glossary hide the difference between capability and willingness to take work.
fix: Progressively disclose Skills and Assigned rules for one resident, then contrast with Gus. Title: Skills qualify a resident; rules tell them what work to take.

