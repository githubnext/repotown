// GitHub Actions workflows: an Actions run building runs a workflow of triggers (on:), jobs ordered by needs:, each
// a list of steps, on one runner (runs-on:) with token permissions:. This module validates the specs, exports them as
// GitHub Actions YAML and simulates a dispatched run inside a world: queued, then its jobs run in needs: order, then
// success or failure.
import { fail, isObject } from "./util.js";

// Only simulated runner settlements, not script-supplied events, enter workflow history.
export const checkedSuite = Symbol("checkedSuite");

export function deploysPages(workflow) {
  return workflow.jobs.some(job => job.steps.includes("deploy-pages"));
}

export function becameReady(before, model, pull) {
  if (pull.kind !== "pull" || pull.state !== "open" || before?.name !== model.name || before.host !== model.host) return false;
  const old = before.byId.get(pull.id);
  return old?.kind === "pull" && old.state === "draft" && old.repo === pull.repo;
}

// Automatic checks are independent of manual dispatch and local developer checks.
export function workflowCI(model, trigger, branch = model.branch?.label) {
  const steps = new Set(), workflows = [];
  for (const run of model.entities) {
    if (run.kind !== "run" || !run.workflow.on.includes(trigger) ||
        !matchesBranches(run.workflow.branches?.[trigger === "ready_for_review" ? "pull_request" : trigger], branch)) continue;
    for (const job of run.workflow.jobs) for (const step of job.steps) steps.add(step);
    workflows.push({ id: run.id, jobs: run.workflow.jobs.map(job => ({ id: job.id,
      needs: [...job.needs], steps: [...job.steps] })) });
  }
  return steps.size ? { build: steps.has("build"), test: TEST_STEPS.some(s => steps.has(s)),
    event: trigger === "ready_for_review" ? "pull_request" : trigger,
    ...(trigger === "ready_for_review" && { activity: trigger }), workflows } : null;
}
export const TEST_STEPS = Object.freeze(["test", "pytest", "go-test", "playwright"]);
export function validateWorkflowSuite(suite) {
  if (!["push", "pull_request", "merge_group"].includes(suite.event) || !Array.isArray(suite.workflows) ||
      !suite.workflows.length || suite.workflows.length > 1000) fail("Invalid saved Actions suite");
  const ids = new Set(), steps = new Set();
  for (const workflow of suite.workflows) {
    if (typeof workflow.id !== "string" || !workflow.id || ids.has(workflow.id)) fail("Invalid saved Actions workflow");
    ids.add(workflow.id);
    const spec = defineActions({ on: [suite.event], jobs: workflow.jobs });
    for (const job of spec.jobs) for (const step of job.steps) steps.add(step);
  }
  if (suite.build !== steps.has("build") || suite.test !== TEST_STEPS.some(s => steps.has(s)) ||
      suite.activity !== undefined && !["opened", "synchronize", "reopened", "ready_for_review"].includes(suite.activity))
    fail("Invalid saved Actions coverage or activity");
  return true;
}
export function matchesBranches(patterns, branch) {
  if (!patterns || branch == null) return true;
  return patterns.some(pattern => {
    const expression = pattern.split(/(\*\*|\*|\?)/).map(part => part === "**" ? ".*" :
      part === "*" ? "[^/]*" : part === "?" ? "[^/]" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
    return new RegExp(`^${expression}$`).test(branch);
  });
}

// Other workflows and independent jobs still run when a build fails elsewhere.
export function workflowTestSteps(suite, files, evaluate) {
  for (const workflow of suite.workflows ?? []) {
    const failed = new Set();
    for (const job of order(workflow.jobs, "workflow")) {
      if (job.needs.some(id => failed.has(id))) { failed.add(job.id); continue; }
      for (const step of job.steps) {
        const test = TEST_STEPS.includes(step);
        const behavioral = test && evaluate({ workflow: workflow.id, job: job.id, step });
        if (behavioral || step === "build" && files.some(f => !f.build) || test && files.some(f => !f.test)) {
          failed.add(job.id);
          break;
        }
      }
    }
  }
}

export function checksAllowMerge(pull) {
  return pull.requireCI === false || pull.checks === "success" || (!pull.requireCI && !pull.checks);
}

export function failedStep(ci, files) {
  if (ci?.build && files.some(f => !f.build)) return "build";
  if (ci?.test && files.some(f => !f.test)) return "test";
  return null;
}

// Every catalog entry is a block [name, octicon, tone], like the agentic workflow catalogs.
const ACTION_TRIGGERS = {
  push: ["Push", "repo-push", "done"], pull_request: ["Pull request", "git-pull-request", "open"],
  ready_for_review: ["Ready for review", "git-pull-request-draft", "open"],
  workflow_dispatch: ["Manual dispatch", "play", "agent"], schedule: ["Schedule", "clock", "run"],
  merge_group: ["Merge queue", "git-merge", "done"], release: ["Release published", "rocket", "done"],
  workflow_call: ["Reusable call", "workflow", "info"], workflow_run: ["After a workflow", "sync", "run"],
  issues: ["Issue opened", "issue-opened", "open"],
};
const ACTION_JOBS = {
  build: ["Build", "package", "info"], test: ["Test", "check-circle", "ok"], lint: ["Lint", "search", "warn"],
  e2e: ["End-to-end", "browser", "info"], security: ["Security scan", "shield", "fail"], docs: ["Docs", "book", "done"],
  package: ["Package", "container", "info"], release: ["Release", "rocket", "done"], deploy: ["Deploy", "globe", "open"],
};
const ACTION_STEPS = {
  checkout: ["Checkout", "git-branch", "idle"], "setup-node": ["Setup Node.js", "package", "ok"],
  "setup-python": ["Setup Python", "package", "info"], "setup-go": ["Setup Go", "package", "open"],
  cache: ["Cache", "database", "info"], install: ["Install", "terminal", "idle"], build: ["Build", "tools", "idle"],
  test: ["Test", "check-circle", "ok"], lint: ["Lint", "search", "warn"], playwright: ["Playwright", "browser", "info"],
  pytest: ["pytest", "check-circle", "ok"], "go-test": ["go test", "check-circle", "open"],
  "upload-artifact": ["Upload artifact", "package", "idle"], "download-artifact": ["Download artifact", "package", "idle"],
  "codeql-init": ["CodeQL init", "shield", "fail"], "codeql-analyze": ["CodeQL analyze", "shield", "fail"],
  docker: ["Docker build", "container", "info"], "upload-pages": ["Upload Pages", "file-code", "done"],
  "deploy-pages": ["Deploy Pages", "globe", "open"], "gh-release": ["GitHub release", "rocket", "done"],
};
const RUNNERS = {
  "ubuntu-latest": ["Ubuntu", "terminal", "info"], "windows-latest": ["Windows", "browser", "info"],
  "macos-latest": ["macOS", "command-palette", "idle"], "ubuntu-24.04-arm": ["Ubuntu Arm", "cpu", "ok"],
  "self-hosted": ["Self-hosted", "gear", "warn"],
};
// GITHUB_TOKEN scopes, each at read or write.
const ACTION_PERMISSIONS = {
  "contents:read": ["Contents read", "file-code", "idle"], "contents:write": ["Contents write", "file-code", "warn"],
  "pull-requests:write": ["Pull requests write", "git-pull-request", "open"], "issues:write": ["Issues write", "issue-opened", "open"],
  "checks:write": ["Checks write", "check-circle", "ok"], "statuses:write": ["Statuses write", "sync", "run"],
  "actions:read": ["Actions read", "play", "run"], "packages:write": ["Packages write", "package", "info"],
  "pages:write": ["Pages write", "globe", "done"], "id-token:write": ["ID token write", "lock", "agent"],
  "deployments:write": ["Deployments write", "rocket", "done"], "security-events:write": ["Security events write", "shield", "fail"],
};
// What each step exports to: a uses: action with its with: inputs, or a run: command.
const STEP_YAML = {
  checkout: { uses: "actions/checkout@v4" }, "setup-node": { uses: "actions/setup-node@v4", with: { "node-version": 22, cache: "npm" } },
  "setup-python": { uses: "actions/setup-python@v5", with: { "python-version": "\"3.12\"" } }, "setup-go": { uses: "actions/setup-go@v5", with: { "go-version": "stable" } },
  cache: { uses: "actions/cache@v4", with: { path: "~/.cache", key: "${{ runner.os }}-${{ hashFiles('**/*.lock') }}" } },
  install: { run: "npm ci" }, build: { run: "npm run build" }, test: { run: "npm test" }, lint: { run: "npm run lint" },
  playwright: { run: "npx playwright install --with-deps && npx playwright test" }, pytest: { run: "pytest" }, "go-test": { run: "go test ./..." },
  "upload-artifact": { uses: "actions/upload-artifact@v4", with: { name: "dist", path: "dist" } }, "download-artifact": { uses: "actions/download-artifact@v4", with: { name: "dist", path: "dist" } },
  "codeql-init": { uses: "github/codeql-action/init@v3" }, "codeql-analyze": { uses: "github/codeql-action/analyze@v3" },
  docker: { uses: "docker/build-push-action@v6", with: { push: false } }, "upload-pages": { uses: "actions/upload-pages-artifact@v3", with: { path: "dist" } },
  "deploy-pages": { uses: "actions/deploy-pages@v4" }, "gh-release": { run: "gh release create \"$GITHUB_REF_NAME\" dist/* --generate-notes", env: { GH_TOKEN: "${{ github.token }}" } },
};
// The steps a job starts with when it is added without any.
const JOB_STEPS = {
  build: ["checkout", "setup-node", "install", "build"], test: ["checkout", "setup-node", "install", "test"],
  lint: ["checkout", "setup-node", "install", "lint"], e2e: ["checkout", "setup-node", "install", "playwright"],
  security: ["checkout", "codeql-init", "codeql-analyze"], docs: ["checkout", "setup-node", "install", "build", "upload-pages"],
  package: ["checkout", "docker"], release: ["checkout", "download-artifact", "gh-release"], deploy: ["deploy-pages"],
};
const MAX_STEPS = 12, MAX_TIMEOUT = 360, MAX_CONCURRENCY = 120;
const CRON = /^[0-9*/,A-Za-z-]+( [0-9*/,A-Za-z-]+){4}$/;
const DEFAULT_CRON = "0 6 * * *";

const list = (value, catalog, where) => {
  if (value == null) return [];
  if (typeof value === "string") value = [value];
  if (!Array.isArray(value)) fail(`${where} must be an array`);
  const out = [];
  for (const id of value) {
    if (!Object.hasOwn(catalog, id)) fail(`${where} has ${JSON.stringify(id)}; expected one of ${Object.keys(catalog).join(", ")}`);
    if (!out.includes(id)) out.push(id);
  }
  return out;
};

/** Orders jobs so each comes after the jobs it needs; fails on a cycle. */
function order(jobs, where) {
  const out = [], done = new Set();
  while (out.length < jobs.length) {
    const next = jobs.filter(j => !done.has(j.id) && j.needs.every(n => done.has(n)));
    if (!next.length) fail(`${where}.jobs needs: form a cycle (${jobs.filter(j => !done.has(j.id)).map(j => j.id).join(", ")})`);
    for (const j of next) { out.push(j); done.add(j.id); }
  }
  return out;
}

const DEFAULT = defineActions({
  on: ["push", "pull_request", "workflow_dispatch"],
  jobs: [{ id: "build" }, { id: "test", needs: ["build"] }],
  permissions: ["contents:read"],
});

/**
 * Validates a GitHub Actions workflow spec and returns it frozen: { on, runsOn, jobs, permissions, timeoutMinutes,
 * concurrency, cancelInProgress, cron }. on is a list of triggers (at least one); jobs is a list of { id, needs, steps }
 * (a job id alone takes its default steps) where needs names other jobs of the workflow, without cycles, and steps are
 * step ids (at least one each). runsOn is the runner, permissions are GITHUB_TOKEN scopes such as "contents:read" (a
 * write drops the same scope's read), timeoutMinutes caps each job, concurrency names a concurrency group and
 * cancelInProgress cancels the group's earlier run; cron is the schedule trigger's cron. A missing spec is the default:
 * push, pull request and manual dispatch build then test on Ubuntu.
 */
function defineActions(input, where = "workflow") {
  if (input == null && DEFAULT) return DEFAULT;
  if (!isObject(input)) fail(`${where} must be an object`);
  const on = list(input.on ?? ["workflow_dispatch"], ACTION_TRIGGERS, `${where}.on`);
  if (!on.length) fail(`${where}.on needs at least one trigger`);
  const runsOn = input.runsOn ?? "ubuntu-latest";
  if (!Object.hasOwn(RUNNERS, runsOn)) fail(`${where}.runsOn is ${JSON.stringify(runsOn)}; expected one of ${Object.keys(RUNNERS).join(", ")}`);
  const rawJobs = input.jobs ?? [{ id: "build" }];
  if (!Array.isArray(rawJobs) || !rawJobs.length) fail(`${where}.jobs must be a non-empty array`);
  const seen = new Set();
  const jobs = rawJobs.map((j, i) => {
    const job = typeof j === "string" ? { id: j } : j;
    if (!isObject(job)) fail(`${where}.jobs[${i}] must be an object or a job id`);
    if (!Object.hasOwn(ACTION_JOBS, job.id)) fail(`${where}.jobs[${i}].id is ${JSON.stringify(job.id)}; expected one of ${Object.keys(ACTION_JOBS).join(", ")}`);
    if (seen.has(job.id)) fail(`${where}.jobs has ${job.id} twice`);
    seen.add(job.id);
    const steps = list(job.steps ?? JOB_STEPS[job.id], ACTION_STEPS, `${where}.jobs.${job.id}.steps`);
    if (!steps.length) fail(`${where}.jobs.${job.id}.steps needs at least one step`);
    if (steps.length > MAX_STEPS) fail(`${where}.jobs.${job.id}.steps has more than ${MAX_STEPS} steps`);
    return { id: job.id, needs: list(job.needs, ACTION_JOBS, `${where}.jobs.${job.id}.needs`), steps };
  });
  for (const job of jobs) {
    if (job.needs.includes(job.id)) fail(`${where}.jobs.${job.id}.needs cannot include itself`);
    const missing = job.needs.find(n => !seen.has(n));
    if (missing) fail(`${where}.jobs.${job.id}.needs ${missing}, which is not a job of this workflow`);
  }
  order(jobs, where);
  let permissions = list(input.permissions, ACTION_PERMISSIONS, `${where}.permissions`);
  permissions = permissions.filter(p => !(p.endsWith(":read") && permissions.includes(p.replace(/:read$/, ":write"))));
  const timeout = input.timeoutMinutes ?? null, concurrency = input.concurrency ?? "", cron = input.cron ?? "";
  const branches = {};
  if (input.branches !== undefined) {
    if (!isObject(input.branches) || Object.keys(input.branches).some(k => !["push", "pull_request"].includes(k)))
      fail(`${where}.branches supports push and pull_request`);
    for (const [event, patterns] of Object.entries(input.branches)) {
      if (!Array.isArray(patterns) || !patterns.length || patterns.length > 32 || patterns.some(pattern =>
        typeof pattern !== "string" || !pattern || pattern.length > 120 || /[\s!+[\]{}\\]/.test(pattern)))
        fail(`${where}.branches.${event} needs branch names or * / ** / ? patterns`);
      branches[event] = Object.freeze([...new Set(patterns)]);
    }
  }
  if (timeout != null && !(Number.isInteger(timeout) && timeout >= 1 && timeout <= MAX_TIMEOUT)) fail(`${where}.timeoutMinutes must be a whole number of minutes from 1 to ${MAX_TIMEOUT}`);
  if (typeof concurrency !== "string" || concurrency.length > MAX_CONCURRENCY || /[\r\n"\\]/.test(concurrency)) fail(`${where}.concurrency must be a one-line group name of at most ${MAX_CONCURRENCY} characters`);
  if (typeof input.cancelInProgress !== "boolean" && input.cancelInProgress != null) fail(`${where}.cancelInProgress must be true or false`);
  if (typeof cron !== "string" || (cron && !CRON.test(cron.trim()))) fail(`${where}.cron must be five cron fields such as ${DEFAULT_CRON}`);
  return Object.freeze({
    on: Object.freeze(on), runsOn,
    jobs: Object.freeze(jobs.map(j => Object.freeze({ id: j.id, needs: Object.freeze(j.needs), steps: Object.freeze(j.steps) }))),
    permissions: Object.freeze(permissions), timeoutMinutes: timeout, concurrency: concurrency.trim(),
    cancelInProgress: !!input.cancelInProgress, cron: cron.trim(),
    ...(input.branches !== undefined && { branches: Object.freeze(branches) }),
  });
}

const TRIGGER_YAML = {
  push: ["push:"], pull_request: ["pull_request:"], workflow_dispatch: ["workflow_dispatch:"],
  ready_for_review: ["pull_request:", "  types: [ready_for_review]"],
  schedule: ["schedule:", "  - cron: \"{cron}\""], merge_group: ["merge_group:"], release: ["release:", "  types: [published]"],
  workflow_call: ["workflow_call:"], workflow_run: ["workflow_run:", "  workflows: [CI]", "  types: [completed]"], issues: ["issues:", "  types: [opened]"],
};

// Both blocks belong to one GitHub event. Explicit types replace GitHub's defaults.
export function actionTriggers(on) {
  return on.includes("ready_for_review") ? on.filter(t => t !== "pull_request") : on;
}
export function actionTriggerYaml(trigger, on) {
  if (trigger === "ready_for_review" && on.includes("pull_request"))
    return [...TRIGGER_YAML.pull_request, "  types: [opened, synchronize, reopened, ready_for_review]"];
  return TRIGGER_YAML[trigger];
}

/** Exports an Actions run { label | name, workflow } as a GitHub Actions workflow YAML file. */
function toYaml(run, _branch = "main") {
  if (!isObject(run)) fail("toYaml: expects an Actions run");
  const spec = defineActions(run.workflow);
  const name = String(run.label ?? run.name ?? "CI").replace(/\s+/g, " ").trim() || "CI";
  const lines = [`name: ${JSON.stringify(name)}`, "on:", ...actionTriggers(spec.on).flatMap(t => {
    const lines = [...actionTriggerYaml(t, spec.on)], patterns = spec.branches?.[t === "ready_for_review" ? "pull_request" : t];
    if (patterns) lines.splice(1, 0, `  branches: [${patterns.map(p => JSON.stringify(p)).join(", ")}]`);
    return lines.map(l => `  ${l.replace("{cron}", spec.cron || DEFAULT_CRON)}`);
  })];
  if (spec.permissions.length) lines.push("permissions:", ...spec.permissions.map(p => `  ${p.replace(":", ": ")}`));
  if (spec.concurrency) lines.push("concurrency:", `  group: ${JSON.stringify(spec.concurrency)}`, `  cancel-in-progress: ${spec.cancelInProgress}`);
  lines.push("jobs:");
  for (const job of spec.jobs) {
    lines.push(`  ${job.id}:`);
    if (job.needs.length) lines.push(`    needs: [${job.needs.join(", ")}]`);
    lines.push(`    runs-on: ${spec.runsOn}`);
    if (spec.timeoutMinutes != null) lines.push(`    timeout-minutes: ${spec.timeoutMinutes}`);
    lines.push("    steps:");
    for (const step of job.steps) {
      const y = STEP_YAML[step];
      if (y.uses) lines.push(`      - uses: ${y.uses}`);
      else lines.push(`      - name: ${ACTION_STEPS[step][0]}`, `        run: ${y.run}`);
      for (const key of ["with", "env"]) if (y[key]) lines.push(`        ${key}:`, ...Object.entries(y[key]).map(([k, v]) => `          ${k}: ${v}`));
    }
  }
  return `${lines.join("\n")}\n`;
}

// Simulated timing, in world seconds: a dispatched run waits for a runner, then each job sets up and runs its steps.
const QUEUED = 1, SETUP = 0.6, STEP = 0.5, FAIL = 0.2;

/**
 * The Actions simulation inside a world's runner. dispatch() queues a run whose workflow has the workflow_dispatch
 * trigger; tick() starts it, runs its jobs in needs: order (jobs without a path between them run in parallel) and
 * finishes it as success, or failure when a job fails (seeded) and skips the jobs that need it.
 * host: { model, time, edit(fn), deployPages(state, status), emit(type, detail), random }.
 */
function createActions(host) {
  const rng = host.random || (() => 0.5);
  const overrides = new Map(), runs = new Map();
  let serial = 0;
  const runOf = (id, where) => { const e = host.model.byId.get(String(id)); if (e?.kind !== "run") fail(`${where}: unknown Actions run ${id}`); return e; };
  // Each job's start and end, relative to the end of the queue.
  function schedule(spec) {
    const end = {};
    return order(spec.jobs, "workflow").map(j => {
      const start = Math.max(0, ...j.needs.map(n => end[n]));
      end[j.id] = start + SETUP + STEP * j.steps.length;
      return { id: j.id, needs: j.needs, start, end: end[j.id], pages: j.steps.includes("deploy-pages") };
    });
  }
  // The failed job and every job that needs it, directly or not.
  function skipped(plan, failed) {
    const out = new Set();
    if (!failed) return out;
    let grew = true;
    while (grew) { grew = false; for (const j of plan) if (!out.has(j.id) && j.needs.some(n => n === failed || out.has(n))) { out.add(j.id); grew = true; } }
    return out;
  }
  const phase = (r, t) => (t < r.start + QUEUED ? "queued" : t < r.until ? "running" : r.failed ? "failure" : "success");
  const jobState = (r, j, t) => {
    // Compare in the same time base as r.until so the last job finishes exactly with the run.
    const start = r.start + QUEUED;
    if (r.skip.has(j.id)) return t >= start + r.plan.find(p => p.id === r.failed).end ? "skipped" : "queued";
    if (t < start + j.start) return "queued";
    if (t < start + j.end) return "running";
    return j.id === r.failed ? "failure" : "success";
  };

  function withOverrides(model) {
    if (!overrides.size && ![...runs.values()].some(r => !r.done)) return model;
    let touched = false;
    const entities = model.entities.map(e => {
      if (e.kind !== "run") return e;
      const workflow = overrides.get(e.id), r = runs.get(e.id), state = r && !r.done ? r.phase : null;
      if (!workflow && !state) return e;
      touched = true;
      return { ...e, ...(workflow ? { workflow } : {}), ...(state ? { state } : {}) };
    });
    if (!touched) return model;
    const byId = new Map(model.byId);
    for (const e of entities) if (e.kind === "run") byId.set(e.id, e);
    return { ...model, entities, byId };
  }
  function set(id, spec) {
    const run = runOf(id, "setWorkflow");
    const workflow = defineActions(spec, `run ${run.id} workflow`);
    overrides.set(run.id, workflow);
    if (runs.get(run.id)?.done) runs.delete(run.id);
    host.edit(() => {});
    host.emit("workflow:changed", { id: run.id, by: "You" });
    return workflow;
  }
  function status(id) {
    const e = host.model.byId.get(String(id)), r = runs.get(String(id)), t = host.time;
    if (e?.kind !== "run") return null;
    const busy = e.state === "queued" || e.state === "running";
    const reason = !e.workflow.on.includes("workflow_dispatch") ? "trigger" : busy ? "busy" : "";
    return { state: e.state, running: e.state === "running", queued: e.state === "queued", dispatchable: !reason, reason,
      until: r && !r.done ? r.until : null, failed: r?.done || (r && t >= r.until) ? r.failed : null,
      jobs: r ? r.plan.map(j => {
        const state = jobState(r, j, Math.min(t, r.until));
        // Steps finished so far in a running job, for the run's log.
        const steps = state === "running" ? Math.max(0, Math.floor((t - r.start - QUEUED - j.start - SETUP) / STEP)) : undefined;
        return { id: j.id, state, ...(steps != null && { steps }) };
      }) : e.workflow.jobs.map(j => ({ id: j.id, state: "" })) };
  }
  function dispatch(id, trigger = "workflow_dispatch", target = "") {
    const run = runOf(id, "dispatch");
    if (!run.workflow.on.includes(trigger) || ["queued", "running"].includes(run.state)) return false;
    const plan = schedule(run.workflow), failed = rng() < FAIL ? plan[Math.floor(rng() * plan.length)].id : null, skip = skipped(plan, failed);
    const last = Math.max(...plan.filter(j => !skip.has(j.id)).map(j => j.end));
    const pages = plan.find(j => j.pages && !skip.has(j.id));
    const artifact = pages && host.capture?.();
    const branch = host.model.branch;
    const site = pages && branch.sourceRevision && { sourceRevision: branch.sourceRevision, run: run.id };
    const r = { serial: ++serial, trigger, pull: host.model.byId.get(target || run.for)?.kind === "pull" ? target || run.for : null,
      start: host.time, until: host.time + QUEUED + last, plan, failed, skip, pages, artifact, site, pageState: "queued", phase: "queued", done: false };
    runs.set(run.id, r);
    host.edit(state => {
      const o = state.runs.find(x => x.id === run.id);
      if (o) {
        o.status = "queued";
        if (target) o.for = target;
      }
      state.events.push({ time: "", text: `${run.label}: dispatched (${trigger})`.slice(0, 140) });
    });
    host.emit("actions:dispatched", { id: run.id, jobs: plan.map(j => j.id), trigger, ...(target && { target }),
      ...(trigger === "workflow_dispatch" && { by: "You" }) });
    return true;
  }
  function tick() {
    if (!runs.size && !overrides.size) return;
    const t = host.time;
    for (const [id, r] of [...runs]) {
      const e = host.model.byId.get(id);
      if (e?.kind !== "run") { runs.delete(id); overrides.delete(id); continue; }
      if (r.done) continue;
      const next = phase(r, t);
      const pageState = r.pages ? jobState(r, r.pages, t) : "queued";
      const phaseChanged = next !== r.phase;
      if (!phaseChanged && pageState === r.pageState) continue;
      r.phase = next;
      const finished = next === "success" || next === "failure";
      if (finished) r.done = true;
      host.edit(state => {
        const o = state.runs.find(x => x.id === id);
        if (o) o.status = next;
        if (pageState !== r.pageState) { host.deployPages(state, pageState, r.artifact, r.site); r.pageState = pageState; }
        if (finished) state.events.push({ time: "", text: `${e.label}: ${next === "success" ? "passed" : `failed in ${r.failed}`}`.slice(0, 140) });
      });
      if (finished) {
        const jobs = r.plan.filter(job => !r.skip.has(job.id));
        host.recordWorkflowRun?.({
          workflow: id, kind: "run", conclusion: next,
          successRate: 100 * (jobs.length - Number(!!r.failed)) / jobs.length,
          minutes: jobs.reduce((seconds, job) => seconds + job.end - job.start, 0) / 60,
          aic: null,
          execution: Object.freeze({ key: `actions:${r.serial}`, trigger: r.trigger, pull: r.pull,
            queued: r.start, started: r.start + QUEUED, ended: r.until, version: r.artifact?.id ?? null,
            skipped: r.skip.size, jobs: Object.freeze(jobs.map(job => Object.freeze({
              id: job.id, needs: job.needs, start: job.start, end: job.end,
              failed: job.id === r.failed, deploy: job === r.pages,
            }))) }),
        });
      }
      if (phaseChanged) host.emit(finished ? "actions:completed" : "actions:started", { id, ...(finished ? { conclusion: next, failed: r.failed } : {}) });
    }
    for (const id of overrides.keys()) if (host.model.byId.get(id)?.kind !== "run") overrides.delete(id);
  }
  return { set, dispatch, status, tick, withOverrides,
    completed: id => runs.get(id)?.done ? `actions:${runs.get(id).serial}` : null };
}

export {
  ACTION_TRIGGERS, ACTION_JOBS, ACTION_STEPS, ACTION_PERMISSIONS, RUNNERS, JOB_STEPS, STEP_YAML,
  defineActions, toYaml, createActions, DEFAULT as DEFAULT_ACTIONS, TRIGGER_YAML as ACTION_TRIGGER_YAML, DEFAULT_CRON,
};
