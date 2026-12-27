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
fingerprint: 54be6e7a0509
rubric: 3
ranked: 2026-12-27
why: Shipping the patch sets up a clear prediction. Day 14 delivers the surprise: 21 incidents in each town, but 0 versus 21 recoveries. The dock makes delivery tangible, though the tiny boats compete with the town and only the automated route shows a deployed version. The synthetic study distinguishes this run from eight paired simulations.
fix: Use a paired flow-diagram titled “Trace the fix from registry to dock.” Label each route with its deployed version and show the boat stopping short or arriving as the town updates.
