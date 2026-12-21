import { workflowCI } from "../actions.js";
import { MAX_ENTITIES } from "../catalog.js";
import { fail } from "../util.js";
import { finishAttempt, startBuild } from "./attention.js";
import { publicSpecification, receiveSpecificationEvidence, runSpecificationActions, validateSpecification } from "./specification.js";
import { validateFiles } from "./coding.js";

const branchOf = (ctx, target) => {
  const e = ctx.model.byId.get(target);
  return e?.branch || `work/${encodeURIComponent(e?.closes || target).replaceAll("*", "%2A")}`;
};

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
  job.pushedHead = head;
  job.pushedBranch = branch;
  ctx.branches.set(branch, record);
  const suite = !ctx.history && workflowCI(ctx.model, "push", branch);
  if (suite) {
    const run = startBuild(ctx, job.owner, suite, "branch", [branch, head]);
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
      () => runSpecificationActions(run.specification, run, run.head, ctx.now, "opened", run.files, ctx.seed) : null);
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

export function validateGit(ctx, validBuild) {
  if (!Number.isSafeInteger(ctx.nextCommit) || ctx.nextCommit < 1 || ctx.branches.size > MAX_ENTITIES ||
      ctx.branchRuns.size > MAX_ENTITIES) fail("Invalid saved Git state");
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
    if (branch !== record.branch || typeof record.parent !== "string" || typeof record.by !== "string" ||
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
