---
name: Factory Design and Test Review
on:
  workflow_dispatch:
    inputs:
      pr:
        description: Pull request number
        type: number
        required: true
      head:
        description: Exact PR head SHA
        type: string
        required: true
  bots: [github-actions]
run-name: "factory-review:${{ inputs.pr }}:${{ inputs.head }}"
concurrency:
  job-discriminator: ${{ github.run_id }}
if: github.ref_name == github.event.repository.default_branch
strict: true
timeout-minutes: 20
permissions: {contents: read, issues: read, pull-requests: read, copilot-requests: write}
description: Review ready PRs with ADR generation, test-quality and Matt Pocock engineering lenses.
intent: Make game changes easier to trust by surfacing concrete design and regression-test gaps before merge.
imports: [shared/factory-worker.md]
network:
  allowed: []
tools:
  cli-proxy: false
  bash: false
  edit: false
skills:
  - mattpocock/skills/skills/engineering/diagnosing-bugs@6634aff3416b6cd9cc6ac825ab68349096ff35eb
  - mattpocock/skills/skills/engineering/tdd@6634aff3416b6cd9cc6ac825ab68349096ff35eb
  - mattpocock/skills/skills/engineering/improve-codebase-architecture@6634aff3416b6cd9cc6ac825ab68349096ff35eb
  - mattpocock/skills/skills/engineering/codebase-design@6634aff3416b6cd9cc6ac825ab68349096ff35eb
safe-outputs:
  add-comment:
    target: "*"
    max: 1
    hide-older-comments: true
---

# ADR, test quality and Matt Pocock review

Accept only a `review` task. The validated PR number is the sole allowed
comment target; target "*" exists only because workflow dispatch has
no triggering PR. Fetch PR metadata with pull_request_read/get, compare its
head with the assigned head, then get_diff, get_files and get_review_comments.
Closed, draft, fork, superseded or paused PRs mean noop. Explicit integrity
denial means noop with "manual review needed"; never bypass it.
Do not check out, execute or install anything from PR code.

Read only the best-fit installed Matt Pocock skills: diagnosing-bugs for
root causes, tdd for regressions, codebase-design and
improve-codebase-architecture for module boundaries. Apply them to this
repository's JavaScript/JSDoc, native ESM and dependency-free runtime;
do not demand TypeScript migration, abstraction churn or stylistic rewrites.
Bound exploration to 20 extra reads and report at most three high-confidence,
nonduplicate findings tied to changed lines.

Test-quality lens: require tests that would fail without the change, useful
edge/error cases, deterministic simulation and meaningful assertions.
Flag weakened tests, new browser skips, fake coverage and wall-clock flakes.
Suggest a concrete regression scenario and focused existing test file.
Do not imply unexecuted tests or absent CI passed.

ADR lens: require a decision record only for material boundaries: multiplayer
authority/wire changes, hosted authentication, persistence, runtime
dependencies, or factory trust/architecture. Inspect existing docs/adr and
linked design records through approved file reads. When missing, generate
a concise **Proposed ADR** inside the single review comment, with Context,
Decision, Alternatives Considered and Consequences. Ground it in the diff;
mark unknown rationale as unknown and ask for the exact missing decision.
Suggest `docs/adr/NNNN-title.md` for the author to commit, never pretend a
comment is a committed or accepted ADR. This is advisory, not branch protection.

Deduplicate with existing comments and marker
`<!-- factory-review:PR:HEAD -->`. Publish one comment only if there are
actionable findings or a justified proposed ADR; otherwise noop.
Do not approve, request code-agent work, merge or modify the PR.
