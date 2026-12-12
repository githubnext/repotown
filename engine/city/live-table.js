// The crafting tables in for real mode with --city-write (see city.md, Editing real workflows): instead of a
// simulated workflow, a table edits a draft of the real workflow file behind an agent factory (its gh-aw .md source)
// or an Actions run (its .yml). source.js reads the file into blocks and keeps what blocks cannot encode; the draft
// writes the changed blocks back, and Propose sends the new text to GitHub as a pull request (see real.mjs,
// workflow.edit). Stations that the file's blocks cannot fill (an Actions workflow's jobs, steps, needs and runner,
// the recipe book) are left out.
"use strict";

const { parseSource, checkSource, renderSource } = require("./source.js");

// The stations each table keeps when it edits a real file.
const LIVE_STATIONS = { agent: ["craft", "engine", "network", "permissions", "settings", "search", "md"], run: ["triggers", "permissions", "search", "yaml"] };

/**
 * Drafts of real workflow files, by building id. load(id, file, ctx) parses a file read with live.source(id) (ctx:
 * { name, branch } for new triggers); a changed draft of the same file and version survives a reload, even under a new
 * building id (an Actions run's id changes with every run). spec(id), set(id, spec) (validates, throws on a locked
 * part), text(id) (the file with the changes), dirty(id), kept(id), get(id) ({ path, sha, head, branch, kind }) and
 * saved(id) (the changes went to GitHub: the draft starts over from them).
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
    get: id => { const { path, sha, head, branch, kind } = draft(id).file; return { path, sha, head, branch, kind }; },
    spec: id => draft(id).spec,
    set(id, spec) { const d = draft(id); d.spec = checkSource(d.parsed, spec); return d.spec; },
    text: id => text(draft(id)),
    dirty: id => byId.has(id) && api.text(id) !== draft(id).parsed.text,
    kept: id => draft(id).parsed.kept,
    saved(id) { const d = draft(id); d.parsed = parseSource(text(d), d.file.kind); d.spec = d.parsed.spec; },
  };
  return api;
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
    recipes: [],
    home: stations[0].id,
    spec: e => drafts.spec(e.id),
    set: (world, id, spec) => drafts.set(id, spec),
    // Credit budgets belong to the simulation, so the Settings anvil hides them.
    status: (world, id) => ({ ...base.status(world, id), maxAic: null, maxDailyAic: null }),
    counts: (spec, s, job) => (base.kind === "run" ? { triggers: spec.on.length, permissions: spec.permissions.length } : base.counts(spec, s, job)),
    result: (e, s, line) => { const r = base.result(e, s, line); return base.kind === "agent" && !r.running ? { ...r, title: "Run it on GitHub, as the default branch has it" } : r; },
    dispatch(world, e) { ctx.run(e); return { ok: true, note: "" }; },
    statusText: (e, s) => (drafts.dirty(e.id) ? `Changed ${drafts.get(e.id).path}: Propose opens a pull request with it` : `${drafts.get(e.id).path} as on GitHub \u00B7 ${base.statusText(e, s)}`),
    exporter: { text: e => drafts.text(e.id), copy: "Copy file", title: "Copy the workflow file with your changes", what: "workflow file", kept: e => drafts.kept(e.id) },
    save: { label: "Propose", title: "Open a pull request on GitHub with your changes to the workflow file", dirty: e => drafts.dirty(e.id), run: e => ctx.save(e) },
  };
}

module.exports = { createDrafts, liveProfile, LIVE_STATIONS };
