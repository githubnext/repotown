### Publishing a fix doesn’t end an incident {#com-fragile-ecosystem}

#### Notes

illustrative

#### Summary

In The Fragile Ecosystem, ship a broken patch and follow two routes from incidents to recoveries. Compare weekly and daily checks to see why a published fix still has to reach users.

#### Keywords

The Fragile Ecosystem, dependencies, packages, cargo, upstream release, version adoption, update pull requests, compatibility, CI failures, incidents, recovery

#### Captions

- We shipped a fix. Can I close the incident?
- Check the dock first. Your package is available, but the town across the river might still be running yesterday’s version.
- What if both towns have the same number of incidents?
- Follow the arrows to the other side. How many incidents have actually ended by the time we stop the clock?
- Where can I see what happened in between?
- Open the details to compare failed checks and merged pull requests. Then inspect a boat in the automated town to see which version arrived.

#### Reading

[
  {"type":"text","text":"The Fragile Ecosystem. Predict which town recovers by day 14. Ship the broken patch, then step one day at a time or run both policies. Each arrow connects incidents with recoveries. Show details compares the full worker counts. Reset restores the same pair."},
  {"type":"text","text":"The worker reruns the manual and automated policies on the same synthetic network. A published version is available for adoption, not necessarily installed. Failed update checks and incidents are different outcomes. A fix is not a recovery until it reaches the affected consumer."},
  {"type":"text","text":"One worker rerun uses seed 7. In the recorded study of 8 paired synthetic networks, automation averaged 13.9 more recoveries than weekly manual checks by day 14 (paired 95% bootstrap interval: 8.8 to 18.8). There was no difference in incident counts at that cutoff."},
  {"type":"text","text":"The rerun reproduced those averages on the original networks. A separate test compared grouped updates with daily automation. Grouping reduced exposure on some network shapes but made no difference on a star, where every project connects to one hub."},
  {"type":"text","text":"These are not estimates of how real repositories behave. The incompatible release and update policies are model inputs. Later releases and an advisory also affect the results."}
]

#### Visualization

slide-type: data
analytical-intent: flow, comparison
narrative-pattern: journey
techniques: flow-diagram, table, map
composition: juxtaposed
animation: progressive-reveal

#### Evidence

code: public/cracktro/studies/fragile-ecosystem.js
code: public/cracktro/studies/fragile-ecosystem.json
code: public/cracktro/studies/fragile-town.js
code: scripts/fragile-ecosystem.mjs
docs: spec/empirical/fragile-ecosystem.md

#### Rank

total: 86.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 2
fingerprint: 581cad64c4b4
rubric: 3
ranked: 2026-12-27
why: The dock makes delivery concrete. Day 14 resolves the prediction clearly: 21 incidents each, 0 versus 21 recoveries. Synthetic scope and uncertainty are explicit. Routes and details have strong contrast in both captures, though both render dark. Boat versions require inspection, map labels are tiny, and Capture City trace obscures status text.
fix: Use a paired flow diagram with version labels at each dock. Title: “Follow the fix until it reaches users.”
