# Organization actor identity

Organization actor identity is the pair `(origin, id)`. Resident IDs remain the
unqualified map keys used by existing human-facing code. An agent uses a
separate internal key when its ID collides with another origin, including an
outside contributor, preserving legacy keys and seeded trait draws for
noncolliding actors. These internal keys are map-local symbols, not strings or
globally interned symbols, so every accepted string remains available as an ID.
They are allocated only for stored actors and are rebuilt from records on
restore. Registration order does not affect the resulting pair.

If a resident joins after an agent with the same ID was registered, the agent
is moved to its namespaced key before the resident is registered. Removing and
re-adding that resident changes only the resident's employment state. Saves
store actor records with their origin and logical ID; restoration rebuilds the
internal keys from both records. Edges recorded to an agent before that
resident joined are retargeted to the namespaced agent; new colliding-agent
edges also store their target origin.

An outside contributor whose ID later enters the resident roster remains the
same actor: existing history and `origin: "outside"` are retained, and roster
synchronization marks the actor employed instead of creating a second record.
This treats the roster entry as the same human identity, not a resident/agent
collision. Synchronization does not otherwise rewrite its lifecycle stage or
access field. Save/restore preserves that identity and history.

Legacy saves can contain one record whose component skills were updated by
both participants. Depending on when the resident joined, that record may be
marked `resident` or may still be marked `agent` with `employed: true`. When
and the actor is rostered, resident or promoted-agent skills are retained as
shared legacy knowledge rather than split into invented human and agent
histories. An `outside` record is not treated as mixed agent history, even when
it is employed and its ID matches a known engine: employment can represent
promotion of that same outside contributor, and the save cannot tell whether
the engine also contributed. Such skills remain on the outside actor; any
engine contribution in them cannot be reconstructed. Subsequent practice is
stored on the corresponding actor. Organization projections retain the
logical `id` and add an `identity` pair; consumers must key duplicate IDs by
both origin and ID.

Reputation preference intentionally uses `p.author` when present, falling back
to `identity.engine` only when the author is absent. A sponsor is not used as
a substitute for either. Accepted delivery evidence is credited to the engine
when one is identified, otherwise to the author. This keeps recorded authorship,
sponsorship, and execution credit distinct. Agent-assisted playbook jobs still
belong to their human `job.owner`; release-time human supervision and
participation are not reattributed to the engine.

Pull participation follows the same distinction. The simulation derives
`p.author` from explicit `work.authorId` or a human avatar; an engine's GitHub
author name alone does not become a human author. `p.sponsor` comes from
`work.sponsor`, which delegated playbook jobs set to their human owner. Thus
`p.author ?? p.sponsor` credits the human author or sponsoring owner for opening,
merging, and human practice. An engine-authored pull without either field
credits no human actor; on merge, the engine receives its separate practice and
accepted-delivery evidence. A sponsor remains a human participant even when
their ID collides with the engine: default human lookup resolves the resident,
while engine credit explicitly resolves the agent. End-to-end tests cover
human-authored and engine-only pulls in both colliding and noncolliding cases,
including an engine pull with a human sponsor.

One input combination remains ambiguous: external data can pair an engine
`author` with `work.authorId`. Current extraction treats that explicit
`authorId` as the human author while retaining the engine as executor; current
internal agent-submission paths use `sponsor` instead and do not emit this
combination. The model cannot tell whether externally supplied dual metadata
means intended human authorship plus agent execution or an accidental
misattribution, so no additional identity is inferred.

The transient job used by `factoryRepair` is a separate path: it has no seat
and calls `publishRepair` directly, so it does not call `release()` or update
release-time supervision/participation. Its revision records the engine fixer;
the later merge path records authorship practice for the author and engine
practice/accepted delivery evidence for the engine.

## Unresolved legacy attribution

- Earlier actor counters, reputation evidence, lifecycle events, and developer
  profiles have no per-origin history. They remain on the saved record; the
  engine's pre-migration portion cannot be reconstructed.
- Saved relationship edges used only a target ID. If that ID collided, the old
  edge cannot be attributed to either participant. Restore preserves the
  unqualified edge when a non-agent actor with that ID is present, so it
  resolves to that actor (a resident, or an outside actor if no resident
  record exists). Restore retargets it to the agent only when no non-agent
  record exists and a rostered resident is being reconstructed. Newly recorded
  colliding-agent edges can explicitly target an agent.
- A legacy resident record for a custom engine can only be recognized when
  that engine appears in the current saved work. A formerly promoted agent
  record (`origin: agent`, `employed: true`) remains identifiable from the
  actor record itself. If a custom engine disappeared from both the saved work
  and that marker, the old shared identity cannot be inferred safely.
- A legacy agent/outside collision may have only one saved actor record. Its
  missing participant and mixed history cannot be reconstructed, so restore
  keeps the saved record and does not fabricate a second history.
- A legacy outside actor whose ID also identifies a current engine may contain
  only outside practice or mixed outside/engine practice. The saved origin and
  employment flag cannot distinguish those histories; restore keeps all skills
  with that outside record rather than claiming shared attribution.
- Organization projections still expose the logical `id` for compatibility.
  Any consumer that ignores the accompanying `identity` pair can still merge
  the two rows.
