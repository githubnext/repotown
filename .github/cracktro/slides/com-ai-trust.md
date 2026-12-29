### Delegating to Copilot doesn’t prove trust {#com-ai-trust}

#### Notes

illustrative

#### Summary

Compare optional and required human review on the same synthetic workload. Change the cost of checking Copilot’s work or report a rollback, then compare Ada’s beliefs with what the team delegates and delivers.

#### Keywords

Copilot, AI trust, distrust, delegation, human review, verification cost, API rollback, technical debt, matched seeds

#### Captions

- Ada just heard that a Copilot change broke an API. Would she still hand it another issue?
- She might. She can be wary of API changes and still want help writing tests.
- What if another person has to check every pull request?
- That gives her a second pair of eyes, but someone has to spend the time. Try raising the cost of checking.
- So which number tells me whether she trusts Copilot?
- Not the team’s delegation count. Compare Ada’s trust and distrust separately, then see how much work actually landed. These are simulated choices, not survey results.

#### Reading

[
  {"type":"text","text":"Predict whether four authors delegate more to Copilot when a human must review every pull request. The worker replay compares optional and required review with the same issues. The live town shows required review."},
  {"type":"text","text":"Step one day or finish all four. Changing verification from 15 to 120 minutes or toggling the rollback report restarts both policies on the same seed. With the report on, all four authors learn at the start of day two that a Copilot API change was rolled back."},
  {"type":"text","text":"Trust and distrust are separate scores out of 100, averaged over Ada’s tasks. Failures are those Ada observed. Compare team delegations and human reviews with merged PRs, value from clean merges and minutes of technical debt."},
  {"type":"text","text":"The ten-day study replayed the same 12 synthetic towns, not the four-day example here. When delegation was useful and cheap, authors kept using it despite high distrust. In a separate staffing test, extra reviewers shortened the queue but more defective changes merged too."}
]

#### Visualization

slide-type: data
techniques: table, bar-chart, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison
narrative-pattern: contrast
devices: direct-labels
continuity: From a rule that changes the review queue to the choices developers make when they know a reviewer will check their work.

#### Evidence

code: public/cracktro/studies/ai-trust.json
code: public/cracktro/studies/ai-trust.js
code: public/cracktro/studies/ai-trust-town.js
docs: spec/empirical/ai-trust-odd.md
docs: spec/empirical/ai-trust-results.md

#### Rank

total: 83.3
scores: thesis 3, arc 2, focus 2, encoding 2, evidence 3, voice 3, memorability 3
fingerprint: e5c9655d2d59
rubric: 1
ranked: 2026-12-21
why: At 120 minutes, Ada’s identical trust scores accompany different delegation counts. The synthetic one-seed caveat and conversational explanation land the distinction, but eight simultaneous metrics and overwritten prior results make the turning point easy to miss.
fix: Use directly labelled small multiples to retain both verification costs: “Compare Ada’s beliefs before you interpret team delegations.”

