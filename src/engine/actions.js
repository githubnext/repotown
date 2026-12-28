// An Actions building is a workflow definition. The runtime owns its concurrent executions.
import { fail, isObject } from "./util.js";
import { createActionRuntime } from "./action-runtime.js";
import { executionRow } from "./action-metrics.js";
import { DAY, simulationStart, simulationStep, TICKS_PER_SECOND } from "./playbooks/calendar.js";
import { DAY as GAME_DAY } from "./economy.js";
import { activityTypes, cronMatches, expandMatrix, matchEvent, matchesPatterns } from "./action-language.js";

export function deploysPages(workflow) {
  return workflow.jobs.some(job => job.steps.includes("deploy-pages"));
}

export function becameReady(before, model, pull) {
  if (pull.kind !== "pull" || pull.state !== "open" || before?.name !== model.name || before.host !== model.host) return false;
  const old = before.byId.get(pull.id);
  return old?.kind === "pull" && old.state === "draft" && old.repo === pull.repo;
}

// Automatic checks are independent of manual dispatch and local developer checks.
export function workflowCI(model, trigger, branch = model.branch?.label, detail = {}) {
  const steps = new Set(), workflows = [];
  const type = trigger === "ready_for_review" ? "pull_request" : trigger;
  const activity = trigger === "ready_for_review" ? trigger : detail.activity;
  const event = { branch, base: branch, ...detail, type, activity };
  for (const run of model.entities) {
    if (run.kind !== "run" || matchEvent(run.workflow, event).decision !== "matched") continue;
    for (const job of run.workflow.jobs) for (const step of job.steps) steps.add(step);
    workflows.push({ id: run.id, spec: run.workflow, jobs: run.workflow.jobs.map(job => ({ id: job.id,
      needs: [...job.needs], steps: [...job.steps] })) });
  }
  return workflows.length ? { build: steps.has("build"), test: TEST_STEPS.some(s => steps.has(s)),
    event: type, ...(activity && { activity }), ...(detail.changedFiles && { changedFiles: detail.changedFiles }), workflows } : null;
}
export const TEST_STEPS = Object.freeze(["test", "pytest", "go-test", "playwright"]);
export function validateWorkflowSuite(suite) {
  if (!["push", "pull_request", "merge_group"].includes(suite.event) || !Array.isArray(suite.workflows) ||
      !suite.workflows.length || suite.workflows.length > 1000) fail("Invalid saved Actions suite");
  const ids = new Set(), steps = new Set();
  for (const workflow of suite.workflows) {
    if (typeof workflow.id !== "string" || !workflow.id || ids.has(workflow.id)) fail("Invalid saved Actions workflow");
    ids.add(workflow.id);
    const spec = defineActions(workflow.spec ?? { on: [suite.event], jobs: workflow.jobs });
    const activities = activityTypes(spec, suite.event);
    if (suite.activity !== undefined && !activities?.includes(suite.activity)) fail("Invalid saved Actions activity");
    if (!Array.isArray(workflow.jobs) || spec.jobs.length !== workflow.jobs.length ||
        spec.jobs.some(({ id, needs, steps }, i) => id !== workflow.jobs[i]?.id ||
          JSON.stringify(needs) !== JSON.stringify(workflow.jobs[i].needs) ||
          JSON.stringify(steps) !== JSON.stringify(workflow.jobs[i].steps)))
      fail("Invalid saved Actions coverage or job projection");
    for (const job of spec.jobs) for (const step of job.steps) steps.add(step);
  }
  if (suite.build !== steps.has("build") || suite.test !== TEST_STEPS.some(s => steps.has(s)))
    fail("Invalid saved Actions coverage");
  return true;
}
export function matchesBranches(patterns, branch) {
  return branch == null || matchesPatterns(patterns, branch);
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
  merge_group: ["Merge queue", "git-merge", "done"], release: ["Release", "rocket", "done"],
  workflow_call: ["Reusable call", "workflow", "info"], workflow_run: ["After a workflow", "sync", "run"],
  issues: ["Issues", "issue-opened", "open"], issue_comment: ["Issue comment", "comment", "info"],
  pull_request_target: ["Pull request target", "git-pull-request", "warn"],
  pull_request_review: ["Review", "eye", "open"], pull_request_review_comment: ["Review comment", "comment", "info"],
  repository_dispatch: ["Repository dispatch", "play", "agent"],
  check_run: ["Check run", "check-circle", "ok"], check_suite: ["Check suite", "check-circle", "ok"],
  status: ["Commit status", "sync", "run"], create: ["Ref created", "git-branch", "open"],
  delete: ["Ref deleted", "git-branch", "fail"], deployment: ["Deployment", "globe", "open"],
  deployment_status: ["Deployment status", "globe", "done"], discussion: ["Discussion", "comment", "info"],
  discussion_comment: ["Discussion comment", "comment", "info"], label: ["Label", "tag", "info"],
  milestone: ["Milestone", "milestone", "info"], registry_package: ["Package", "package", "info"],
  branch_protection_rule: ["Branch protection", "shield", "info"],
  watch: ["Star", "star", "info"], public: ["Made public", "globe", "open"],
  gollum: ["Wiki", "book", "info"], page_build: ["Pages build", "globe", "done"],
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
  "actions:write": ["Actions write", "play", "warn"],
};
for (const key of Object.keys(ACTION_PERMISSIONS)) {
  const scope = key.split(":")[0];
  if (scope !== "id-token") ACTION_PERMISSIONS[`${scope}:read`] ??=
    [ACTION_PERMISSIONS[key][0].replace("write", "read"), ACTION_PERMISSIONS[key][1], "idle"];
}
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
const DEFAULT_CRON = "0 6 * * *";
const FILTERS = {
  branches: ["push", "pull_request", "pull_request_target", "merge_group", "workflow_run"],
  tags: ["push"], paths: ["push", "pull_request", "pull_request_target"], types: Object.keys(ACTION_TRIGGERS),
};
const yamlKey = key => key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
const field = (obj, key) => obj[key] ?? obj[yamlKey(key)];
const identifier = id => typeof id === "string" && /^[A-Za-z_][\w-]{0,99}$/.test(id) && !Object.hasOwn(Object.prototype, id);
const condition = value => typeof value === "boolean" || typeof value === "string" && !!value.trim() && value.length <= 4096;
const line = v => typeof v === "string" && v.length > 0 && v.length <= 256 && !/[\r\n]/.test(v);

