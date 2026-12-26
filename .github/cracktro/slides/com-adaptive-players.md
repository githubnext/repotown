### Does learning lead to more hands-off work? {#com-adaptive-players}

#### Notes

illustrative

#### Summary

Give two simulated Explorers the same pull requests and let only one learn. Compare how much work each verifies and how much of it runs hands-off over time.

#### Keywords

adaptive players, Explorer, learning, automation, verified pull requests, skill gain, trust, AI Credits

#### Captions

- If I learn to set up a workflow today, when will it start saving me work?
- Let’s try two Explorers on the same requests. One sticks with its starting strategy. The other can learn as it goes.
- What if they finish the same number of pull requests?
- Check the hands-off totals. A team can verify just as many changes while leaving more of the work to developers and workflows.
- So I shouldn’t add the two counts together?
- Right. Every hands-off delivery already counts as verified. Look for the first day the players differ, if they do. This is one simulated run.

#### Reading

[
  {"type":"text","text":"Predict which Explorer will automate more pull requests by day 14 and whether it will verify more overall. Both players get the same work from a fixed director. Static keeps its starting strategy. Learning can adapt from experience."},
  {"type":"text","text":"Step 1 day advances both workers and the separate live Explorer learning town. Select Play to inspect a pull request and press Shift+Esc to return. Finish runs the remaining days. Reset study starts over on seed 101."},
  {"type":"text","text":"Read the daily totals from left to right on a shared scale. Verified requests are complete with passing tests on the merged revision. Automated requests are a subset: workflows handled intake, developers reviewed and merged, and the player did not touch the request."},
  {"type":"text","text":"Compare unfinished requests and AI Credits spent alongside mean skill gain and trust. These scores describe simulated players. A single paired run cannot predict how real people will learn."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: bar-chart, table, map
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels
continuity: Hold the director fixed and change whether the player can learn. Follow the hands-off work into the automation band.

#### Evidence

code: public/cracktro/studies/adaptive-players.json
code: public/cracktro/studies/adaptive-players.js
code: public/cracktro/studies/population-town.js
