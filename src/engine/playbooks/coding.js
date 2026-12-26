import { fail } from "../util.js";
import { draw, fields } from "./manifest.js";
import { machine } from "./statebyte.js";
import developerCoding from "./developer-coding.sb.json" with { type: "json" };
import agentCoding from "./agent-coding.sb.json" with { type: "json" };
import copilotCoding from "./copilot-coding.json" with { type: "json" };

export const coding = action => action === "code" || action === "repair";
export const copilotPullBody = copilotCoding.pullRequestBody;
export const copilotReadyBody = issue => copilotCoding.readyBody.replace("{issue}", issue);
const checks = ["build", "test", "use"];
const events = { think: "plan", edit: "edit", writeTests: "write", debug: "retry", commitPush: "push" };
const success = phase => checks.includes(phase) ? "pass" : events[phase];
const personal = machine(developerCoding), agent = machine(agentCoding);
export const agentJob = job => job.action === "delegate" || job.assisted;
const machineOf = job => agentJob(job) ? agent : personal;

// Follow passing checks, not JSON row order, for estimates, replay prerequisites and animation.
function plan(model, preference = null) {
  const entry = { phase: model.start, ...model.initial };
  if (preference) model.step(entry, preference);
  const job = { ...entry }, loop = [];
  do {
    if (loop.includes(job.phase)) fail(`Cyclic coding plan at '${job.phase}'`);
    loop.push(job.phase);
  } while (!model.step(job, success(job.phase)));
  const { phase, ...initial } = entry;
  return { phase, initial, loop, minutes: loop.filter(p => p !== "edit" && p !== "use").length };
}

export const checkProfiles = developerCoding.vars.localChecks;
const plans = new Map(checkProfiles.map(profile => [profile, plan(personal, profile)]));
const agentPlan = plan(agent);
export const agentLoop = agentPlan.loop;
export const localMinutes = preference => plans.get(preference).minutes;
const planOf = job => agentJob(job) ? agentPlan : plans.get(job.localChecks);
export const inCoding = job => agentJob(job) ? agent.phases.has(job.phase) :
  coding(job.action) && job.phase !== personal.start && personal.phases.has(job.phase);

export function startThinking(job) {
  job.phase = planOf(job).phase;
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
  job.gitBase = ctx.gitMain;
  job.files = job.action === "repair" ? structuredClone(item.files) : fork(ctx.main, job.domain, job.regions);
  job.changedLines = 0;
  Object.assign(job, planOf(job).initial);
}

export function validateCoding(job, item) {
  const regions = job.action === "repair" ? item.regions : job.regions;
  const { phase, retry, fault, files } = job;
  if (!Number.isSafeInteger(job.changedLines) || job.changedLines < 0 ||
      !Array.isArray(regions) || !regions.length || regions.length > 8 || job.domain !== item.domain ||
      typeof retry !== "boolean" || phase === "debug" && retry ||
      (retry || phase === "debug") && (!checks.includes(fault?.check) ||
        !Number.isInteger(fault.index) || fault.index < 0 || fault.index >= regions.length))
    fail("Invalid saved coding state");
  validateFiles(files, pathsOf(item.domain, regions), "saved branch");
  const { loop } = planOf(job), index = loop.indexOf(phase);
  if (phase === "debug" && files[fault.index][fault.check] ||
      fault && !loop.includes(fault.check) ||
      inCoding(job) && phase !== "debug" && index < 0 ||
      index >= 0 && !(phase === "commitPush" && retry) &&
      loop.slice(0, index).some(check => checks.includes(check) && files.some(file => !file[check])))
    fail("Invalid saved coding phase");
}

export const linesForRegions = count => count >= 4 ? 650 : count >= 2 ? 180 : 40;

function editFiles(job) {
  const count = job.files.length;
  if (job.artifact && job.artifact !== "code") {
    job.changedLines++;
    return;
  }
  job.changedLines += job.action === "repair" ? job.patchLines || count : linesForRegions(count);
  for (const file of job.files) {
    const roll = draw(20, ...job.key, "edit", file.path);
    if (roll < checks.length) file[checks[roll]] = false;
  }
}

// A single local retry fixes the first failing file, not the whole branch.
// Remote CI samples independent coverage; it need not catch a remaining break.
export function advanceCoding(job, overhead) {
  const { phase, files, retry } = job;
  const index = checks.includes(phase) ? files.findIndex(file => !file[phase]) : -1;
  const result = machineOf(job).step(job, index < 0 ? success(phase) : "fail");
  if (index >= 0) job.fault = { index, check: phase };
  if (phase === "edit") {
    if (retry) {
      files[job.fault.index][job.fault.check] = true;
      job.changedLines++;
    } else editFiles(job);
  }
  if (result) return result;
  // A replacement can inherit a finished edit, but must still run the checks.
  if (job.phase === "edit" && job.action === "repair" && !job.units && !job.retry)
    return advanceCoding(job, overhead);
  // Human edits and assisted fixes consume work units; delegated issues and retries use elapsed time.
  if (job.phase === "edit") job.left = job.units ? 0 : job.retry ? 60 : job.effort;
  else job.left = job.phase === "use" ? job.after : 60 + (job.phase === "build" || job.phase === "test" ? overhead : 0);
}
