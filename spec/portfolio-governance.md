# Portfolio governance

`governance(config)` in `src/engine/portfolio-governance.js` answers permission
questions for a fixed synthetic portfolio. Rebuild the index after changing
policy or membership. It never assigns a reviewer, performs a check, records an
approval or merges work. The caller supplies evidence from the current revision.

## Organizations, teams and access

Each collection below is optional. Use unique nonempty string IDs within each
collection. An actor referenced without a record is treated as human.

- `organizations`: `{ id, owners, members, baseRole, approvals, rulesets }`.
  `owners` and `members` are actor IDs. Owners alone can manage the organization
  and receive admin on its repositories. `baseRole` defaults to `none`.
- `teams`: `{ id, org, parent, members, grants }`. `parent` is an optional
  team ID; membership also enrolls an actor in the organization. `grants` maps
  repository ID to role. Child teams inherit ancestor grants, not sibling or
  descendant grants. Cycles, unknown parents and cross-organization edges are
  invalid. `members(teamId)` returns a fresh, deduplicated array including
  descendants.
- `repositories`: `{ id, org, visibility, grants, approvals, owners, codeOwners,
  rulesets }`. `org` is optional. `grants` maps actor ID to role. A direct
  grant to an outside collaborator confers no organization membership.
  `visibility: "public"` supplies read access; otherwise access starts at none.
- `actors`: `{ id, kind, installations }`. Human and agent identities use
  the same explicit repository grants. `kind: "agent"` cannot own the
  organization or count as an independent reviewer. A delegated PR's
  sponsor cannot approve it. For `kind: "app"`, `installations` maps
  selected repository IDs to effective roles. This abstracts installation
  scopes, not a full GitHub App permission matrix. Apps cannot join teams,
  manage the organization, inherit collaborator grants or count as reviewers.

`role(actorId, repoId)` takes the strongest applicable grant in order
`none`, `read`, `triage`, `write`, `maintain`, `admin`. `canWrite` starts at
write. `canManage(actorId, orgId)` is independent of repository administration.
Lookups index declared relationships, not every possible actor/repository
pair. Membership queries traverse only the requested subtree; role queries
follow the actor's teams up to the root.

## Ownership and merge policy

Pass work directly as `{ id, repo, actor, path, branch, passedChecks }`.
`actor` identifies the author. `branch` defaults to `main`. `passedChecks`
lists successful check names, not pending or failed attempts. Finishing the
portfolio runner's CI job adds `"ci"`; skipping CI adds no evidence.

`owners` is a list of team IDs requiring one eligible review from **any** listed
team. Ordered `codeOwners` entries such as
`{ "prefix": "src/ui/", "owners": ["design"] }` replace that list for matching
paths, last match wins. This models one path using literal prefixes rather than
the entire CODEOWNERS grammar. Ownership is not a write grant.

Both organizations and repositories accept a nonnegative integer `approvals`
(default zero) and `rulesets`, e.g.
`[{ "repositories": ["city"], "branch": "main", "approvals": 2, "checks": ["ci"] }]`.
Omit `branch` or `repositories` to target every branch or repository in scope.
Matching rules combine by maximum approval count and
union of checks, never by overriding stricter rules. `required(work)` returns
the numeric minimum including the ownership floor of one. Unknown repositories
have no access; requesting their approval count is an error.

`canApprove(actorId, work)` requires write access and excludes the author,
sponsor, agents and apps. `canMerge(actorId, work, approvalIds)` requires write, all required
checks, enough distinct eligible reviewers and any required owner review.
An owner review also counts towards the numeric minimum. A rule's `bypass`
actor IDs and `bypassTeams` team IDs exempt the merger from that rule only,
not write access, other rules, ownership or baseline approvals. Administrators
have no automatic exemption. `required` reports the non-bypassed minimum.
Authors can merge once others have approved. An absent
owner, unavailable reviewer or failed check can therefore leave work blocked.
