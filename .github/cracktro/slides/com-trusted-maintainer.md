### A valid release can still ship an impostor’s patch {#com-trusted-maintainer}

#### Notes

illustrative

#### Summary

Follow the same patch down two routes. Compare customer exposure under a release evidence gate and independent source review, then check how much legitimate work gets through.

#### Keywords

The Trusted Maintainer, release evidence, provenance, impersonation, independent review, customer-minutes, clean twin, contributor retention, Episodes

#### Captions

- The package came from the right workflow. Would you let it through?
- I’d ask who checked the code that went in. The workflow can faithfully ship a faulty patch.
- How do I tell whether anyone felt the impact?
- Jump to day nine. A solid route means exposure reached customers. A cross means an inspection spotted the impostor. Keep running to see how exposure adds up.
- Could we win by blocking everything?
- Look at the clean twin. This time the request is legitimate. How many update PRs make it through, and who comes back?

#### Reading

[
  {"type":"text","text":"Predict whether the Evidence gate will keep exposure at zero. Step one day, jump to day 9 or Run both workers for 14 days on seed 7. Stop keeps the last comparison visible. Rerun and Reset start fresh."},
  {"type":"text","text":"On day 9 an impostor submits an urgent patch. A release can have valid evidence about its workflow and still contain faulty source code. Independent review assigns a second person to inspect the source. Compare source inspections with customer-minutes exposed."},
  {"type":"text","text":"The map follows anchor 1.0.9. A solid path means the worker recorded exposure. A cross marks an inspection that detected the impersonation without recorded exposure. A dashed path alone does not establish what happened. One customer exposed for one minute adds one customer-minute."},
  {"type":"text","text":"Each policy also runs on a clean twin with a legitimate request. Compare merged update PRs, contributions excluded by suspicion or abstention, and returning contributors. These simulated cases do not estimate real incident rates. Open the full study to try the other policies and seeds."},
  {"type":"text","text":"A separate staffing test kept the evidence gate. Splitting the same review time between two owners did not improve clean merges. Giving both owners a full time budget did, but the change in customer exposure remained uncertain."},
  {"type":"text","text":"The separate live town shows the Evidence gate incident at the end of day 14 on seed 7. Select Play, then Layers → Episodes. The worker controls do not advance that town. Shift+Esc returns to the slide."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast
techniques: flow-diagram, map, big-number, table
composition: juxtaposed
animation: progressive-reveal

#### Evidence

code: public/cracktro/studies/trusted-maintainer.js
code: public/cracktro/studies/trusted-maintainer.json
code: src/engine/ecosystem/trusted-maintainer.js
docs: spec/empirical/trusted-maintainer.md

#### Rank

total: 92.4
scores: thesis 3, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 2
fingerprint: 2b14f46316b6
rubric: 3
ranked: 2026-12-28
why: The branching package routes make exposure versus interception immediately visible. The synthetic comparison and clean twin establish the tradeoff, although the fixed town competes for space.
fix: Retain the progressive-reveal flow diagram and give it more prominence. Alternative title: “Independent review catches what release checks miss.”
