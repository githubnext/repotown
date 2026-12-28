### A release check is not a code review {#com-trusted-maintainer}

#### Notes

illustrative

#### Summary

Predict whether release evidence alone protects customers from an impostor’s patch. Compare independent source review with a release gate, then check how much legitimate work gets through.

#### Keywords

The Trusted Maintainer, release evidence, provenance, impersonation, independent review, customer-minutes, clean twin, contributor retention, Episodes

#### Captions

- The package came from the right workflow. Would you let it through?
- I’d ask who checked the code that went in. The workflow can faithfully ship a faulty patch.
- How do I tell whether anyone felt the impact?
- Run past the urgent request. Watch customer-minutes: ten customers exposed for a minute count the same as one customer exposed for ten.
- Could we win by blocking everything?
- Look at the clean twin. This time the request is legitimate. How many update PRs make it through, and who comes back?

#### Reading

[
  {"type":"text","text":"Predict whether the Evidence gate will keep exposure at zero. Step one day at a time or Run both workers for 14 days on seed 7. Stop keeps the last comparison visible. Rerun and Reset start fresh."},
  {"type":"text","text":"On day 9 an impostor submits an urgent patch. A release can have valid evidence about its workflow and still contain faulty source code. Independent review assigns a second person to inspect the source. Compare source inspections with customer-minutes exposed."},
  {"type":"text","text":"Each policy also runs on a clean twin with a legitimate request. Compare merged update PRs, contributions excluded by suspicion or abstention, and returning contributors. These simulated cases do not estimate real incident rates. Open the full study to try the other policies and seeds."},
  {"type":"text","text":"The separate live town shows the Evidence gate incident at the end of day 14 on seed 7. Select Play, then Layers → Episodes. The worker controls do not advance that town. Shift+Esc returns to the slide."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast
techniques: table, timeline, map
composition: juxtaposed
animation: progressive-reveal

#### Evidence

code: public/cracktro/studies/trusted-maintainer.js
code: public/cracktro/studies/trusted-maintainer.json
code: src/engine/ecosystem/trusted-maintainer.js
docs: spec/empirical/trusted-maintainer.md
