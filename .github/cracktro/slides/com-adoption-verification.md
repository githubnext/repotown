### Does delegation get more clean changes merged? {#com-adoption-verification}

#### Notes

illustrative

#### Summary

Predict whether letting authors delegate to Copilot increases clean merges. Replay the same issues with the same review rule, then compare one pair with an independent replication.

#### Keywords

agent adoption, verification, Copilot, delegation, clean merges, escaped defects, paired seeds, unfinished issues

#### Captions

- What if we keep the approval rule but let the authors hand work to Copilot?
- Both teams get the same sixteen issues. Each change still needs one independent approval. Which team will merge more changes without defects?
- Can’t I just count the issues they finish?
- A change can get through review with a defect. Make your prediction, then compare clean merges with unfinished issues.
- Would you change the team’s policy based on this pair?
- No. Even across sixteen fresh pairs, the range includes both a loss and a gain. These synthetic towns can’t tell us whether an investment pays off.

#### Reading

[
  {"type":"text","text":"Four authors and two reviewers tackle sixteen synthetic issues over four days. A works manually. B can delegate to Copilot. Both require one independent approval and sample human review time the same way."},
  {"type":"text","text":"Predict which team merges more changes without defects, or pick a tie. Step 4 days reveals clean merges, unfinished issues and escaped defects from one worker step on seed 2701. Reset study starts over. The live town illustrates delegation separately and does not supply the results."},
  {"type":"text","text":"Recorded independent replication: 16 synthetic paired seeds (3701–3716). Over four days B averaged 0.81 fewer clean merges than A (B − A: −0.81; pointwise 95% paired bootstrap interval: −1.81 to +0.13). The result is inconclusive and does not measure return on investment."}
]

#### Visualization

slide-type: data
techniques: table, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison
narrative-pattern: contrast
devices: direct-labels
continuity: Keep the approval rule fixed and change who can do the work.

#### Evidence

code: public/cracktro/studies/agent-adoption-verification.json
code: public/cracktro/studies/agent-adoption-verification.js
code: public/cracktro/studies/adoption-trial.js
docs: spec/empirical/agent-adoption-verification.md
