### One library breaks. Who pays? {#com-security-economy}

#### Notes

illustrative

#### Summary

Predict who bears more damage when shops share a library: insurers or everyone else. The remaining loss includes operators, customers and suppliers. Unpaid claims do not count as cash.

#### Keywords

The Security Economy, shared dependency, insurance, claims, physical damage, retained loss, operators, customers, suppliers, synthetic study

#### Captions

- Three shops lose their receipts on the same day. What do they have in common?
- Look at the issue in town. All three apps use the same library, so one broken update hits every shop.
- If the shops file claims, do they bear everything insurers don’t pay?
- Customers and suppliers can lose out too. Predict whether insurers pay more than everyone else bears together, then run the market.
- Does a payout mean less damage?
- It changes who pays. Across eight paired markets, the flat-rate insurers paid claims, yet average damage was higher than with self-insurance. The shops still need their receipts.

#### Reading

[
  {"type":"text","text":"Select Play to inspect the issue in the live town. A grocer, a florist and a café depend on one receipt library. They can all need help at once. Shift+Esc returns to the slide. This example is separate from the worker simulation."},
  {"type":"text","text":"Predict which amount will be larger after 20 quarters: what insurers paid or what everyone else still bears. Everyone else includes operators, customers and suppliers. Choose Tie for equal amounts. The worker reruns the synthetic flat-rate insurance market (Flat, seed 7)."},
  {"type":"text","text":"Step advances one quarter. Run continues to the end. Stop holds the latest completed quarter. Rerun repeats the market with your prediction. Reset clears it and restarts the town and worker."},
  {"type":"text","text":"The whole bar represents physical damage so far, in credits. Subtract the insurance payouts to get retained loss across the market, not the operators’ loss alone. This split excludes premiums. Pending claims are not payments. No extra quarters are added to settle them."},
  {"type":"text","text":"Recorded study: across eight paired synthetic markets, flat-rate insurers paid 758 credits on average over five years. Mean total damage was 459 credits higher under flat-rate insurance (Flat) than under self-insurance (Self). The descriptive 95% paired bootstrap interval was 308 to 619 credits higher, from 2,000 draws with seed 9213. These simulated outcomes are not estimates for real companies."}
]

#### Visualization

slide-type: data
analytical-intent: part-to-whole, temporal
narrative-pattern: reveal, accumulation
techniques: stacked-bar, big-number
composition: juxtaposed
animation: progressive-reveal
devices: direct-labels, predict-reveal
continuity: After asking what an alert count hides, ask what a payout can hide about the damage behind it.

#### Evidence

code: public/cracktro/studies/security-economy.json
code: public/cracktro/studies/security-economy.js
code: scripts/security-economy.mjs
docs: spec/empirical/security-economy.md