// Take ownership of nested input maps, matrices and step parameters without freezing the caller's data.
function freeze(value, depth = 0) {
  if (depth > 16) fail("Actions workflow data nested too deeply");
  if (Array.isArray(value)) return Object.freeze(value.map(v => freeze(v, depth + 1)));
  if (isObject(value)) return Object.freeze(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, freeze(v, depth + 1)])));
  if (!(value === null || typeof value === "boolean" || typeof value === "string" && value.length <= 65535 || Number.isFinite(value)))
    fail("Invalid Actions workflow data");
  return value;
}

const list = (value, catalog, where) => {
  if (value == null) return [];
  if (typeof value === "string") value = [value];
  if (!Array.isArray(value)) fail(`${where} must be an array`);
  const out = [];
  for (const id of value) {
    if (typeof id !== "string" || !Object.hasOwn(catalog, id)) fail(`${where} has ${JSON.stringify(id)}; expected one of ${Object.keys(catalog).join(", ")}`);
    if (!out.includes(id)) out.push(id);
  }
  return out;
};

function permissionList(input, where) {
  if (isObject(input)) input = Object.entries(input).filter(([, v]) => v !== "none").map(([k, v]) => `${k}:${v}`);
  const permissions = list(input, ACTION_PERMISSIONS, `${where}.permissions`);
  return permissions.filter(p => !(p.endsWith(":read") && permissions.includes(p.replace(/:read$/, ":write"))));
}

function concurrencyFields(input, where) {
  const settings = isObject(input.concurrency) ? input.concurrency : input;
  const group = settings === input ? input.concurrency ?? "" : settings.group;
  const cancel = field(settings, "cancelInProgress") ?? false, queue = settings.queue;
  if (typeof group !== "string" || group.length > MAX_CONCURRENCY || /[\r\n]/.test(group))
    fail(`${where}.concurrency must be a one-line group name of at most ${MAX_CONCURRENCY} characters`);
  if (!condition(cancel)) fail(`${where}.cancelInProgress must be a boolean or expression`);
  if (queue !== undefined && !["single", "max"].includes(queue)) fail(`${where}.queue must be single or max`);
  if (queue === "max" && cancel === true) fail(`${where}.queue max cannot cancel in progress`);
  return { concurrency: group.trim(), cancelInProgress: cancel, ...(queue !== undefined && { queue }) };
}

function runner(value, where) {
  if (!(line(value) || Array.isArray(value) && value.length && value.length <= 32 && value.every(line)))
    fail(`${where}.runsOn needs a runner label or array of labels`);
  return value;
}

function options(input, where) {
  const out = {};
  for (const key of ["if", "continueOnError", "timeoutMinutes", "retries", "retryDelay", "outputs", "with", "env", "name"]) {
    const v = field(input, key);
    if (v == null) continue;
    if (key === "timeoutMinutes" && !(Number.isInteger(v) && v >= 1 && v <= MAX_TIMEOUT))
      fail(`${where}.timeoutMinutes must be a whole number of minutes from 1 to ${MAX_TIMEOUT}`);
    if (["if", "continueOnError"].includes(key) && !condition(v)) fail(`${where}.${key} must be a boolean or expression`);
    if (["outputs", "with", "env"].includes(key) && !isObject(v)) fail(`${where}.${key} must be an object`);
    if (key === "name" && !line(v)) fail(`${where}.name must be one line`);
    if (key === "retries" && !(Number.isInteger(v) && v >= 0 && v <= 100)) fail(`${where}.retries must be 0 to 100`);
    if (key === "retryDelay" && !(Number.isFinite(v) && v >= 0)) fail(`${where}.retryDelay must be non-negative`);
    out[key] = v;
  }
  return out;
}

