### The Fragile Ecosystem {#com-fragile-ecosystem}

#### Notes

illustrative

#### Summary

Ship an incompatible patch and follow its cargo downstream. Compare manual and automated dependency updates to see why publishing a fix and recovering from a failure are different events.

#### Keywords

dependencies, packages, cargo, upstream release, version adoption, update pull requests, compatibility, CI failures, incidents, recovery

#### Captions

- It’s just a patch. Should we let a bot send it to every repository that depends on us?
- First, make a prediction. If the patch breaks an API, which team will find out sooner?
- Let’s ship it. Does every boat carry the new version now?
- Check the label at the dock. A package can be available upstream while a downstream repository still uses its old version.
- What if a check fails? Is that an outage?
- A failed check can stop an update before it reaches users. Compare failures with recoveries in this synthetic example, then try another day.

#### Reading

[
  {"type":"text","text":"Predict what happens when a patch breaks the API that other repositories use. Ship the patch on day one, then step one day at a time or run both update policies. Stop to inspect the cargo. Reset restores the same pair."},
  {"type":"text","text":"The worker reruns the manual and automated policies on the same synthetic network. A published version is available for adoption, not necessarily installed. Failed update checks and incidents are different outcomes. A fix is not a recovery until it reaches the affected consumer."},
  {"type":"text","text":"One worker rerun uses seed 7. In the recorded study of 8 paired synthetic networks, automation averaged 13.5 more recoveries than weekly manual checks by day 14 (paired 95% bootstrap interval: 8.6 to 18.3). There was no difference in incident counts at that cutoff."},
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
