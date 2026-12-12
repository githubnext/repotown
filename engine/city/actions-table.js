// The Actions crafting table: the crafting table profile (see editor.js) for an Actions run's GitHub Actions workflow.
// The Jobs grid crafts jobs:, the Steps and Needs grids craft the chosen job's steps: and needs:, the Triggers grid
// crafts on:, the Runner slot fuels runs-on: and the Permissions grid fills permissions:. The Settings anvil names
// timeout-minutes, concurrency and the schedule's cron, the Recipe book fills every station at once, Search finds any
// block and YAML shows the exported workflow file. The result slot dispatches the run (workflow_dispatch).
"use strict";

const { ACTION_TRIGGERS, ACTION_JOBS, ACTION_STEPS, ACTION_PERMISSIONS, RUNNERS, JOB_STEPS, STEP_YAML, toYaml } = require("./actions.js");

// Each block prefix is [YAML key, description, blocks, octicon].
const GROUPS = {
  job: ["jobs", "jobs of the workflow", ACTION_JOBS, "stack"],
  step: ["steps", "the job's steps", ACTION_STEPS, "terminal"],
  need: ["needs", "jobs that must pass first", ACTION_JOBS, "git-merge"],
  on: ["on", "events that start a run", ACTION_TRIGGERS, "zap"],
  runner: ["runs-on", "the machine every job runs on", RUNNERS, "cpu"],
  perm: ["permissions", "GITHUB_TOKEN scopes", ACTION_PERMISSIONS, "lock"],
};
const keys = (prefix, ids) => ids.map(id => `${prefix}:${id}`);
const ids = (prefix, list) => list.filter(k => k.startsWith(`${prefix}:`)).map(k => k.slice(prefix.length + 1));
const jobOf = (spec, job) => spec.jobs.find(j => j.id === job) || spec.jobs[0];
const withJob = (spec, job, patch) => ({ jobs: spec.jobs.map(j => (j.id === job ? { ...j, ...patch } : j)) });
const STATIONS = [
  { id: "jobs", title: "Jobs", icon: "stack", size: 9, cols: 3, groups: ["job"], one: [], need: ["job"],
    read: spec => keys("job", spec.jobs.map(j => j.id)),
    write(list, spec) {
      const kept = ids("job", list);
      return { jobs: kept.map(id => {
        const old = spec.jobs.find(j => j.id === id);
        return old ? { ...old, needs: old.needs.filter(n => kept.includes(n)) } : { id, needs: [], steps: JOB_STEPS[id] };
      }) };
    } },
  { id: "steps", title: "Steps", icon: "terminal", size: 12, cols: 4, groups: ["step"], one: [], need: ["step"], perJob: true,
    read: (spec, job) => keys("step", jobOf(spec, job).steps), write: (list, spec, job) => withJob(spec, job, { steps: ids("step", list) }) },
  { id: "needs", title: "Needs", icon: "git-merge", size: 8, cols: 4, groups: ["need"], one: [], perJob: true, empty: "Add another job on the Jobs tab first",
    available: (key, spec, job) => key.slice(5) !== job && spec.jobs.some(j => j.id === key.slice(5)),
    read: (spec, job) => keys("need", jobOf(spec, job).needs), write: (list, spec, job) => withJob(spec, job, { needs: ids("need", list) }) },
  { id: "triggers", title: "Triggers", tab: "on", icon: "zap", size: 9, cols: 3, groups: ["on"], one: [], need: ["on"],
    read: spec => keys("on", spec.on), write: list => ({ on: ids("on", list) }) },
  { id: "runner", title: "Runner", icon: "cpu", size: 1, cols: 1, groups: ["runner"], one: ["runner"], need: ["runner"],
    read: spec => [`runner:${spec.runsOn}`], write: (list, spec) => ({ runsOn: ids("runner", list)[0] || spec.runsOn }) },
  { id: "permissions", title: "Permissions", tab: "Perms", icon: "lock", size: 9, cols: 3, groups: ["perm"], one: [],
    read: spec => keys("perm", spec.permissions), write: list => ({ permissions: ids("perm", list) }) },
  { id: "settings", title: "Settings", icon: "gear" },
  { id: "recipes", title: "Recipe book", tab: "Recipes", icon: "book" },
  { id: "search", title: "Search", icon: "search" },
  { id: "yaml", title: "YAML", icon: "file-code", export: true },
];
// Whole GitHub Actions workflows that fill every station at once.
const RECIPES = [
  ["Node CI", "check-circle", "ok", { on: ["push", "pull_request", "workflow_dispatch"], jobs: [{ id: "lint" }, { id: "build" }, { id: "test", needs: ["build"] }], permissions: ["contents:read"] }],
  ["Release", "rocket", "done", { on: ["release", "workflow_dispatch"], jobs: [{ id: "build", steps: ["checkout", "setup-node", "install", "build", "upload-artifact"] }, { id: "release", needs: ["build"] }],
    permissions: ["contents:write"] }],
  ["Pages deploy", "globe", "open", { on: ["push", "workflow_dispatch"], jobs: [{ id: "docs" }, { id: "deploy", needs: ["docs"] }], permissions: ["contents:read", "pages:write", "id-token:write"],
    concurrency: "pages", cancelInProgress: false }],
  ["CodeQL", "shield", "fail", { on: ["push", "pull_request", "schedule", "workflow_dispatch"], jobs: [{ id: "security" }], permissions: ["contents:read", "actions:read", "security-events:write"], cron: "0 6 * * 1" }],
  ["Nightly e2e", "browser", "info", { on: ["schedule", "workflow_dispatch"], jobs: [{ id: "build" }, { id: "e2e", needs: ["build"] }], permissions: ["contents:read"], cron: "0 3 * * *", timeoutMinutes: 30 }],
  ["Container", "container", "info", { on: ["push", "workflow_dispatch"], jobs: [{ id: "test" }, { id: "package", needs: ["test"] }], permissions: ["contents:read", "packages:write"],
    concurrency: "container-${{ github.ref }}", cancelInProgress: true }],
];
const RESET = { runsOn: "ubuntu-latest", permissions: [], timeoutMinutes: null, concurrency: "", cancelInProgress: false, cron: "" };
const TONES = { success: "ok", failure: "fail", running: "run", queued: "idle", cancelled: "idle" };

