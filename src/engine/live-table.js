// The crafting tables in for real mode with --city-write (see city.md, Editing real workflows): instead of a
// simulated workflow, a table edits a draft of the real workflow file behind an agent factory (its gh-aw .md source)
// or an Actions run (its .yml). source.js reads the file into blocks and keeps what blocks cannot encode; the draft
// writes the changed blocks back, and Propose sends the new text to GitHub as a pull request (see real.mjs,
// workflow.edit). Building on an empty lot starts a new file the same way: its draft has no blob yet, and Propose
// adds it in a pull request (workflow.create). Stations that the file's blocks cannot fill (an Actions workflow's jobs, steps, needs and runner,
// the recipe book) are left out.
import { parseSource, checkSource, renderSource } from "./source.js";

// The stations each table keeps when it edits a real file.
const LIVE_STATIONS = { agent: ["craft", "engine", "network", "permissions", "settings", "search", "md"], run: ["triggers", "permissions", "search", "yaml"] };

/**
 * Drafts of real workflow files, by building id. load(id, file, ctx) parses a file read with live.source(id) (ctx:
 * { name, branch } for new triggers); a changed draft of the same file and version survives a reload, even under a new
 * building id (an Actions run's id changes with every run). spec(id), set(id, spec) (validates, throws on a locked
 * part), text(id) (the file with the changes), dirty(id), kept(id), get(id) ({ path, sha, head, branch, kind, created }) and
 * saved(id) (the changes went to GitHub: the draft starts over from them, or a created file's draft is dropped).
 * create(id, kind, content, ctx) starts a file that is not on GitHub yet; its path follows the workflow's title.
 */
function createDrafts() {
  const byId = new Map(), byPath = new Map();
  const draft = id => { const d = byId.get(id); if (!d) throw new Error(`no workflow file is loaded for ${id}`); return d; };
  const text = d => renderSource(d.parsed, d.spec, d.ctx);
  const api = {
    has: id => byId.has(id),
    load(id, file, ctx = {}) {
      const old = byPath.get(file.path);
      if (old && old.file.sha === file.sha && text(old) !== old.parsed.text) { byId.set(id, old); return old; }
      const parsed = parseSource(file.content, file.kind);
      const d = { file, parsed, spec: parsed.spec, ctx };
      byId.set(id, d); byPath.set(file.path, d);
      return d;
    },
    create(id, kind, content, ctx = {}) {
      const parsed = parseSource(content, kind);
      const d = { file: { kind, sha: null, head: null, branch: ctx.branch, created: true, content }, parsed, spec: parsed.spec, ctx };
      byId.set(id, d);
      return d;
    },
    get(id) {
      const d = draft(id), { sha, head, branch, kind, created = false } = d.file;
      return { path: created ? newPath(kind, text(d), d.ctx.taken) : d.file.path, sha, head, branch, kind, created };
    },
    spec: id => draft(id).spec,
    set(id, spec) { const d = draft(id); d.spec = checkSource(d.parsed, spec); return d.spec; },
    text: id => text(draft(id)),
    dirty: id => byId.has(id) && (!!draft(id).file.created || api.text(id) !== draft(id).parsed.text),
    kept: id => draft(id).parsed.kept,
    saved(id) {
      const d = draft(id);
      if (d.file.created) { byId.delete(id); return; }
      d.parsed = parseSource(text(d), d.file.kind); d.spec = d.parsed.spec;
    },
  };
  return api;
}

// The file a new workflow starts from: the crafting table edits its blocks before Propose adds it.
const STARTERS = {
  agent: `---
on:
  issues:
    types: [opened]
permissions:
  contents: read
  issues: read
safe-outputs:
  add-comment:
---

# Issue triage

Read the new issue and comment with a short summary, the likely area of the code,
and any missing information the author should add.
`,
  run: `name: CI
on:
  push:
  pull_request:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo "Add your build and test steps here"
`,
};

// A new workflow file is named after its title: the gh-aw prompt's first heading or the Actions workflow's name:,
// with a number added when the city already shows a workflow at that path.
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
/** @param {string} kind @param {string} text @param {(path: string) => boolean} [taken] */
function newPath(kind, text, taken = _path => false) {
  const title = kind === "agent" ? text.match(/^#[ \t]+(.+)$/m)?.[1] : text.match(/^name:[ \t]*["']?(.+?)["']?[ \t]*$/m)?.[1];
  const base = slug(title || "") || (kind === "agent" ? "agentic-workflow" : "actions-workflow"), ext = kind === "agent" ? ".md" : ".yml";
  let path = `.github/workflows/${base}${ext}`;
  for (let n = 2; taken(path); n++) path = `.github/workflows/${base}-${n}${ext}`;
  return path;
}

/**
 * A crafting table profile (AGENT from editor.js or ACTIONS from actions-table.js) that edits drafts instead of the
 * world. ctx: { run(entity) (Run workflow on GitHub), save(entity) => promise of a status line (Propose) }.
 */
function liveProfile(base, drafts, ctx) {
  const keep = LIVE_STATIONS[base.kind];
  const stations = base.stations.filter(st => keep.includes(st.id));
  const prefixes = new Set(stations.flatMap(st => st.groups || []));
  return {
    ...base,
    stations,
    groups: Object.fromEntries(Object.entries(base.groups).filter(([prefix]) => prefixes.has(prefix))),
    home: stations[0].id,
    spec: e => drafts.spec(e.id),
    set: (_world, id, spec) => drafts.set(id, spec),
    // Credit budgets belong to the simulation, so the Settings anvil hides them. A new file has no runs yet.
    status: (world, id) => (drafts.get(id).created ? { running: 0, queued: 0, jobs: [], dispatchable: false, maxAic: null, maxDailyAic: null }
      : { ...base.status(world, id), maxAic: null, maxDailyAic: null }),
    counts: (spec, s, job) => (base.kind === "run" ? { triggers: spec.on.length, permissions: spec.permissions.length } : base.counts(spec, s, job)),
    result: (e, s, line) => {
      const r = base.result(e, s, line);
      if (drafts.get(e.id).created) return { ...r, running: false, count: 0, title: "It runs on GitHub once its pull request is merged" };
      return base.kind === "agent" && !r.running ? { ...r, title: "Run it on GitHub, as the default branch has it" } : r;
    },
    dispatch(_world, e) {
      if (drafts.get(e.id).created) return { ok: false, note: "Propose it first: it runs once its pull request is merged" };
      ctx.run(e); return { ok: true, note: "" };
    },
    statusText: (e, s) => (drafts.get(e.id).created ? `New ${drafts.get(e.id).path}: Propose opens a pull request that adds it`
      : drafts.dirty(e.id) ? `Changed ${drafts.get(e.id).path}: Propose opens a pull request with it` : `${drafts.get(e.id).path} as on GitHub \u00B7 ${base.statusText(e, s)}`),
    exporter: { text: e => drafts.text(e.id), copy: "Copy file", title: "Copy the workflow file with your changes", what: "workflow file", kept: e => drafts.kept(e.id) },
    save: { label: "Propose", title: "Open a pull request on GitHub with your changes to the workflow file", dirty: e => drafts.dirty(e.id), run: e => ctx.save(e) },
  };
}

export { createDrafts, liveProfile, newPath, STARTERS, LIVE_STATIONS };
