### A resident takes the offer with the highest score, and every term is a dial {#dev-priorities}

#### Notes

illustrative

#### Summary

Each resident ranks every eligible offer with one score: base priority plus preference, affinity, relationship and urgency, minus risk and switching cost, plus maintenance and 600 times coins per expected occupied minute, then claims the top offer that clears its minimum score.

#### Keywords

weighted scoring, score formula, priorities, personal priority, preferences, preferenceOffset, affinity, relationship, buddies, team, urgency, work.priority, security, maintenance, ux, risk aversion, PR size, conflicts, switchCost, minimumScore, willingness threshold, reward rate, coins, expected occupied minutes, board.status, todo, rejected, trace, claimed, parts, same seed, town.review, town.code, config.playbooks, game.simulation.developers

#### Captions

- One resident holds two playbooks, review and code, and has four offers on the table. Which one wins?
- The one with the highest score. Every offer adds up the same terms: the rule's priority, a seeded preference draw, affinity for the domain, a relationship bonus for a buddy's pull request, urgency from the work's priority, minus risk for big reviews, plus pay per expected minute.
- So by default the security fix and the dark theme tie at about fifteen, and the small review sits at eleven?
- Right, and a tie goes to the older work, then the seat. Now drag the review priority to fifteen. The town reloads with the same seed and the small review jumps to the top at twenty-one, because only that one dial changed.
- And if I raise the minimum score?
- Every offer falls below it and the resident stays idle; the board lists each refusal. Press Let the resident choose and the claim in the engine's own trace carries exactly the same parts.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/priorities, seed dev-priorities, clock paused at Monday 09:00. One resident holds the town.review and town.code starters. Offers: code #1 (api, security), code #2 (ui, ux), review PR #11 (ui, 60 lines, by a buddy teammate), review PR #12 (api, 640 lines, by Copilot). Values are simulated, read from board.status and the board trace."},
  {"type":"code","language":"text","caption":"Score formula","text":"score = base priority + preference + affinity + relationship + urgency - risk - switching cost + maintenance + 600 * coins / expected occupied minutes"},
  {"type":"table","caption":"Where each term comes from","columns":["Term","Source"],"rows":[
    ["base priority","rule priority (review 5, code 7) or a personal { id, priority } override in config.playbooks"],
    ["preference","seeded draw from the rule model's preferenceOffset (default -3, 0, +3 at 20/60/20%)"],
    ["affinity","game.simulation.developers.<id>.affinity for the work's domain"],
    ["relationship","reviews only: +4 buddy author, +2 teammate"],
    ["urgency","work.priority: security +6, maintenance +2, ux 0"],
    ["risk","reviews only: riskAversion * (size multiplier - 1 + 2 if conflicts); 1, 2 or 4 by changed lines"],
    ["switching cost","switchCost when taking a delegation while busy"],
    ["maintenance","refactor strategy only: debt benefit / 10, bounded -5 to +10"],
    ["600 * coins / minutes","review 2 coins, code 5 coins over the expected occupied minutes"]
  ]},
  {"type":"table","caption":"Ranked offers (score) under each dial setting","columns":["Setting","1st","2nd","3rd","4th"],"rows":[
    ["defaults","code #1 15.2","code #2 15.2","review #11 11.1","review #12 2.3"],
    ["review priority 15","review #11 21.1","code #1 15.2","code #2 15.2","review #12 12.3"],
    ["ui affinity +10","code #2 25.2","review #11 21.1","code #1 15.2","review #12 2.3"],
    ["not a buddy","code #1 15.2","code #2 15.2","review #11 9.1","review #12 2.3"],
    ["not a buddy, risk aversion 0","code #1 15.2","code #2 15.2","review #11 9.1","review #12 5.3"],
    ["minimum score 20","idle","","",""]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/board.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/manifest.js
code: public/play.js
docs: skills/repotown/references/playbooks.md

#### Rank

total: 74.2
scores: thesis 2, arc 2, focus 1, encoding 3, evidence 2, voice 3, memorability 3
fingerprint: 57deb4deb520
rubric: 1
ranked: 2026-12-18
why: Six controls, the formula and a breakdown compete before the first move; not every term is a visible dial.
fix: Use a ranked-bar reveal for one review-priority adjustment. Title: Raise review priority and watch Ducky change jobs.

