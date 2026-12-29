### Can the repair team keep up? {#com-agent-arms-race}

#### Notes

illustrative

#### Summary

Compare how many changes people and agents deliver in the first and last two weeks. Check whether work keeps piling up even as the team verifies repairs.

#### Keywords

The Agent Arms Race, delivery, automation, repair queue, sustained overload, independent verification, synthetic study

#### Captions

- If agents help us ship more changes in the first two weeks, can we keep that lead?
- Pick a winner for the last two weeks. Then run the same twelve weeks with people alone and with agents helping both developers and defenders.
- Why compare just those two weeks at each end?
- A big head start can hide a slowdown. Compare equal stretches, then look at what’s still waiting.
- Does a busy repair desk mean the team is overloaded?
- One busy day won’t tell us. How often does the queue exceed its day fourteen size in the last fortnight? This is one synthetic example, not a forecast.

#### Reading

[
  {"type":"text","text":"Will Symmetric deliver more changes than Human in the last two weeks? A tie counts as No. Human is the baseline. Development adds coding agents. Symmetric adds automation on both sides."},
  {"type":"text","text":"Step advances all six policies one day. Run continues to day 84. Stop freezes the numbers. Rerun repeats seed 7. Reset starts a fresh comparison."},
  {"type":"text","text":"Compare changes delivered on days 1–14 and 71–84. The first count freezes on day 14 and the second starts on day 71. Compare the queue on day 14 with the current queue. Verified counts independently confirmed recoveries since the start."},
  {"type":"text","text":"In a separate test with independent verification, adding a reviewer increased deliveries on average. Adding an investigator instead increased verified recoveries slightly. Neither addition clearly reduced the number of open problems, and both cost more."},
  {"type":"text","text":"A larger queue at the end does not prove sustained overload. Count the days in the last two weeks when the Symmetric queue exceeds its day 14 size. Open includes problems still undiscovered. The workers show one synthetic example. Choose Play to inspect a separate town where a repair awaits review. Shift+Esc returns to the slide."}
]

#### Visualization

slide-type: data
analytical-intent: temporal, comparison
narrative-pattern: contrast, accumulation
techniques: table, bar-chart
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After counting verified recoveries, compare the pace of delivery with the work still waiting for attention.

#### Evidence

code: public/cracktro/studies/agent-arms-race.json
code: public/cracktro/studies/agent-arms-race.js
docs: spec/empirical/agent-arms-race.md
