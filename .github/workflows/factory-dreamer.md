---
name: Factory Dreamer
on:
  workflow_dispatch:
  schedule: daily
if: github.ref_name == github.event.repository.default_branch
strict: true
timeout-minutes: 15
permissions: {contents: read, issues: read, pull-requests: read, copilot-requests: write}
description: Use bounded anonymous public run outcomes to propose one reversible factory improvement.
intent: Improve factory reliability and attention cost only when attributable evidence supports a change.
imports: [shared/factory-worker.md, shared/known-work.md]
network:
  allowed: []
tools:
  cli-proxy: false
  edit:
  bash:
    - "git status:*"
    - "git diff:*"
    - "git add:*"
    - "git commit:*"
safe-outputs:
  create-pull-request:
    max: 1
    title-prefix: "[factory-dreamer] "
    draft: true
    expires: 14d
    fallback-as-issue: false
    patch-format: am
    protected-files: blocked
    allowed-files:
      - "spec/factory-experiments/**"
steps:
  - name: Collect anonymous public factory outcomes
    uses: actions/github-script@v9.0.0
    with:
      script: |
        const fs = require('node:fs/promises');
        const { execFileSync } = require('node:child_process');
        const { summarizeFactoryOutcomes } = await import(
          `${process.env.GITHUB_WORKSPACE}/.github/scripts/factory-outcomes.mjs`);
        let sample = null;
        if (context.payload.repository?.private !== false)
          throw new Error('Dreamer requires verified public repository metadata');
        try {
          const text = execFileSync('curl', [
            '--disable', '--fail', '--silent', '--show-error',
            '--connect-timeout', '5', '--max-time', '20',
            `https://api.github.com/repos/${context.repo.owner}/${context.repo.repo}/actions/runs?per_page=50`
          ], { encoding: 'utf8', maxBuffer: 1048576, env: {} });
          const data = JSON.parse(text);
          if (!Array.isArray(data.workflow_runs)) throw new Error('Invalid public run schema');
          const maintained = /\/(daily-city-(playtest|performance|accessibility|backend)|factory-(dispatcher|code|review|sous-chef|dreamer))\.lock\.yml$/;
          sample = data.workflow_runs.filter(run => maintained.test(run.path)).map(run => {
            if (!Number.isSafeInteger(run.id) || !Number.isSafeInteger(run.workflow_id) ||
              typeof run.created_at !== 'string' ||
              !(run.conclusion === null || typeof run.conclusion === 'string'))
              throw new Error('Invalid public outcome');
            return { id: run.id, workflow_id: run.workflow_id,
              timestamp: run.created_at, outcome: run.conclusion };
          });
        } catch (error) {
          core.warning(`Public outcome sample unavailable: ${error.message}`);
        }
        await fs.writeFile('/tmp/gh-aw/agent/factory-outcomes.json',
          JSON.stringify(summarizeFactoryOutcomes(sample)));
---

# Observe and improve, not self-modify

Read the bounded public outcome file
`/tmp/gh-aw/agent/factory-outcomes.json`. Null means report_incomplete;
`sufficient_history: false` means noop: insufficient history. The snapshot
contains only terminal outcomes and precomputes this threshold; do not recalculate
it with shell commands. Use Bash only for the git commands needed to publish.
Use only this anonymous public evidence and approved public issue searches.
Never read authenticated Actions/log APIs, traces, secrets or private metadata
to feed a public pull request. Missing cost/token/review/adoption evidence is unknown.

Use Observe -> Diagnose -> Hypothesize -> Experiment -> Evaluate -> Propose
-> Measure. Search open and closed prior experiments before proposing.
Group observed failures by workflow ID; do not infer causes from a failed
conclusion. Link sampled public run IDs and distinguish observation from
hypothesis. Propose at most one small reversible experiment with a baseline,
success/rollback criteria and a maintainer decision. Prefer consolidation
over more agents. Never edit workflows, weaken trust/quality gates or
approve your own proposal. No attributable useful signal means noop.

Publish a proposal as a draft pull request that adds exactly one file,
`spec/factory-experiments/<YYYY-MM-DD>-<finding-key>.md`, with the
observation (linked public run IDs), hypothesis, the reversible change,
baseline, success and rollback criteria and the maintainer decision needed.
Merging the PR accepts the experiment; a maintainer then makes the change.
Inspect `git status --short`; if anything else changed, use
`report_incomplete`. Stage only that file with `git add -- <path>`, create
one local commit and call `create_pull_request` once. Do not push.
