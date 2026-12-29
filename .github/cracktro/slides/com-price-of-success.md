### Can three maintainers keep up? {#com-price-of-success}

#### Notes

illustrative

#### Summary

Turn up word of mouth without hiring another maintainer. Compare active users and unfinished work, then see how many people stay when product quality falls.

#### Keywords

The Price of Success, adoption, retention, churn, community contributions, workload, matched seeds, releases, incidents

#### Captions

- Great news! People keep recommending our project. What are we going to do with all those new users?
- Watch the issue queue. The same three people still have to review changes and fix bugs.
- If the queue gets shorter, does that mean we caught up?
- Maybe. Try Leaky against Viral. Both have strong word of mouth, but one starts with worse quality. Check who’s still using it.

#### Reading

[
  {"type":"text","text":"The Price of Success is a synthetic study. Predict which team will keep more users and which will leave more work open. Viral increases word of mouth compared with Growth, without hiring anyone."},
  {"type":"text","text":"Choose a comparison and a seed. Step one day or run four weeks. Stop finishes the current day. Rerun, Reset or a new selection starts fresh. The live town follows the first policy. The two workers use the same staff and roadmap."},
  {"type":"text","text":"The bars show active users from day zero on the same scale of zero to 10,000. Acquisitions count people reached, not people retained. Compare Leaky against Viral for the effect of lower initial quality. Only Clear and the storms simulate production incidents."},
  {"type":"text","text":"Recorded rerun, 28 December 2026: by day 28, Viral averaged 802 more active users than Growth (95% bootstrap interval: 670 to 953 more) and 4.38 more unfinished issues and pull requests (0.88 to 8.13 more). These are the same eight paired seeds, not eight new towns. Your seed can differ."}
]

#### Visualization

slide-type: data
techniques: bar-chart, small-multiples, table, map
composition: juxtaposed
animation: progressive-reveal
analytical-intent: comparison, temporal
narrative-pattern: contrast, accumulation
devices: direct-labels
continuity: From a community of maintainers to the people who use their work and report its failures.

#### Evidence

code: public/cracktro/studies/price-of-success.json
code: public/cracktro/studies/price-of-success.js
code: public/cracktro/studies/success-town.js
code: scripts/price-of-success.mjs
docs: spec/empirical/price-of-success.md
