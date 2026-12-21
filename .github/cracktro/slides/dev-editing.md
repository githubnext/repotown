### Build a playbook from typed tiles and preview who takes the work {#dev-editing}

#### Notes

illustrative

#### Summary

Compose queries, metrics and rules in the town, check the statistical model and preview matching targets before assigning a playbook.

#### Keywords

playbook editor, New playbook, + table, Start from scratch, Templates, Tile catalog and examples, Investigate failing PRs, town.triage, my.triage, check status, ratio of counts, Above, priority, cooldown, Statistical model, weighted choices, outcome, validation, Undo, Copy, team.triage, Create playbook, resident crafting grid, keyboard, npcEditor

#### Captions

- Two pull requests have failing checks. How do we decide when someone should investigate?
- Copy the investigation starter. It counts failures among open pull requests and offers work when that share passes a threshold.
- What happens if I set the threshold to forty percent?
- Two out of five is exactly forty percent. The rule says above, so it stays quiet. At twenty-five percent, both failures qualify.
- Can an investigation end without an answer?
- Yes. The model gives each outcome a weight. If we take ten points from one outcome, we have to give those points to another before we can save.
- How do I try the rule without putting anyone to work?
- Check the preview for matching targets. Give the draft a new ID to create a separate tile. Nobody takes work until you assign the playbook in a resident’s crafting grid.

#### Reading

[
  {"type":"text","text":"The paused synthetic town has two residents and five open pull requests. Checks fail on #11 and #12. Each example reopens the editor, replacing unsaved edits. The Locked variant turns off playbook editing and resident grids."},
  {"type":"table","caption":"Try the investigation starter","columns":["Example","What to look for"],"rows":[
    ["Templates","At the + table, start with a blank design, choose a starter or browse the gallery of tiles and examples."],
    ["Queries","Investigate failing PRs opens as my.triage. The open query selects open pull requests. The red query filters @open to failures."],
    ["Metrics","The risk metric divides the count of @red by the count of @open. The two operands must have the same entity type."],
    ["Rules","Offer investigation on @red with priority 10 and a 100-minute cooldown. The starter requires risk above 25%. Raising it to 40% excludes an exact match of 2/5."],
    ["+ Choice","Statistical model contains preference, start delay, work duration and investigation outcomes. Adding a duration splits the largest weight, 50%, into two 25% choices."],
    ["Validate","Change investigated from 80% to 70%, leaving inconclusive at 15% and blocked at 5%. A total of 90% prevents creation. Raise inconclusive to 25% or choose Undo."],
    ["Preview","At 25%, town.triage matches two targets. Previewing them does not reserve work."],
    ["Copy","The draft ID changes to team.triage. Create the tile before assigning the playbook in a resident’s crafting grid."]
  ]},
  {"type":"text","text":"Play moves focus into the town. Tab to controls, use left and right arrows on tabs and Space on buttons or disclosures. Escape cancels an edit. Shift+Escape returns to the slides."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/table.js
code: src/engine/playbooks/author.js
code: src/engine/playbooks/language.js
code: src/engine/playbooks/manifest.js
docs: skills/repotown/references/playbooks.md
docs: skills/repotown/references/playbook-tiles.md

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 888f731b8ca9
rubric: 1
ranked: 2026-12-18
why: The live Rules editor shows two matching PRs at 25% without saving or assigning work. The eight-item checklist buries the preview of what qualifies.
fix: Show the 25% to 40% threshold edit and highlight the preview dropping from two matches to zero. Title: Preview which failing PRs qualify before assigning the rule.

