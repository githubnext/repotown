import { fail } from "../util.js";
import { DAY, competency } from "./settings.js";
import { reviewPaths } from "./decision.js";
import { DOMAINS } from "./manifest.js";
import { actorFor } from "./actor-identity.js";

export const sources = ["documentation", "tests", "example", "decision", "discussion", "fix"];

function validPath(path) {
  if (typeof path !== "string" || path.length > 2048) return false;
  let value;
  try { value = JSON.parse(path); } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
  return Array.isArray(value) && value.length === 3 && DOMAINS.includes(value[1]) && value.every(v => typeof v === "string");
}

export function restoreKnowledge(org, now) {
  if (!Array.isArray(org.components) || org.components.length > 512 ||
      org.components.some(c => !validPath(c?.path) || !Number.isSafeInteger(c.version) || c.version < 0 ||
        !Number.isSafeInteger(c.created) || c.created < 0 || c.created > now))
    fail("Invalid component history");
  if (!Array.isArray(org.sharedSkills) || org.sharedSkills.length > 4352 || org.sharedSkills.some(row =>
    typeof row?.id !== "string" || !row.id || !Array.isArray(row.skills) || row.skills.length > 64 ||
    row.skills.some(s => !validPath(s?.path) || !validSkill(s, now))))
    fail("Invalid shared component expertise");
  const entries = org.components;
  org.components = new Map(entries.map(c => [c.path, c]));
  if (entries.length !== org.components.size) fail("Duplicate component");
  for (const c of org.components.values()) {
    if (!Array.isArray(c.sources) || c.sources.length > sources.length || c.sources.some(s =>
      !sources.includes(s.kind) || typeof s.author !== "string" || s.path !== c.path ||
      ![s.at, s.version].every(n => Number.isSafeInteger(n) && n >= 0) || s.at > now || s.version > c.version ||
      ![s.value, s.discovery].every(x => Number.isFinite(x) && x >= 0 && x <= 1))) fail("Invalid knowledge source");
  }
  for (const a of org.actors.values()) {
    if (!Array.isArray(a.skills) || a.skills.length > 64 || a.skills.some(s => !validPath(s?.path) || !validSkill(s, now)))
      fail("Invalid component expertise");
  }
  if (org.practicedKeys !== undefined) {
    if (!Array.isArray(org.practicedKeys) || org.practicedKeys.length > 512 ||
        org.practicedKeys.some(k => typeof k !== "string" || !k))
      fail("Invalid practiced keys");
  } else {
    org.practicedKeys = [];
  }
}

function validSkill(s, now) {
  return [s.version, s.at].every(n => Number.isSafeInteger(n) && n >= 0) &&
    s.at <= now && Number.isFinite(s.value) && s.value >= 0 && s.value <= 1;
}

function sharedSkill(ctx, id, path) {
  return ctx.org.sharedSkills?.find(row => row.id === id)?.skills.find(skill => skill.path === path);
}

export function component(ctx, path) {
  const { components } = ctx.org;
  if (!components.has(path)) {
    if (components.size >= 512) {
      const reserved = new Set(ctx.org.projects.map(j => j.path));
      for (const key of components.keys()) if (!reserved.has(key)) {
        components.delete(key);
        break;
      }
    }
    components.set(path, { path, version: 0, created: ctx.now, sources: [] });
  }
  return components.get(path);
}

export function retained(ctx, row) {
  const c = ctx.config.organization, current = ctx.org.components.get(row.path);
  if (!current || current.version < row.version || row.at < current.created) return 0;
  return row.value * 2 ** ((row.at - ctx.now) / (DAY * c.halfLifeDays)) *
    (1 - c.obsoletePercent / 100) ** (current.version - row.version);
}

export function knowledge(ctx, id, p, origin = "resident") {
  const a = actorFor(ctx, id, origin);
  if (!a || !ctx.config.organization.knowledge) return 0;
  const paths = reviewPaths(ctx, p);
  let total = 0;
  for (const path of paths) {
    const row = a.skills.find(s => s.path === path) ?? sharedSkill(ctx, id, path);
    if (row) total += retained(ctx, row);
  }
  return total / paths.length;
}

