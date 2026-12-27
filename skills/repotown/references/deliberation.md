# Simulate a disputed change

Build with `npm run build`, start `node src/runtime/serve.mjs --city --port 0`
and open `/examples/deliberation.html` on the printed origin. Inspect the
issue or a participant, open **Discussion**, then compare **Research** with
a resident's perspective. **Map** follows argument targets, replies and
proposal choices. Try a test before voting. Allow simulated time for
delivery, then **Record decision**. A blocked result is not approval.

## Author one synthetic discussion per board

Omit `game.simulation.deliberation` or set it to `false` for normal play.
This example assumes residents `ada`, `bea` and an issue `identity`:

```js
const deliberation = {
  id: "id-format", target: "identity", objective: "Accept string user IDs",
  protocol: "maintainer", authority: "ada", expert: "bea", deadline: 86400,
  requireDecision: true,
  actors: [
    { id: "ada", role: "Maintainer", priors: { legacy: .2 }, horizon: .3 },
    { id: "bea", role: "CLI owner", domains: { api: .9 }, priors: { legacy: .9 } },
  ],
  claims: [{ id: "legacy", kind: "requirement", domain: "api",
    text: "Existing integer clients must still work", truth: true,
    behavior: "parse", positive: "both", negative: "strings" }],
  events: [
    { author: "ada", kind: "proposal", proposal: { id: "switch", action: "direct", cost: 20 } },
    { author: "bea", kind: "counterproposal", proposal: { id: "bridge", action: "adapter",
      cost: 58, maintenance: 47, assumptions: ["legacy"] } },
  ],
};
```

Pass this object under `game.simulation`. From a local editor:

```js
const board = world.playbooks;
board.discuss("send", { author: "bea", kind: "evidence", channel: "inline",
  claim: "legacy", position: 1, confidence: .9, relation: "supports", subject: "m2",
  evidence: { id: "cli-test", source: "test", reliability: .95 } });
// After delivery, inspect what Ada actually read before choosing.
board.discussion("ada");
board.discuss("vote", { author: "ada", choice: "bridge" });
// After the ballot arrives:
board.discuss("record");
```

Use `send` for structured messages and `clarify`, `evidence`, `consult`,
`review`, `experiment`, `facilitate`, `deadline`, `escalate`, `vote`, `record`
or `reopen` for editor actions. An evidence request asks a question; it
does not create evidence. An experiment needs a synthetic reference and
draws a noisy observation (`experimentReliability`, default .95). To make
an assigned resident respond, [declare a discussion rule](deliberation-policies.md).
No language-model call is required.

## Semantics and boundaries

- A `claim` can be a requirement, constraint, criterion, dependency or fact.
  `truth` is for observation generation and evaluation, not policy input.
  Mapping `behavior` to a specification gives the implementer two interpretations.
  Strength above .5 selects `positive`, below .5 `negative`; a tie leaves the
  ordinary specification in control. Existing tests and the user's reference
  remain independent. Revising requirements can challenge a settled decision.
- Beliefs start at personal priors. `update: "mass"` combines prior and
  age-discounted observations. `"odds"` is a signed log-odds heuristic, not
  fitted Bayesian inference. Set `halfLife` in seconds, `confidenceRadius`
  in [0,1], and independent `social` coefficients in [0,1]. See the
  [weights](https://github.com/githubnext/repotown/blob/main/src/engine/playbooks/deliberation-beliefs.js).
  Preserve `evidence.lineage` across relays. AI assessments default to a
  common model/claim root. Digests can transmit missed evidence, not extra
  independent confirmations. A claim without a position adds no belief mass.
- `audience` defaults to other participants. An explicit audience defaults to
  private; use `visibility: "repository"` for public, targeted notifications.
  `direct` requires one private recipient. Use `replyTo` for threads, and
  `subject` with `supports`, `contradicts`, `qualifies`, `depends`,
  `supersedes`, `resolves` or `requests` as the `relation` for arguments.
  A factual test cannot adjudicate a priority dispute. Only public commitments
  and objections enter governance.
- `individual`, `maintainer` and `commit` use the authority's ballot;
  `commit` retains dissent rather than simulating agreement. `expert` and
  `leadership` require the designated actor, `owner` all listed owners.
  `majority` and `weighted` require over half the non-abstaining vote,
  `unanimity` every eligible voter, `rough` two thirds without unresolved
  factual or requirements objections, `consent` no applicable objection.
  `rfc` waits for the deadline, `deadline` uses unique plurality, `experiment`
  requires a public test. Configure `eligible`, `quorum`, `weights`, direct
  `delegation`, `veto` and `leader` for escalation. At expiry the board
  attempts a tally, deferring if blocked. `reopen` clears votes, not history.
- `requireDecision` gates new coding/delegation claims on the target issue.
  `reject` and `postpone` do not release it. Use a native architecture approach
  as the proposal action or supply a validated `architecture.changes` entry
  targeted at `identity:bridge` (issue ID plus proposal ID) for distinct
  operations. A vote never grants GitHub permissions, passes CI or merges.
  Records retain dissent, assumptions and eventual outcomes. `document: false`
  forgoes the component memory entry; `ttl` bounds document access for
  non-voters. Organizational knowledge retains its own decay and obsolescence.

## What is measured

Communications use simulated seconds. Writing, gathering, interruption,
reading and comprehension are scheduled demand, not a guarantee that a busy
resident serviced every notification. Synchronous channels charge duration
once per participant. `costScale` scales effort and `aiSpeed` scales AI writing.
Do not add demand again to attention logs. Matching local comments and review
submissions are mirrored without interpreting free text as evidence or a vote;
the other [channel names](https://github.com/githubnext/repotown/blob/main/src/engine/playbooks/deliberation.js)
model synthetic interactions, not GitHub integrations that publish content.

`board.discussion(id)` is a participant projection. `board.discussion()`,
`board.save()` and `board.snapshot().deliberation` are privileged research
data, never provider prompts. These are local synthetic worlds; no private
thread transport or editing in multiplayer, history or hosted repository views.
Portfolio reports keep metrics per native repository. For TownSignal use
`SELECT discussionMessages, discussionSeconds, decisionCount, decisionReversals FROM halls`.

Bounds: 32 actors, 32 claims, 16 proposals, 96 recent messages, 32 open
items, 16 records, 32 observations and 16 history points per actor/claim.
Compaction keeps bounded author, lineage and dissent summaries, not a full
audit log. A saturated belief ledger stops admitting new roots; inspect
`saturated`. Agreement, attention and correctness are separate measurements.
See the [ODD+D and matched experiment](https://github.com/githubnext/repotown/blob/main/spec/empirical/endless-pull-request.md),
[literature](https://github.com/githubnext/repotown/blob/main/spec/empirical/deliberation-literature.md) and
[aggregate holdout](https://github.com/githubnext/repotown/blob/main/spec/empirical/deliberation-validation.md).