function normalizeSteps(job, where) {
  let raw = job.steps ?? (job.uses ? [] : JOB_STEPS[job.id]);
  if (typeof raw === "string") raw = [raw];
  if (!Array.isArray(raw) || (!raw.length && !job.uses)) fail(`${where}.steps needs at least one step`);
  if (job.uses && raw.length) fail(`${where}.uses cannot be combined with steps`);
  if (raw.length > MAX_STEPS) fail(`${where}.steps has more than ${MAX_STEPS} steps`);
  if (job.stepOptions != null && (!Array.isArray(job.stepOptions) || job.stepOptions.length !== raw.length))
    fail(`${where}.stepOptions must align with steps`);
  const stepOptions = [], seen = new Set();
  const steps = raw.map((entry, i) => {
    const s = isObject(entry) ? entry : job.stepOptions?.[i] ?? {};
    if (!isObject(s)) fail(`${where}.steps[${i}] must have object parameters`);
    const step = typeof entry === "string" ? entry : s.step ?? s.type ??
      (s.uses || s.run ? Object.keys(STEP_YAML).find(k => s.uses ? STEP_YAML[k].uses === s.uses : STEP_YAML[k].run === s.run) : s.id);
    if (typeof step !== "string" || !Object.hasOwn(ACTION_STEPS, step))
      fail(`${where}.steps has unknown simulated step ${JSON.stringify(step ?? entry)}`);
    const params = options(s, `${where}.steps[${i}]`);
    if (s.id != null) {
      if (!identifier(s.id) || seen.has(s.id)) fail(`${where}.steps has invalid or duplicate id ${s.id}`);
      params.id = s.id;
      seen.add(s.id);
    }
    for (const key of ["seconds", "bytes", "failureRate", "outcome", "key", "path", "retentionDays", "restoreKeys", "artifact"]) {
      if (s[key] !== undefined) params[key] = s[key];
    }
    if (params.seconds != null && !(Number.isFinite(params.seconds) && params.seconds > 0 || isObject(params.seconds)))
      fail(`${where}.steps[${i}].seconds must be positive or a service model`);
    if (params.bytes != null && !(Number.isSafeInteger(params.bytes) && params.bytes >= 0))
      fail(`${where}.steps[${i}].bytes must be non-negative`);
    stepOptions.push(params);
    return step;
  });
  return { steps, ...((raw.some(isObject) || job.stepOptions) && { stepOptions }) };
}

function normalizeJob(job, where) {
  let needs = job.needs ?? [];
  if (typeof needs === "string") needs = [needs];
  if (!Array.isArray(needs) || !needs.every(identifier)) fail(`${where}.needs must be job ids`);
  const out = { id: job.id, needs: [...new Set(needs)] };
  Object.assign(out, normalizeSteps(job, where), options(job, where));
  if (job.uses !== undefined) {
    if (!line(job.uses)) fail(`${where}.uses must name a reusable workflow`);
    out.uses = job.uses;
  }
  const runsOn = field(job, "runsOn");
  if (runsOn != null && !(isObject(runsOn) && runsOn.group && runsOn.labels == null))
    out.runsOn = runner(isObject(runsOn) ? runsOn.labels : runsOn, where);
  const group = job.group ?? runsOn?.group;
  if (group != null) {
    if (!line(group)) fail(`${where}.group must name a runner group`);
    out.group = group;
  }
  if (job.permissions !== undefined) out.permissions = permissionList(job.permissions, where);
  if (job.concurrency !== undefined) Object.assign(out, concurrencyFields(job, where));
  if (job.environment != null) {
    if (!line(job.environment?.name ?? job.environment)) fail(`${where}.environment must name an environment`);
    out.environment = job.environment;
  }
  if (job.hardware != null) {
    if (!isObject(job.hardware) || !Object.values(job.hardware).every(n => Number.isFinite(n) && n >= 0))
      fail(`${where}.hardware needs non-negative quantities`);
    out.hardware = job.hardware;
  }
  if (job.strategy !== undefined) {
    if (!isObject(job.strategy)) fail(`${where}.strategy must be an object`);
    const { matrix } = job.strategy, maxParallel = field(job.strategy, "maxParallel"), failFast = field(job.strategy, "failFast");
    if (maxParallel != null && !(Number.isInteger(maxParallel) && maxParallel >= 1 && maxParallel <= 256))
      fail(`${where}.strategy.maxParallel must be from 1 to 256`);
    if (failFast != null && typeof failFast !== "boolean") fail(`${where}.strategy.failFast must be a boolean`);
    if (matrix != null && !expandMatrix(matrix).length) fail(`${where}.strategy.matrix must produce at least one job`);
    out.strategy = { ...(matrix != null && { matrix }), ...(maxParallel != null && { maxParallel }), ...(failFast != null && { failFast }) };
  }
  return out;
}

function inputDeclarations(input, where, call) {
  if (!isObject(input) || Object.keys(input).length > 25) fail(`${where} needs at most 25 input definitions`);
  return Object.fromEntries(Object.entries(input).map(([key, entry]) => {
    const spec = typeof entry === "string" ? { type: entry } : entry;
    if (!identifier(key) || !isObject(spec)) fail(`${where} invalid input ${key}`);
    const type = spec.type ?? "string";
    if (!(["string", "number", "boolean"].includes(type) || !call && ["choice", "environment"].includes(type)) ||
        (spec.required !== undefined && typeof spec.required !== "boolean")) fail(`${where} invalid input ${key}`);
    if (type === "choice" && !(Array.isArray(spec.options) && spec.options.length && spec.options.every(line)))
      fail(`${where}.${key} needs choice options`);
    if (spec.default !== undefined && (typeof spec.default !== (["choice", "environment"].includes(type) ? "string" : type) ||
        type === "choice" && !spec.options.includes(spec.default))) fail(`${where}.${key} invalid default`);
    return [key, { ...spec, type }];
  }));
}