function yaml(key) {
  const [prefix, id] = key.split(/:(.*)/s);
  if (prefix === "step") return STEP_YAML[id].uses ? `uses: ${STEP_YAML[id].uses}` : `run: ${STEP_YAML[id].run}`;
  if (prefix === "perm") return `permissions: ${id.replace(":", ": ")}`;
  return `${GROUPS[prefix][0]}: ${id}`;
}
const dispatchable = spec => spec.on.includes("workflow_dispatch");
const jobsLine = s => s.jobs.filter(j => j.state).map(j => `${j.id} ${j.state}`).join(" \u00B7 ");

const ACTIONS = {
  kind: "run", groups: GROUPS, stations: STATIONS, recipes: RECIPES, home: "jobs", yaml,
  spec: e => e.workflow,
  jobs: spec => spec.jobs.map(j => j.id),
  set: (world, id, spec) => world.setActions(id, spec),
  status: (world, id) => world.runStatus(id),
  lore: (key, about, st) => `${about} \u00B7 ${st.title} tab`,
  needNote: (key, prefix) => (prefix === "job" ? "Every workflow needs a job: pick another one from the inventory to swap it"
    : prefix === "step" ? "Every job needs a step: pick another one from the inventory to swap it"
    : prefix === "runner" ? "Every workflow runs on a runner: pick another one from the inventory to swap it"
    : "Every workflow needs an on: trigger: pick another one from the inventory to swap it"),
  meta: (run, keyed) => ["Actions run \u00B7 ", keyed(`runs-on: ${run.workflow.runsOn}`), ` \u00B7 ${run.state}`],
  counts: (spec, s, job) => ({ jobs: spec.jobs.length, steps: jobOf(spec, job).steps.length, needs: jobOf(spec, job).needs.length, triggers: spec.on.length, runner: 1,
    permissions: spec.permissions.length, settings: [spec.timeoutMinutes, spec.concurrency, spec.cron].filter(v => v != null && v !== "").length }),
  sentence(st, spec, run, keyed, job) {
    const j = jobOf(spec, job);
    if (st.id === "steps") return [keyed(`${j.id}: steps: ${j.steps.join(", ")}`)];
    if (st.id === "needs") return [keyed(`${j.id}: needs: [${j.needs.join(", ")}]`), j.needs.length ? "" : " \u00B7 starts right away"];
    if (st.id === "triggers") return [keyed(`on: ${spec.on.join(", ")}`), dispatchable(spec) ? " \u00B7 dispatchable" : " \u00B7 add workflow_dispatch to dispatch it"];
    if (st.id === "runner") return [keyed(`runs-on: ${spec.runsOn}`)];
    if (st.id === "permissions") return [keyed(`permissions: ${spec.permissions.map(p => p.replace(":", ": ")).join(", ") || "none"}`)];
    return spec.jobs.flatMap((x, i) => [...(i ? [" \u00B7 "] : []), keyed(x.needs.length ? `${x.id} \u2190 ${x.needs.join(", ")}` : x.id)]);
  },
  result: (run, s, line) => ({ oct: s.running || s.queued ? "sync" : "play", tint: TONES[run.state] || "idle", running: s.running || s.queued,
    title: s.running || s.queued ? `Run ${run.state}` : s.dispatchable ? "Click to dispatch the run (workflow_dispatch)" : "Add the workflow_dispatch trigger to dispatch the run",
    aria: `Crafted Actions workflow: ${line} ${s.running || s.queued ? `Run ${run.state}.` : s.dispatchable ? "Dispatch it now." : "Add workflow_dispatch to dispatch it."}` }),
  dispatch(world, run) {
    const ok = world.dispatchRun(run.id), s = world.runStatus(run.id);
    return { ok, note: ok ? "Dispatched: the run is queued" : s.reason === "trigger" ? "Add the Manual dispatch (workflow_dispatch) trigger on the on tab to dispatch it" : "The run is already in progress" };
  },
  statusText(run, s, readOnly) {
    const jobs = jobsLine(s);
    if (s.queued) return "Queued: waiting for a runner";
    if (s.running) return `Running${jobs ? ` \u00B7 ${jobs}` : ""}`;
    const last = run.state === "success" ? "Last run succeeded" : run.state === "failure" ? `Last run failed${s.failed ? ` in ${s.failed}` : ""}` : run.state === "cancelled" ? "Last run was cancelled" : "Idle";
    if (readOnly) return last;
    return s.dispatchable ? `${last} \u00B7 click the result slot to dispatch` : `${last} \u00B7 add workflow_dispatch to dispatch it`;
  },
  recipe: {
    hint: "Pick a recipe to fill every station at once.",
    patch: spec => ({ ...RESET, ...spec }),
    tag: spec => `on: ${spec.on.join(", ")}`,
    ingredients: spec => keys("job", spec.jobs.map(j => j.id)),
    aria: (name, spec) => `${name} recipe: on: ${spec.on.join(", ")}, jobs: ${spec.jobs.map(j => j.id).join(", ")}`,
  },
  exporter: { text: (run, branch) => toYaml(run, branch), copy: "Copy YAML", title: "Copy the GitHub Actions workflow YAML", what: "workflow YAML" },
  searchPlaceholder: "Search blocks: job, step, need, trigger, runner, permission\u2026",
  // The Settings anvil: the keys that are values rather than blocks.
  panels({ h, octicon, field, settle, fail }) {
    const timeout = h("input", { type: "number", min: "1", max: "360", step: "1", inputmode: "numeric", "data-key": "set:timeoutMinutes", "aria-label": "timeout-minutes: minutes before each job is cancelled" });
    const group = h("input", { type: "text", "data-key": "set:concurrency", spellcheck: false, placeholder: "ci-${{ github.ref }}", "aria-label": "concurrency: group: runs in one group never overlap" });
    const cancel = h("input", { type: "checkbox", "data-key": "set:cancelInProgress", "aria-label": "concurrency: cancel-in-progress: a new run cancels the group's run in progress" });
    const cron = h("input", { type: "text", "data-key": "set:cron", spellcheck: false, placeholder: "0 6 * * *", "aria-label": "on: schedule: cron: when the schedule trigger fires" });
    const settings = [
      h("div", { class: "ccity-wf-table" }, h("h3", {}, octicon("hourglass", "currentColor"), "Limits"),
        h("div", { class: "ccity-wf-fields" }, field("timeout-minutes", timeout, "minutes before each job is cancelled, 1 to 360"))),
      h("div", { class: "ccity-wf-table" }, h("h3", {}, octicon("sync", "currentColor"), "concurrency:"),
        h("div", { class: "ccity-wf-fields" }, field("group", group, "runs in one group never overlap"), field("cancel-in-progress", cancel, "a new run cancels the one in progress"))),
      h("div", { class: "ccity-wf-table" }, h("h3", {}, octicon("clock", "currentColor"), "on: schedule:"),
        h("div", { class: "ccity-wf-fields" }, field("cron", cron, "five fields, used by the Schedule trigger"))),
    ];
    timeout.addEventListener("change", () => {
      const value = timeout.value.trim() === "" ? null : Number(timeout.value);
      if (value != null && !(Number.isInteger(value) && value >= 1 && value <= 360)) return fail("timeout-minutes must be a whole number from 1 to 360");
      settle({ timeoutMinutes: value });
    });
    group.addEventListener("change", () => settle({ concurrency: group.value.trim() }));
    cancel.addEventListener("change", () => settle({ cancelInProgress: cancel.checked }));
    cron.addEventListener("change", () => settle({ cron: cron.value.trim().replace(/\s+/g, " ") }));
    return {
      settings,
      fill(spec, s, tab, doc) {
        if (tab !== "settings") return;
        for (const [input, value] of [[timeout, spec.timeoutMinutes ?? ""], [group, spec.concurrency], [cron, spec.cron]]) if (doc.activeElement !== input) input.value = String(value);
        cancel.checked = spec.cancelInProgress;
      },
    };
  },
};

module.exports = { ACTIONS, ACTIONS_RECIPES: RECIPES };
