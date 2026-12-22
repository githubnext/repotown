---
name: RepoTown Factory Dispatcher
description: Directly dispatch approved issues and ready PRs to factory workers.
intent: Keep authorized game implementation and review moving without duplicate work.
on:
  schedule: every 2 hours
  workflow_dispatch:
if: github.ref_name == github.event.repository.default_branch
concurrency:
  group: repotown-factory-dispatcher
  cancel-in-progress: false
  queue: max
engine: pi
model: router/economy
strict: true
permissions:
  actions: read
  contents: read
  issues: read
  pull-requests: read
  copilot-requests: write
timeout-minutes: 10
max-ai-credits: 2000
max-daily-ai-credits: 10000
network:
  allowed: []
tools:
  cli-proxy: false
  bash: false
  edit: false
safe-outputs:
  dispatch-workflow:
    workflows:
      - factory-code
      - factory-review
      - factory-sous-chef
    max: 2
  report-failure-as-issue: true
  report-failed-jobs: true
  noop:
steps:
  - name: Prepare bounded factory candidates
    uses: actions/github-script@v9.0.0
    with:
      script: |
        const fs = require('node:fs/promises');
        const { planFactory } = await import(`${process.env.GITHUB_WORKSPACE}/.github/scripts/factory.mjs`);
        const { owner, repo } = context.repo;
        const { data: issues } = await github.rest.issues.listForRepo({
          owner, repo, state: 'open', labels: 'factory:approved',
          sort: 'created', direction: 'asc', per_page: 30
        });
        const { data: pulls } = await github.rest.pulls.list({
          owner, repo, state: 'open', sort: 'updated', direction: 'desc', per_page: 30
        });
        const read = async (route, parameters) => (await github.request(route, parameters)).data;
        const recent = new Set();
        for (const workflow of ['factory-code', 'factory-review', 'factory-sous-chef']) {
          const { data } = await github.rest.actions.listWorkflowRuns({
            owner, repo, workflow_id: `${workflow}.lock.yml`, event: 'workflow_dispatch',
            branch: context.payload.repository.default_branch, per_page: 100
          });
          for (const run of data.workflow_runs) recent.add(run.display_title);
        }
        const dispatches = await planFactory({
          repository: process.env.GITHUB_REPOSITORY, revision: context.sha,
          now: new Date(), issues, pulls, recent
        }, read);
        await fs.mkdir('/tmp/gh-aw/agent', { recursive: true });
        await fs.writeFile('/tmp/gh-aw/agent/factory-plan.json', JSON.stringify({
          dispatches, truncated: issues.length === 30 || pulls.length === 30
        }));
---

# Run the RepoTown factory

Read only `/tmp/gh-aw/agent/factory-plan.json`. For each entry in `dispatches`,
call the matching workflow dispatch tool once with exactly its inputs. Never
infer another target or change a PR head. The plan allows at most one coding
task and one review or handoff. If empty, use `noop`. If missing or malformed,
use `report_incomplete`. A truncated scan is not an exhaustive backlog review.
