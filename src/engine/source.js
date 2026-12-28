// Round-trip editing of real workflow files for the crafting tables in for real mode (see city.md, Editing real
// workflows). parseSource() reads a gh-aw workflow (.md: YAML frontmatter and a markdown body) or a GitHub Actions
// workflow (.yml) into the blocks a crafting table shows, and remembers every part blocks cannot encode: other
// top-level keys, extra triggers, tool and output settings, domains, write scopes, shorthands such as read-all.
// renderSource() writes the edited blocks back into the original text. Only the top-level sections whose blocks
// changed are rewritten; inside them every entry that is not a block, and every block that stays, keeps its original
// lines (comments, quoting and nested settings included). Everything else stays byte for byte. This is a small
// line-based reader for the YAML that workflow files use, not a general YAML parser: anything it does not understand
// is kept as written, and a section it cannot read at all is locked so its blocks cannot be changed.
import { TRIGGERS, TOOLS, AW_OUTPUTS, NETWORK, PERMISSIONS, REACTIONS, ENGINES } from "./catalog.js";
import { ACTION_TRIGGERS as triggers, ACTION_PERMISSIONS, actionTriggers, actionTriggerYaml, DEFAULT_CRON, DEFAULT_ACTIONS } from "./actions.js";
import { defineWorkflow, triggerYaml, SCHEDULES, STOP_AFTER, IMPORT, MAX_IMPORTS, MEMORY_BRANCH_NAME, engineImports, validModel } from "./workflow.js";

// The simulated target event is not an editable live block: keep privileged PR triggers as written.
const ACTION_TRIGGERS = Object.fromEntries(Object.entries(triggers).filter(([key]) => key !== "pull_request_target"));

