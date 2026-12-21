### Follow two couriers from one factory run {#auto-outputs}

#### Notes

illustrative

#### Summary

A successful factory run can finish before its couriers deliver a label and a linked pull request.

#### Keywords

agentic workflow, automation, add-labels, create-pull-request, issue, parcel, dispatch, enqueue

#### Captions

- The factory says it succeeded. Why is the issue still missing its label?
- Look at the road. One courier has the label, and another is carrying a proposed fix.
- Can I check the issue while the fix is still on its way?
- Yes. Let the first courier arrive and inspect the label. After the second arrives, open the pull request to see which issue it links to.

#### Reading

[
  {"type":"text","text":"The simulated Clock repair factory targets open issue #7, Restore the station clock. Run factory pauses after the run finishes but before either delivery."},
  {"type":"table","caption":"What the couriers change","columns":["Action","Issue #7","Pull request"],"rows":[["Run factory","Open, no label","Not created"],["Deliver label","Open with the agentic-workflow label","Not created"],["Deliver PR","Still open and labeled","Open and linked to #7"]]},
  {"type":"text","text":"Town effects include opening and closing issues and pull requests, adding and removing the workflow label, emitting a comment event and queuing work. Enqueue is town-only. Issue edits, assignments, reviewer requests, review comments and branch pushes can travel without changing the target. Discussions, scanning alerts, asset uploads, missing-tool and noop export without couriers."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/city.md
code: src/engine/catalog.js
code: src/engine/workflow.js
code: src/engine/world.js

#### Rank

total: 68.2
scores: thesis 2, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: e64d252e9588
rubric: 1
ranked: 2026-12-18
why: A green run with no label is a memorable puzzle; the product-gap inventory dilutes the two deliveries.
fix: Use a timeline showing run success followed by the label and linked PR at separate arrivals. Title: The run finishes before its couriers deliver.

