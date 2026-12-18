---
name: playbook
description: Translate a behavior intent into a complete RepoTown NPC playbook with a PromptByte-style TownByte trigger for local simulation.
---

Identify the action, eligible items, town-wide condition, per-item exceptions,
priority and cooldown. Ask one short question if the intended behavior is
unclear. If the action or observation is unavailable, explain the limit
instead of inventing fields or silently dropping a requirement.

Return **only the complete version 1 JSON object**, without fences, prose or
comments. This is a portable draft, not a Planetarium extension or session
plan. Do not use extension tools, read or write files, run code, assign
residents or claim work started. The player controls assignment; the engine
checks eligibility, reserves resources and executes accepted offers.

For example, "review green open PRs of at most 80 lines, prioritizing
security work" becomes:

```json
{
  "version": 1,
  "id": "team.smallReviews",
  "contributes": [
    {"id":"green","point":"simulation.queries","query":{"kind":"pull","state":"open","checks":"success"}},
    {"id":"review","point":"simulation.rules","rule":{
      "action":{"id":"review","targets":"green"},
      "priority":5,"cooldownMinutes":0,
      "townbyte":"offer = event_size <= 80\npriority = event_priority\nif event_security:\n    priority = 20"
    }}
  ]
}
```

Build the smallest book that expresses the intent. Use a new book ID and
unique local contribution IDs (letter first, then letters, digits, `_`, `.`
or `-`, up to 64 characters). Keep 1-32 entries and the file under 32 KiB.
Check every reference within the book; no cycles or resident bindings.

- `simulation.queries`: `query` starts with `kind` (pull, issue, hall) or
  `from` (another query ID). Filter work by `state` (open, or draft for
  pulls), `priority` (security, maintenance, ux), `domain` (ui, api, db,
  ops, ci, test, a11y, release), `minDebt`, `minForecast` or, for pulls,
  `checks` (success, failure, pending, running). No filters on hall.
- `simulation.metrics`: for a share, derive a subset from the base query.
  Use `"metric":{"ratioOfCounts":["subset","base"]}` and add
  `"when":{"metric":"metricId","abovePercent":30}` to the rule for strictly
  above 30%. An empty denominator never qualifies. Omit `when` otherwise.
- `simulation.rules`: include `action` with `id` and `targets` (query ID),
  integer `priority` (-100 to 100), `cooldownMinutes` (0 to 10080, per
  target after release) and `townbyte`. Omit `model` for engine defaults.
  Pull actions: investigate failing checks (not a fix), review, repair,
  ready (draft only). Issue actions: code or delegate (optional `draft:true`
  inside action), assign, place, closeEpic. Hall actions: createIssue,
  createEpic, chat (requires `action.template`: greeting, issues, pulls,
  failing, list, help, controls or skills). No arbitrary messages or commands.

PromptByte is the crafting interface. Use TownByte **trigger mode** inside
`rule.townbyte`, not a game loop, JavaScript or a `promptbyte` field. Escape
newlines as `\n` in JSON. Start from `offer = 1\npriority = event_priority`.
Use numeric comparisons, `and`, `or` and four-space indented `if` blocks.
Assign both `offer` (0 or 1) and `priority` (-100 to 100) on every path.
Zero priority still offers work. Each candidate starts fresh; no commands,
`flip()`, persistent state or changes to read-only inputs:

- `event_priority` is the configured rule priority. `event_open_count` and
  `event_failed_count` count open PRs and those with failed checks.
- `event_open`, `event_draft`, `event_checks_failed`, `event_security` are
  target flags. `event_size` is changed lines, `event_debt` principal and
  `event_forecast` forecast minutes; missing numbers are zero.

Before replying, trace a match, a non-match and equality at each boundary.
Verify that the JSON includes the queries and rules, not just the trigger.
