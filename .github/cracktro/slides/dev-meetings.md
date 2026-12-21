### Twice-daily briefings cost 35 more person-hours for the same eight merges {#dev-meetings}

#### Notes

illustrative

#### Summary

A synthetic town with the default meeting schedule gets a Meeting room in its Playbooks district. On a paused clock, all six residents stand at its table during the 10:00 briefing, and the model counts the whole briefing, walks included, as meeting time. Replaying the same seed and twenty issues from Monday 09:00 to Friday 17:00 under three schedules, twice-daily 45-minute briefings spent 45 person-hours against the default's 10, and both merged eight pull requests; with no briefings, seven merged. It is one seed and one simulated week, not a general result.

#### Keywords

meetings, briefing, Meeting room, meeting:room, board.room(), game.simulation.meetings, default 10:00 20 minutes, twice daily, person-hours, meetingSeconds, merges, flowBreaks, rerouted, collisions, footprints, same seed, paused clock, cityTime, synthetic week, dot plot

#### Captions

- Monday, nine o'clock, clock paused. Six residents share Code, Review and Repair. What's that new lot beside the playbook tables?
- The Meeting room. It's there because this town has briefings, by default twenty minutes at ten. Step forward and all six stand at its table.
- What does the simulation charge for that?
- The whole briefing, walks included: six people times twenty minutes, two person-hours a day. Over one synthetic week, ten.
- And if we meet twice a day, forty-five minutes each?
- Same seed, same twenty issues: forty-five person-hours. That's thirty-five more than the default, and both schedules merged the same eight pull requests.
- So briefings are pure cost?
- Not proven. They share what each pull request touches; with none, seven merged. One seed can't settle it. Next, build the playbook that decides who takes the work.

#### Steps

- Advance the paused clock to the first briefing (Mon 10:09): all six residents stand at the Meeting room table, briefing until 10:20.
- Briefing person-hours over the week: None 0, Default 10, Twice daily 45.
- Pull requests merged: None 7, Default 8, Twice daily 8 — 35 more person-hours for the same eight merges.

#### Reading

[
  {"type":"text","text":"SYNTHETIC. Town demo/meetings, seed dev-meetings, paused clock (cityTime) from Monday 09:00. Six residents (Ada, Bo, Cy, Dee, Eli, Fay; one team, ui 80 and api 80) hold town.code, town.review and town.repair. Twenty open issues alternate ui and api and touch a form or sidebar region, with the other region as an equal-size alternative. requiredReviewers 1."},
  {"type":"table","caption":"The first default briefing in the live town","columns":["Step","Clock","Room: Now","Residents"],"rows":[
    ["Start","Mon 09:00","Free","all six elsewhere"],
    ["Briefing","Mon 10:09","Briefing until Mon 10:20","all six at the table"]
  ]},
  {"type":"text","text":"Residents walk to the room in the first quarter of a briefing and back in the last quarter. The model counts the whole briefing, walks included, as meeting time: 6 people × 20 minutes = 2.0 person-hours a day. In the animation some residents can still be walking after the briefing ends; that does not change the counted time."},
  {"type":"code","text":"Default: \"game\": { \"simulation\": { } } (meetings omitted, default [{ \"start\": 600, \"minutes\": 20 }])\nTwice daily: \"game\": { \"simulation\": { \"meetings\": [{ \"start\": 600, \"minutes\": 45 }, { \"start\": 900, \"minutes\": 45 }] } }\nNone: \"game\": { \"simulation\": { \"meetings\": [] } }"},
  {"type":"table","caption":"Same seed and workload, Monday 09:00 to Friday 17:00 (person-hours; one synthetic run)","columns":["Schedule","In briefings","In flow","Flow breaks","Rerouted","Merged","Collisions"],"rows":[
    ["Default (10:00, 20 min)","10.0 h","124.7 h","21","2","8","2"],
    ["Twice daily (10:00, 15:00, 45 min)","45.0 h","117.9 h","50","2","8","2"],
    ["None (control)","0.0 h","117.3 h","16","0","7","3"]
  ]},
  {"type":"text","text":"Rerouted counts plans changed to avoid footprints reported at a briefing. The slide replays all three weeks in the page and compares them with this recording. Differences of one merge in a single seed are not evidence of an effect."}
]

#### Visualization

slide-type: data
techniques: dot-plot, small-multiples, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison
narrative-pattern: contrast
continuity: Follows replayable decisions with a cost you can count in one room, then hands off to building the playbook that decides who takes the work.

#### Evidence

verified: 4a324070703e80ab81b372628216c231ddec4148 2026-12-18
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/attention.js
code: src/engine/playbooks/settings.js
code: src/engine/world.js
docs: skills/repotown/references/playbooks.md

#### Rank

total: 84.8
scores: thesis 3, arc 2, focus 2, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: 818c7ad5ee3b
rubric: 1
ranked: 2026-12-18
why: The empty-to-full table makes person-hours tangible and the aligned plots make the eight-merge tie easy to see, but the headline gives away the payoff and the chart omits the matched workload.
fix: Reveal the finding on the Merges step and label the plots with the matched workload: same seed, six residents, 20 issues.

