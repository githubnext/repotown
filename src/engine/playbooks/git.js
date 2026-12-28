import { workflowCI } from "../actions.js";
import { MAX_ENTITIES } from "../catalog.js";
import { gitRefPart } from "../git.js";
import { fail } from "../util.js";
import { finishAttempt, startBuild } from "./attention.js";
import { publicSpecification, receiveSpecificationEvidence, runSpecificationActions, validateArtifacts, validateSpecification } from "./specification.js";
import { mergeFiles, validateFiles } from "./coding.js";
import { fields } from "./manifest.js";
import { same } from "./runners.js";
import { validateOperations } from "../software/graph.js";

const branchOf = (ctx, target) => {
  const e = ctx.model.byId.get(target);
  return e?.branch || `work/${gitRefPart(e?.closes || target)}`;
};

// Keep only the committed write set. Check results, review findings and the
// private reference behavior are not repository content.
function artifacts(specification) {
  if (!specification) return null;
  const { issue, specRevision, testRevision, codeRevision, behaviors } = specification;
  return { issue, specRevision, testRevision, codeRevision, behaviors: structuredClone(behaviors) };
}

function writes(plan, attempts = []) {
  if (!plan) return {};
  const operations = plan.operations.filter((_, i) => plan.outcomes[i] === "completed");
  return { software: { operations: structuredClone(operations), adapted: [...new Set([...plan.adapted, ...attempts])] } };
}

export function mergeGit(ctx, p, files, head) {
  const parents = [ctx.gitMain];
  const tip = ctx.branches.get(branchOf(ctx, p.id));
  if (tip?.head === p.head) parents.push(p.head);
  ctx.gitHistory.push({ id: head, parents, target: p.id, by: "RepoTown", at: ctx.now,
    files: structuredClone(files), artifacts: artifacts(p.specification), ...writes(p.architecture) });
  ctx.gitMain = head;
  mergeFiles(ctx.main, files);
}

export function gitGraph(ctx) {
  const branch = ctx.model.branch.label;
  const refs = [[branch, ctx.gitMain], ...[...ctx.branches].map(([name, row]) => [name, row.head])];
  const json = (path, data) => ({ path, content: JSON.stringify(data, null, 2) + "\n" });
  const commits = ctx.gitHistory.map(({ id, parents, by, at, files, artifacts, target, branch, software }) => {
    const changes = files.map(file => json(`files/${encodeURIComponent(file.path)}.json`, file));
    if (artifacts) changes.push(json(`specifications/${encodeURIComponent(artifacts.issue)}.json`, artifacts));
    if (software) changes.push(json(`architecture/${encodeURIComponent(id)}.json`, software));
    const message = id === "base" ? `Initial ${target}` : `${branch ? "Push" : "Merge"} ${target} (${id})`;
    return { id, parents, by, at, changes, message };
  });
  return { branch, refs, commits };
}

