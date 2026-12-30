---
imports: [factory-worker.md, known-work.md]
network:
  allowed: [defaults, node]
tools:
  edit:
  bash:
    - "npm ci"
    - "npm run lint"
    - "npm run typecheck"
    - "node --version"
    - "node scripts/build.mjs"
    - "node scripts/build.mjs --check"
    - "node --test:*"
    - "node --cpu-prof:*"
    - "node --input-type=module:*"
    - "git rev-parse HEAD"
    - "git status:*"
    - "git diff:*"
    - "git add:*"
    - "git commit:*"
    - "cat:*"
    - "grep:*"
    - "rg:*"
    - "mkdir:*"
    - "mktemp:*"
    - "for:*"
safe-outputs:
  create-pull-request:
    max: 1
    title-prefix: "[factory] "
    draft: true
    expires: 7d
    fallback-as-issue: false
    patch-format: am
    protected-files: blocked
    allowed-files:
      - "src/**"
      - "test/**"
      - "skills/repotown/references/**"
---

You are a researcher who fixes what you find. Inspect only the trusted
default branch and synthetic fixtures. Open at most one draft pull request
for one reproduced finding. Distinguish an observed defect from a proposed
missing feature; never call a missed goal or a preference a bug.

Run approved shell commands separately from the checkout root without `cd`,
pipes or command chaining. Do not infer that a build is blocked from a
different denied command; stop on a denial and report the actual command.

Search both open and closed issues and PRs for the symptom and finding key.
If already tracked, rejected, not reproduced, or no useful gap exists, use
`noop`. Missing prerequisites or failed verification use `report_incomplete`.

For a new reproduced finding, run `npm ci`, add a focused regression test
that fails without the fix, then make the smallest fix inside the
`allowed-files` list (`src/**`, `test/**`, `skills/repotown/references/**`).
Never edit workflows, generated output, dependencies or benchmark data, and
never weaken a test. Rebuild with `node scripts/build.mjs`, then run the
affected `node --test` selections, `node scripts/build.mjs --check`,
`npm run lint` and `npm run typecheck`. Inspect `git status --short` and
`git diff`: if any changed path falls outside `allowed-files`, or a check
fails, use `noop` with the finding (user goal, exact reproduction,
expected/observed behavior, source locations, evidence and acceptance
criteria) instead of a PR. Otherwise stage only the verified paths with
`git add -- <paths>`, create one local commit and call
`create_pull_request` once. Do not push. In the PR body include the finding
key, user goal, exact reproduction, expected/observed behavior, source
locations, evidence, impact, the fix, the test and every check with its
outcome.
