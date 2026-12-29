import { maintenanceMemory } from "./institutional-memory.js";
import { draw, fields, whole } from "./playbooks/manifest.js";
import { oneOf } from "./util.js";

export const learningPolicies = ["none", "personal", "repository", "team", "peer", "enterprise",
  "platform", "federated", "continuous"];
const defaults = {
  policy: "enterprise", curve: "power", exponent: 35, recurrence: 80, diversity: 3, transfer: 80,
  quality: 85, trust: 85, turnover: 5, halfLife: 52, misleading: 8, evolution: 5, interference: 10,
  validation: 1, feedback: 1, documentAfter: 1, automateAfter: 2, trainAfter: 2, competing: 1,
  refresh: 26, retireAfter: 52, trace: 0, human: 1, memory: 1, specialists: 0, automate: 0,
  improvement: 0, canary: 1, compatibility: 1, restructure: 0,
};
const limits = { diversity: [1, 100], halfLife: [-1, 520], validation: [0, 3], feedback: [0, 26],
  documentAfter: [1, 10], automateAfter: [1, 10], trainAfter: [1, 10], competing: [1, 3],
  refresh: [0, 52], retireAfter: [1, 104], restructure: [0, 260] };
const switches = ["human", "memory", "specialists", "automate", "improvement", "trace", "canary", "compatibility"];
function configure(input) {
  fields(input, Object.keys(defaults), "learning");
  const policy = input.policy ?? defaults.policy;
  const continuous = Number(policy === "continuous");
  const p = { ...defaults, memory: Number(!["none", "personal"].includes(policy)), human: Number(policy !== "none"),
    specialists: Number(policy === "platform"), automate: continuous, improvement: continuous, ...input };
  oneOf(p.policy, learningPolicies, "knowledge policy");
  oneOf(p.curve, ["power", "exponential", "saturating"], "learning curve");
  for (const [key, value] of Object.entries(defaults)) if (typeof value === "number") {
    const [lo, hi] = limits[key] ?? [0, switches.includes(key) ? 1 : 100];
    whole(p[key], lo, hi, `learning.${key}`);
  }
  return p;
}

export function experienceGain(curve, exponent, n) {
  const b = exponent / 100;
  if (curve === "power") return 1 - (1 + n) ** -b;
  if (curve === "exponential") return 1 - Math.exp(-b * n);
  return b * n / (1 + b * n);
}

const symptoms = {
  action: "dependency", runtime: "runtime", tool: "runner image", api: "provider API", service: "provider API",
  model: "model drift", prompt: "prompt", instructions: "prompt", permissions: "authorization",
  configuration: "workflow syntax", integration: "integration", conventions: "assumptions",
  restructure: "assumptions", handoff: "assumptions", policy: "authorization",
};

// Private to the evaluator. A noisy log code can alias two different
// defects; a passing reproduction is evidence, not the answer key.
function population(seed, p, m) {
  const seen = new Map();
  return (issue, cause, repo, week, version) => {
    const symptom = symptoms[cause] ?? "compatibility";
    const cohort = draw(3, seed, week, symptom);
    const group = cohort === 0 ? "global" : cohort === 1 ? Math.floor((repo.id - 1) / 25) : repo.stack;
    const recurring = draw(100, seed, issue, "recurrence") < p.recurrence;
    const code = recurring ? draw(p.diversity, seed, week, group, symptom) : `log-${issue}`;
    const cue = `${symptom} / ${code}`;
    const variant = repo.variant || repo.stack;
    const family = `${cue}:${draw(100, seed, week, group, cue, "alias") < 8 ? "alternate" : "common"}`;
    const prior = seen.get(family);
    const category = !recurring ? "novel" : !prior ? "firstEncounters" : prior.variant !== variant ?
      "variants" : prior.version !== version || prior.cause !== cause ? "related" : "exact";
    m[category]++;
    if (recurring) seen.set(family, { variant, version, cause });
    const local = repo.regulated || repo.conventions ? 1 : 0;
    const required = (draw(4, seed, family, "fix") + local + version) % 4;
    const practice = (required + Number(draw(100, seed, issue, "attribution") < p.misleading)) % 4;
    return { observation: { issue, repo: repo.id, cue, variant, version, practice, autonomous: repo.autonomous },
      duplicate: !!prior, matches: proposal => proposal === required,
      replay: (proposal, attempt) => draw(100, seed, issue, "test", attempt) < (proposal === required ? 98 : 12) };
  };
}

