### Can a queue tell you who owns the runners? {#com-calibrated-enterprise}

#### Notes

illustrative

#### Summary

Three owned runners and two plus a loan can produce the same week of queue history. Change capacity, compare the following day and check forecasts against independent evidence.

#### Keywords

The Calibrated Enterprise, calibration, GitHub Actions, shared runners, borrowed capacity, queue wait, weekly history, daily demand, forecasts, synthetic study

#### Captions

- I see three runners at work. Can I tell if we borrowed one?
- Dispatch four jobs in town. Watch which job waits. You can see how many jobs fit, but the queue doesn’t tell you who owns the machines.
- What if I watch the queue for a whole week?
- Advance a week. New work arrives every day, and unfinished tasks carry over. Compare the waits and completed tasks. Can you spot the loan?
- I can’t. If we get five runners of our own, will keeping the loan help us finish more work tomorrow?
- Advance one day to find out. This is a synthetic example, not a fitted forecast. Test predictions on records you kept out of calibration.

#### Reading

[
  {"type":"text","text":"The Calibrated Enterprise is a synthetic study. Four repositories share three GitHub Actions runners. Owned starts with three of its own. Borrowed and Unchanged start with two of their own and one on loan."},
  {"type":"text","text":"Choose Advance 1 week to compare seven consecutive days on seed 7. New work arrives daily and unfinished tasks carry over. Compare the queue waits and completed tasks at hour 168. Can you tell who owns the runners?"},
  {"type":"text","text":"At hour 168, Owned and Borrowed raise their own capacity to five. Borrowed keeps the loan for a total of six. Unchanged keeps three. Predict whether the loan will help on day eight, then choose Advance 1 day. Compare the next 24 hours of completions with the cumulative totals at hour 192. Unfinished tasks stay unfinished at the cutoff."},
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
