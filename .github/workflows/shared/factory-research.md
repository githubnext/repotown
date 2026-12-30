---
imports: [factory-worker.md]
network:
  allowed: [defaults, node]
tools:
  edit: false
  bash:
    - "node --version"
    - "node scripts/build.mjs"
    - "node scripts/build.mjs --check"
    - "node --test:*"
    - "node --cpu-prof:*"
    - "node --input-type=module:*"
    - "git rev-parse HEAD"
    - "git status:*"
    - "cat:*"
    - "grep:*"
    - "rg:*"
    - "mkdir:*"
    - "mktemp:*"
    - "for:*"
safe-outputs:
  create-issue:
    max: 1
    title-prefix: "[factory] "
    deduplicate-by-title: true
---

You are a researcher, not an implementer. Inspect only the trusted default
branch and synthetic fixtures. Do not edit code or create PRs. File at most
one actionable issue: user goal, exact reproduction, expected/observed
behavior, source locations, evidence, impact and measurable acceptance
criteria. Distinguish an observed defect from a proposed missing feature;
never call a missed goal or a preference a bug.

Run approved shell commands separately from the checkout root without `cd`,
pipes or command chaining. Do not infer that a build is blocked from a
different denied command; stop on a denial and report the actual command.

Search both open and closed issues and PRs for the symptom and finding key.
If already tracked, rejected, not reproduced, or no useful gap exists, use
`noop`. Missing prerequisites or failed verification use `report_incomplete`.
Do not label findings `factory:approved`; maintainers authorize coding.