// Accept the existing flat trigger list and GitHub's per-event mapping, with one canonical representation.
function triggerFields(input, where) {
  const events = isObject(input.on) ? input.on : input.filters ?? {};
  const on = list(isObject(input.on) ? Object.keys(input.on) : input.on ?? ["workflow_dispatch"], ACTION_TRIGGERS, `${where}.on`);
  if (!on.length) fail(`${where}.on needs at least one trigger`);
  const out = { on };
  for (const [key, allowed] of Object.entries(FILTERS)) {
    for (const name of key === "types" ? [key] : [key, `${key}Ignore`]) {
      const map = field(input, name) ?? {};
      if (!isObject(map)) fail(`${where}.${name} must be keyed by trigger`);
      const filters = { ...map };
      for (const [event, config] of Object.entries(events)) {
        if (isObject(config) && field(config, name) != null) filters[event] = field(config, name);
      }
      for (const [event, raw] of Object.entries(filters)) {
        const patterns = typeof raw === "string" ? [raw] : raw;
        if (!allowed.includes(event) || !Array.isArray(patterns) || !patterns.length || patterns.length > 32 ||
            !patterns.every(p => line(p) && p !== "!") || patterns.every(p => p.startsWith("!")))
          fail(`${where}.${name}.${event} needs a supported trigger and positive patterns`);
        if (key !== name && (out[key]?.[event] || patterns.some(p => p.startsWith("!"))))
          fail(`${where}.${name}.${event} conflicts with ${key} or negative patterns`);
        (out[name] ??= {})[event] = [...new Set(patterns)];
      }
    }
  }
  const workflows = input.workflows ?? events.workflow_run?.workflows;
  if (workflows !== undefined) {
    out.workflows = typeof workflows === "string" ? [workflows] : workflows;
    if (!Array.isArray(out.workflows) || !out.workflows.length || !out.workflows.every(line)) fail(`${where}.workflows needs workflow names`);
  }
  const cron = input.cron ?? events.schedule?.[0]?.cron ?? events.schedule?.cron ?? "";
  if (typeof cron !== "string") fail(`${where}.cron must be five cron fields such as ${DEFAULT_CRON}`);
  if (cron) cronMatches(cron, 0);
  out.cron = cron.trim();
  const inputs = input.inputs ?? events.workflow_dispatch?.inputs, callInputs = input.callInputs ?? events.workflow_call?.inputs;
  if (inputs != null) out.inputs = inputDeclarations(inputs, `${where}.inputs`, on.includes("workflow_call") && !on.includes("workflow_dispatch"));
  if (callInputs != null) out.callInputs = inputDeclarations(callInputs, `${where}.callInputs`, true);
  for (const key of ["enabled", "onDefaultBranch"]) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== "boolean") fail(`${where}.${key} must be a boolean`);
    out[key] = input[key];
  }
  return out;
}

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

/** Keep catalog ids in steps; stepOptions holds the corresponding parameters when present. */
function defineActions(input, where = "workflow") {
  if (input == null && DEFAULT) return DEFAULT;
  if (!isObject(input)) fail(`${where} must be an object`);
  const events = triggerFields(input, where);
  const runsOn = runner(field(input, "runsOn") ?? "ubuntu-latest", where);
  const rawJobs = isObject(input.jobs) ? Object.entries(input.jobs).map(([id, job]) => ({ ...job, id })) : input.jobs ?? ["build"];
  if (!Array.isArray(rawJobs) || !rawJobs.length || rawJobs.length > 256) fail(`${where}.jobs needs 1 to 256 jobs`);
  const seen = new Set();
  const jobs = rawJobs.map((j, i) => {
    const job = typeof j === "string" ? { id: j } : j;
    if (!isObject(job)) fail(`${where}.jobs[${i}] must be an object or a job id`);
    if (!identifier(job.id)) fail(`${where}.jobs[${i}].id is invalid`);
    if (seen.has(job.id)) fail(`${where}.jobs has ${job.id} twice`);
    seen.add(job.id);
    return normalizeJob(job, `${where}.jobs.${job.id}`);
  });
  for (const job of jobs) {
    if (job.needs.includes(job.id)) fail(`${where}.jobs.${job.id}.needs cannot include itself`);
    const missing = job.needs.find(n => !seen.has(n));
    if (missing) fail(`${where}.jobs.${job.id}.needs ${missing}, which is not a job of this workflow`);
  }
  order(jobs, where);
  const { timeoutMinutes = null, outputs, env, name } = options(input, where);
  return freeze({ ...events, runsOn, jobs, permissions: permissionList(input.permissions, where), timeoutMinutes,
    ...concurrencyFields(input, where), ...(outputs && { outputs }), ...(env && { env }), ...(name && { name }) });
}

const TRIGGER_YAML = {
  ...Object.fromEntries(Object.keys(ACTION_TRIGGERS).map(t => [t, [`${t}:`]])),
  ready_for_review: ["pull_request:", "  types: [ready_for_review]"],
  schedule: ["schedule:", "  - cron: \"{cron}\""], workflow_run: ["workflow_run:", "  workflows: [CI]"],
};

// Both blocks belong to one GitHub event. Explicit types replace GitHub's defaults.
export function actionTriggers(on) {
  return on.includes("ready_for_review") ? on.filter(t => t !== "pull_request") : on;
}
export function actionTriggerYaml(trigger, on) {
  if (trigger === "ready_for_review" && on.includes("pull_request"))
    return ["pull_request:", "  types: [opened, synchronize, reopened, ready_for_review]"];
  return TRIGGER_YAML[trigger];
}

const yamlValue = v => typeof v === "string" && /^[A-Za-z_][\w-]*$/.test(v) &&
  !/^(?:true|false|null|y|n|yes|no|on|off)$/i.test(v) ? v : JSON.stringify(v);
