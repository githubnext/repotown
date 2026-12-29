### Can the same desk keep up with more reports? {#com-phishing-epidemic}

#### Notes

illustrative

#### Summary

Predict whether a response desk can clear its inbox when reporting gets easier. Compare the work left with the people affected, then check how often people flagged harmless activity.

#### Keywords

phishing epidemic, reporting, response desk, backlog, independent reports, verification, containment, false suspicion, clean twin

#### Captions

- I’d make it easier to report suspected phishing. Can one person still clear the inbox?
- Make your call, then step a day. Each responder has to read the reports and check the evidence.
- What if we kept the desk open overnight instead?
- Watch the Continuous tray. You can also compare three responders working regular hours. Each change starts from the same setup.
- Does the emptiest inbox win?
- Check how many people were affected. Then look at the separate run where every case is harmless. How often did someone still raise a flag?

#### Steps

- Find Mona, the employee at report intake.
- Follow Ducky, the security responder at the investigation desk.
- Find Pip, the champion who visits the warning and intake tiles.

#### Reading

[
  {"type":"text","text":"Predict whether the Easy reporting inbox will be empty at the end of day 14. Choose Empty or Work left. Step advances all four desks one day. Run advances to the end. Stop keeps the last comparison visible. Rerun and Reset start fresh."},
  {"type":"text","text":"Shared desk has one responder working regular hours. Easy reporting reduces the effort of filing a report. Continuous keeps the desk open around the clock. More responders puts three people on duty. Each alternative changes just one setting from Shared desk."},
  {"type":"text","text":"The number under each tray counts reports and follow-up tasks still waiting. The envelope scale is shared across desks and can change each day. Compare total reports with campaigns contained and the number of distinct people affected. The last row counts harmless cases reported in a separate run without phishing."},
  {"type":"text","text":"In a separate test, the same three responders left more jobs pending and customers exposed longer on local weekday shifts than on daily shifts. Weekday schedules also removed weekend hours, so the study cannot blame handoffs alone."},
  {"type":"text","text":"These workers rerun one synthetic example on seed 7. The results are not estimates of real incident rates. Open the study and select Attempts → Explore to investigate. The live port/anchor town illustrates intake, investigation and a draft warning on a separate clock. Use Play to inspect Mona the employee, Ducky the security responder and Pip the champion. Shift+Esc returns to the slide."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast
techniques: unit-chart, small-multiples, table
composition: juxtaposed
animation: progressive-reveal

#### Evidence

code: public/cracktro/studies/phishing-epidemic.js
code: public/cracktro/studies/phishing-epidemic.json
code: src/engine/ecosystem/phishing-epidemic.js
code: src/engine/ecosystem/response.js
docs: spec/empirical/phishing-epidemic.md

#### Rank

total: 86.4
scores: thesis 2, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 2
fingerprint: 3b4164d78af4
rubric: 3
ranked: 2026-12-28
why: Stacked envelopes contrast waiting tasks with an empty tray, yet all four policies show 29 people affected. The heading stays a question, and the live town competes with the result.
fix: Use progressive reveal to highlight the People affected row beneath the trays on day 14. Title: An empty inbox didn’t mean fewer people were affected.
