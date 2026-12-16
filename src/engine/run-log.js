import { ACTION_STEPS, STEP_YAML } from "./actions.js";

const JOB_ICON = { queued: "clock", running: "sync", success: "check-circle", failure: "x-circle", skipped: "circle-slash", cancelled: "circle-slash" };
const RUN_TEXT = { queued: "Queued", running: "In progress", success: "Success", failure: "Failure", cancelled: "Cancelled", skipped: "Skipped" };

// Each job's state. A run loaded already finished has no job states, so a failed one blames its last job.
function jobStates(workflow, run, jobs = []) {
  const known = new Map(jobs.filter(j => j.state).map(j => [j.id, j]));
  const last = workflow.jobs.at(-1).id;
  return new Map(workflow.jobs.map(job => [job.id, known.get(job.id) ??
    { id: job.id, state: run.state === "failure" && job.id !== last ? "success" : run.state }]));
}

const stepName = step => STEP_YAML[step]?.uses ? `Run ${STEP_YAML[step].uses}` : ACTION_STEPS[step]?.[0] ?? step;

/**
 * A synthetic run's log, written from its workflow and the latest job states. Jobs without a known state take the run's
 * own conclusion, as when the town loads a finished run. Returns plain text, one line per log entry.
 */
function runLogText(workflow, run, jobs = []) {
  const states = jobStates(workflow, run, jobs), lines = [];
  for (const job of workflow.jobs) {
    const status = states.get(job.id), state = status.state;
    if (lines.length) lines.push("");
    lines.push(`▸ ${job.id}`);
    if (state === "queued") { lines.push("  Waiting for a runner to pick up this job…"); continue; }
    if (state === "skipped") { lines.push(`  Skipped: ${job.needs.join(", ")} did not succeed`); continue; }
    if (state === "cancelled") { lines.push("  The run was cancelled"); continue; }
    lines.push(`  Set up job on ${workflow.runsOn}`);
    const done = state === "running" ? Math.min(status.steps ?? 0, job.steps.length - 1) : job.steps.length;
    job.steps.slice(0, state === "running" ? done + 1 : done).forEach((step, i) => {
      const failed = state === "failure" && i === done - 1, running = state === "running" && i === done;
      lines.push(`  ${failed ? "✗" : running ? "…" : "✓"} ${stepName(step)}`);
      if (failed) lines.push("    Error: Process completed with exit code 1.");
    });
    if (state === "success") lines.push("  Complete job");
  }
  return lines.join("\n");
}

/**
 * The Actions inspector's latest run: its status, each job, a log and, when it publishes Pages, a link to the deployment.
 * render(run, status, deployment) takes the run entity, its runStatus() and the Pages deployment entity or null.
 */
function runDetails(h, octicon, { openDeployment, links }) {
  const heading = h("span"), jobs = h("ul"), log = h("pre", { tabIndex: 0, "aria-label": "Run log" });
  const logs = h("details", { class: "ccity-run-logs" }, h("summary", {}, "Logs"), log);
  const site = h("ul", { hidden: true });
  const panel = h("section", { class: "ccity-work-card ccity-related ccity-run", "aria-label": "Latest run" },
    h("header", {}, octicon("play", "currentColor"), heading), jobs, site, logs);
  let deployment = null, shown = "";
  const open = h("button", { type: "button", class: "ccity-relation", "data-control": "run.deployment", onclick() {
    if (deployment) openDeployment(deployment);
  } });
  const external = h("a", { target: "_blank", rel: "noopener noreferrer", hidden: true }, "Open site");
  site.append(h("li", {}, h("strong", {}, "Deployment"), open, external));
  return {
    panel,
    render(run, status, pages) {
      heading.textContent = `Latest run · ${RUN_TEXT[run.state] ?? run.state}`;
      panel.dataset.state = run.state;
      const states = jobStates(run.workflow, run, status?.jobs);
      const rows = () => run.workflow.jobs.map(job => {
        const { state } = states.get(job.id);
        return h("li", { "data-job": job.id, "data-state": state }, octicon(JOB_ICON[state] ?? "clock", "currentColor"),
          h("strong", {}, job.id), h("span", {}, RUN_TEXT[state] ?? state));
      });
      deployment = pages;
      site.hidden = !pages;
      if (pages) {
        open.textContent = `${pages.label} (${pages.state})`;
        external.hidden = !(links && pages.url);
        if (!external.hidden) external.href = pages.url;
      }
      const key = [...states.values()].map(j => `${j.id}:${j.state}`).join();
      if (key !== shown) { jobs.replaceChildren(...rows()); shown = key; }
      // A live run's steps happen on GitHub, so only a simulated run has a log here.
      logs.hidden = !status?.jobs?.length;
      if (!logs.hidden) {
        const text = runLogText(run.workflow, run, status.jobs);
        if (log.textContent !== text) log.textContent = text;
      }
    },
  };
}

export { runLogText, runDetails };
