### Can a second opinion clear the queue? {#com-npc-cognition}

#### Notes

illustrative

#### Summary

Run the same team with and without a local model to help developers choose what to do. When a maintainer leaves, compare issues finished against the cost of asking for advice.

#### Keywords

NPC cognition, playbooks, decisions, hybrid, recorded assessments, maintainer departure, issues completed, cost, matched seeds

#### Captions

- Our maintainer is leaving. Should we pay for a second opinion on every decision?
- Let’s try it on the same backlog twice. One team follows its usual rules. The other can ask a local model for advice.
- How will I know if the advice helped?
- Step through day three. Now the maintainer leaves. Count how many more issues each team finishes over the next three days.
- What if the model answers a lot of questions but the queue barely moves?
- Check how often the team changed its mind, then look for defects that slipped through. Try another seed before you spend anything.

#### Reading

[
  {"type":"text","text":"A maintainer leaves on day four. Predict whether paying for more assessments will help the team finish more issues. Playbooks uses the developers’ usual rules. Decisions asks a local model questions such as whether to prioritize an issue. Hybrid can fall back to rules. Recorded replays saved assessments."},
  {"type":"text","text":"Without review skips the model’s advice about verification, mentoring, risk and interruptions. Without delegation skips advice about handing work to an agent. These choices remove advice, not the developers’ ability to review or delegate."},
  {"type":"text","text":"Step 1 day advances both workers. The daily totals show issues completed so far. Compare the increase from day three to day six for each team, then check the estimated cost and the defects that slipped through. Reset or change a selection to start both workers over."},
  {"type":"text","text":"The live town runs the playbooks independently. Select a developer to inspect their work. Its clock and counters do not track the worker rerun."},
  {"type":"text","text":"The six-day rerun on eight matched seeds found the same average delivery for Decisions and Hybrid. Decisions asked many more questions. The model runs locally and prices are illustrative, not Copilot rates. Recorded counts only replay cost, not the cost of making the recording."}
]

#### Visualization

slide-type: data
techniques: timeline, table, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
devices: direct-labels
continuity: After losing a maintainer, try changing how developers choose work instead of how they share knowledge.

#### Evidence

code: public/cracktro/studies/npc-cognition.json
code: public/cracktro/studies/npc-cognition.js
code: public/cracktro/studies/cognition-town.js
docs: spec/empirical/npc-cognition.md