const yamlFlag = v => yamlValue(typeof v === "string" && !v.trim().startsWith("${{") ? `\${{ ${v} }}` : v);
const yamlList = values => `[${values.map(v => JSON.stringify(v)).join(", ")}]`;
function triggerYaml(trigger, spec) {
  const event = trigger === "ready_for_review" ? "pull_request" : trigger;
  const lines = [`  ${event}:`];
  if (event === "schedule") lines.push(`    - cron: ${JSON.stringify(spec.cron || DEFAULT_CRON)}`);
  if (event === "workflow_run") lines.push(`    workflows: ${spec.workflows ? yamlList(spec.workflows) : "[CI]"}`);
  if (spec.types?.[event] || trigger === "ready_for_review")
    lines.push(`    types: [${activityTypes(spec, event).map(yamlValue).join(", ")}]`);
  for (const key of ["branches", "branchesIgnore", "tags", "tagsIgnore", "paths", "pathsIgnore"]) {
    const patterns = spec[key]?.[event];
    if (patterns) lines.push(`    ${yamlKey(key)}: ${yamlList(patterns)}`);
  }
  const inputs = event === "workflow_call" ? spec.callInputs ?? spec.inputs : event === "workflow_dispatch" ? spec.inputs : null;
  if (inputs) lines.push(...mapYaml("    ", "inputs", inputs));
  if (event === "workflow_call" && spec.outputs)
    lines.push(...mapYaml("    ", "outputs", Object.fromEntries(Object.entries(spec.outputs).map(([key, value]) =>
      [key, isObject(value) ? value : { value }]))));
  return lines;
}

function mapYaml(indent, key, map) {
  const entries = Object.entries(map);
  if (!entries.length) return [`${indent}${key}: {}`];
  return [`${indent}${key}:`, ...entries.flatMap(([k, v]) => isObject(v) ? mapYaml(`${indent}  `, yamlValue(k), v)
    : [`${indent}  ${yamlValue(k)}: ${yamlValue(v)}`])];
}

function settingsYaml(indent, spec) {
  const lines = [];
  if (spec.permissions) lines.push(...mapYaml(indent, "permissions", Object.fromEntries(spec.permissions.map(p => p.split(":")))));
  if (spec.env) lines.push(...mapYaml(indent, "env", spec.env));
  if (spec.concurrency) {
    lines.push(`${indent}concurrency:`, `${indent}  group: ${JSON.stringify(spec.concurrency)}`,
      `${indent}  cancel-in-progress: ${yamlFlag(spec.cancelInProgress)}`);
    if (spec.queue) lines.push(`${indent}  queue: ${spec.queue}`);
  }
  return lines;
}

function stepYaml(step, options = {}) {
  const y = STEP_YAML[step], lines = [];
  if (options.name || !y.uses) lines.push(`name: ${options.name ? yamlValue(options.name) : ACTION_STEPS[step][0]}`);
  if (options.id) lines.push(`id: ${yamlValue(options.id)}`);
  for (const key of ["if", "continueOnError", "timeoutMinutes"]) {
    if (options[key] != null) lines.push(`${yamlKey(key)}: ${key === "continueOnError" ? yamlFlag(options[key]) : yamlValue(options[key])}`);
  }
  lines.push(y.uses ? `uses: ${y.uses}` : `run: ${y.run}`);
  for (const key of ["with", "env"]) {
    if (!y[key] && !options[key]) continue;
    lines.push(`${key}:`, ...Object.entries({ ...y[key], ...options[key] }).map(([k, v]) =>
      `  ${yamlValue(k)}: ${options[key] && Object.hasOwn(options[key], k) ? yamlValue(v) : v}`));
  }
  return lines.map((line, i) => `      ${i ? "  " : "- "}${line}`);
}

/** Exports an Actions run { label | name, workflow } as a GitHub Actions workflow YAML file. */
function toYaml(run, _branch = "main") {
  if (!isObject(run)) fail("toYaml: expects an Actions run");
  const spec = defineActions(run.workflow);
  const name = String(run.label ?? run.name ?? spec.name ?? "CI").replace(/\s+/g, " ").trim() || "CI";
  const lines = [`name: ${JSON.stringify(name)}`, "on:", ...actionTriggers(spec.on).flatMap(t => triggerYaml(t, spec)),
    ...settingsYaml("", { ...spec, permissions: spec.permissions.length ? spec.permissions : null })];
  lines.push("jobs:");
  for (const job of spec.jobs) {
    lines.push(`  ${yamlValue(job.id)}:`);
    if (job.name) lines.push(`    name: ${yamlValue(job.name)}`);
    if (job.needs.length) lines.push(`    needs: [${job.needs.join(", ")}]`);
    if (job.if != null) lines.push(`    if: ${yamlValue(job.if)}`);
    if (job.strategy) lines.push(...mapYaml("    ", "strategy",
      Object.fromEntries(Object.entries(job.strategy).map(([key, v]) => [yamlKey(key), v]))));
    lines.push(...settingsYaml("    ", job));
    if (job.uses) {
      lines.push(`    uses: ${yamlValue(job.uses)}`);
      if (job.with) lines.push(...mapYaml("    ", "with", job.with));
      continue;
    }
    const runner = job.runsOn ?? spec.runsOn;
    if (job.group) lines.push(...mapYaml("    ", "runs-on", { group: job.group, ...(job.runsOn && { labels: runner }) }));
    else lines.push(`    runs-on: ${yamlValue(runner)}`);
    if (job.environment) lines.push(`    environment: ${yamlValue(job.environment)}`);
    if (job.outputs) lines.push(...mapYaml("    ", "outputs", job.outputs));
    if (job.continueOnError != null) lines.push(`    continue-on-error: ${yamlFlag(job.continueOnError)}`);
    const timeout = job.timeoutMinutes ?? spec.timeoutMinutes;
    if (timeout != null) lines.push(`    timeout-minutes: ${timeout}`);
    lines.push("    steps:", ...job.steps.flatMap((step, i) => stepYaml(step, job.stepOptions?.[i])));
  }
  return `${lines.join("\n")}\n`;
}

