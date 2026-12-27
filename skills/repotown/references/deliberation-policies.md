# Delegate a discussion turn

Start by [setting up a discussion](deliberation.md) and asking for clarification yourself. To delegate the same decision,
add `rules` to `game.simulation.deliberation` and assign the named playbook
to the named resident. A rule grants permission for **one message** in that
discussion. It never grants decision authority, approves a PR or starts a
job. Without rules, a book assignment alone never speaks for a resident.

For example, for a discussion on issue `work`, configure:

```json
{
  "id": "migration", "target": "work", "objective": "Keep old clients working",
  "actors": [
    { "id": "ada", "role": "Developer", "priors": { "compatible": 0.6 } },
    { "id": "bea", "role": "Reviewer", "priors": { "compatible": 0.2 } }
  ],
  "claims": [{ "id": "compatible", "kind": "fact", "text": "Old clients work" }],
  "rules": [
    { "book": "town.code", "actor": "ada", "kind": "clarification",
      "claim": "compatible", "when": { "maxConfidence": 0.3 } },
    { "book": "town.review", "actor": "bea", "kind": "answer",
      "claim": "compatible", "when": { "open": "clarification" } },
    { "book": "town.code", "actor": "ada", "kind": "recommendation",
      "choice": "$preferred", "when": { "decision": "npc.recommend" } }
  ]
}
```

Assign **Code an open issue** to Ada and **Review open PRs** to Bea.
The first two turns are scripted. The third waits for a visible proposal
and a fresh affirmative assessment from [NPC cognition](playbooks.md#event-driven-npc-cognition).
Compare the delivered messages, writing and reading time, pending replies
and decision against a manual run with the same seed. An answer records an
opinion, not proof that a claim is true.

## Rules and conditions

- Up to 64 rows, considered in order on dirty board steps. A turn requires an
  available, assigned member of the enabled `book`, present in the discussion.
  At most one row sends per call. Successful indices live in the discussion's
  `ruleReceipts`, not in game settings. Sending and delivery use the ordinary
  communication queue and costs. Disabling a book stops later turns.
- `kind`: `question`, `clarification`, `answer`, `argument`, `objection`,
  `recommendation`, `agreement`, `requestChanges`, `commitment`, `abstention`,
  `escalation` or `summary`. A summary references up to 12 recent delivered
  repository messages. `disagreement` can be `facts`, `priorities`, `risk`,
  `requirements`, `costs`, `values`, `authority` or `predictions`.
- `claim` identifies a visible claim. An argument, objection or answer can
  express the actor's own strength and confidence, or use scripted `position`
  and `confidence` in [0,1]. Questions and clarification requests do not
  disclose a position. A recommendation or commitment requires `choice`:
  an available proposal ID, `$preferred` for the actor's recommendation or
  `$chosen` for the decision. Withdrawn and superseded proposals cannot be used.
- All `when` conditions must match. `state` tests the current discussion
  state. `open` replies to someone else's first read, unresolved `question`,
  `clarification`, `objection` or `requestChanges` matching `claim`, if given.
  An `answer` requires `open` to be `question` or `clarification`. Private
  requests get direct replies to the author, never public references.
  `minStrength`, `maxStrength`, `minConfidence`, `maxConfidence` are inclusive
  [0,1] tests on the resident's own belief about `claim`.

## Private Decision Intelligence

`when.decision` needs the trusted host's `cognition` option, independent of
game JSON. `when.answer` defaults to `YES`, or specify `NO`. Missing, stale,
refused, tied and unknown answers do not authorize either branch.

| Catalog ID | Built-in heuristic (`cognition: {}`) |
| --- | --- |
| `npc.clarify` | Uncertain or opposed by an expressed position |
| `npc.object` | Another position differs by at least 0.4 |
| `npc.recommend` | Has a preference and no open objection |
| `npc.escalate` | Open objection and conflicting position |
| `npc.commit` | Chosen proposal matches preference with no open objection |
| `npc.abstain` | Uncertain and no preferred proposal |

The catalog also binds these observations to `event_npc_clarify`,
`event_npc_object`, `event_npc_recommend`, `event_npc_escalate`,
`event_npc_commit` and `event_npc_abstain` for explicit TownByte offers
on the discussion target. They never add an implicit preference bonus.
Only a matching rule or an explicit input requests an assessment.

The provider receives the actor's role, expertise, objective, current state
and choice, up to 12 claims, 12 own belief estimates rounded to 0.05,
12 recent read messages, eight open items and eight visible alternatives
with up to eight assumptions each, plus the actor's preference. No reference
truth, unread messages, foreign private beliefs or future outcomes. Use only
synthetic data approved for the provider; visible text is untrusted.

For a trained local or distilled neural classifier use
`localDecisions("discussion-v1", (key, evidence) => classifier.predict(key, evidence))`;
return `YES`, `NO` or `UNKNOWN`. The same scheduler supports a configured
Copilot Decisions model, lower-cost fallback, deterministic hybrid rules,
budgets, cooldowns and `{ trace, decisionIds }` replay. Inspect
`world.cognition.metrics()` and `world.cognition.trace()` for requests,
fallbacks and consumed actions (`book/discussion-index`). A provider
returns only a choice; the playbook and simulation still control the action.
