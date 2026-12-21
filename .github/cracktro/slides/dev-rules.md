### A playbook's queries decide what a resident may take; the engine says why it won't {#dev-rules}

#### Notes

illustrative

#### Summary

A playbook's queries, metrics and rules decide which issues a resident may act on, the scenario decides whether the resident is qualified and how many agent sessions it may run, and the engine names the reason for every refusal.

#### Keywords

playbook manifest, rule grammar, simulation.queries, simulation.metrics, simulation.rules, query filters, kind, from, state, domain, priority, checks, minDebt, minForecast, ratioOfCounts, when, abovePercent, action, targets, strategy, cooldownMinutes, eligibility, qualification, skills, sessionLimit, claims, seats, Not qualified, Already assigned, Already has a pull request, Session limit reached, board.status, rejected, manifest diff, same seed, work hours, gaps, labels

#### Captions

- Here the resident holds one small playbook: a query for open issues and a rule that codes them. Six issues, two offers. Why not the other four?
- The engine says why, item by item. The database query and the key rotation: not qualified, because the resident has no db or ops skill. The date picker is already assigned to someone else, and the webhook fix already has a pull request.
- Then I narrow the query to the api domain.
- The diff shows one changed line, and four issues stop being targets at all. That's different from a refusal: the playbook never offered them.
- What about a condition? Code only when more than half the open issues are security work.
- Three of six is fifty percent, and the comparison is strict, so the rule is gated: fifty percent is not above fifty percent. Lower it to twenty-five and the offers come back. Switch the action to delegate with a session limit of zero and every eligible issue says session limit reached.
- And labels or personal work hours?
- Not in the grammar today. Queries can't filter by label, shifts are fixed at weekdays nine to five, and there's no per-rule work-in-progress cap.

#### Reading


[
  {"type":"text","text":"Synthetic town demo/rules, seed dev-rules, clock paused at Monday 09:00. One resident (skills ui 85, api 80) holds the custom playbook team.pick. Each control rebuilds config.playbooks[0].manifest or game.simulation.developers and reloads with the same seed; verdicts are read from board.status. Values are simulated."},
  {"type":"table","caption":"Rule grammar","columns":["Where","Fields"],"rows":[
    ["query (simulation.queries)","kind or from, state: open, domain (ui, api, db, ops, ci, test, a11y, release), priority (security, maintenance, ux), checks for PRs, minDebt, minForecast"],
    ["metric (simulation.metrics)","ratioOfCounts: [numerator query, denominator query] of the same kind"],
    ["rule (simulation.rules)","when { metric, abovePercent }, action { id, targets, strategy }, priority -100..100, cooldownMinutes 0..10080, model"],
    ["scenario (game.simulation.developers)","skills (qualification), sessionLimit 0-8, minimumScore, affinity, team, buddies"],
    ["engine (fixed)","one claim per issue or PR seat, one foreground task, weekdays 09:00-17:00, contributors cannot review"],
    ["missing (gap)","label filter, per-resident schedule, per-rule WIP cap"]
  ]},
  {"type":"code","language":"json","caption":"Starting manifest","text":"{ \"version\": 1, \"id\": \"team.pick\", \"contributes\": [\n  {\"id\":\"open\",\"point\":\"simulation.queries\",\"query\":{\"kind\":\"issue\",\"state\":\"open\"}},\n  {\"id\":\"pick\",\"point\":\"simulation.rules\",\"rule\":{\"action\":{\"id\":\"code\",\"targets\":\"open\"},\"priority\":7,\"cooldownMinutes\":0}}\n]}"},
  {"type":"table","caption":"Engine verdicts per issue under each edit","columns":["Issue","Default","domain: api","when share > 50%","delegate, sessionLimit 0","skills.db 70"],"rows":[
    ["#1 api security","offer 1, score 15.2","offer 1","gated: 50% is not above 50% (3/6)","Session limit reached","offer 1"],
    ["#2 ui ux","offer 2, score 12.2","not a target","gated","Session limit reached","offer 2"],
    ["#3 db","Not qualified for db","not a target","gated","Not qualified for db","offer 3, score 11.2"],
    ["#4 ui, assigned to Mona","Already assigned","not a target","gated","Already assigned","Already assigned"],
    ["#5 api security, has PR #11","Already has a pull request","Already has a pull request","gated","Already has a pull request","Already has a pull request"],
    ["#6 ops security","Not qualified for ops","not a target","gated","Not qualified for ops","Not qualified for ops"]
  ]}
]

#### Evidence

verified: 841be86882bcc48d96da7c1a4c61a5c7cc6dc90b 2026-12-13
code: src/engine/playbooks/manifest.js
code: src/engine/playbooks/board.js
code: src/engine/playbooks/simulation.js
code: src/engine/playbooks/settings.js
code: src/engine/playbooks/attention.js
code: public/play.js
docs: skills/repotown/references/playbooks.md

#### Rank

total: 74.2
scores: thesis 3, arc 2, focus 1, encoding 2, evidence 2, voice 3, memorability 3
fingerprint: 1e8a40a33fa2
rubric: 1
ranked: 2026-12-18
why: The form, six rows and grammar bury the distinction between excluded and unqualified.
fix: Use a before-and-after table to highlight one issue that disappears and one that remains ineligible. Title: See whether Ducky's rule skipped an issue or the engine refused it.

