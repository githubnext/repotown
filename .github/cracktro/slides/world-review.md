### Who gets a red pull request moving? {#world-review}

#### Notes

illustrative

#### Summary

Beacon investigates a failing check, Patch can write or delegate a fix, and Howl comes back to review the revised diff.

#### Keywords

Beacon, meerkat, on-call, failing check, CI, Patch, beaver, tech lead, Copilot, Howl, owl, review, NPC

#### Captions

- Beacon spotted a failing midnight test. Is the timetable fixed?
- Not yet. Beacon is the meerkat on call. Finding out why the test failed doesn't change the code or turn the check green.
- So who fixes it?
- Patch, the beaver, can tackle the code or supervise one Copilot session at a time. Then look for Howl, the owl who comes back to read the new diff.

#### Reading

[
  {"type":"text","text":"In the synthetic demo/midnight town, Beacon is at failing pull request #2. Howl is at a different pull request, #3, awaiting review. Selecting a portrait does not rerun a check."},
  {"type":"table","caption":"Three jobs on a failing pull request","columns":["Character","Role","Question"],"rows":[
    ["Beacon","On-call engineer","Which check failed, and why?"],
    ["Patch","Tech lead","Should I write this fix or delegate it to Copilot?"],
    ["Howl","Senior reviewer","Does the revised diff address the concern I raised?"]
  ]}
]

#### Evidence

verified: 8ace1ee463548246b29e7f48eb9e3d3b0aec29b7 2026-12-22
code: src/engine/cards/npcs.json
code: src/engine/catalog.js