const MAX_SOURCE = 64 * 1024;
const KINDS = ["agent", "run"];
const KEY = /^(\s*)("((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|[^\s#'":[\]{},-](?:[^:#]*[^\s:#])?)[ \t]*:(?=[ \t]|$)(.*)$/;
const ITEM = /^(\s*)-(?:[ \t]+(.*)|[ \t]*)$/;
const indentOf = line => /^ */.exec(line)[0].length;
const blank = line => /^\s*(#.*)?$/.test(line);
const keyOf = m => m[3] ?? m[4] ?? m[2];
const clip = (s, n = 40) => { const t = String(s).replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t; };
const error = message => new Error(message);

/** A plain or quoted YAML scalar without its trailing comment; null for block scalars, flows, anchors and tags. */
function scalar(raw) {
  const v = String(raw ?? "").trim();
  if (!v) return "";
  if (v[0] === "\"") {
    const m = /^"((?:[^"\\]|\\.)*)"\s*(#.*)?$/.exec(v);
    if (!m) return null;
    try { return JSON.parse(`"${m[1]}"`); } catch { return null; }
  }
  if (v[0] === "'") { const m = /^'((?:[^']|'')*)'\s*(#.*)?$/.exec(v); return m ? m[1].replace(/''/g, "'") : null; }
  if (/^[|>[{&*!%@`]/.test(v)) return null;
  return v.replace(/\s+#.*$/, "");
}
// The closing bracket and comment marker can also appear inside quotes.
const FLOW = /^\s*\[((?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\]"'])*)\](?:\s+#.*)?\s*$/;
// Keep the spelling of flow entries, including quoted commas and hashes.
function flowTokens(raw) {
  const m = FLOW.exec(raw);
  if (!m) return null;
  const inner = m[1].trim(), tokens = [], token = /("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,'"[\]{}]+)\s*(?:,\s*|$)/y;
  while (token.lastIndex < inner.length) {
    const part = token.exec(inner);
    if (!part || !part[1].trim() || scalar(part[1]) == null || (!/^['"]/.test(part[1]) && /(?:^|\s)#|:\s/.test(part[1]))) return null;
    tokens.push(part[1].trim());
  }
  return tokens;
}
const flow = raw => flowTokens(raw)?.map(scalar) ?? null;
const plain = value => (/^[A-Za-z0-9_][\w./@+-]*$/.test(value) && !/^(true|false|null|yes|no|on|off|~)$/i.test(value) ? value : JSON.stringify(value));
const same = (a, b) => JSON.stringify(Array.isArray(a) ? [...a].sort() : a ?? null) === JSON.stringify(Array.isArray(b) ? [...b].sort() : b ?? null);

/** Splits YAML lines into top-level sections: [{ key, lines }], the first one (key null) holding leading comments. */
function split(lines) {
  const out = [{ key: null, lines: [] }];
  for (const line of lines) {
    const m = !/^\s/.test(line) && KEY.exec(line);
    if (m) out.push({ key: keyOf(m), lines: [line] });
    else out[out.length - 1].lines.push(line);
  }
  return out;
}
/**
 * A section's structure: its header (the key text and the inline value after the colon), then its entries at the
 * smallest indent, each with all its lines. Lines before the first entry are its lead; trailing blank and comment
 * lines its trail. bad: an entry line that is neither a key nor a list item.
 */
function shape(sec) {
  const m = KEY.exec(sec.lines[0]), rest = sec.lines.slice(1);
  let end = rest.length;
  while (end > 0 && blank(rest[end - 1])) end--;
  const body = rest.slice(0, end), content = body.filter(l => !blank(l));
  const ind = content.length ? Math.min(...content.map(indentOf)) : null;
  const lead = [], items = [];
  let bad = false;
  for (const line of body) {
    if (!blank(line) && indentOf(line) === ind) {
      const li = ITEM.exec(line), km = !li && KEY.exec(line);
      if (li) items.push({ list: true, value: li[2] ?? "", lines: [line] });
      else if (km) items.push({ key: keyOf(km), value: km[5], lines: [line] });
      else { bad = true; items.push({ lines: [line] }); }
    } else if (items.length) items[items.length - 1].lines.push(line);
    else lead.push(line);
  }
  const inline = m[5].trim().replace(/^#.*$/, "");
  return { name: m[2], head: sec.lines[0], inline, ind: ind == null ? null : " ".repeat(ind), lead, items, trail: rest.slice(end), bad };
}
// An entry is one line when it has no nested lines other than blanks and comments.
const single = item => item.lines.slice(1).every(blank);
// Template lines nest by two spaces; they follow the file's own indent.
const nest = (lines, ind) => lines.map(l => { const m = /^( *)(.*)$/.exec(l); return ind + ind.repeat(m[1].length / 2) + m[2]; });
// Replace only a scalar's value, retaining its key, spacing, quote style and trailing comment.
function replaceValue(line, value) {
  const raw = KEY.exec(line)[5], old = raw.trimStart();
  const list = FLOW.exec(old);
  const token = list ? `[${list[1]}]` : /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|.*?)(?=\s+#|\s*$)/.exec(old)[0];
  const start = line.length - old.length;
  if (value && /^['"]/.test(token)) value = token[0] + value + token[0];
  else if (/^[+-]\d+$/.test(value)) value = JSON.stringify(value);
  return line.slice(0, value ? start : line.length - raw.length) + value + old.slice(token.length);
}
const replaceModel = (line, value) => replaceValue(line, /^['"]/.test(KEY.exec(line)[5].trimStart()) ? value : plain(value));
const header = (s, name) => !s ? `${name}:` : s.inline ? replaceValue(s.head, "") : s.head;
function trailing(lines) {
  let end = lines.length;
  while (end && blank(lines[end - 1])) end--;
  return lines.slice(end);
}

// ----- reading -----------------------------------------------------------------------------------------------------

/** Block ids in a map section (each entry that classify() names), the other entries kept, or locked when unreadable. */
function mapIds(sec, label, classify) {
  if (!sec) return { value: [], kept: [] };
  const s = shape(sec);
  if (s.inline && s.inline !== "{}") return { value: [], kept: [], locked: `${label}: ${clip(s.inline)}` };
  if (s.bad || s.items.some(i => i.list)) return { value: [], kept: [], locked: `${label}: is not a map` };
  const value = [], kept = [];
  for (const it of s.items) {
    const id = classify(it);
    if (id != null && !value.includes(id)) value.push(id); else kept.push(`${label}: ${it.key}`);
  }
  return { value, kept };
}
/** The scalars of a list section or entry, from a flow sequence or block items; null when it is something else. */
function listOf(inline, items) {
  if (inline) return flow(inline);
  const out = [];
  for (const it of items) {
    if (!it.list || !single(it)) return null;
    const v = scalar(it.value);
    if (v == null || v === "") return null;
    out.push(v);
  }
  return out;
}
// The nested list of one map entry (such as network: allowed:): its flow value, or its block items.
function entryList(item) {
  const inline = String(item.value || "").trim().replace(/^#.*$/, "");
  const s = shape(item);
  if (s.bad || (inline && s.items.length)) return null;
  return listOf(inline, s.items);
}

const INLINE_TYPES = /((?:^\{|,)\s*types:\s*)(\[[^\]]*\]|[\w'"]+)(?=\s*[,}])/;
function pullTypes(s) {
  if (s.inline) {
    const match = INLINE_TYPES.exec(s.inline);
    if (!match) return null;
    const value = scalar(match[2]);
    return value ? [value] : flow(match[2]);
  }
  const types = s.items.find(i => i.key === "types");
  if (!types) return;
  const value = scalar(shape(types).inline);
  return value && single(types) ? [value] : entryList(types);
}

export function pullTriggers(item) {
  const types = pullTypes(shape(item));
  if (!types?.includes("ready_for_review")) return ["pull_request"];
  return types.length === 1 ? ["ready_for_review"] : ["pull_request", "ready_for_review"];
}

function readSchedule(item) {
  const value = single(item) ? scalar(item.value) : null;
  return Object.keys(SCHEDULES).find(id => SCHEDULES[id].yaml === value) ?? null;
}

function readAgentOn(sec) {
  const base = { on: { value: "workflow_dispatch" }, schedule: { value: null }, reaction: { value: null }, stopAfter: { value: null }, kept: [] };
  if (!sec) return base;
  const s = shape(sec);
  let items;
  if (s.items.length) {
    if (s.bad || s.items.some(i => i.list)) return { ...base, on: { value: "workflow_dispatch", locked: "on: is not a map" } };
    items = s.items;
  } else {
    const names = s.inline ? flow(s.inline) ?? [scalar(s.inline)] : [];
    if (names.includes(null) || new Set(names).size !== names.length) return { ...base, on: { value: "workflow_dispatch", locked: `on: ${clip(s.inline)}` } };
    items = names.map(key => ({ key, value: "", lines: [] }));
  }
  const out = { ...base, kept: [] };
  let primary = null;
  for (const it of items) {
    if (Object.hasOwn(TRIGGERS, it.key) && primary == null) {
      const triggers = it.key === "pull_request" && it.lines.length ? pullTriggers(it) : [it.key];
      primary = triggers[0];
      if (triggers.length > 1) out.kept.push("on: pull_request: ready_for_review");
      if (primary === "schedule") {
        const value = readSchedule(it);
        out.schedule = value ? { value } : { value, locked: "on: schedule: custom schedule" };
        if (out.schedule.locked) out.kept.push(out.schedule.locked);
      }
      continue;
    }
    const v = single(it) ? scalar(it.value) : null;
    if (it.key === "reaction" && out.reaction.value == null && !out.reaction.locked) out.reaction = v != null && Object.hasOwn(REACTIONS, v) ? { value: v } : { value: null, locked: `on: reaction: ${clip(it.value)}` };
    else if (it.key === "stop-after" && !out.stopAfter.value && !out.stopAfter.locked) out.stopAfter = v != null && STOP_AFTER.test(v) ? { value: v } : { value: null, locked: `on: stop-after: ${clip(it.value)}` };
    else out.kept.push(`on: ${it.key}`);
  }
  out.on = primary ? { value: primary } : { value: "workflow_dispatch", locked: "on: has no trigger the table knows" };
  if (out.reaction.locked) out.kept.push(out.reaction.locked);
  if (out.stopAfter.locked) out.kept.push(out.stopAfter.locked);
  return out;
}
function readEngine(sec) {
  if (!sec) return { value: null, kept: [] };
  const s = shape(sec);
  if (!s.items.length) {
    const v = scalar(s.inline);
    return ENGINES.includes(v) ? { value: v, kept: [] } : { value: null, kept: [], locked: `engine: ${clip(s.inline)}` };
  }
  const id = s.items.find(i => i.key === "id"), v = id && single(id) ? scalar(id.value) : null;
  if (s.bad || !ENGINES.includes(v)) return { value: null, kept: [], locked: "engine: has no engine id the table knows" };
  return { value: v, kept: s.items.filter(i => i !== id).map(i => `engine: ${i.key}`) };
}
function readNetwork(sec) {
  if (!sec) return { value: [], kept: [] };
  const s = shape(sec);
  if (!s.items.length) {
    const v = scalar(s.inline);
    if (s.inline === "{}") return { value: [], kept: [] };
    return v && Object.hasOwn(NETWORK, v) ? { value: [v], kept: [] } : { value: [], kept: [], locked: `network: ${clip(s.inline)}` };
  }
  if (s.bad || s.items.some(i => i.list)) return { value: [], kept: [], locked: "network: is not a map" };
  const value = [], kept = [];
  for (const it of s.items) {
    if (it.key !== "allowed") { kept.push(`network: ${it.key}`); continue; }
    const list = entryList(it);
    if (!list) return { value: [], kept: [], locked: "network: allowed: is not a list" };
    for (const x of list) if (Object.hasOwn(NETWORK, x) && !value.includes(x)) value.push(x); else kept.push(`network: allowed: ${x}`);
  }
  return { value, kept };
}
function readScalar(sec, label, check) {
  if (!sec) return { value: null, kept: [] };
  const s = shape(sec), v = s.items.length ? null : scalar(s.inline), value = v == null ? undefined : check(v);
  return value === undefined ? { value: null, kept: [], locked: `${label}: ${clip(s.inline || "is not a value")}` } : { value, kept: [] };
}
function readImports(sec) {
  if (!sec) return { value: [], kept: [] };
  const s = shape(sec), list = listOf(s.inline, s.items);
  if (!list || !list.every(p => IMPORT.test(p))) return { value: [], kept: [], locked: "imports: is not a list of workflow paths" };
  if (list.length > MAX_IMPORTS || new Set(list).size !== list.length) return { value: [], kept: [], locked: "imports: too many or repeated paths" };
  return { value: list, kept: [] };
}
// tools: repo-memory: branch-name: the branch the workflow's repo memory lives on. Read for the city's data centers;
// the table never rewrites it (the repo-memory entry keeps its lines), so it is always locked.
function readMemoryBranch(sec) {
  const it = sec && !shape(sec).bad ? shape(sec).items.find(i => i.key === "repo-memory") : null;
  const entry = it && !single(it) ? shape({ lines: [`${it.key}:`, ...it.lines.slice(1)] }).items.find(i => i.key === "branch-name") : null;
  const v = entry && single(entry) ? scalar(entry.value) : null;
  const value = v && MEMORY_BRANCH_NAME.test(v) && v !== "memory/default" ? v : "";
  return { value, locked: "tools: repo-memory: kept as written" };
}
function readActionsOn(sec) {
  if (!sec) return { value: [], kept: [], locked: "on: is missing" };
  const s = shape(sec);
  let keys;
  if (s.items.length) {
    if (s.bad || s.items.some(i => i.list)) return { value: [], kept: [], locked: "on: is not a map" };
    keys = s.items.flatMap(i => i.key === "pull_request" ? pullTriggers(i) : [i.key]);
  } else {
    keys = flow(s.inline) ?? [scalar(s.inline)];
    if (keys.includes(null) || keys.includes("")) return { value: [], kept: [], locked: `on: ${clip(s.inline)}` };
  }
  const value = [], kept = [];
  for (const k of keys) if (Object.hasOwn(ACTION_TRIGGERS, k) && !value.includes(k)) value.push(k); else kept.push(`on: ${k}`);
  return { value, kept };
}

// Which entries of each section are blocks.
const CLASSIFY = {
  tools: it => (Object.hasOwn(TOOLS, it.key) ? it.key : null),
  outputs: it => (Object.hasOwn(AW_OUTPUTS, it.key) ? it.key : null),
  agentPerm: it => (Object.hasOwn(PERMISSIONS, it.key) && single(it) && scalar(it.value) === "read" ? it.key : null),
  actionsPerm: it => { const id = `${it.key}:${single(it) ? scalar(it.value) : ""}`; return Object.hasOwn(ACTION_PERMISSIONS, id) ? id : null; },
};
// The top-level sections each table reads, and the spec fields each one holds.
const OWNED = {
  agent: { on: ["on", "schedule", "reaction", "stopAfter"], engine: ["engine"], model: ["model"], network: ["network"], permissions: ["permissions"], tools: ["tools"], "safe-outputs": ["outputs"],
    "timeout-minutes": ["timeoutMinutes"], timeout_minutes: ["timeoutMinutes"], imports: ["imports"] },
  run: { on: ["on"], permissions: ["permissions"] },
};

/**
 * Reads a workflow file. kind is "agent" (a gh-aw .md workflow) or "run" (a GitHub Actions .yml workflow). Returns
 * { kind, text, spec, kept, locked, doc }: spec has the blocks and values a crafting table edits (the agent table's
 * workflow spec, with the whole markdown body as its prompt, or the Actions table's on and permissions), kept lists
 * what stays as written (such as "jobs:" or "tools: serena") and locked maps each spec field that cannot be changed to
 * the reason.
 */
function parseSource(text, kind) {
  if (!KINDS.includes(kind)) throw error(`kind must be ${KINDS.join(" or ")}`);
  if (typeof text !== "string") throw error("the file must be text");
  if (text.length > MAX_SOURCE) throw error(`the file is larger than ${MAX_SOURCE / 1024} KB`);
  const lines = text.split(/\r?\n/), endings = text.match(/\r?\n/g) || [], eol = endings[0] || "\n";
  let fm = lines, body = null, open = null, close = null, suffix = "";
  if (kind === "agent") {
    const end = /^\uFEFF?---[ \t]*$/.test(lines[0]) ? lines.findIndex((l, i) => i > 0 && /^---[ \t]*$/.test(l)) : -1;
    if (end > 0) {
      open = lines[0]; close = lines[end]; fm = lines.slice(1, end);
      suffix = text.slice(lines.slice(0, end + 1).reduce((n, l, i) => n + l.length + (i < end ? endings[i].length : 0), 0));
      body = lines.slice(end + 1).join("\n");
    } else { fm = []; suffix = text; body = lines.join("\n"); }
  }
  const secs = split(fm), find = key => secs.find(s => s.key === key);
  const nestedModel = kind === "agent" && find("engine") ? shape(find("engine")).items.find(i => i.key === "model") : null;
  const modelNested = !!nestedModel && !find("model");
  const fields = {}, kept = [];
  const take = (name, r) => { fields[name] = r; kept.push(...(r.kept || [])); if (r.locked) kept.push(r.locked); };
  if (kind === "agent") {
    const on = readAgentOn(find("on"));
    fields.on = on.on; fields.schedule = on.schedule; fields.reaction = on.reaction; fields.stopAfter = on.stopAfter;
    kept.push(...on.kept);
    if (on.on.locked) kept.push(on.on.locked);
    take("engine", readEngine(find("engine")));
    take("model", readScalar(find("model") || nestedModel, "model", v => validModel(v) && v ? v : undefined));
    fields.model.value ??= "";
    if (modelNested && !fields.model.locked) {
      const at = kept.indexOf("engine: model");
      if (at >= 0) kept.splice(at, 1);
    }
    if (nestedModel && find("model")) fields.model.locked = "model: also configured under engine";
    take("network", readNetwork(find("network")));
    take("permissions", mapIds(find("permissions"), "permissions", CLASSIFY.agentPerm));
    take("tools", mapIds(find("tools"), "tools", CLASSIFY.tools));
    fields.memoryBranch = readMemoryBranch(find("tools"));
    take("outputs", mapIds(find("safe-outputs"), "safe-outputs", CLASSIFY.outputs));
    const timeoutKey = find("timeout-minutes") ? "timeout-minutes" : "timeout_minutes";
    take("timeoutMinutes", readScalar(find(timeoutKey), timeoutKey, v => (/^\d+$/.test(v) && +v >= 1 && +v <= 360 ? +v : undefined)));
    take("imports", readImports(find("imports")));
    fields.maxAic = { value: null, locked: "max-ai-credits is a simulation budget" };
    fields.maxDailyAic = { value: null, locked: "max-daily-ai-credits is a simulation budget" };
    fields.prompt = { value: body.replace(/\r/g, "\n") };
  } else {
    take("on", readActionsOn(find("on")));
    take("permissions", mapIds(find("permissions"), "permissions", CLASSIFY.actionsPerm));
  }
  if (kind === "agent") {
    let offset = 1;
    const seen = new Set();
    for (const sec of secs) {
      sec.endings = endings.slice(offset, offset + sec.lines.length);
      offset += sec.lines.length;
      if (!Object.hasOwn(OWNED.agent, sec.key)) continue;
      const s = shape(sec), keys = s.items.map(i => i.key).filter(k => k != null);
      const name = sec.key === "timeout_minutes" ? "timeout-minutes" : sec.key;
      let reason;
      if (seen.has(name) || new Set(keys).size !== keys.length) reason = `${sec.key}: duplicate key`;
      else if (s.bad || (s.inline && s.items.length) || (sec.key === "on" && fields.on.locked && !s.items.length))
        reason = fields[OWNED.agent[sec.key][0]].locked || `${sec.key}: unsupported YAML`;
      else if (sec.key === "on" && s.items.some(i => i.list)) reason = fields.on.locked;
      seen.add(name);
      if (reason) {
        for (const field of OWNED.agent[sec.key]) fields[field].locked = reason;
        kept.push(reason);
      }
    }
  }
  kept.unshift(...secs.filter(s => s.key != null && !Object.hasOwn(OWNED[kind], s.key)).map(s => `${s.key}:`));
  if (modelNested && fields.engine.locked) fields.model.locked = fields.engine.locked;
  const spec = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.value]));
  const locked = Object.fromEntries(Object.entries(fields).filter(([, f]) => f.locked).map(([k, f]) => [k, f.locked]));
  const keptTriggers = kind === "run" ? kept.filter(k => k.startsWith("on: ")).length : 0;
  return { kind, text, spec: kind === "run" ? { ...DEFAULT_ACTIONS, jobs: [], ...spec } : spec, kept: [...new Set(kept)], locked,
    doc: { secs, body, open, close, suffix, eol, keptTriggers, modelNested, timeoutKey: secs.some(s => s.key === "timeout_minutes") && !secs.some(s => s.key === "timeout-minutes") ? "timeout_minutes" : "timeout-minutes" } };
}

// ----- validating and writing --------------------------------------------------------------------------------------

/** Validates an edited spec against the parsed file and returns it normalized; throws when a locked field changed. */
function checkSource(parsed, spec) {
  const base = parsed.spec;
  for (const [field, reason] of Object.entries(parsed.locked)) {
    if (!same(spec[field], base[field])) throw error(`${reason}: kept as written, so this table cannot change it. Edit the file on GitHub instead`);
  }
  if (parsed.kind === "agent") {
    if (typeof spec.prompt !== "string") throw error("the prompt must be text");
    if (spec.prompt.length > MAX_SOURCE) throw error(`the prompt is larger than ${MAX_SOURCE / 1024} KB`);
    const wf = defineWorkflow({ ...spec, prompt: "", maxAic: null, maxDailyAic: null, stopAfter: spec.stopAfter ?? "" });
    const entries = key => {
      const section = parsed.doc.secs.find(s => s.key === key);
      return section ? shape(section).items : [];
    };
    const scheduleItem = wf.on === "schedule" && entries("on").find(i => i.key === "schedule");
    const existing = scheduleItem ? readSchedule(scheduleItem) : null;
    if (scheduleItem && !existing && spec.schedule != null)
      throw error("on: schedule: custom schedule is kept as written. Edit the file on GitHub instead");
    const schedule = scheduleItem && spec.schedule == null ? existing : parsed.locked.schedule ? base.schedule : wf.schedule;
    if (base.engine && !wf.engine && entries("engine").some(i => i.key !== "id"))
      throw error("engine: remove its extra settings on GitHub before clearing the engine");
    if (wf.engine !== base.engine && engineImports(wf.engine, wf.imports).length > wf.imports.length) {
      if (parsed.locked.imports) throw error(`${parsed.locked.imports}: cannot add the engine import`);
      if (wf.imports.length >= MAX_IMPORTS) throw error("imports: make room for the engine import first");
    }
    if (wf.permissions.some(id => !base.permissions.includes(id))) {
      for (const it of entries("permissions")) if (wf.permissions.includes(it.key) && !base.permissions.includes(it.key))
        throw error(`permissions: ${it.key}: kept as written, cannot add a second scope`);
    }
    return { ...wf, schedule, stopAfter: wf.stopAfter || null, prompt: spec.prompt.replace(/\r\n?/g, "\n"), maxAic: base.maxAic, maxDailyAic: base.maxDailyAic };
  }
  const list = (value, catalog, where) => {
    if (!Array.isArray(value)) throw error(`${where} must be a list`);
    for (const id of value) if (!Object.hasOwn(catalog, id)) throw error(`${where} has ${JSON.stringify(id)}; expected one of ${Object.keys(catalog).join(", ")}`);
    return [...new Set(value)];
  };
  const on = list(spec.on, ACTION_TRIGGERS, "on");
  if (!on.length && !parsed.doc.keptTriggers) throw error("on needs at least one trigger");
  const perms = list(spec.permissions, ACTION_PERMISSIONS, "permissions");
  // A write scope includes its read, as GitHub reads it.
  const permissions = perms.filter(p => !(p.endsWith(":read") && perms.includes(p.replace(/:read$/, ":write"))));
  return { ...base, on, permissions };
}

/** Rewrites one map section's block entries: blocks that stay and other entries keep their lines, new blocks follow. */
function writeMap(sec, ids, classify, make) {
  const s = sec ? shape(sec) : null, ind = s?.ind || "  ", out = [], seen = new Set();
  let others = 0;
  for (const it of s?.items || []) {
    const id = classify(it);
    if (id != null && !seen.has(id)) { seen.add(id); out.push(...(ids.includes(id) ? it.lines : trailing(it.lines))); continue; }
    out.push(...it.lines); others++;
  }
  for (const id of ids) if (!seen.has(id)) out.push(...nest(make(id), ind));
  return { s, out, empty: out.every(blank), others };
}
const assemble = (s, name, out) => [header(s, name), ...(s?.lead || []), ...out, ...(s?.trail || [])];

// Change just the activity filter, retaining branch/path filters and other settings.
function editPullTypes(item, on, agent = false) {
  const s = shape(item), types = pullTypes(s);
  if (s.bad || types === null) throw error("on: pull_request: edit unsupported activity filters on GitHub");
  const defaults = agent ? ["opened"] : ["opened", "synchronize", "reopened"];
  const ordinary = types?.filter(t => t !== "ready_for_review");
  const values = on.includes("pull_request") ? (ordinary?.length ? ordinary : defaults) : [];
  if (on.includes("ready_for_review")) values.push("ready_for_review");
  const list = `[${values.map(plain).join(", ")}]`;
  if (s.inline) {
    const inline = s.inline.replace(INLINE_TYPES, (_, key) => key + list);
    return [s.head.replace(s.inline, () => inline), ...s.trail];
  }
  const ind = s.ind || " ".repeat(indentOf(s.head) * 2);
  const line = `${ind}types: ${list}`;
  const out = s.items.flatMap(i => i.key === "types" ? [line, ...trailing(i.lines)] : i.lines);
  if (!types) out.push(line);
  return assemble(s, "pull_request", out);
}

function writeAgentOn(sec, next, base, ctx) {
  const s = sec ? shape(sec) : null, ind = s?.ind || "  ";
  const fill = t => nest(triggerYaml(t, { schedule: next.schedule, branch: ctx.branch || "main", name: ctx.name || "agent" }), ind);
  let items = s?.items.length ? s.items.map(i => ({ key: i.key, lines: i.lines }))
    : (s?.inline ? flowTokens(s.inline) ?? [s.inline.replace(/\s+#.*$/, "")] : []).map(token => ({ key: scalar(token), lines: [`${ind}${token}:`] }));
  if (next.on !== base.on || !s) {
    const key = next.on === "ready_for_review" ? "pull_request" : next.on;
    const primary = items.findIndex(i => Object.hasOwn(TRIGGERS, i.key)), other = items.findIndex((i, j) => j !== primary && i.key === key);
    if (other >= 0) {
      const [selected] = items.splice(other, 1);
      const lines = key === "pull_request" && pullTriggers(selected)[0] !== next.on ? editPullTypes(selected, [next.on], true) : selected.lines;
      items[primary] = { key, lines: [...lines, ...trailing(items[primary].lines)] };
    } else if (key === "pull_request" && items[primary]?.key === key) {
      items[primary].lines = editPullTypes(items[primary], [next.on], true);
    } else if (primary >= 0) items[primary] = { key: next.on, lines: [...fill(next.on), ...trailing(items[primary].lines)] };
    else items.unshift({ key: next.on, lines: fill(next.on) });
  }
  if (next.on === "schedule" && next.schedule != null && (next.schedule !== base.schedule || next.on !== base.on)) {
    const entry = items.find(i => i.key === "schedule");
    entry.lines = [replaceValue(entry.lines[0], SCHEDULES[next.schedule].yaml), ...entry.lines.slice(1)];
  }
  for (const [field, key] of [["reaction", "reaction"], ["stopAfter", "stop-after"]]) {
    if (next[field] === base[field]) continue;
    const at = items.findIndex(i => i.key === key), line = { key, lines: [`${ind}${key}: ${JSON.stringify(next[field])}`] };
    if (at < 0) { if (next[field]) items.push(line); }
    else if (!next[field]) items[at].lines = trailing(items[at].lines);
    else items[at].lines = [replaceValue(items[at].lines[0], next[field]), ...items[at].lines.slice(1)];
  }
  return assemble(s, "on", items.flatMap(i => i.lines));
}
function writeEngine(sec, value, model, baseModel) {
  if (value == null) return null;
  const s = sec ? shape(sec) : null;
  if (!s?.items.length) return s ? [replaceValue(s.head, value), ...s.trail] : [`engine: ${value}`];
  return assemble(s, "engine", s.items.flatMap(i => {
    if (i.key === "id") return [replaceValue(i.lines[0], value), ...i.lines.slice(1)];
    if (i.key === "model" && model !== baseModel) return model ? [replaceModel(i.lines[0], model), ...i.lines.slice(1)] : trailing(i.lines);
    return i.lines;
  }));
}

// Edit lists in place: do not serialize retained domains or imports from their decoded values.
function writeList(s, values, indent, ordered = false) {
  if (s.inline) {
    const tokens = flowTokens(s.inline), was = tokens.map(scalar);
    const retained = new Set(values), existing = new Set(was);
    const items = ordered ? values.map(v => tokens[was.indexOf(v)] ?? plain(v))
      : [...tokens.filter((_, i) => retained.has(was[i])), ...values.filter(v => !existing.has(v)).map(plain)];
    return [replaceValue(s.head, `[${items.join(", ")}]`), ...s.trail];
  }
  const was = s.items.map(i => scalar(i.value));
  const added = v => `${s.ind ?? indent}- ${plain(v)}`;
  const lines = [];
  if (ordered) {
    for (const v of values) lines.push(...(s.items[was.indexOf(v)]?.lines ?? [added(v)]));
    for (const [i, it] of s.items.entries()) if (!values.includes(was[i])) lines.push(...trailing(it.lines));
  } else {
    const retained = new Set(values), existing = new Set(was);
    for (const [i, it] of s.items.entries()) lines.push(...(retained.has(was[i]) ? it.lines : trailing(it.lines)));
    for (const v of values) if (!existing.has(v)) lines.push(added(v));
  }
  return assemble(s, "", lines);
}
function writeNetwork(sec, ids) {
  const s = sec ? shape(sec) : null, ind = s?.ind || "  ";
  const allowedItem = s?.items.find(i => i.key === "allowed");
  const was = allowedItem ? entryList(allowedItem) : s && !s.items.length && s.inline !== "{}" ? [scalar(s.inline)] : [];
  const allowed = [...was.filter(x => !Object.hasOwn(NETWORK, x) || ids.includes(x)), ...ids.filter(x => !was.includes(x))];
  const others = (s?.items || []).filter(i => i.key !== "allowed");
  if (!allowed.length && !others.length) return [`${s?.name ?? "network"}: {}`, ...sec.lines.slice(1).filter(blank)];
  const list = !allowed.length ? allowedItem.lines.slice(1).filter(blank)
    : allowedItem ? writeList(shape(allowedItem), allowed, ind + ind)
    : [`${ind}allowed:`, ...allowed.map(x => `${ind}${ind}- ${plain(x)}`)];
  const items = allowedItem ? s.items.flatMap(i => (i === allowedItem ? list : i.lines)) : [...list, ...others.flatMap(i => i.lines)];
  return assemble(s, "network", items);
}
// Triggers with settings turn a one-line on: into a map.
const CONFIGURED = ["schedule", "workflow_run", "ready_for_review"];

/** The new lines of one owned top-level section (null to remove it), given the next and the parsed spec. */
function writeSection(kind, key, sec, next, base, ctx) {
  if (kind === "run") {
    if (key === "permissions") { const r = writeMap(sec, next.permissions, CLASSIFY.actionsPerm, id => [id.replace(":", ": ")]); return r.empty ? null : assemble(r.s, "permissions", r.out); }
    const s = sec ? shape(sec) : null, fill = t => actionTriggerYaml(t, next.on).map(l => l.replace("{branch}", ctx.branch || "main").replace("{cron}", DEFAULT_CRON));
    const triggers = actionTriggers(next.on);
    if (s && !s.items.length) {
      const was = flow(s.inline) ?? [scalar(s.inline)];
      const names = [...was.filter(x => !Object.hasOwn(ACTION_TRIGGERS, x) || triggers.includes(x)), ...triggers.filter(x => !was.includes(x))];
      if (!names.some(n => CONFIGURED.includes(n) && !was.includes(n))) return [`${s.name}: ${names.length === 1 ? plain(names[0]) : `[${names.map(plain).join(", ")}]`}`, ...s.trail];
      return [`${s.name}:`, ...names.flatMap(n => {
        if (n === "ready_for_review" && was.includes("pull_request"))
          return editPullTypes({ lines: ["  pull_request:"] }, next.on);
        return was.includes(n) ? [`  ${n}:`] : nest(fill(n), "  ");
      }), ...s.trail];
    }
    const r = writeMap(sec, triggers, it => {
      if (it.key === "pull_request" && next.on.some(t => t === "pull_request" || t === "ready_for_review")) {
        if (["pull_request", "ready_for_review"].some(t => next.on.includes(t) !== base.on.includes(t)))
          it.lines = editPullTypes(it, next.on);
        return next.on.includes("ready_for_review") ? "ready_for_review" : "pull_request";
      }
      return Object.hasOwn(ACTION_TRIGGERS, it.key) ? it.key : null;
    }, fill);
    return assemble(r.s, "on", r.out);
  }
  switch (key) {
    case "on": return writeAgentOn(sec, next, base, ctx);
    case "engine": return writeEngine(sec, next.engine, next.model, base.model);
    case "model": return next.model ? sec ? [replaceModel(sec.lines[0], next.model), ...sec.lines.slice(1)] : [`model: ${plain(next.model)}`] : null;
    case "network": return writeNetwork(sec, next.network);
    case "permissions": { const r = writeMap(sec, next.permissions, CLASSIFY.agentPerm, id => [`${id}: read`]); return r.empty ? null : assemble(r.s, "permissions", r.out); }
    case "tools": { const r = writeMap(sec, next.tools, CLASSIFY.tools, id => [`${id}:`]); return r.empty ? null : assemble(r.s, "tools", r.out); }
    case "safe-outputs": { const r = writeMap(sec, next.outputs, CLASSIFY.outputs, id => [`${id}:`]); return r.empty ? null : assemble(r.s, "safe-outputs", r.out); }
    case "timeout-minutes": case "timeout_minutes": {
      const s = sec ? shape(sec) : null;
      return next.timeoutMinutes == null ? null : s ? [replaceValue(s.head, String(next.timeoutMinutes)), ...s.trail] : [`${key}: ${next.timeoutMinutes}`];
    }
    case "imports": {
      return next.imports.length ? writeList(shape(sec || { lines: ["imports:"] }), next.imports, "  ", true) : null;
    }
    default: return null;
  }
}

/**
 * Writes an edited spec back into the parsed file and returns the new text: unchanged sections stay byte for byte.
 * ctx: { branch (the default branch, for new push triggers), name (the workflow's name, for a new slash command) }.
 */
function renderSource(parsed, spec, ctx = {}) {
  const next = checkSource(parsed, spec), base = parsed.spec, { kind, doc } = parsed;
  if (kind === "agent" && next.engine !== base.engine) next.imports = engineImports(next.engine, next.imports);
  const changed = Object.keys(next).filter(k => k === "imports" ? JSON.stringify(next[k]) !== JSON.stringify(base[k]) : !same(next[k], base[k]));
  if (!changed.length) return parsed.text;
  const secs = doc.secs.map(s => ({ ...s }));
  // timeout-minutes has two spellings: write the one the file uses.
  const groups = Object.entries(OWNED[kind]).filter(([key, fields]) =>
    (fields.some(f => changed.includes(f)) || key === "engine" && doc.modelNested && changed.includes("model")) &&
    !(key === "model" && doc.modelNested) && !(key.startsWith("timeout") && key !== doc.timeoutKey));
  for (const [key] of groups) {
    const at = secs.findIndex(s => s.key === key), lines = writeSection(kind, key, at >= 0 ? secs[at] : null, next, base, ctx);
    if (at >= 0) {
      if (kind === "agent") {
        const old = secs[at], retained = lines ?? old.lines.slice(1).filter(blank);
        const endings = new Map();
        old.lines.forEach((line, i) => {
          if (!endings.has(line)) endings.set(line, []);
          endings.get(line).push(old.endings[i]);
        });
        secs[at] = { key, lines: retained, endings: retained.map(line => endings.get(line)?.shift() ?? doc.eol) };
      } else if (lines) secs[at] = { key, lines };
      else secs.splice(at, 1);
      continue;
    }
    if (!lines) continue;
    const jobs = kind === "run" ? secs.findIndex(s => s.key === "jobs") : -1;
    secs.splice(jobs >= 0 ? jobs : secs.length, 0, { key, lines });
  }
  if (kind === "run") return secs.flatMap(s => s.lines).join(doc.eol);
  const yaml = secs.map(s => s.lines.map((line, i) => line + (s.endings?.[i] ?? doc.eol)).join("")).join("");
  const body = changed.includes("prompt") ? next.prompt.replace(/\n/g, doc.eol) : doc.suffix;
  if (doc.open == null && !yaml) return body;
  const separator = doc.open == null ? doc.eol : changed.includes("prompt") ? /^\r?\n/.exec(doc.suffix)?.[0] ?? doc.eol : "";
  return `${doc.open ?? "---"}${doc.eol}${yaml}${doc.close ?? "---"}${separator}${body}`;
}

// Dispatch capability is observational, not an editable block or a simulated write.
export function readDispatch(text) {
  const { doc, spec } = parseSource(text, "agent");
  const child = (section, key) => section && shape(section).items.find(item => item.key === key);
  const section = key => doc.secs.find(s => s.key === key);
  const output = child(section("safe-outputs"), "dispatch-workflow");
  const orchestrator = output && scalar(output.value) !== "false";
  const manual = child(section("on"), "workflow_dispatch");
  const inputs = child(manual, "inputs");
  const worker = inputs ? shape(inputs).items.some(item => item.key) || /^\{\s*[^}\s]/.test(inputs.value.trim())
    : /^\s*\{\s*inputs:\s*\{\s*[^}\s]/.test(manual?.value ?? "");
  if (!orchestrator && !manual) return null;
  const workflows = child(output, "workflows");
  const inline = output && /^\s*\{\s*workflows:\s*(\[[^\]]*\])\s*[,}]/.exec(output.value);
  const targets = workflows ? flow(workflows.value) ?? shape(workflows).items.filter(i => i.list).map(i => scalar(i.value)) : flow(inline?.[1]) ?? [];
  return { dispatchRole: orchestrator ? "orchestrator" : worker ? "worker" : null,
    targets: targets.filter(Boolean), workflow: { on: spec.on, outputs: spec.outputs } };
}

export { parseSource, checkSource, renderSource, MAX_SOURCE };
