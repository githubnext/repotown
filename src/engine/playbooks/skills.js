import { actions, index, QUANTUM, rank, schema } from "./decision.js";
import { bound, infer, quantize, validateModel } from "./inference.js";
import { compare, fields, freeze } from "./manifest.js";
import { contracts, familyOf, project, validatePrior } from "./skill-priors.js";
import { canonical } from "../util.js";

async function hash(value) {
  const bytes = new TextEncoder().encode(canonical(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, "0")).join("");
}

// Verify once, outside the tick. The expected address comes from the research host, not the artifact.
export async function loadSkills(input, address) {
  const library = freeze(structuredClone(input));
  if (library.version !== 1 || library.schema !== schema.version || !Array.isArray(library.variants) ||
      library.variants.length > 32 || canonical(library.contracts) !== canonical(contracts) ||
      await hash(library) !== address) throw new Error("Incompatible skill library");
  const source = await hash(library.qualification);
  const ids = new Set();
  for (const { id, policy, evidence } of library.variants) {
    const { skill, prior, training, model } = policy;
    if (!Object.hasOwn(contracts, skill) || policy.version !== 1 || ids.has(policy.name) ||
        await hash(policy) !== id || !Number.isSafeInteger(training?.examples) || training.examples < 1 ||
        ![training.source, evidence.source].every(s => /^[0-9a-f]{64}$/.test(s)) ||
        evidence.policy !== id || evidence.source !== source || training.source === source ||
        library.qualification.episodes.some(e => training.episodes.includes(e.id) || training.groups.includes(e.group) ||
          training.repositories.includes(e.repository))) throw new Error("Invalid skill provenance");
    ids.add(policy.name);
    if (prior) {
      validatePrior(prior);
      if (prior.skill !== skill || prior.id !== policy.name || !Number.isFinite(model.gain) ||
          model.gain < .25 || model.gain > 4 || !Number.isFinite(model.offset) || Math.abs(model.offset) > 1)
        throw new Error("Incompatible prior policy");
    } else {
      if (policy.name !== `full-${skill}`) throw new Error("Missing structural prior");
      validateModel(model);
    }
    if (typeof evidence.qualified !== "boolean" || evidence.qualified && (!(evidence.examples > 0) ||
        !evidence.invariants || evidence.violations || !evidence.exits || evidence.fitness?.missed !== 0 ||
        !Number.isFinite(evidence.min) || !Number.isFinite(evidence.max) || evidence.min > evidence.max ||
        prior && (evidence.min === evidence.max || !evidence.perturbations || evidence.verified.length !== prior.irrelevant.length ||
          prior.irrelevant.some(k => !evidence.verified.includes(k))))) throw new Error("Missing qualification evidence");
  }
  return Object.freeze({
    address, library, controller: (options = {}) => controller(library.variants, options),
  });
}

export function adjustment(policy, coordinate) {
  return quantize(4 * Math.tanh(policy.model.gain * coordinate + policy.model.offset), 4);
}