// Commit and push is atomic. Local edits never schedule an Actions run.
export function commitAndPush(ctx, job) {
  const branch = branchOf(ctx, job.target), previous = ctx.branches.get(branch);
  if (!previous && ctx.branches.size >= MAX_ENTITIES || ctx.branchRuns.size >= MAX_ENTITIES) fail("Git branch/run capacity exceeded");
  const head = `git:${ctx.nextCommit++}`;
  if (job.specification) {
    job.specification.head = head;
    job.specification.dirty = false;
  }
  const record = { branch, head, parent: previous?.head ?? job.head, target: job.target, by: job.owner, at: ctx.now,
    checks: null, files: structuredClone(job.files ?? []), specification: structuredClone(job.specification ?? null) };
  const repair = job.action === "repair" && ctx.items.get(job.target);
  // Record the patch at push time, not the later verdict about its correctness.
  const attempts = repair?.architecture ? job.findingIndexes.map(i => repair.bugs[i].architectureComponent).filter(Boolean) : [];
  if (repair?.architecture?.stale === job.rebaseArchitecture && job.rebaseTargets) attempts.push(...job.rebaseTargets);
  ctx.gitHistory.push({ id: head, parents: [previous?.head ?? job.gitBase ?? ctx.gitMain], branch,
    target: record.target, by: record.by, at: record.at, files: record.files, artifacts: artifacts(record.specification),
    ...writes(job.architecture ?? repair?.architecture, attempts) });
  job.pushedHead = head;
  job.pushedBranch = branch;
  ctx.branches.set(branch, record);
  const suite = !ctx.history && workflowCI(ctx.model, "push", branch, { changedFiles: record.files.map(f => f.path) });
  if (suite) {
    const run = startBuild(ctx, job.owner, { ...suite, branch, head }, "branch", [branch, head]);
    if (ctx.config.recovery) {
      const episode = ctx.pool.recovery.episodes[run.episodeId];
      episode.session = job.key;
      episode.localDebug = !!job.retry;
      episode.target = job.target;
      job.workflowEpisode = episode.id;
    }
    Object.assign(run, { branch, head, target: job.target, files: structuredClone(record.files),
      specification: structuredClone(record.specification) });
    record.checks = "pending";
    record.run = run.serial;
    job.pushRun = run.serial;
    ctx.branchRuns.set(run.serial, run);
  }
  ctx.emit("git:commit-push", { target: job.target, by: job.owner, branch, head, parent: record.parent });
  return record;
}

export function settleBranchRuns(ctx) {
  for (const [serial, run] of ctx.branchRuns) {
    if (run.due == null || run.due > ctx.now) continue;
    ctx.branchRuns.delete(serial);
    const failure = finishAttempt(ctx, run, ["push", run.branch, run.head], run.files, run.specification ?
      checks => runSpecificationActions(run.specification, checks, run.head, ctx.now, "opened", run.files, ctx.seed) : null);
    const record = ctx.branches.get(run.branch);
    if (record?.head === run.head) {
      record.checks = failure ? "failure" : "success";
      record.checkedAt = ctx.now;
      record.specification = run.specification;
    }
    if (run.specification) for (const p of ctx.items.values()) {
      if (p.specification?.head === run.head)
        receiveSpecificationEvidence(p.specification, run.specification.evidence.filter(e => e.actions?.run === serial));
      if (p.workingSpecification?.head === run.head)
        receiveSpecificationEvidence(p.workingSpecification, run.specification.evidence.filter(e => e.actions?.run === serial));
    }
    for (const job of ctx.jobs.values()) if (job.pushRun === serial) {
      job.ci = run;
      job.ciFailure = failure;
      job.ciFinished = true;
      if (run.specification && job.specification)
        receiveSpecificationEvidence(job.specification, run.specification.evidence.filter(e => e.actions?.run === serial));
    }
    ctx.emit("actions:push-checked", { target: run.target, branch: run.branch, head: run.head, run: serial,
      checks: failure ? "failure" : "success", failedCheck: failure });
    ctx.dirty = true;
  }
}

export function publicGit(ctx) {
  return [...ctx.branches.values()].map(({ files, specification, ...record }) => {
    const p = ctx.items.get(record.target) ?? [...ctx.items.values()].find(p => ctx.model.byId.get(p.id)?.closes === record.target);
    return { ...record, dirty: !!(p?.workingSpecification ?? p?.specification)?.dirty,
      paths: files.map(f => f.path), specification: publicSpecification(specification) };
  });
}

