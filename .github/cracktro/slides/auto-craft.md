### Turn a prompt and a tool into an agentic workflow {#auto-craft}

#### Notes

illustrative

#### Summary

Players can build a factory on an empty lot and check how each crafting table edit changes the workflow’s Markdown before running it.

#### Keywords

automation, inventory, GitHub, gh-aw, Copilot, issue summary, agent tools, quick move

#### Captions

- The clock skips noon. Can I give someone a quick way to catch up on that bug?
- Build a factory and ask for a summary of the issue. Pick the GitHub block from the inventory so the agent has the tool to look it up.
- What if I only want one sentence?
- Change the instructions in the same factory. Compare the two previews and you’ll see the tool stays put while the text changes.

#### Reading

[
  {"type":"text","text":"This simulated town has one issue, #8 Clock skips noon. Choose Play, press B and select Agentic workflow to build a factory."},
  {"type":"text","text":"On Craft, enter “Summarize issue #8 in a comment.” Under Inventory, shift-click GitHub in the tools group or focus the block and press Shift+Enter."},
  {"type":"text","text":"Open gh-aw. The generated Markdown lists github under tools and puts the prompt below the workflow title. Return to Craft, ask for a one-sentence summary and open gh-aw again. The body changes without removing the tool or starting a run."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
code: src/engine/view.js
code: src/engine/editor.js
code: src/engine/workflow.js

#### Rank

total: 65.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: e75d20f22f44
rubric: 1
ranked: 2026-12-18
why: Static instructions compete with the payoff before the player places a block.
fix: Reveal instructions when needed and highlight only the changed prompt in a diff. Title: Change the prompt without changing the GitHub tool.