function controller(variants, options) {
  fields(options, ["compose", "organization", "town", "residents", "onTrace"], "skills");
  const { onTrace = null, ...config } = options;
  const { compose = true, organization = null, town = null, residents = {} } = structuredClone(config);
  if (typeof compose !== "boolean" || onTrace !== null && typeof onTrace !== "function" ||
      [town, organization, ...Object.values(residents).map(p => p.enabled)].some(list =>
        list != null && (!Array.isArray(list) || list.length > 32 || list.some(k => typeof k !== "string"))))
    throw new TypeError("Invalid skill configuration");
  const states = new Map(), trace = [], handoffs = new Map();
  function state(owner) {
    if (!states.has(owner)) states.set(owner, { owner, active: [], experience: {}, failures: new Map(), last: null });
    return states.get(owner);
  }
  function record(row) {
    const entry = freeze(row);
    state(row.owner).last = entry;
    trace.push(entry);
    if (trace.length > 256) trace.shift();
    onTrace?.(entry);
    return entry;
  }
  function change(c, time, phase, reason) {
    const s = state(c.owner);
    c.phase = phase;
    if (phase === "suspended") c.interrupted = true;
    if (["success", "failed", "timeout", "cancelled"].includes(phase)) {
      s.active.splice(s.active.indexOf(c), 1);
      if (phase === "success") {
        s.experience[c.variant] = (s.experience[c.variant] ?? 0) + 1;
        s.failures.delete(c.target);
      } else s.failures.set(c.target, time + 3600);
    }
    record({ ...c, time, reason, summary: `${c.goal} · ${c.variant} · ${phase}: ${reason}` });
  }
  function advance(time) {
    for (const [target, row] of handoffs) if (time >= row.until) handoffs.delete(target);
    for (const s of states.values()) {
      for (const c of [...s.active]) if (time >= c.deadline) change(c, time, "timeout", "deadline elapsed");
      for (const [target, until] of s.failures) if (time >= until) s.failures.delete(target);
    }
  }
  function event(type, { time, owner, action, target, result, checks, head, publishedHead, handoff }) {
    // Only published assignments, submissions and review/check outcomes can cross actor boundaries.
    if (type === "merged") handoffs.delete(target);
    if (type === "completed" && handoff) {
      handoffs.delete(target);
      handoffs.set(handoff.target, { ...handoff, from: owner, action, until: time + contracts.delegation.timeout });
    }
    if (type === "completed" && action === "review" && result === "Changes requested")
      handoffs.set(target, { from: owner, action, target, until: time + contracts.ci.timeout });
    const affected = owner == null ? states.values() : [state(owner)];
    for (const s of affected) for (const c of [...s.active]) {
      if (c.target !== target || action && c.action !== action) continue;
      if (type === "suspended" || type === "resumed") change(c, time, type, "engine focus change");
      if (type === "cancelled") change(c, time, "cancelled", result);
      if (type === "completed") {
        if (contracts[c.skill].success === "completed") change(c, time, "success", result);
        else if (action === "investigate" && result !== "rerun") {
          change(c, time, c.steps >= contracts.ci.attempts ? "failed" : "replan", result);
        } else {
          c.head = publishedHead ?? head;
          c.awaitingChecks = true;
          change(c, time, "waiting", result);
        }
      }
      if (type === "checks" && c.awaitingChecks && checks !== "pending") {
        c.awaitingChecks = false;
        if (c.head != null && head !== c.head) { change(c, time, "cancelled", "superseded head"); continue; }
        if (checks === "success") {
          change(c, time, "success", `passing checks on ${head}`);
          handoffs.set(target, { from: c.owner, action: c.action, target, until: time + contracts.review.timeout });
        }
        if (checks === "failure") change(c, time, c.steps >= contracts.ci.attempts ? "failed" : "replan", `failed checks on ${head}`);
      }
      if (type === "merged") change(c, time, "cancelled", "target merged before confirmation");
    }
  }
  function choose(offer, s, profile) {
    const { action, target, features, signals } = offer, skill = familyOf(action);
    const priorWork = s.active.find(c => c.target === target && c.skill === skill);
    const rejected = [], candidates = [];
    const fallback = reason => ({ action, target, rejected, candidates, fallback: reason, ticks: 0 });
    if (!skill) return fallback("ordinary playbook");
    if (s.failures.has(target)) return fallback("recovery cooldown");
    if (!priorWork && s.active.length >= 8) return fallback("commitment limit");
    if (priorWork?.steps >= contracts[skill].attempts) return fallback("attempt limit");
    for (const { id, policy, evidence } of variants) {
      if (policy.skill !== skill) continue;
      const { name, prior, model } = policy;
      const reject = reason => rejected.push({ name, reason });
      if (!evidence.qualified) { reject("unqualified"); continue; }
      if (!prior && offer.sparse) { reject("missing full observation"); continue; }
      if ([organization, town, profile.enabled].some(list => list && !list.includes(name))) {
        reject("not enabled"); continue;
      }

      const projection = prior ? project(prior, offer) : { coordinate: 0, values: features };
      if (projection.rejected) { reject(projection.rejected); continue; }
      const { coordinate, values } = projection;
      if (coordinate < evidence.min || coordinate > evidence.max) { reject("outside support"); continue; }
      const residual = prior ? adjustment(policy, coordinate) : quantize(infer(model, features), bound(model));
      const preference = profile.preferences?.[name] ?? 0;
      const proficiency = profile.proficiency?.[skill] ?? 1;
      const familiarity = profile.familiarity?.[name] ?? 0;
      if (![preference, proficiency, familiarity].every(n => Number.isFinite(n) && n >= 0 && n <= 1))
        throw new RangeError("Invalid skill profile");
      const experience = s.experience[name] ?? 0;
      const score = preference * 4 + familiarity + Math.min(.25, experience / 40) +
        (compose && priorWork?.variant === name ? 1 : 0) + (coordinate + 1) / 2;
      candidates.push({ name, id, version: policy.version, coordinate, values, residual, score, proficiency,
        preference, familiarity, experience, assumption: prior?.hypothesis ?? "full feature policy" });
    }
    candidates.sort((a, b) => b.score - a.score || compare(a.name, b.name));
    const selected = candidates[0];
    if (!selected) return fallback("no applicable variant");
    const priority = profile.goals?.[skill] ?? 0;
    if (!Number.isFinite(priority) || Math.abs(priority) > 2) throw new RangeError("Invalid goal priority");
    const link = handoffs.get(target);
    const handoff = compose && link && (!link.actor || link.actor === s.owner) ? link : null;
    const goal = compose ? priority + (priorWork ? 2 : 0) + (handoff ? 1 : 0) + features[index.urgency] / 3 : 0;
    const ticks = Math.round(selected.residual * selected.proficiency + goal * QUANTUM);
    return { action, target, repository: offer.repository, head: signals?.head, skill, goal, handoff, candidates, rejected, selected, ticks };
  }
  function decide({ owner, time, offers }) {
    const s = state(owner), profile = Object.hasOwn(residents, owner) ? residents[owner] : {};
    const choices = offers.slice(0, 128).map(offer => ({
      rule: offer.rule, numerator: offer.numerator, expectedMinutes100: offer.expectedMinutes100,
      advice: offer.signals?.advice ?? 0, ...choose(offer, s, profile),
    }));
    const applied = offers.map((offer, i) => Math.max(-8 * QUANTUM, Math.min(8 * QUANTUM,
      (choices[i]?.ticks ?? 0) + (offer.signals?.advice ?? 0) * QUANTUM)));
    const ranking = rank(offers, applied);
    return { owner, time, choices, applied, ranking, selected: ranking[0], offers };
  }
  function commit({ owner, time, choices, applied, offers }, selected) {
    const pick = choices[selected] ?? { ...offers[selected], fallback: "offer limit" };
    const { target, skill, action } = pick, s = state(owner);
    const decision = { owner, time, target, action, choices, applied: applied.slice(0, 128), selected,
      omitted: offers.length - choices.length, adjustment: applied[selected] };
    if (pick.fallback) return record({ ...decision, phase: "fallback", reason: pick.fallback,
      summary: `Playbook utility · ${pick.fallback}` });
    let c = s.active.find(c => c.target === target && c.skill === skill);
    for (const other of s.active) if (other !== c && ["waiting", "replan"].includes(other.phase))
      change(other, time, "suspended", `pursuing ${skill} on ${target}`);
    if (!c) {
      c = { owner, target, skill, goal: contracts[skill].goal, steps: 0, deadline: time + contracts[skill].timeout };
      s.active.push(c);
    }
    const { name, id, version, values, assumption } = pick.selected;
    Object.assign(c, { phase: c.steps ? "resumed" : "selected", steps: c.steps + 1, action,
      variant: name, policy: id, version, repository: pick.repository, handoff: pick.handoff,
      head: pick.head, awaitingChecks: false, assumption, values, rejected: pick.rejected });
    return record({ ...decision, ...c, summary: `${c.goal} · ${name} v${version} · ${action} ${target} · ` +
      `${applied[selected] / QUANTUM} points · ${c.phase}` });
  }
  return { rank: decide, commit, advance, event, trace: () => trace.slice(),
    inspect(owner) {
      const s = states.get(owner);
      return s && structuredClone({ active: s.active, experience: s.experience, last: s.last });
    } };
}

