import assert from "node:assert/strict";
import { actionsAttempt, caoAttempt, uasAttempt } from "./recovery.mjs";

const workflow = path => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(path);
const related = path => workflow(path) || /^(?:\.github\/(?:actions|bots)\/|scripts\/|tools\/)/.test(path);
const dependency = path => /(?:^|\/)(?:package-lock\.json|go\.sum|Cargo\.lock|dependabot\.ya?ml|yarn\.lock)$/.test(path);

// One offline repository export. Keep stable local ordinals, not paths, log
// text, repository identifiers, prompts or account names in the projection.
export function observeAutomation({ repository, commits = [], issues = [], pulls = [], runs = [],
  ownership = [], uas = [], cao = [], authorized = false, minutesPerChange = null }) {
  assert(typeof repository === "string" && repository, "Expected one repository");
  assert(authorized === true || !uas.length && !cao.length, "UAS/CAO requires authorization");
  assert(minutesPerChange == null || Number.isFinite(minutesPerChange) && minutesPerChange >= 0, "Invalid effort prior");
  const files = new Map(), actors = new Map(), history = [], attempts = new Map(), seen = new Set();
  const ordinal = (map, key) => {
    if (key == null) return null;
    if (!map.has(key)) map.set(key, map.size + 1);
    return map.get(key);
  };
  const timestamp = date => {
    const at = Date.parse(date);
    assert(Number.isFinite(at), "Invalid observation time");
    return at;
  };
  const changed = c => timestamp(c.commit.committer.date);
  for (const commit of [...commits].sort((a, b) => changed(a) - changed(b))) {
    assert(commit.sha && !seen.has(commit.sha), "Missing or duplicate commit");
    seen.add(commit.sha);
    for (const { filename, previous_filename: old, status } of commit.files) {
      if (!workflow(filename) && !workflow(old)) continue;
      const action = !workflow(filename) || status === "removed" ? "retire" :
        status === "added" || status === "renamed" && !workflow(old) ? "create" :
          status === "renamed" ? "rename" : "modify";
      const file = ordinal(files, workflow(old) ? old : filename);
      if (action === "rename") files.set(filename, file);
      history.push({ at: changed(commit), file, action, author: ordinal(actors, commit.author?.id) });
    }
  }
  const owners = ownership.filter(row => workflow(row.path)).map(row => ({
    file: ordinal(files, row.path), at: timestamp(row.at), maintainers: row.owners.map(id => ordinal(actors, id)),
  }));
  const work = [];
  for (const [kind, rows] of [["issue", issues], ["pull", pulls]]) for (const row of rows) {
    if (kind === "issue" && row.pull_request) continue;
    const paths = (row.files ?? []).map(f => f.filename);
    const labels = (row.labels ?? []).map(l => l.name ?? l);
    const update = paths.some(dependency) || labels.includes("dependencies") || row.user?.login === "dependabot[bot]";
    const automation = paths.some(related) || labels.some(l => /^(automation|ci|github.actions|workflow)$/i.test(l));
    if (automation || update) work.push({ kind, at: timestamp(row.created_at), automation, update,
      files: paths.filter(workflow).map(path => ordinal(files, path)) });
  }
  function add(source, attempt, aic, purpose, path) {
    assert.equal(attempt.repo, repository, "Attempt outside repository");
    assert(aic == null || Number.isFinite(aic) && aic >= 0, "Invalid AI credits");
    assert(purpose == null || ["execution", "maintenance"].includes(purpose), "Unknown purpose");
    const key = JSON.stringify([attempt.run, attempt.number]);
    const row = attempts.get(key) ?? { sources: [], at: attempt.started, rerun: attempt.number > 1,
      file: null, conclusion: null, credits: null, purpose: null };
    assert(!row.sources.includes(source), "Duplicate attempt");
    row.sources.push(source);
    for (const [field, value] of Object.entries({ credits: aic, purpose, conclusion: attempt.conclusion,
      file: workflow(path) ? ordinal(files, path) : null })) {
      if (value == null) continue;
      assert(row[field] == null || row[field] === value, `Conflicting attempt ${field}`);
      row[field] = value;
    }
    attempts.set(key, row);
  }
  for (const run of runs) add("actions", actionsAttempt(run), null, null, run.path);
  for (const events of uas) {
    const attempt = uasAttempt(events);
    const info = events.find(e => e.type === "workflow.info").data;
    add("uas", attempt, info.aic, info.purpose, info.path);
  }
  for (const row of cao) add("cao", caoAttempt(row), row.aic, row.purpose, row.path);
  const observations = [...attempts.values()];
  const costs = Object.fromEntries(["execution", "maintenance", "unknown"].map(name => {
    const priced = observations.filter(r => (r.purpose ?? "unknown") === name && r.credits != null);
    return [name, priced.length ? priced.reduce((n, r) => n + r.credits, 0) : null];
  }));
  return { observed: { history, owners, work, attempts: observations, costs },
    inferred: { minutesPerChange, humanMinutes: minutesPerChange == null ? null :
      history.filter(e => e.action === "modify").length * minutesPerChange } };
}