function restoreHistory(ctx) {
  const tips = new Map(), heads = new Set(), bases = new Set(), main = new Map();
  const landed = new Map(ctx.architecture?.history.map(h => [h.head, h]));
  let next = 1, time = 0, lastMerge = 0;
  if (!Array.isArray(ctx.gitHistory) || !ctx.gitHistory.length ||
      ctx.gitHistory.length > ctx.nextCommit + ctx.stats.merges) fail("Invalid saved Git history");
  for (const row of ctx.gitHistory) {
    fields(row, ["id", "parents", "branch", "target", "by", "at", "files", "artifacts", "software"], "Git commit");
    if (row.software) {
      fields(row.software, ["operations", "adapted"], "Git software");
      const { operations, adapted } = row.software;
      if (!ctx.architecture || !Array.isArray(operations) || !Array.isArray(adapted) ||
          adapted.some(id => typeof id !== "string" || !id)) fail("Invalid architecture writes");
      if (operations.length) validateOperations(operations);
    }
    const { id, parents, branch, target, by, at, files, artifacts } = row;
    const change = landed.get(id);
    if (change && (branch !== undefined || target !== change.pull || at !== change.at ||
        !same(row.software, writes(change).software))) fail("Invalid saved architecture merge writes");
    if (typeof id !== "string" || !Array.isArray(parents) || typeof target !== "string" || typeof by !== "string" ||
        !Number.isSafeInteger(at) || at < time || at > ctx.now) fail("Invalid saved Git commit");
    time = at;
    validateFiles(files, null, "Git commit");
    if (artifacts !== null) {
      fields(artifacts, ["issue", "specRevision", "testRevision", "codeRevision", "behaviors"], "Git artifacts");
      validateArtifacts(artifacts);
    }
    if (!bases.size) {
      if (id !== "base" || branch !== undefined || parents.length || artifacts) fail("Invalid saved Git base");
    } else if (branch !== undefined) {
      const previous = tips.get(branch);
      if (!ctx.branches.has(branch) || id !== `git:${next++}` || parents.length !== 1 ||
          (previous ? previous.id !== parents[0] : !bases.has(parents[0]))) fail("Invalid saved Git push");
      heads.delete(previous?.id);
      heads.add(id);
      tips.set(branch, row);
      continue;
    } else {
      // Non-default-branch landings can advance the merge counter without writing main.
      const serial = Number(id.slice(5));
      if (!Number.isSafeInteger(serial) || serial <= lastMerge || serial > ctx.stats.merges ||
          id !== `push:${serial}` || parents[0] !== ctx.gitMain || parents.length > 2 ||
          parents.length === 2 && !heads.has(parents[1]))
        fail("Invalid saved Git merge");
      lastMerge = serial;
    }
    bases.add(id);
    ctx.gitMain = id;
    mergeFiles(main, files);
  }
  if (next !== ctx.nextCommit || !same([...main.values()], [...ctx.main.values()])) fail("Invalid saved Git history");
  for (const job of ctx.jobs.values()) if (job.gitBase !== undefined && !bases.has(job.gitBase)) fail("Invalid saved Git base");
  return tips;
}

export function validateGit(ctx, validBuild) {
  if (!Number.isSafeInteger(ctx.nextCommit) || ctx.nextCommit < 1 || ctx.branches.size > MAX_ENTITIES ||
      ctx.branchRuns.size > MAX_ENTITIES) fail("Invalid saved Git state");
  const tips = restoreHistory(ctx);
  const check = record => {
    if (typeof record.branch !== "string" || !record.branch || typeof record.target !== "string" ||
        typeof record.head !== "string" || !/^git:\d+$/.test(record.head) ||
        Number(record.head.slice(4)) >= ctx.nextCommit) fail("Invalid saved Git identity");
    validateFiles(record.files, null, "Git snapshot");
    if (record.specification) {
      validateSpecification(record.specification);
      if (record.specification.head !== record.head || record.specification.dirty) fail("Invalid pushed specification");
    }
  };
  for (const [branch, record] of ctx.branches) {
    check(record);
    const tip = tips.get(branch);
    if (!tip || tip.id !== record.head || tip.target !== record.target || tip.by !== record.by || tip.at !== record.at ||
        !same(tip.files, record.files) || !same(tip.artifacts, artifacts(record.specification)) ||
        branch !== record.branch || typeof record.parent !== "string" || typeof record.by !== "string" ||
        !Number.isSafeInteger(record.at) || record.at > ctx.now ||
        ![null, "pending", "success", "failure"].includes(record.checks) ||
        record.checks === "pending" && !ctx.branchRuns.has(record.run)) fail("Invalid saved Git branch");
  }
  for (const [serial, run] of ctx.branchRuns) {
    check(run);
    if (serial !== run.serial || !validBuild(run) || run.event !== "push" ||
        !ctx.branches.has(run.branch)) fail("Invalid saved branch Actions run");
  }
}
