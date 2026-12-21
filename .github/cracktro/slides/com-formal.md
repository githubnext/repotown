### Let two residents compete for one review seat {#com-formal}

#### Notes

illustrative

#### Summary

A review claim protects one owner and one payment for the current revision, but that safety rule cannot guarantee progress.

#### Keywords

formal verification, TLA+, bounded model checking, safety, liveness, property-based testing, concurrency, deterministic replay, playbooks, payroll, invariants

#### Captions

- Both reviewers see the same offer. Could the town end up paying twice?
- Watch the coins when Ada takes the job. There’s still enough to hire Bo, but the seat is already taken.
- What if we take away the budget and wait a day?
- The seat stays empty. Nobody gets paid twice, but nobody gets a review either. That’s why we check progress separately.

#### Reading

[
  {"type":"text","text":"In this synthetic town, Ada and Bo share the same review playbook. Pull request 101 passes its checks, needs one independent reviewer and pays two coins. The diagram follows the review seat from open to claimed to paid. Try to claim the seat, then advance one simulated day."},
  {"type":"table","caption":"Simulated review and payroll, in coins","columns":["Step","Ada","Bo","Free","Held","Paid"],"rows":[["Open","Offered 2 coins","Offered 2 coins","4","0","0"],["Claimed","Owns the review","Refused: claimed by Ada","2","2","0"],["One day later","Approved and paid","No matching work","2","0","2"],["No payroll, even after a day","Not enough payroll","Not enough payroll","0","0","0"]]},
  {"type":"text","text":"Residents choose in stable ID order. The first eligible claim ties the reviewer to this revision and reserves the fee together. Only that owner can settle the valid claim, freeing the seat and earning one payment for either approval or a request for changes. A replacement revision cancels an outstanding claim, releases its hold and clears old votes. Earned pay stays earned."},
  {"type":"text","text":"Safety means at most one owner per seat, one foreground task per person even with concurrent agent sessions, and no duplicate or stale payment. Issued coins equal free plus held plus paid plus expired coins. No coins expire in this example. Liveness asks whether work eventually finishes. The same seed, settings and ordered inputs replay the same choices, not a promise of fairness or progress. A seat may wait indefinitely without funding or eligible staff."},
  {"type":"text","text":"For property-based testing, generate sequences of claims, cancellations, revision changes and completions. Check ownership and payroll after every move. Replay a failing sequence with its seed, for example a late completion just after a new revision arrives. Passing sampled tests is not a proof."},
  {"type":"text","text":"The separate TLA+ review model explores possible event orders with two people, two session slots, two revisions, two required votes and three coins. It checks safety within those bounds. It does not verify the whole game, probability weights, every calendar behavior or eventual completion."}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
docs: skills/repotown/references/playbooks.md
code: src/engine/playbooks/board.js
code: src/engine/playbooks/simulation.js
code: spec/CityReview.tla
config: spec/CityReview.cfg

#### Rank

total: 89.4
scores: thesis 2, arc 3, focus 2, encoding 3, evidence 3, voice 3, memorability 3
fingerprint: 4a055bcff0fd
rubric: 1
ranked: 2026-12-18
why: The single seat and unfunded replay make both safety and progress tangible; terms arrive too early.
fix: Progressively reveal Ada claiming, Bo blocked and neither funded. Title: Two reviewers can race, but only one gets the seat.