const ratio = (n, d) => d ? n / d : -1;
const quarter = n => Math.ceil(n * 4) / 4;
const artifacts = ["troubleshooting guide", "runbook", "known issue", "remediation patch"];
const costs = { search: "retrieval", consultation: "consultation", training: "training", onboarding: "training",
  documentation: "creation", replication: "creation", refresh: "upkeep", correction: "incorrectHours",
  implementation: "improvementHours", review: "improvementHours", validation: "improvementHours",
  deployment: "improvementHours" };

export function automationLearning(seed, input, { platform, control, enqueue, later, damage, restore, wage }) {
  let p = configure(input), week = 0, version = 1, serial = 0, event = 0, issueCount = 0;
  const board = maintenanceMemory(p.halfLife, p.competing);
  const teams = new Map(), encounters = new Map(), proposals = new Set(), workers = new Map();
  const events = [], workload = new Map(), impaired = new Map(), trained = new Map();
  const m = { investigations: 0, investigationHours: 0, duplicateHours: 0, duplicates: 0, firstEncounters: 0,
    novel: 0, exact: 0, related: 0, variants: 0, lessons: 0, applications: 0, transfers: 0, incorrect: 0,
    validatedApplications: 0, departed: 0, knowledgeDowntime: 0, investment: 0, creation: 0, upkeep: 0,
    retrieval: 0, consultation: 0, training: 0, improvementHours: 0, incorrectHours: 0, workerVersions: 0,
    expertQueue: 0, peakQueue: 0, discovered: 0, rejected: 0, revoked: 0, prevented: 0, escalations: 0,
    recognition: 0, diagnosis: 0, implementation: 0, validation: 0, rollout: 0, prevention: 0 };
  const observe = population(seed, p, m);
  let beforeExit = 0, afterExit = 0, initial = 0, subsequent = 0, early = 0, late = 0, reused = 0;
  let latest, intervention, forced = false;
  function emit(type, entry, parents = [], extra = {}) {
    if (!p.trace) return 0;
    const { lesson, owner, repo, cue, origin, kind, version, revision, confidence } = entry;
    events.push({ id: ++event, week, type, lesson, owner, repo, cue, origin, kind, version, revision, confidence,
      parents: parents.filter(Boolean), ...extra });
    return event;
  }
  function actor(team) {
    if (!teams.has(team)) teams.set(team, board.resident(`${team.id}-lead`));
    return teams.get(team);
  }
  function retire(entry, reason) {
    if (entry.lost) return;
    board.retire(entry);
    board.resident(entry.owner).entries?.delete(entry);
    emit("retired", entry, [entry.id, entry.feedback], { reason });
  }
  function depart(team) {
    const old = actor(team);
    old.departed = true;
    teams.set(team, board.resident(`${team.id}-hire-${++m.departed}`));
    emit("departed", { owner: old.id });
    for (const entry of old.entries ?? []) if (!entry.lost) {
      beforeExit++;
      if (entry.personal) retire(entry, "departure");
      else afterExit++;
    }
    old.entries?.clear();
    enqueue(control, team, "knowledge:onboarding", 4);
  }
  function start(now) {
    week = now;
    board.start(week);
    if (p.policy === "none") return;
    if (week && week % 13 === 0) {
      if (draw(100, seed, week, "evolution") < p.evolution) version++;
      for (const team of teams.keys()) if (draw(100, seed, week, team.id, "departure") < p.turnover) depart(team);
    }
    if (week && (week % 4 === 0 || week === p.restructure)) for (const entry of board.active) {
      if (entry.scope.startsWith("team:") && week === p.restructure) retire(entry, "reassigned");
      else if (board.strength(entry) < .05 || week - entry.last >= p.retireAfter) retire(entry, "expired");
      else if (!entry.personal && p.refresh && week - entry.checked >= p.refresh) {
        entry.checked = week;
        enqueue(control, entry.team, "knowledge:refresh", .5, () => {
          if (entry.lost) return;
          if (entry.version !== version) retire(entry, "obsolete");
          else {
            board.evaluate(entry, actor(entry.team).id, true);
            entry.id = emit("refreshed", entry, [entry.id]);
          }
        });
      }
    }
  }
  function scope(o, team) {
    if (!p.transfer || p.policy === "repository" || p.policy === "personal") return `repo:${o.repo}`;
    if (p.policy === "team") return `team:${team.id}`;
    if (p.policy === "peer") return `community:${o.variant.split("-")[0]}`;
    if (p.policy === "federated") return `federation:${o.variant}`;
    return "enterprise";
  }
  function publish(o, team, owner, space, kind, parent, count, personal = false) {
    if (personal && owner.departed) return;
    const key = `${space}/${o.cue}`;
    const entry = { ...o, lesson: ++serial, key, scope: space, owner: owner.id, origin: o.repo, team, kind,
      source: personal ? "fix" : kind === "peer advice" ? "discussion" : "documentation",
      confidence: personal ? .9 : p.quality / 100, personal, count, checked: week, last: week,
      uses: 0, successes: 0, failures: 0, id: 0 };
    const old = board.install(entry);
    if (old) {
      board.resident(old.owner).entries?.delete(old);
      emit("retired", old, [old.id, old.feedback], { reason: "superseded" });
    }
    entry.id = emit("published", entry, [parent, old?.id], { scope: space, practice: o.practice, count });
    (owner.entries ??= new Set()).add(entry);
    if (!personal) m.lessons++;
    return entry;
  }
  function improve(o, team, owner, space, parent, check) {
    const key = `${space}/${o.cue}`, id = `worker:${key}`;
    if (proposals.has(id) || workers.get(key)?.version === o.version && !workers.get(key).lost) return;
    proposals.add(id);
    const revision = (workers.get(key)?.revision ?? 0) + 1;
    const kind = ["automated diagnostic", "regression test", "campaign instructions"][draw(3, seed, o.issue, revision)];
    const proposal = { ...o, owner: owner.id, kind, origin: o.repo };
    let prior = emit("proposed", proposal, [parent], { revision });
    const stages = [["implementation", 3], ["review", 1], ["validation", 1], ["deployment", .5]];
    function next(i) {
      const [stage, hours] = stages[i];
      enqueue(control, team, `knowledge:${stage}`, hours, () => {
        prior = emit(stage, proposal, [prior], { revision });
        if (stage === "validation" && !check(o.practice, "worker")) {
          proposals.delete(id);
          m.rejected++;
          return;
        }
        if (i + 1 < stages.length) return next(i + 1);
        proposals.delete(id);
        const entry = publish(o, team, owner, `worker:${space}`, kind, prior, 1);
        entry.revision = revision;
        if (draw(100, seed, o.issue, revision, "worker regression") < p.misleading)
          entry.practice = (entry.practice + 1) % 4;
        entry.id = emit("deployed", entry, [entry.id], { practice: entry.practice });
        workers.set(key, entry);
        m.workerVersions++;
      });
    }
    next(0);
  }
  function learn(o, team, owner, evidence, check) {
    if (p.policy === "none") return;
    const space = scope(o, team), key = `${space}/${o.cue}`;
    const personal = `person:${owner.id}:${p.transfer ? "*" : o.repo}`;
    const old = board.select(`${personal}/${o.cue}`).at(-1);
    if (p.human && !owner.departed) publish(o, team, owner, personal, "experience", evidence,
      1 + (old && old.practice === o.practice ? old.count * board.strength(old) / old.confidence : 0), true);
    if (!p.memory && !p.improvement && !p.automate) return;
    const n = (encounters.get(key) ?? 0) + 1;
    encounters.set(key, n);
    const author = p.specialists ? platform : team;
    if (p.improvement && n >= p.automateAfter) improve(o, author, actor(author), space, evidence, check);
    if (!p.memory && !p.automate || n < p.documentAfter || proposals.has(key) || board.select(key).some(e =>
      e.version === o.version && e.practice === o.practice)) return;
    proposals.add(key);
    const kind = p.policy === "peer" ? "peer advice" : p.automate ? "remediation patch" :
      artifacts[draw(artifacts.length, seed, o.issue, "artifact")];
    const writer = actor(author);
    const create = () => enqueue(control, author, "knowledge:documentation", kind === "peer advice" ? .25 : 1, () => {
      proposals.delete(key);
      publish(o, author, writer, space, kind, evidence, n);
    });
    if (!p.validation) return create();
    enqueue(control, author, "knowledge:replication", p.validation * .5, () => {
      for (let i = 0; i < p.validation; i++) if (!check(o.practice, i)) {
        proposals.delete(key);
        m.rejected++;
        emit("rejected", { ...o, owner: writer.id, kind }, [evidence]);
        return;
      }
      evidence = emit("replicated", { ...o, owner: writer.id, kind }, [evidence], { checks: p.validation });
      create();
    });
  }
  function select(o, team, owner) {
    const keys = [];
    if (p.human) keys.push(`person:${owner.id}:${p.transfer ? "*" : o.repo}`);
    if (p.memory || p.automate) keys.push(scope(o, team));
    if (p.improvement) keys.push(`worker:${scope(o, team)}`);
    let best, quality = 0;
    for (const key of keys) {
      const rows = board.select(`${key}/${o.cue}`);
      for (const e of rows) {
        const cross = o.repo !== e.origin;
        if (cross && !p.transfer || e.personal && owner.departed || p.compatibility && e.version !== o.version ||
            !p.memory && !e.personal && !e.revision && e.kind !== "remediation patch" ||
            p.canary && !e.successes && e.uses) continue;
        const fit = e.variant === o.variant ? 1 : .7;
        const score = board.strength(e) * fit / (1 + (rows.length - 1) * p.interference / 100);
        if (score > quality || e.revision && score >= quality * .75) { best = e; quality = score; }
      }
    }
    if (!best) return;
    m.discovered++;
    const cross = best.origin !== o.repo;
    const trust = best.owner === owner.id ? 1 : Math.min(1, p.trust / 100 +
      board.trust(owner.id, best.owner) - .5) * (o.autonomous ? .7 : 1);
    if (draw(10000, seed, o.issue, "read") >= quality * trust * (cross ? p.transfer : 100) * 100) return;
    return best;
  }
  // Split the residual effort *after* legacy context and skill. Alternatives
  // compete for a single attempt; they never stack multiplicative discounts.
  function plan(hours, e) {
    const auto = e && (e.revision || p.automate && e.kind === "remediation patch");
    const gain = !e ? 0 : auto ? .92 : experienceGain(p.curve, p.exponent, e.count + e.successes + Number(!e.personal));
    const parts = { recognition: .12, diagnosis: .38, implementation: .28, validation: .12, rollout: .06, prevention: .04 };
    const reducible = { recognition: .95, diagnosis: .9, implementation: auto ? .95 : .65, validation: .4,
      rollout: .35, prevention: .5 };
    let total = 0;
    for (const k of Object.keys(parts)) {
      parts[k] *= hours * (1 - gain * reducible[k]);
      total += parts[k];
    }
    return { parts, hours: quarter(Math.max(1, total)) };
  }
  function solve(asset, team, kind, hours, done, release, cause) {
    const repo = asset.repo ?? asset.origin;
    const ref = asset.repo ? repo.id : asset.implementation === "local" ? repo.id : "shared";
    const issue = `${week}/${ref}/${asset.workflow}/${cause}/${release}`;
    const ticket = observe(issue, cause, repo, week, version);
    const o = ticket.observation, owner = actor(team), since = week;
    const observed = emit("observed", { ...o, owner: owner.id });
    const candidate = p.policy === "none" ? undefined : select(o, team, owner);
    const key = `${owner.id}/${o.cue}/${p.transfer ? "*" : o.repo}`;
    const consult = candidate && !candidate.personal && candidate.team !== team &&
      (p.specialists || p.policy === "peer") && (trained.get(key) ?? 0) < p.trainAfter;
    if (candidate) candidate.uses++;
    function attempt() {
      const e = candidate && !candidate.lost && board.strength(candidate) ? candidate : undefined;
      const work = plan(hours, e);
      const applied = e && emit("applied", { ...e, repo: o.repo }, [observed, e.id]);
      if (e) {
        m.applications++;
        if (e.origin !== o.repo) m.transfers++;
      }
      enqueue(asset, team, kind, work.hours, () => {
        m.investigations++;
        workload.set(owner.id, (workload.get(owner.id) ?? 0) + 1);
        for (const k of Object.keys(work.parts)) m[k] += work.parts[k];
        const diagnostic = work.parts.recognition + work.parts.diagnosis;
        m.investigationHours += diagnostic;
        if (ticket.duplicate && !e) { m.duplicateHours += diagnostic; m.duplicates++; }
        function resolved(parent, regressionTest = false) {
          if (ticket.duplicate) { late++; subsequent += (week - since) * 168; }
          else { early++; initial += (week - since) * 168; }
          done(regressionTest);
          if (p.policy === "none") return;
          const feedback = () => {
            const evidence = emit("resolved", { ...o, owner: owner.id }, [parent], { diagnostic });
            latest = { o, owner, team, evidence };
            learn(o, team, owner, evidence, ticket.replay);
          };
          if (p.feedback) later(p.feedback, feedback);
          else feedback();
        }
        if (!e) return resolved(observed);
        if (ticket.matches(e.practice)) {
          m.validatedApplications++;
          if (!e.personal) reused++;
          e.successes++;
          e.last = week;
          board.evaluate(e, owner.id, true);
          if (consult) {
            trained.set(key, (trained.get(key) ?? 0) + 1);
            enqueue(control, team, "knowledge:training", .5);
          }
          e.feedback = emit("validated", { ...e, repo: o.repo }, [applied]);
          return resolved(e.feedback, e.kind === "regression test");
        }
        m.incorrect++;
        const escaped = !p.validation || ticket.replay(e.practice, "acceptance");
        const reason = `knowledge:${++issueCount}`;
        const affected = escaped ? (asset.repo ? [asset] : [...asset.consumers].filter(a => a.version)) : [];
        for (const a of affected) {
          damage(a, reason);
          impaired.set(a.repo, (impaired.get(a.repo) ?? 0) + 1);
        }
        const correct = () => {
          board.evaluate(e, owner.id, false);
          const report = emit("contradicted", { ...e, repo: o.repo }, [applied]);
          e.feedback = report;
          if (!e.lost && ++e.failures >= (p.canary ? 1 : 2)) {
            m.revoked++;
            retire(e, "contradicted");
          }
          enqueue(control, team, "knowledge:correction", hours + (escaped ? 2 : .5), () => {
            for (const a of affected) {
              restore(a, reason);
              if (impaired.get(a.repo) === 1) impaired.delete(a.repo);
              else impaired.set(a.repo, impaired.get(a.repo) - 1);
            }
            resolved(report);
          });
        };
        if (escaped) later(1 + p.feedback, correct);
        else correct();
      }, release);
    }
    if (p.policy !== "none" && (p.memory || p.specialists || p.improvement))
      enqueue(control, team, "knowledge:search", .25);
    if (!consult) return attempt();
    m.escalations++;
    m.peakQueue = Math.max(m.peakQueue, ++m.expertQueue);
    enqueue(control, candidate.team, "knowledge:consultation", 1, () => {
      m.expertQueue--;
      attempt();
    });
  }
  function intervene(action) {
    if (action === "runtime") { forced = true; version++; }
    else if (action === "departure") depart(platform);
    else if (action === "turnover") p.turnover = 100;
    else if (action === "publish" || action === "incorrect") intervention = action;
    else p = configure({ ...input, policy: action });
  }
  function tick() {
    m.knowledgeDowntime += impaired.size * 168;
    if (intervention && latest) {
      const { o, team, owner, evidence } = latest;
      const practice = (o.practice + Number(intervention === "incorrect")) % 4;
      enqueue(control, team, "knowledge:documentation", 1, () =>
        publish({ ...o, practice }, team, owner, scope(o, team), "remediation patch", evidence, 1));
      intervention = undefined;
    }
  }
  function charge(kind, hours) {
    if (!kind.startsWith("knowledge:")) return;
    const key = costs[kind.slice(10)];
    m[key] += hours;
    if (key !== "incorrectHours") m.investment += hours;
  }
  function read(capacity) {
    let concentration = 0;
    for (const n of workload.values()) concentration += (n / m.investigations) ** 2;
    return { ...m, concentration, retained: board.active.size, survival: ratio(afterExit, beforeExit),
      firstDiagnosis: ratio(initial, early), subsequentDiagnosis: ratio(subsequent, late),
      reuseRate: ratio(m.validatedApplications, m.investigations), transferRate: ratio(m.transfers, m.applications),
      costPerLesson: ratio((m.creation + m.upkeep + m.improvementHours) * wage, m.lessons),
      applicationsPerLesson: ratio(reused, m.lessons), duplicateRatio: ratio(m.duplicates, m.investigations),
      expertSaturation: ratio(m.consultation, capacity), halfLife: p.halfLife, exponent: p.exponent / 100 };
  }
  return { solve, intervene, start, tick, charge, read, inspect: () => ({ events: events.slice() }),
    prevented() { m.prevented++; },
    shock() { const next = forced; forced = false; return next; },
    reserve: () => p.policy !== "none" && p.specialists };
}
