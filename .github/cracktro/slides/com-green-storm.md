### Green checks can hide a retry storm {#com-green-storm}

#### Notes

illustrative

#### Summary

Compare first passes with green checks after retries. Diagnose a shared outage, limit the retries and decide what to do when a new town fails for a different reason.

#### Keywords

Green Storm, GitHub Actions, flaky tests, shared failures, retries, runner queue, reviewers, backoff, quarantine, escalation

#### Captions

- My pull request passed on the second try. Can I forget about the first failure?
- Count the runner minutes you spent getting there. Now imagine a whole team pressing rerun together.
- What if those failures have the same incident ID?
- Give the service time to recover. Limit how many retries the team can spend, and keep unsafe work out of the queue.
- Will that work in the next town?
- Check the evidence. A broken test might need a code change. These synthetic towns let us practice telling the difference.

#### Reading

[
  {"type":"text","text":"Predict whether retrying once improves first-pass reliability. Step one hour or finish six simulated hours. Compare green checks, attempts, runner minutes, wait and human investigation time. The live town shows the second policy. Reset starts over."},
  {"type":"text","text":"Choose a response to the most common first failure. A flake can pass unchanged. A shared incident calls for backoff. A deterministic defect needs repair. Raise the load, apply a shared retry budget, then diagnose an unseen town with a different failure mix."},
  {"type":"text","text":"A separate test replayed the same two seeds with just one runner slot instead of two. Retrying still turned more checks green than stopping, but jobs waited longer on average. Two seeds illustrate the bottleneck, not its likely size."},
  {"type":"text","text":"These synthetic examples illustrate trade-offs, not estimates for real repositories. A green retry leaves the first failure and its cost in the record. Quarantined work is not green."}
]

#### Visualization

slide-type: data
analytical-intent: comparison
narrative-pattern: contrast
techniques: table, map
composition: juxtaposed
animation: progressive-reveal

#### Evidence

verified: 84e69f2cb2f0c4764ba1825af7bb616c5176c70e 2026-12-28
docs: spec/empirical/recovery-policy.md
code: public/cracktro/studies/green-storm-town.js
code: public/cracktro/studies/green-storm.js
code: public/cracktro/studies/green-storm.json
code: src/engine/playbooks/recovery.js

#### Rank

total: 89.4
scores: thesis 3, arc 3, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: 062cfba3122e
rubric: 1
ranked: 2026-12-21
why: The manual experiment turns a prediction into a striking result: seven extra runs buy three more green PRs without improving first-pass reliability. The diagnosis and transfer questions give the band a strong close, but seven equally prominent metrics make readers hunt for the payoff.
fix: Use the juxtaposed comparison table technique to highlight First, Now and Runs, muting secondary costs. Retitle: “Retries can turn more PRs green without improving first-pass reliability.”

