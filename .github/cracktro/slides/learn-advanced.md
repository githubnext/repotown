### Inspect the workflow after the merge {#learn-advanced}

#### Notes

illustrative

#### Summary

The final lesson adds an idle agentic workflow that can propose edits in a separate pull request, while Creative mode offers a different town for editing workflows and playbooks.

#### Keywords

poem generator, repeated lines, Copilot, manual run, trigger, safe output, workflow inspector, Level 3, practice

#### Captions

- The change landed. Should I expect a new verse now?
- Look at the title of the merged request. You asked for a way to spot repetition, not a new verse.
- So what would get the poet started?
- Check the trigger on the new building. Someone has to start it by hand, and then the suggested lines would come back for review.
- Could I change the instructions to keep the rhyme, too?
- This lesson lets you read the instructions. To write your own, take the link to Creative and build a workflow in that town.

#### Reading

[
  {"type":"text","text":"In Level 3 practice, choose Play, wait for the guide, press B and select Assign to Copilot. The guide merges the resulting pull request and closes the issue. Press Shift+Esc to return to the slide."},
  {"type":"text","text":"Compare Inspect merged PR with Inspect workflow. The merge adds Improve the poem generator. Its manual trigger leaves it idle. Its prompt asks Copilot to compare sample poems and replace repeated lines without changing the theme. Its output would be a separate pull request. The lesson does not run it."},
  {"type":"text","text":"Explore Creative mode opens a separate town with workflow and resident playbook editors. Reset restarts the simulated lesson without changing campaign progress."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: public/levels.js
code: public/play.js
code: src/engine/view.js
code: src/engine/catalog.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/design.md

#### Rank

total: 72.7
scores: thesis 2, arc 3, focus 2, encoding 2, evidence 2, voice 1, memorability 3
fingerprint: ccea6e17a055
rubric: 1
ranked: 2026-12-18
why: Level 3 completes and the inspector shows an idle manually triggered paddle-game workflow. No follow-up PR is shown, and the poetry example doesn't match.
fix: Compare the merged PR and idle workflow side by side; label Create pull request as configured output, not an observed result. Title: Merge the workflow without running it.

