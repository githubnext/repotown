import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createStudiesService } from "../src/studies/api.mjs";
import { archivePath, packArchiveRecord, saveArchiveRecord, unpack } from "../src/studies/legacy-archive.mjs";
import { contrast, run as runPlaybookTrial, scorecard } from "./playbook-study.mjs";
import { summarize } from "./production-study.mjs";
import defects from "../src/engine/playbooks/defects.json" with { type: "json" };

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

const coverage = Object.fromEntries(Object.keys(defects.profiles).map(type => [type, { reach: 90, assertion: 90 }]));
export const workloads = {
  standard: {},
  constrained: { weeklyCoins: 80 },
  expanded: { weeklyCoins: 350 },
  delayed: { delayedReviewers: true },
  "slow-ci": { buildMinutes: 20, flakePercent: 50 },
  "two-reviewers": { requiredReviewers: 2 },
  "fixed-scope": { fixed: true },
  "no-meetings": { meetings: [] },
  "high-conflict": { conflictPercent: 60 },
  "no-briefing": { briefPercent: 0 },
};
const priorities = [5, 12, 16];
const pairs = 128;

export function policies(workload, reviewPriority) {
  assert(Object.hasOwn(workloads, workload) && priorities.includes(reviewPriority), "Unknown workload or review priority");
  const common = { weeklyCoins: 140, reviewCoins: 1, reviewPriority, coverage, ...workloads[workload] };
  return { developers: { ...common, agents: false }, mixed: { ...common, agents: true } };
}

export function recipe(date, batch, workload, priority) {
  assert(/^\d{4}-\d\d-\d\d$/.test(date) && /^[a-z0-9]+$/.test(batch), "Expected a date and alphanumeric batch");
  const id = `${date}-delegation-${workload}-p${priority}-${batch}`;
  return { id, question: `What changes when developers can delegate new issues (${workload}, review priority ${priority})?`,
    policies: policies(workload, priority), reference: "developers", seeds: pairedSeeds(id) };
}

export function pairedSeeds(id) {
  return Array.from({ length: pairs }, (_, i) => `${id}-${i}`);
}

const format = n => n == null ? "n/a" : n.toFixed(2);
export function mergeInterval(developers, mixed) {
  assert.equal(developers.length, pairs);
  assert.deepEqual(developers.map(r => r.seed), mixed.map(r => r.seed));
  const { mean, sd } = summarize(mixed.map((row, i) => row.metrics.merges - developers[i].metrics.merges));
  if (sd === 0) return { mean, sd, lower: null, upper: null };
  // Two-sided alpha .05 / 10, t(.9975, 127 df). See spec/experiments/README.md.
  const margin = 2.85690522 * sd / Math.sqrt(pairs);
  return { mean, sd, lower: mean - margin, upper: mean + margin };
}

export function summarizeDelegation(record) {
  const { developers, mixed } = unpack(record);
  assert(developers.every(r => r.metrics.calls === 0), "Unexpected agent call without delegation");
  const before = scorecard(developers), after = scorecard(mixed);
  const effects = contrast(developers, mixed);
  const { mean, sd, lower, upper } = mergeInterval(developers, mixed);
  const interval = sd === 0 ? "CI unavailable: no observed variation" : `99.5% CI ${format(lower)} to ${format(upper)}`;
  const finding = `Mixed minus developers: ${format(mean)} merges/week (${interval}), ` +
    `${format(effects.unsubmitted.delta)} unsubmitted issues, ${format(effects.escapesPer100.delta)} escapes/100 merges.`;
  const lines = [`## ${record.question}`, "", `${pairs} paired synthetic weeks at \`${record.commit}\`. ` +
    "Both arms start with the same existing PRs. Only mixed teams may delegate new issues.", "",
    `Mixed minus developers: ${format(mean)} merges/week (paired SD ${format(sd)}, ${interval}).`,
    "The paired t interval does not adjust for repeated workflow runs. The 95% bootstrap intervals below are descriptive.", "",
    "| Weekly metric | Developers | Mixed | Mixed minus developers | 95% paired interval |",
    "| --- | ---: | ---: | ---: | ---: |"];
  for (const key of ["merges", "submissions", "unsubmitted", "open", "unreviewed", "cappedHours", "calls", "paid", "pending", "escaped", "escapesPer100"]) {
    const { delta, ci95 } = effects[key];
    lines.push(`| ${key} | ${format(before[key])} | ${format(after[key])} | ${format(delta)} | ${ci95?.map(format).join(" to ") ?? "n/a"} |`);
  }
  lines.push("", "Inspect open work and pending defects before favoring higher throughput. These are simulations, not human playtests.");
  return { finding, markdown: lines.join("\n") };
}

export async function measureDelegation(spec, { cwd = process.cwd(), repoRoot = REPO_ROOT, checkGit = true } = {}) {
  assert(!existsSync(archivePath(spec.id)), `Experiment ${spec.id} already exists`);
  let commit = "0".repeat(40);
  if (checkGit) {
    const git = (...args) => execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
    assert(!git("status", "--porcelain", "--", "scripts", "src/studies", "src/engine"), "Commit the study and engine before recording");
    commit = git("rev-parse", "HEAD");
  }

  const slug = `delegation-${spec.id.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "")}`
    .slice(0, 48)
    .replace(/-+$/, "");
  const seedIndices = spec.seeds.map((_s, i) => i);
  const armDefs = Object.fromEntries(
    Object.keys(spec.policies).map(arm => [arm, { panel: spec.id, policy: arm }]),
  );

  // Execute all paired trials via createStudiesService using source-level playbook-study runner
  // so `.repotown/runs/` persists a canonical run without requiring `npm run build`.
  const service = createStudiesService({
    cwd,
    repoRoot,
    async trialRunner(trial) {
      const townSeed = spec.seeds[trial.seed];
      const options = spec.policies[trial.arm];
      const { metrics } = runPlaybookTrial(townSeed, options);
      const cleaned = { ...metrics };
      if ("managedMerges" in cleaned) {
        assert.equal(cleaned.managedMerges, cleaned.merges);
        delete cleaned.escapesPer100;
      }
      return {
        arm: trial.arm,
        seed: trial.seed,
        config: trial.config,
        position: { step: 1, time: 1 },
        state: cleaned,
      };
    },
  });

  const runOut = await service.run(
    {
      id: slug,
      template: "agent-delegation",
      question: spec.question,
      seeds: seedIndices,
      arms: armDefs,
      budget: { maxTrials: seedIndices.length * Object.keys(spec.policies).length },
    },
    { jobs: 1, correlationId: spec.id },
  );

  const runs = Object.fromEntries(
    Object.keys(spec.policies).map(arm => [
      arm,
      runOut.trials
        .filter(row => row.arm === arm)
        .map(row => ({ seed: spec.seeds[row.seed], metrics: row.state })),
    ]),
  );
  const record = packArchiveRecord({ ...spec, commit, node: process.version }, runs);
  return { record, runId: runOut.runId };
}

if (import.meta.main) {
  const [batch, workload, priority, ...extra] = process.argv.slice(2);
  assert(batch && workload && priority && !extra.length, "Expected BATCH WORKLOAD PRIORITY");
  const spec = recipe(new Date().toISOString().slice(0, 10), batch, workload, Number(priority));
  const { record } = await measureDelegation(spec);
  const { finding, markdown } = summarizeDelegation(record);
  saveArchiveRecord({ ...record, finding });
  console.log(markdown);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `id=${record.id}\n`);
}
