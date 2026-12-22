### Who can help, approve or merge? {#world-guides}

#### Notes

illustrative

#### Summary

Clover explains the town without starting work. Mona reviews pull requests as a maintainer. In guided levels, Professor Tusk merges after the player approves.

#### Keywords

Clover, calf, chat, assistant, Mona, maintainer, Professor Tusk, walrus, guide, approval, merge, NPC

#### Captions

- If I ask Clover about a pull request, have I started a Copilot session?
- No. Clover is the calf in chat. She can explain what's happening and suggest a session, but you decide whether to start it.
- Who reads the changes, then?
- Mona is a maintainer who reviews pull requests. In a guided level, you get to review too. Give your approval and Professor Tusk, the walrus, handles the merge.

#### Reading

[
  {"type":"text","text":"In the synthetic demo/last-stop town, the timetable change passes its checks but still needs review. Pick Clover to open chat without sending a message. Selecting Mona or Professor Tusk locates them without approving or merging anything."},
  {"type":"table","caption":"Who has the next move?","columns":["Character","Role","Responsibility"],"rows":[
    ["Clover","Town assistant","Answers questions about town activity and suggests sessions without starting them."],
    ["Mona","Maintainer","Represents owners, members and collaborators. Her assigned playbook guides her work."],
    ["Professor Tusk","Level guide","Walks you through a lesson and merges pull requests after you approve them."]
  ]}
]

#### Evidence

verified: 8ace1ee463548246b29e7f48eb9e3d3b0aec29b7 2026-12-22
code: src/engine/cards/npcs.json
code: src/server/clover.contributes.json
