### Neither a hold nor an alert fixes a bug {#com-friday-followup}

#### Notes

illustrative

#### Summary

Hold Friday deployments until Monday. Compare customer exposure at week 12 with the same work followed through repair. Then keep new work coming and check how much exposure the monitors detect. Delaying a release, detecting harm and verifying a fix are different actions.

#### Keywords

Friday Release, Friday cutoff, deployment hold, customer-minutes, detection, verified recovery, dormant incidents, follow-up, synthetic study

#### Captions

- What if we just stop deploying on Friday afternoon?
- Predict what happens by week 12. Then stop taking new work and follow the same changes. A release can still cause trouble on Monday.
- How can I tell whether we’ve put the risk behind us?
- Check the follow-up week and the cases still open or dormant. Waiting to deploy a change doesn’t count as verifying a repair.
- And if the monitor goes quiet?
- Look at the second table. New work keeps arriving there. Compare what customers experience with what the monitor detects before you declare recovery.

#### Reading

[
  {"type":"text","text":"Does a Friday deployment cutoff reduce exposure or postpone it? Local uses local shifts. Friday cutoff also blocks deployments from Friday 15:00 to Monday 00:00 UTC. Both workers replay the same synthetic arrivals on seed 42. This hourly extension is separate from the previous incident and from the registered study seeds."},
  {"type":"text","text":"Step to weeks 12, 14 and 26, or Run and Stop between them. One customer exposed for one minute adds one customer-minute. Measurement starts after two warm-up weeks."},
  {"type":"text","text":"In the first table, intake stops at week 12. Compare exposure by then with the cumulative total for those same arrivals as the teams finish the work. At the last step each team follows its own queue until it clears or hits the safety limit. Read the actual follow-up week beside each count of open or dormant cases. Pending cases mean exposure may still grow."},
  {"type":"text","text":"The matched extension replayed the same twelve organizations. Neither policy left incidents from the first twelve weeks pending after follow-up. A separate test of rotating shifts with fatigue and rest found that structured handoffs reduced average exposure but cost more."},
  {"type":"text","text":"In the second table, arrivals continue through week 26. Compare actual customer exposure with detected exposure, not with the first table’s final totals. A hold delays deployment. Monitoring can reveal harm, but recovery takes a verified repair. Inspect the separate live town’s monitor, then open the investigation or compare more seeds in the study. One example cannot settle which policy works better."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, temporal
narrative-pattern: contrast
techniques: bar-chart, table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After Friday’s incident desk, change the release calendar and follow the work beyond the reporting window. A gap between detection and exposure leads into the investigator’s evidence.

#### Evidence

code: public/cracktro/studies/friday-followup.json
code: public/cracktro/studies/friday-followup.js
code: public/cracktro/studies/friday-followup-model.js
docs: spec/empirical/friday-followup-protocol.md
docs: spec/empirical/friday-followup.md
code: public/friday-release.html