// Missing portfolio observations reject a prior. Neither future workflow results nor the
// Friday incident tape enter this adapter.
export function portfolioDecision(skills, hour, actor, choices, utility, memory, switchCost) {
  const offers = choices.map(w => {
    const action = w.phase === "review" ? "review" : w.incident && w.ci ? "repair" : "code";
    const features = actions.map(a => Number(a === action));
    const age = hour - (w.at ?? 0);
    for (const [k, value] of Object.entries({ ageHours: age, switchCost, minutes: w.effort * 60,
      urgency: w.incident ? 6 : 0, votes: w.approvals.length })) features[index[k]] = value;
    return { action, target: w.id, repository: w.repo, seat: w.id, rule: action, opened: hour - age, sparse: true,
      numerator: Math.round(utility(w) * 100), expectedMinutes100: 100, features,
      signals: { familiarity: memory.get(w.repo)?.knowledge ?? 0, dependencies: w.needs?.length ?? 0, head: w.id } };
  });
  const time = hour * 3600, owner = actor.id, proposal = skills.rank({ time, owner, offers });
  const indices = new Map(offers.map((o, i) => [o.target, i]));
  return {
    bonus: target => proposal.applied[indices.get(target)] / QUANTUM,
    served(target, done) {
      const i = indices.get(target), { action } = offers[i];
      skills.commit(proposal, i);
      if (done) skills.event("completed", { owner, time, action, target, head: target,
        result: action === "review" ? "Approved" : "Work submitted" });
    },
  };
}
