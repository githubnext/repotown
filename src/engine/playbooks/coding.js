import { fail } from "../util.js";
import { draw, fields } from "./manifest.js";

export const coding = action => action === "code" || action === "repair";
const checks = ["build", "test", "use"];
export const codingPhases = ["think", "edit", ...checks, "debug"];
export const agentLoop = ["think", "edit", "writeTests", "build", "test"];
export const agentCodingPhases = [...agentLoop, "debug"];

export function startThinking(job) {
  job.phase = "think";
  job.left = 60;
}

export function validateFiles(files, paths, at) {
  if (!Array.isArray(files) || paths && files.length !== paths.length) fail(`Invalid ${at} files`);
  const seen = new Set();
  for (const [i, file] of files.entries()) {
    fields(file, ["path", ...checks], at);
    if (typeof file.path !== "string" || !file.path || file.path.length > 128 || seen.has(file.path) ||
        paths && paths[i] !== file.path || checks.some(key => typeof file[key] !== "boolean")) fail(`Invalid ${at} file`);
    seen.add(file.path);
  }
}

export const pathsOf = (domain, regions) => regions.map(r => `${domain}:${r}`);

// A branch is just its ordered write set. Never copy stale, untouched files back to main.
export function fork(main, domain, regions) {
  return pathsOf(domain, regions).map(path => ({ path, build: true, test: true, use: true, ...main.get(path) }));
}

export function mergeFiles(main, files) {
  for (const file of files) main.set(file.path, file);
}

export function startCoding(ctx, job, item) {
  job.files = job.action === "repair" ? structuredClone(item.files) : fork(ctx.main, job.domain, job.regions);
  job.retry = false;
}

export function validateCoding(job, item) {
  const regions = job.action === "repair" ? item.regions : job.regions;
  const { phase, retry, fault, files } = job;
  if (!Array.isArray(regions) || !regions.length || regions.length > 8 || job.domain !== item.domain ||
      typeof retry !== "boolean" || phase === "debug" && retry ||
      (retry || phase === "debug") && (!checks.includes(fault?.check) ||
        !Number.isInteger(fault.index) || fault.index < 0 || fault.index >= regions.length))
    fail("Invalid saved coding state");
  validateFiles(files, pathsOf(item.domain, regions), "saved branch");
  const manualOnly = job.localChecks === "use";
  if (phase === "debug" && files[fault.index][fault.check] ||
      manualOnly && (phase === "test" || fault?.check === "test") ||
      !job.after && fault?.check === "use" ||
      (phase === "test" || phase === "use") && files.some(file => !file.build) ||
      phase === "use" && (!job.after || !manualOnly && files.some(file => !file.test))) fail("Invalid saved coding phase");
}

function editFiles(job) {
  for (const file of job.files) {
    const roll = draw(20, ...job.key, "edit", file.path);
    if (roll < checks.length) file[checks[roll]] = false;
  }
}

// A single local retry fixes the first failing file, not the whole branch.
// Remote CI samples independent coverage; it need not catch a remaining break.
export function advanceCoding(job, overhead) {
  const { phase, files } = job;
  if (phase === "think") {
    job.phase = "edit";
    // Personal edits consume focus-adjusted work units; agents and retries use elapsed time.
    job.left = job.units ? 0 : job.retry ? 60 : job.effort;
    return;
  } else if (phase === "edit") {
    if (job.retry) files[job.fault.index][job.fault.check] = true;
    else editFiles(job);
    job.phase = job.action === "delegate" ? "writeTests" : "build";
  } else if (phase === "writeTests") {
    job.phase = "build";
  } else if (phase === "debug") {
    job.retry = true;
    return startThinking(job);
  } else {
    const index = files.findIndex(file => !file[phase]);
    if (index >= 0) {
      job.fault = { index, check: phase };
      if (job.retry) return "complete";
      job.phase = "debug";
    } else if (phase === "use") return "complete";
    else if (phase === "build" && job.localChecks !== "use") job.phase = "test";
    else if (job.after) job.phase = "use";
    else return "complete";
  }
  job.left = job.phase === "use" ? job.after : 60 + (job.phase === "build" || job.phase === "test" ? overhead : 0);
}
