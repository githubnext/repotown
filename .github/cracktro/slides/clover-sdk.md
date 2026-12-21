### Clover can propose a search. You decide what stays. {#clover-sdk}

#### Notes

illustrative

#### Summary

The Copilot SDK lets Clover propose a saved search, while a hand-written example lets you test the filter locally before deciding whether to keep it.

#### Keywords

review inbox, picker.views, extension, JSON, validation, preview, approval, undo, GitHub questions, /review, /plan, /research

#### Captions

- Three pull requests are open. Which one could I review while the checks are passing?
- Try the filter. The weekend schedule failed a check, and the station labels already have approval. That leaves the express routes.
- Did an assistant write that filter just now?
- No, we wrote it by hand. In a connected session you can ask for a draft, but you still get to inspect it and say no.

#### Reading

[
  {"type":"text","text":"Saved searches work without Copilot. With the Copilot SDK, Clover can answer questions about town items and read issues, pull requests, checks and reviews in one real GitHub repository. GitHub access is read-only. /review examines changes, /plan proposes work for approval and the bundled /research skill traces repository evidence. The SDK’s built-in research command is opt-in."},
  {"type":"text","text":"With the SDK, Clover can inspect UI diagnostics and the approved manifest, then propose a validated extension. Compare the summary with Review JSON before installing locally or dismissing it. The demo below uses hand-written JSON and runs no model."},
  {"type":"code","text":"{\n  \"version\": 1, \"id\": \"demo.review\",\n  \"contributes\": [{\n    \"id\": \"inbox\", \"point\": \"picker.views\",\n    \"view\": { \"heading\": \"Review inbox\",\n      \"filter\": { \"kind\": \"pull\", \"state\": \"open\",\n                  \"checks\": \"success\", \"review\": \"pending\" }\n    }\n  }]\n}"},
  {"type":"text","text":"Validate and preview temporarily installs the search in a synthetic town. Only Show express routes matches. Add weekend departures has failing checks and Label station exits is already approved. Approve search adds this extension to the demo’s Open link and Reset configuration. Undo restores the original town."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/clover.js
code: src/server/clover-plan.mjs
code: src/engine/ui/registry.js
docs: skills/repotown/references/city.md
docs: skills/repotown/references/copilot-sdk-commands.md
docs: skills/repotown/references/contributes.md

#### Rank

total: 71.2
scores: thesis 3, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 2
fingerprint: 2106b306fae9
rubric: 1
ranked: 2026-12-18
why: The SDK inventory and full JSON bury the decision despite clear narration about the hand-written demo.
fix: Lead with the puzzle and preview result; disclose JSON separately, then show Approve and Undo. Title: Preview a proposed search before you keep it.

