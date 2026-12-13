---
name: Factory Coding Worker
on:
  workflow_dispatch:
    inputs:
      issue:
        description: Maintainer-approved issue number
        type: number
        required: true
  bots: [github-actions]
run-name: "factory-code:${{ inputs.issue }}"
if: github.ref_name == github.event.repository.default_branch
strict: true
timeout-minutes: 35
permissions: {contents: read, issues: read, pull-requests: read, copilot-requests: write}
description: Implement one maintainer-approved issue as a focused draft PR.
intent: Turn approved, reproducible game improvements into small reviewable changes.
imports: [shared/factory-worker.md, shared/factory-browser.md]
concurrency:
  job-discriminator: ${{ github.run_id }}
  group: repotown-coding
  cancel-in-progress: false
  queue: max
network:
  allowed: [defaults, node, playwright]
tools:
  bash:
    - "node scripts/build.mjs"
    - "node scripts/build.mjs --check"
    - "node --test:*"
    - "npm ci"
    - "npm run lint"
    - "npm run typecheck"
    - "git diff:*"
    - "git status:*"
    - "grep:*"
safe-outputs:
  create-pull-request:
    max: 1
    title-prefix: "[factory] "
    draft: true
    fallback-as-issue: false
    exclude-lock-yml: true
    protected-files: blocked
    allowed-files:
      - "src/engine/**"
      - "src/server/**"
      - "src/runtime/**"
      - "src/room/**"
      - "src/hosted.mjs"
      - "public/*.js"
      - "public/*.html"
      - "public/*.css"
      - "test/**"
      - "spec/**"
      - "docs/adr/**"
      - "skills/repotown/references/city.md"
      - "skills/repotown/references/room.md"
      - "skills/repotown/references/hosted-auth-spec.md"
      - "release-notes.md"
---

# Implement one approved improvement

Accept only a `code` task. Confirm the trusted issue authorization gate
passed and re-read that issue. Search open and closed PRs for
`<!-- factory-issue:N -->`, replacing N with the assigned issue number;
never repeat an existing or rejected implementation. Do not implement
protected workflow/configuration changes; hand them to a maintainer.

Work from the default-branch checkout, not a PR head. Reproduce the problem,
add a focused failing regression and make the smallest root-cause fix.
For a feature, satisfy its explicit acceptance criteria; do not expand scope.
Follow existing zero-runtime-dependency architecture and GitHub branding.
Never edit generated public/engine output. Wire changes must update
spec/city.proto, net tests and the models together; otherwise hand off.

Build before direct tests. Run affected Node tests, build --check, lint and
typecheck (npm ci only if development dependencies are missing).
For visible changes capture Before before editing and After after replaying
the identical journey using the imported browser lifecycle. Nonvisual work
does not require a browser. Performance fixes must repeat the three-run,
1/8/32-repository baseline on the same runner without correctness tradeoffs.
Update directly affected manuals and Unreleased for breaking changes.

Create one draft PR only after verification, with issue link, acceptance
evidence, tradeoffs and the markers `<!-- factory-issue:N -->` and
`<!-- repotown-factory-code -->`. Include available screenshot artifacts;
failed screenshot upload alone need not block an otherwise verified fix.
No Agent assessment block. Missing evidence, failed tests or an out-of-scope
fix means report_incomplete, never a success-shaped PR.