export function expertise(ctx, d, p) {
  const skill = competency(d, p.domain);
  if (!ctx.org || skill == null) return skill;
  const k = knowledge(ctx, d.id, p);
  return skill + Math.round((100 - skill) * (k + (1 - k) * retrieve(ctx, d.id, p) * .5));
}

export function remember(ctx, path, kind, author, accuracy) {
  if (!ctx.org || !ctx.config.organization.memory) return;
  const c = component(ctx, path);
  const discovery = kind === "discussion" ? .35 : kind === "fix" ? .5 : .9;
  c.sources = c.sources.filter(s => s.kind !== kind);
  c.sources.push({ path, kind, author, at: ctx.now, version: c.version, value: accuracy, discovery });
}

export function accessible(ctx, id, c, origin = "resident") {
  if (!ctx.config.organization.memory || !c) return 0;
  const ai = actorFor(ctx, id, origin)?.origin === "agent";
  const ability = ai ? ctx.config.organization.aiRetrieval : ctx.config.organization.humanRetrieval;
  let miss = 1;
  for (const s of c.sources) {
    if (ai && s.kind === "discussion" || s.kind === "decision" && actorFor(ctx, id, origin)?.access !== "write") continue;
    miss *= 1 - s.discovery * retained(ctx, s) * ability / 100;
  }
  return 1 - miss;
}

export function retrieve(ctx, id, p, origin = "resident") {
  if (!ctx.org || !ctx.config.organization.memory) return 0;
  const paths = reviewPaths(ctx, p);
  return paths.reduce((n, path) => n + accessible(ctx, id, ctx.org.components.get(path), origin), 0) / paths.length;
}

export function studyPath(ctx, a, path, exposure) {
  if (!a || !ctx.config.organization.knowledge || exposure <= 0) return;
  const c = component(ctx, path), index = a.skills.findIndex(s => s.path === path);
  const legacy = sharedSkill(ctx, a.id, path);
  const previous = index < 0 ? legacy ? retained(ctx, legacy) : 0 : retained(ctx, a.skills.splice(index, 1)[0]);
  const value = 1 - (1 - previous) * Math.exp(-exposure * a.learning * ctx.config.organization.learningPercent / 100);
  a.skills.push({ path, value, version: c.version, at: ctx.now });
  if (a.skills.length > 64) a.skills.shift();
}

export function practice(ctx, id, p, exposure, origin = "resident", practiceKey = undefined) {
  if (!ctx.org || !p || !ctx.config.organization.knowledge) return false;
  const a = actorFor(ctx, id, origin);
  if (practiceKey !== undefined) {
    if (typeof practiceKey !== "string" || !practiceKey) fail("Invalid practice key");
    const dedupeKey = `${a?.origin === "agent" ? "agent" : "human"}:${id}:${practiceKey}`;
    const keys = (ctx.org.practicedKeys ??= []);
    if (keys.includes(dedupeKey)) return false;
    keys.push(dedupeKey);
    if (keys.length > 512) keys.shift();
  }
  for (const path of reviewPaths(ctx, p))
    studyPath(ctx, a, path, exposure * (1 + accessible(ctx, id, ctx.org.components.get(path), origin)));
  return true;
}

export function landKnowledge(ctx, p) {
  if (!ctx.org) return;
  for (const path of reviewPaths(ctx, p)) {
    component(ctx, path).version++;
    if (p.resolved?.length && ctx.config.organization.memory) {
      const region = JSON.parse(path)[2];
      const fix = p.resolved.findLast(b => b.components.includes(region));
      if (fix) remember(ctx, path, "fix", fix.resolvedBy ?? "unknown", .8);
    }
    if (p.specification?.seconds?.writeTests) remember(ctx, path, "tests", p.author ?? p.sponsor ?? "unknown", .85);
  }
  const owner = p.author ?? p.sponsor;
  const stage = actorFor(ctx, owner)?.stage;
  if (stage !== "departed" && stage !== "dormant") practice(ctx, owner, p, .5, "resident", `land:${p.id}:${owner}`);
  if (p.identity?.engine) practice(ctx, p.identity.engine, p, .5, "agent", `land:${p.id}:${p.identity.engine}`);
}