// The city displays the most recent attempt at each building. Older attempts
// still consume their runner and settle independently, including after edits.
export const ACTION_SCALE = DAY / GAME_DAY;
function createActions(host) {
  const config = host.simulation ?? {}, saved = host.saved;
  const origin = simulationStart(config), scale = ACTION_SCALE;
  const step = simulationStep(host.step);
  const overrides = new Map(saved?.overrides), latest = new Map(saved?.latest);
  const tracked = new Map(saved?.tracked), registered = new Map(saved?.registered);
  const checks = new Map(saved?.checks);
  const checkRuns = new Map(saved?.checkRuns);
  const draw = host.random ?? (() => .5);
  let modelSeen, pageOwner = saved?.pageOwner;
  const gameTime = t => (t - origin) / scale;
  const runtime = createActionRuntime({ seed: host.seed, epoch: 4 * DAY, start: host.start ?? origin,
    ...(!config.actions && { setupSeconds: .6 * scale, stepSeconds: .5 * scale }), traceLimit: 4096,
    pools: [{ id: "town", kind: config.actions ? "hosted" : "persistent",
      capacity: config.actions?.capacity ?? config.runnerSlots ?? 8, labels: ["*"] }], ...config.actions },
  saved?.runtime, {
    event: ({ type, ...detail }) => host.emit("actions:lifecycle", { ...detail, phase: type }),
    quote(event, _id, spec) {
      if (event.check) return { failSteps: event.failSteps };
      if (config.runnerSlots && !config.actions && event.type === "push") {
        const steps = spec.jobs.reduce((n, j) => n + j.steps.length, 0);
        return { durations: Object.fromEntries(spec.jobs.map(j => [j.id, config.buildMinutes * 60 * j.steps.length / steps])) };
      }
      const failJob = !config.actions && draw() < .2 ? spec.jobs[Math.floor(draw() * spec.jobs.length)].id : null;
      return { failJob, ...(!config.actions && { notBefore: runtime.now + scale, delayReason: "delivery" }) };
    },
    submitted(r) {
      if (r.options.owner === "board" && r.event.pull) {
        checks.delete(r.event.pull);
        if (r.event.type === "pull_request" || r.event.type === "ready_for_review") rememberCheck(r, host.model);
      } else if (r.event.check && r.attempt > 1 && checkRuns.get(r.event.pull)?.includes(r.parent)) {
        rememberCheck(r, host.model);
      }
      if (r.options.owner === "agent" || r.event.type === "workflow_call" ||
          r.options.owner === "board" && !deploysPages(r.spec)) return;
      const e = host.model.byId.get(r.workflow);
      if (e?.kind !== "run") return;
      const pages = deploysPages(r.spec), branch = host.model.branch;
      const site = pages && branch.sourceRevision && { sourceRevision: branch.sourceRevision, run: e.id };
      tracked.set(r.id, { phase: "queued", pageState: "queued", site, artifact: pages && host.capture?.() });
      latest.set(e.id, r.id);
    },
    step(r, job, step) {
      if (step === "deploy-pages" && tracked.has(r.id)) pageOwner = { run: r.id, job: job.key, index: job.cursor };
    },
    settled(r) {
      if (r.options.owner === "agent") return;
      const info = tracked.get(r.id);
      const extra = { version: info?.artifact?.id ?? null, ...(r.options.history ?? {}) };
      const row = executionRow(r, origin, scale, extra);
      host.recordWorkflowRun?.(r.options.owner === "board" ? { ...row, minutes: row.minutes * scale } : row);
      if (r.event.type !== "workflow_call") host.completed?.(r);
    },
  });
  function sync(model = host.model) {
    if (modelSeen === model) return;
    modelSeen = model;
    for (const e of model.entities) if (e.kind === "run" && registered.get(e.id) !== e.workflow) {
      registered.set(e.id, e.workflow);
      runtime.register(model.name, e.id, e.workflow, { defaultBranch: model.branch.label, defaultSha: model.branch.sourceRevision,
        organization: model.name.split("/")[0], enterprise: config.actions?.enterprise });
    }
    for (const id of registered.keys()) if (model.byId.get(id)?.kind !== "run") {
      registered.delete(id);
      runtime.register(model.name, id, null);
      overrides.delete(id);
      latest.delete(id);
    }
  }
  // Capture the head and definition before a subsequent edit can replace either.
  // The run IDs, not the building's latest visual state, decide this head's checks.
  const revision = (model, e) => JSON.stringify([model.name, model.host, e.repo, e.work?.head, e.branch, e.base,
    e.size, e.health, e.sourceMerge?.head, e.work?.files]);
  // Keep the latest automatic attempt per workflow, even after the aggregate
  // settles. A manual dispatch or another PR at the same building is unrelated.
  function rememberCheck(run, model) {
    const { pull, sha } = run.event;
    const ids = (checkRuns.get(pull) ?? []).filter(id => {
      const prior = runtime.get(id);
      return prior.event.sha === sha && prior.workflow !== run.workflow;
    });
    const workflow = model.byId.get(run.workflow);
    if (workflow?.kind === "run" && !workflow.jobsUnknown) ids.push(run.id);
    if (ids.length) checkRuns.set(pull, ids);
    else checkRuns.delete(pull);
  }
  function jobChecks(pull) {
    const head = pull.work?.head ?? pull.sourceMerge?.head;
    if (!head) return [];
    return (checkRuns.get(pull.id) ?? []).flatMap(id => {
      const run = runtime.get(id);
      if (run.event.pull !== pull.id || run.event.repository !== (pull.repo || host.model.name) ||
          run.event.sha !== head) return [];
      return run.jobs.filter(job => !job.retried).map(job => Object.freeze({
        workflow: run.workflow, job: job.id, head: run.event.sha, execution: job.key,
        conclusion: job.conclusion === "success" && !job.stepOutcomes?.length && !job.child ? "skipped" : job.conclusion,
      }));
    });
  }
  function invalidateChecks(model) {
    for (const [id, ids] of checkRuns) {
      const e = model.byId.get(id);
      if (e?.kind !== "pull" || !["open", "draft"].includes(e.state) || model.name !== host.model.name ||
          model.host !== host.model.host || runtime.get(ids[0])?.event.sha !== (e.work?.head ?? e.sourceMerge?.head)) checkRuns.delete(id);
    }
    for (const [id, check] of checks) {
      const e = model.byId.get(id);
      if (e?.kind !== "pull" || !["open", "draft"].includes(e.state) ||
          check.revision !== revision(model, e)) checks.delete(id);
    }
  }
  function pullChanges(before, model) {
    invalidateChecks(model);
    const updates = new Map();
    for (const e of model.entities) {
      if (e.kind !== "pull") continue;
      const old = before.byId.get(e.id);
      if (!["open", "draft"].includes(e.state)) { checks.delete(e.id); continue; }
      const files = e.work?.files;
      const head = revision(model, e), revised = old && revision(before, old) !== head;
      const activity = !old ? "opened" : old.state === "closed" ? "reopened" : revised ? "synchronize" :
          becameReady(before, model, e) ? "ready_for_review" : null;
      if (!activity) {
        if (checks.has(e.id) && e.checks !== "pending") updates.set(e.id, "pending");
        continue;
      }
      sync(model);
      const ready = activity === "ready_for_review";
      if (!ready) checkRuns.delete(e.id);
      const detail = { repository: model.name, organization: model.name.split("/")[0], enterprise: config.actions?.enterprise, actor: e.author,
        defaultBranch: model.branch.label, defaultSha: model.branch.sourceRevision, base: e.base || model.branch.label,
        activity, pull: e.id, target: e.id, ref: `refs/pull/${e.id}/merge`, sha: e.work?.head ?? e.sourceMerge?.head,
        changedFiles: files?.map(f => f.path), conflict: e.stack.conflict };
      runtime.publish({ ...detail, type: "pull_request_target" });
      const failSteps = [...(files?.some(f => !f.build) ? ["build"] : []), ...(files?.some(f => !f.test) ? TEST_STEPS : [])];
      const runs = runtime.publish({ ...detail, type: ready ? "ready_for_review" : "pull_request", check: true, failSteps });
      for (const run of runs) rememberCheck(run, model);
      const prior = ready && checks.get(e.id);
      if (runs.length) {
        checks.set(e.id, { revision: head, ids: [...(prior?.ids ?? []), ...runs.map(r => r.id)],
          failed: !!prior?.failed || ready && old.checks === "failure" });
        updates.set(e.id, "pending");
      } else if (!ready) {
        checks.delete(e.id);
        if (revised && (e.checks === "success" || e.checks === "pending")) updates.set(e.id, "");
      }
    }
    for (const id of checks.keys()) if (!model.byId.has(id)) checks.delete(id);
    return updates;
  }
  const runOf = (id, where) => { const e = host.model.byId.get(String(id)); if (e?.kind !== "run") fail(`${where}: unknown Actions run ${id}`); return e; };
  const stateOf = j => j.conclusion ?? (j.startedAt != null ? "running" : "queued");
  function withOverrides(model) {
    if (!overrides.size && !tracked.size) return model;
    let touched = false;
    const entities = model.entities.map(e => {
      if (e.kind !== "run") return e;
      const workflow = overrides.get(e.id), state = tracked.get(latest.get(e.id))?.phase;
      if (!workflow && !state) return e;
      touched = true;
      const next = { ...e, ...(workflow ? { workflow } : {}), ...(state ? { state } : {}) };
      if (workflow) delete next.jobsUnknown;
      return next;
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
    if (!tracked.has(latest.get(run.id))) latest.delete(run.id);
    host.edit(() => {});
    host.emit("workflow:changed", { id: run.id, by: "You" });
    return workflow;
  }
  function status(id) {
    const e = host.model.byId.get(String(id)), r = runtime.get(latest.get(String(id)));
    if (e?.kind !== "run") return null;
    const busy = e.state === "queued" || e.state === "running";
    const reason = !e.workflow.on.includes("workflow_dispatch") ? "trigger" : busy ? "busy" : "";
    return { state: e.state, running: e.state === "running", queued: e.state === "queued", dispatchable: !reason, reason,
      until: busy && Number.isFinite(runtime.nextTime()) ? gameTime(runtime.nextTime()) : null,
      failed: r?.jobs.find(j => j.conclusion === "failure")?.id ?? null,
      jobs: r ? r.jobs.map(j => {
        const state = stateOf(j);
        return { id: j.id, state, ...(state === "running" && { steps: j.cursor }) };
      }) : e.workflow.jobs.map(j => ({ id: j.id, state: "" })) };
  }
  function announce(r, info) {
    const id = r.workflow, run = runOf(id, "dispatch"), { type: trigger, target } = r.event;
    info.announced = true;
    host.edit(state => {
      const o = state.runs.find(x => x.id === id);
      if (o && latest.get(id) === r.id) {
        o.status = "queued";
        if (target) o.for = target;
      }
      state.events.push({ time: "", text: `${run.label}: dispatched (${trigger})`.slice(0, 140) });
    });
    host.emit("actions:dispatched", { id, execution: r.id, jobs: r.jobs.map(j => j.id), trigger, ...(target && { target }),
      ...(trigger === "workflow_dispatch" && { by: "You" }) });
  }
  function advance() {
    if (!host.board?.()) runtime.advance(Math.max(runtime.now, origin + Math.floor(host.frame * step / TICKS_PER_SECOND)));
  }
  function publish(event, only = null) {
    sync();
    advance();
    const model = host.model, branch = model.branch.label;
    const runs = runtime.publish({ repository: model.name, organization: model.name.split("/")[0],
      enterprise: config.actions?.enterprise, defaultBranch: branch, defaultSha: model.branch.sourceRevision,
      ...(event.type === "workflow_dispatch" && (!event.ref || event.ref === `refs/heads/${branch}`) && { sha: host.mainSha }),
      branch: event.ref?.replace(/^refs\/heads\//, "") ?? branch, ...event }, only);
    for (const r of runs) if (tracked.has(r.id)) announce(r, tracked.get(r.id));
    return runs.map(r => r.id);
  }
  function dispatch(id, trigger = "workflow_dispatch", target = "", detail = {}) {
    const run = runOf(id, "dispatch");
    if (["queued", "running"].includes(run.state) && trigger === "workflow_dispatch") return false;
    const pull = host.model.byId.get(target || run.for);
    return publish({ type: trigger, actor: trigger === "workflow_dispatch" ? "You" : "system", target,
      ...(pull?.kind === "pull" && { pull: pull.id, sha: pull.work?.head ?? pull.id, base: pull.base || host.model.branch.label }),
      ...detail }, id).length > 0;
  }
  function tick() {
    sync();
    advance();
    for (const [id, check] of checks) {
      const results = check.ids.map(key => runtime.get(key).conclusion);
      if (results.some(r => !r)) continue;
      checks.delete(id);
      const pull = host.model.byId.get(id);
      if (pull?.kind !== "pull" || check.revision !== revision(host.model, pull)) continue;
      editChecks(id, !check.failed && results.every(r => r === "success") ? "success" : "failure");
    }
    for (const [key, info] of tracked) {
      const r = runtime.get(key), id = r.workflow;
      const e = host.model.byId.get(id);
      if (e?.kind !== "run") { runtime.cancel(key, "workflow removed"); tracked.delete(key); continue; }
      if (!info.announced) announce(r, info);
      const next = stateOf(r), pages = key === pageOwner?.run && r.jobs.find(j => j.key === pageOwner.job);
      const outcome = pages && pages.stepOutcomes[pageOwner.index];
      const deployment = outcome === "success" && r.options.owner === "board" ? r.conclusion ?? "running" : outcome;
      const pageState = deployment === "cancelled" ? "failure" : deployment || "queued";
      const phaseChanged = next !== info.phase;
      if (!phaseChanged && pageState === info.pageState) continue;
      info.phase = next;
      const finished = !!r.conclusion, failed = r.jobs.find(j => j.conclusion === "failure")?.id ?? null;
      if (finished) tracked.delete(key);
      host.edit(state => {
        const o = state.runs.find(x => x.id === id);
        if (o && key === latest.get(id)) o.status = next;
        if (pageState !== info.pageState && pages) {
          host.deployPages(state, pageState, info.artifact, info.site);
          info.pageState = pageState;
        }
        if (finished) state.events.push({ time: "", text: `${e.label}: ${failed ? `failed in ${failed}` : next}`.slice(0, 140) });
      });
      if (phaseChanged) host.emit(finished ? "actions:completed" : "actions:started", { id, execution: key,
        current: key === latest.get(id), trigger: r.event.type, ...(finished && { conclusion: next, failed }) });
    }
  }
  function editChecks(id, result) {
    host.edit(state => { state.pulls.find(p => p.id === id).checks = result; });
  }
  return { set, dispatch, status, tick, withOverrides, runtime, publish, pullChanges, invalidateChecks, jobChecks,
    save: () => JSON.parse(JSON.stringify({ runtime: runtime.snapshot(), tracked: [...tracked], overrides: [...overrides],
      registered: [...registered.keys()].map(id => [id, null]), latest: [...latest], checks: [...checks], checkRuns: [...checkRuns], pageOwner })),
    completed: id => runtime.get(latest.get(id))?.conclusion ? latest.get(id) : null };
}

export {
  ACTION_TRIGGERS, ACTION_JOBS, ACTION_STEPS, ACTION_PERMISSIONS, RUNNERS, JOB_STEPS, STEP_YAML,
  defineActions, toYaml, createActions, DEFAULT as DEFAULT_ACTIONS, TRIGGER_YAML as ACTION_TRIGGER_YAML, DEFAULT_CRON,
};
