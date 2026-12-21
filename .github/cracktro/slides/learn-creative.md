### Give Kit a job when Poet files an issue {#learn-creative}

#### Notes

illustrative

#### Summary

Creative mode lets you unlock both editors and test whether a resident acts on a factory’s report with and without a coding playbook.

#### Keywords

practice, feature switches, Edit NPC behavior, Workflow editor, crafting grid, safe outputs, manual run, Last outcome, reset

#### Captions

- The lesson ended with a workflow. What if I want someone to pick up its reports?
- Try it in this separate practice town. Turn on both editors before you start, because changing those settings restarts the town.
- Who goes first?
- Give the resident a rule for open issues. Then let the factory publish one. Watch for delivery, even after the run succeeds.
- Does that guarantee a pull request?
- No. The issue might close before the resident finishes. Check the outcome, then repeat the run with no rule assigned. What changed?

#### Reading

[
  {"type":"text","text":"This simulated Creative town starts with one idle resident and a manual factory with no outputs. Unlike the guided missions, Creative lets you change the feature switches. In Settings enable Work → Edit NPC behavior and Delivery → Workflow editor. Apply features restarts the town."},
  {"type":"text","text":"Choose Edit Kit. Shift-click Code an open issue and choose Apply changes. Choose Edit Poet, then Shift-click Create issue under safe-outputs. Shift+Enter also adds a focused block. Activate the result slot to run the factory. Shift+Esc returns to the slide."},
  {"type":"text","text":"Wait for the issue count to rise after delivery. Inspect Kit to compare Doing and Last outcome with the pull request count. A closed issue can interrupt work. Reset restores the starting switches. Enable both editors again and repeat the factory step without assigning Kit’s playbook."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/play.js
code: src/engine/ui/settings.js
code: src/engine/workflow.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/table.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/playbooks.md

#### Rank

total: 68.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: b2d8ab331a98
rubric: 1
ranked: 2026-12-18
why: Setup jargon crowds the payoff: Poet filed one issue, Kit reported Target no longer open and no PR was created. The no-playbook comparison is unverified and gets no credit.
fix: Show Poet's delivery and Kit's outcome separately, leaving the control pending until observed. Title: File an issue with Poet, then check what Kit does.

