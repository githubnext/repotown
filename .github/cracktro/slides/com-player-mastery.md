### Who got the issue label right? {#com-player-mastery}

#### Notes

illustrative

#### Summary

Compare six simulated players on the same incoming issues. Look for correct labels on new kinds of requests without hints, and keep the work of teammates and workflows separate.

#### Keywords

player mastery, issue triage, labels, hints, transfer, confidence, automation, delegation, matched seeds

#### Captions

- Every issue has a label. Does that mean I’ve mastered triage?
- Who chose the labels? A teammate or a workflow can keep the queue moving without showing what you can do on your own.
- What if I picked the right label after a hint?
- That counts as assisted practice. Predict who’ll get a new kind of request right without help, then step through the days.
- Is the confidence number my grade?
- No. It grows as the model observes more attempts, even mistakes. These are simulated players, not a test of human learning.

#### Reading

[
  {"type":"text","text":"Predict who can label a new kind of issue without help. Six simulated players face the same incoming requests. The live town shows the Expert orchestrator. The table compares six worker runs on one seed."},
  {"type":"text","text":"Step 1 day advances every player and the town. Finish runs the remaining days. Reset study starts all six runs and the town over."},
  {"type":"text","text":"Unaided and Hinted count correct player classifications without and with a hint. Transfer counts the new request domains a player classifies correctly without help after the first domain. Those successes already count under Unaided."},
  {"type":"text","text":"The matched rerun gave the Experienced and Hint-dependent players the same average confidence. Only the Experienced player in that pair showed the skill on new requests without help. A high score with hints wasn’t enough."},
  {"type":"text","text":"System counts distinct outcomes credited to teammates and automation, not manual skill. Confidence reflects how much evidence the model has about the player’s issue triage, not the percentage correct. One synthetic run cannot establish how people learn."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: After comparing how much work players hand off, ask what that work reveals about their own skill before building a workflow.

#### Evidence

code: public/cracktro/studies/player-mastery.json
code: public/cracktro/studies/player-mastery.js
code: public/cracktro/studies/balance-town.js
code: public/mastery.js
docs: spec/empirical/player-mastery-study.md
