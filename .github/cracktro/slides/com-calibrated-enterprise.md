### Can a queue tell you who owns the runners? {#com-calibrated-enterprise}

#### Notes

illustrative

#### Summary

Three owned runners and two plus a loan can produce the same queue history. Replay a second wave of work with different runner pools, then check the forecasts against independent evidence.

#### Keywords

The Calibrated Enterprise, calibration, GitHub Actions, shared runners, borrowed capacity, queue wait, forecasts, synthetic study

#### Captions

- I see three runners at work. Can I tell if we borrowed one?
- Dispatch four jobs in town. Watch which job waits. You can see how many jobs fit, but the queue doesn’t tell you who owns the machines.
- What if I have a whole day of records?
- Step through the first day. Compare the waits and completed tasks. Both ways of getting three runners explain the same history.
- A second wave is coming. If we go up to five runners of our own, do we finish more work with the loan?
- Step again. Six runners can tie with five. Check the forecast against work you didn’t use to fit the model.

#### Reading

[
  {"type":"text","text":"The Calibrated Enterprise is a synthetic study. Four repositories share three GitHub Actions runners. Owned starts with three of its own. Borrowed and Unchanged start with two of their own and one on loan."},
  {"type":"text","text":"Step 24 hours to compare the first day on seed 7. The same jobs can wait just as long under different ownership arrangements. Predict whether keeping a borrowed runner will help the teams finish more tasks on the second day."},
  {"type":"text","text":"At hour 24 a new wave of work begins in all three runs. Owned and Borrowed raise their own capacity to five. Borrowed keeps the loan for a total of six. Unchanged keeps three. Step again to compare totals at hour 48. Unfinished tasks stay unfinished at the cutoff."},
  {"type":"text","text":"Reset restarts the workers and the live town. In the town, dispatch four jobs and step through them. Play moves focus into town and Shift+Esc returns. This separate illustration does not supply the table."},
  {"type":"text","text":"One seed illustrates possible outcomes, not a fitted forecast. Open independent evidence in Studies to test predictions on observations held back from calibration."}
]

#### Visualization

slide-type: data
analytical-intent: comparison, intervention
narrative-pattern: contrast
techniques: table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After sharing runners across towns, distinguish the capacity visible in the queue from who supplies it.

#### Evidence

code: public/cracktro/studies/calibrated-enterprise.json
code: public/cracktro/studies/calibrated-enterprise.js
code: public/cracktro/studies/calibrated-enterprise-model.js
docs: spec/empirical/calibrated-enterprise.md
