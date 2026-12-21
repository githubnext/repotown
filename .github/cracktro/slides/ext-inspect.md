### Extension advice on a failing PR leaves review rules unchanged {#ext-inspect}

#### Notes

illustrative

#### Summary

Two live towns load the same synthetic demo/triage-desk data and seed, each with pull request #11, Fix Safari cookie flag, inspected. Only the right-hand town loads one manifest: a picker.views saved search, Failing pull requests, and an inspector.sections section, Before you review, visible only while the inspected PR matches that search (itemInPicker). With checks failing, both inspectors report the same decision state: checks failing, review pending, PR open, Review required and Merge pull request unchanged. Only the extended inspector adds the text "Checks are failing on #11. Ask Copilot to fix them before anyone reviews." Pressing the slide's demo control, Demo: fix checks on #11, updates #11's checks to success in both running towns; the engine then hides the section because #11 has left the search, while the PR stays open and waiting for review. Demo: restore failing checks brings the advice back. The section is text only: it adds no button, check, rule or approval, and it does not fix or review the PR.

Gaps:
- The deck's demo controls apply the fix and the restore with world.update in each town; no workflow, CI run or developer in the town runs them.
- The official still is a labelled recording of the live run (same rows, advice before and after); live towns and Play load on the slide.
- The other display points (saved searches with aliases, Buildings list groups, tooltip fields, dialog views and issue-form layout) are described in Reading, not demonstrated on this slide.

#### Keywords

extensions, contributes, inspector.sections, itemInPicker, picker.views, saved search, inspector, details dialog, failing checks, review, advice, demo control, matched comparison, same seed, synthetic town, manifest

#### Captions

- Two towns, the same failing pull request. One has an extension installed. Can it change what you see without changing what you're allowed to do?
- Open #11 in both. Checks failing, waiting for review, still open, identical. Only the extended inspector adds a Before you review note: ask Copilot to fix the checks first.
- So does that advice block the review, or fix anything for you?
- Neither. Use the slide's demo control to fix the checks: the section disappears because #11 has left the failing search. It's still open and still waiting for a reviewer.
- Advice is useful. Could an extension go a step further and suggest the next action?
- It can draft one. Next, an action extension prepares the message, and you still decide whether to send it.

#### Reading

[
  {"type":"text","text":"Synthetic town demo/triage-desk, loaded twice with the same data and seed. Pull request #11, Fix Safari cookie flag, starts open with failing checks and review pending; it closes issue #4. Only the With extension town loads the manifest below."},
  {"type":"table","caption":"Inspector of PR #11, read from both running towns","columns":["Row","Without","With extension, checks failing","With extension, after the demo fix"],"rows":[
    ["Checks","Failing, then Passing after the demo fix","Failing","Passing"],
    ["Review","Waiting for review","Waiting for review","Waiting for review"],
    ["Pull request","Open, not merged","Open, not merged","Open, not merged"],
    ["Before you review","No section","Checks are failing on #11. Ask Copilot to fix them before anyone reviews.","No section"]]},
  {"type":"text","text":"Demo: fix checks on #11 is a slide demo control, not a game or CI action: it sets #11's checks to success in both towns with world.update. The section then disappears because #11 no longer matches the Failing pull requests search. Nobody reviewed, approved or merged #11, and Demo: restore failing checks brings the advice back."},
  {"type":"code","text":"{\"version\":1,\"id\":\"demo.review-notes\",\"contributes\":[{\"id\":\"failing-prs\",\"point\":\"picker.views\",\"view\":{\"heading\":\"Failing pull requests\",\"filter\":{\"kind\":\"pull\",\"state\":\"open\",\"checks\":\"failure\"}}},{\"id\":\"advice\",\"point\":\"inspector.sections\",\"widget\":{\"type\":\"section\",\"label\":\"Before you review\",\"visible\":{\"itemInPicker\":\"failing-prs\"},\"value\":{\"template\":\"Checks are failing on {itemRef}. Ask {itemAuthor} to fix them before anyone reviews.\"}}}]}"},
  {"type":"table","caption":"Other display points for the same kind of manifest (documented, not shown on this slide)","columns":["Point","What it adds"],"rows":[
    ["picker.views","Saved searches in Clover's Browse list, with aliases and extra text per result"],
    ["navigation.groups","Headings, order and row text for the keyboard Buildings list"],
    ["tooltip.fields","Up to three extra facts on hover or keyboard focus, scoped by kind"],
    ["dialog.views","Ordered rows and advice in a kind-specific details dialog, such as a release or dependency"],
    ["dialog.fields, dialog.users, dialog.labels, dialog.timeline, dialog.actions","Labels, guidance and order of the issue form's controls"]]}
]

#### Visualization

slide-type: diagram
techniques: table, small-multiples
composition: juxtaposed
animation: staged-transition

#### Evidence

verified: c58a1568e8dfc4faa47a7d1b4872c477fb4207fe 2026-12-18
code: src/engine/ui/extension.schema.json
code: src/engine/ui/manifest.js
code: src/engine/ui/registry.js
code: src/engine/ui/bindings.js
docs: skills/repotown/references/contributes.md

#### Rank

total: 86.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 3cc6a4666f7c
rubric: 1
ranked: 2026-12-18
why: A matched comparison from failing checks through a right-only note to its removal with review still pending. The inspectors are dense; the table carries most of the explanation. Synthetic and no-CI limits are visible.
fix: Mute matching inspector fields and emphasize the advice by difference. Title: Extension advice appears only while #11 fails, and review is still required.

