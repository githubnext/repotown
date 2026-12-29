import { advanceDiscussion, communicate, createDiscussion, opinion } from "./playbooks/deliberation.js";
import { accessible, component, remember, retained, studyPath } from "./playbooks/knowledge.js";
import { freeze } from "./playbooks/manifest.js";
import { connect, relationship } from "./playbooks/relationships.js";
import { DAY, settings } from "./playbooks/settings.js";
import { revise } from "./ecosystem/security.js";

// Both domains use the same residents, component skills, retention and
// evidence updates. Maintenance pulls a lesson on demand instead of sending
// one discussion to every repository for every incident.
function board(halfLife) {
  const ctx = { now: 0, config: settings({ organization: { halfLifeDays: halfLife } }),
    org: { actors: new Map(), components: new Map(), projects: [] } };
  function resident(id, agent = false) {
    if (!ctx.org.actors.has(id)) ctx.org.actors.set(id, { id, origin: agent ? "agent" : "resident",
      access: "write", learning: 1, skills: [], edges: [] });
    return ctx.org.actors.get(id);
  }
  function acquire(path, actor, entry, source, exposure) {
    if (exposure) studyPath(ctx, resident(actor), path, exposure);
    if (!entry.personal) remember(ctx, path, source, actor, entry.confidence);
  }
  return { ctx, resident, acquire };
}

const confidence = (value, change) => revise({ reputation: value }, { reputation: change }).reputation;

export function maintenanceMemory(halfLife, competing) {
  const { ctx, resident, acquire } = board(Math.max(1, halfLife * 7));
  const index = new Map(), active = new Set();
  function strength(entry) {
    if (entry.lost || !halfLife) return 0;
    return entry.confidence * (halfLife === -1 ? 1 : 2 ** ((entry.at - ctx.now) / (DAY * 7 * halfLife)));
  }
  function retire(entry) {
    if (!active.delete(entry)) return;
    entry.lost = true;
    const rows = index.get(entry.key);
    rows.splice(rows.indexOf(entry), 1);
    if (!rows.length) index.delete(entry.key);
  }
  function install(entry) {
    const rows = index.get(entry.key) ?? [];
    const old = rows.find(e => e.practice === entry.practice) ?? (rows.length >= competing ? rows[0] : undefined);
    if (old) retire(old);
    entry.at = ctx.now;
    active.add(entry);
    rows.push(entry);
    index.set(entry.key, rows);
    const path = JSON.stringify([entry.scope, "ci", `automation-maintenance:${entry.cue}`]);
    acquire(path, entry.owner, entry, entry.source, entry.personal ? 1 : 0);
    return old;
  }
  function evaluate(entry, actor, success) {
    entry.confidence = confidence(entry.confidence, success ? .45 : -.7);
    if (success) entry.at = ctx.now;
    connect(ctx, actor, entry.owner, "ci", success ? "assist" : "broken");
  }
  function trust(reader, author) {
    const a = resident(reader), edge = a.edges.find(e => e.to === author);
    return edge ? relationship(ctx, a, edge).trust.ci : .5;
  }
  return { active, resident, strength, install, retire, evaluate, trust,
    start: week => { ctx.now = week * 7 * DAY; }, select: key => index.get(key) ?? [] };
}

// The host supplies observable cases, a paid replication procedure and a work
// budget. No answer key, success label or simulator state enters the board.
export function institutionalMemory({ domain, sites, policy, halfLife, turnover, transfer, restructure,
  draw, replicate, alternatives }) {
  const { ctx, resident, acquire } = board(halfLife);
  const timeline = [], jobs = [], practices = [], controls = new Map(), recent = new Map();
  const measures = { observed: 0, recognized: 0, lessons: 0, documented: 0, validated: 0, disputed: 0,
    received: 0, understood: 0, adopted: 0, lost: 0, departed: 0, acquisitionDays: 0, diffusionDays: 0,
    adoptionDays: 0, learningWork: 0, investment: 0, maintenance: 0, migrations: 0, retired: 0,
    duplicated: 0, conflicts: 0, fatigued: 0, transfers: 0, revisions: 0, rediscovered: 0, maintenanceCost: 0 };
  let day, record;
  const automated = ["shared", "copies", "independent", "validated", "adaptive", "disclosure"].includes(policy);
  const central = automated && !["copies", "independent"].includes(policy);
  const independent = ["validated", "adaptive"].includes(policy);
  const local = ["personal", "repository", "independent"].includes(policy);
  const scope = policy === "personal" ? "individual" : policy === "peer" ? "team" : local ? "repository" :
    policy === "champion" ? "organization" : policy === "disclosure" ? "ecosystem" : "enterprise";
  for (const site of sites) {
    resident(site.lead);
    resident(site.agent, true);
  }
  function emit(type, entry, details = {}, parents = []) {
    const { repo, owner, issue, cue, practice } = entry;
    const row = { type, day, repo, owner, issue, cue, practice, ...details };
    const id = record(type, issue ?? repo, owner, { ...row, parents });
    timeline.push(freeze({ ...row, id, parents: parents.slice() }));
    return id;
  }
  function schedule(category, run, delay = 1, credits = 1) {
    jobs.push({ category, run, due: day + delay, credits });
  }
  function work(limit, pay) {
    for (let i = 0; i < limit; i++) {
      const index = jobs.findIndex(job => job.due <= day);
      if (index < 0) break;
      const { category, credits, run } = jobs[index];
      if (!pay(category, credits)) break;
      jobs.splice(index, 1);
      measures.learningWork++;
      measures.investment += credits;
      if (category === "maintenance" || category === "migration") measures.maintenanceCost += 1 + credits;
      record("learning-work", category, "enterprise", { credits, attention: 1 });
      run();
    }
  }
  function lose(entry, reason) {
    if (entry.lost) return;
    entry.lost = true;
    measures.lost++;
    emit("lost", entry, { reason, adoptionId: entry.adoptionId }, [entry.id]);
  }
  function start(date, append) {
    day = date;
    record = append;
    ctx.now = day * DAY;
    for (const site of sites) {
      if (day % 91 === 0 && draw(site.repo, day, "exit") * 100 < turnover) {
        const owner = site.lead;
        site.lead = `${site.repo}-hire-${day}`;
        resident(site.lead);
        ctx.org.actors.get(owner).departed = true;
        measures.departed++;
        emit("departed", { repo: site.repo, owner }, { successor: site.lead });
        for (const entry of practices) if (entry.personal && entry.owner === owner) lose(entry, "departure");
      }
      if (restructure && day === 366) {
        site.team = (site.team + 1) % 2;
        emit("reassigned", { repo: site.repo, owner: site.lead }, { team: site.team });
        for (const entry of practices) if (entry.repo === site.repo && entry.scope === "team") lose(entry, "team moved");
      }
    }
    if (day % 91 === 0 || restructure && day === 366) {
      for (const c of ctx.org.components.values()) c.version++;
      for (const p of practices) if (!p.lost) emit("decay", p, { retention: strength(p) }, [p.id]);
    }
    for (const p of practices) {
      if (p.lost) continue;
      if (!p.control && strength(p) < .09) lose(p, "forgotten");
      if (p.control && p.version < p.control.version && !p.migrating) {
        p.migrating = true;
        schedule("migration", () => {
          if (p.lost) return;
          measures.migrations++;
          measures.maintenance++;
          p.migrating = false;
          p.version = p.control.version;
          p.id = emit("migrated", p, { version: p.version, adoptionId: p.adoptionId }, [p.id, p.control.id]);
        }, 3);
      }
    }
    for (const [key, c] of controls) {
      if (day < c.next) continue;
      c.next = Infinity;
      schedule("maintenance", () => {
        measures.maintenance++;
        const copies = practices.filter(p => p.control === c && !p.lost);
        if (!copies.length || day - c.used > 120) {
          controls.delete(key);
          measures.retired++;
          emit("retired", c, {}, [c.id]);
          for (const p of copies) lose(p, "retired");
          return;
        }
        c.version++;
        c.updated = day;
        c.next = day + 84;
        c.id = emit("upgraded", c, { version: c.version }, [c.id]);
      }, 1, 2);
    }
  }
  function strength(p) {
    if (p.lost) return 0;
    if (p.control) return p.confidence * (p.version === p.control.version ? 1 : .45) *
      (day - p.control.updated > 91 ? .5 : 1);
    return retained(ctx, p);
  }
  function install(lesson, target, parent, control = undefined) {
    const actor = lesson.personal ? lesson.owner : target.lead;
    if (resident(actor).departed || control && controls.get(control.key) !== control) return;
    const path = JSON.stringify([target.repo, domain, lesson.cue]);
    const c = component(ctx, path);
    const owner = lesson.personal ? actor : control?.owner ?? (policy === "policy" && !target.external ? "central" : target.repo);
    const entry = { ...lesson, owner, actor, path, repo: target.repo, version: control?.version ?? c.version,
      at: ctx.now, value: lesson.confidence, control, adopted: day, applications: 0, challenges: 0,
      migrating: false, lost: false };
    for (const old of practices) {
      if (old.lost || old.path !== path || old.owner !== owner || old.kind !== lesson.kind) continue;
      if (old.practice !== lesson.practice) {
        measures.conflicts++;
        emit("contradiction", entry, { alternative: old.practice }, [old.id, parent]);
      } else lose(old, "replaced");
    }
    acquire(path, actor, lesson, control ? "tests" : "documentation", 2);
    measures.adopted++;
    measures.adoptionDays += day - lesson.day;
    if (lesson.origin !== target.repo) measures.transfers++;
    entry.id = emit("adopted", entry, { scope: lesson.scope, kind: lesson.kind, actor, origin: lesson.origin,
      component: lesson.component, broad: lesson.broad, version: entry.version,
      confidence: entry.confidence, latency: day - lesson.day }, [parent]);
    entry.adoptionId = entry.id;
    practices.push(entry);
  }
  function automate(lesson, target, parent) {
    const owner = central && (!target.external || policy === "disclosure") ? "central" : target.repo;
    const key = `${owner}:${lesson.cue}:${lesson.practice}`;
    const integrate = c => schedule("integration", () => {
      const integration = emit("integrated", { ...lesson, repo: target.repo, owner: target.lead },
        { version: c.version, kind: lesson.kind }, [parent, c.id]);
      install(lesson, target, integration, c);
    });
    const current = controls.get(key);
    if (current) return integrate(current);
    schedule("design", () => {
      const design = emit("designed", { ...lesson, owner }, { kind: lesson.kind }, [parent]);
      schedule("implementation", () => {
        if (controls.has(key)) return integrate(controls.get(key));
        const built = emit("implemented", { ...lesson, owner }, { version: 1 }, [design]);
        function release() {
          if (controls.has(key)) return integrate(controls.get(key));
          let id = built;
          if (independent) {
            const accepted = replicate(lesson.issue, lesson.practice, true, "control");
            id = emit(accepted ? "control-accepted" : "control-rejected", { ...lesson, owner: "independent" },
              { procedure: "independent acceptance" }, [built]);
            if (!accepted) { measures.disputed++; return; }
          }
          if ([...controls.values()].some(c => c.cue === lesson.cue && c.practice === lesson.practice)) measures.duplicated++;
          const c = { ...lesson, owner, key, id, version: 1, next: day + 84, updated: day, used: day,
            dependency: policy === "independent" ? key : `${lesson.cue}:${lesson.practice}` };
          controls.set(key, c);
          integrate(c);
        }
        if (independent) schedule("acceptance", release, 3, 3);
        else release();
      }, 1, 2);
    });
  }
  function send(lesson, site, target, parent) {
    const cross = target.repo !== site.repo;
    const peer = policy === "peer";
    const channel = peer ? "direct" : policy === "champion" ? "team" : policy === "disclosure" ?
      "discussion" : automated ? "workflow" : "issue";
    const author = lesson.owner, reader = target.lead;
    const people = [...new Set([author, reader])].map(id => ({ id, role: "maintainer" }));
    const thread = createDiscussion({ id: "practice", target: lesson.issue, objective: "Evaluate a proposed practice",
      actors: people, claims: [{ id: "apply", text: lesson.practice, domain }] }, `${lesson.issue}:${reader}`, ctx.now);
    communicate(thread, { author, channel, audience: [reader], kind: "recommendation", claim: "apply",
      position: 1, confidence: lesson.confidence, evidence: { id: `report-${lesson.issue}`, source: "inspection",
        reliability: lesson.confidence } });
    const transit = emit("sent", lesson, { to: target.repo, reader, channel }, [parent]);
    const delay = cross ? 2 + Math.floor(draw(lesson.issue, reader, "delay") * 8) : 1;
    schedule("training", () => {
      const a = resident(reader);
      if (a.departed) return;
      const edge = a.edges.find(e => e.to === author);
      const tie = edge && relationship(ctx, a, edge);
      advanceDiscussion(thread, ctx.now, { relationship: () => ({ trust: tie?.trust[domain], familiarity: tie?.familiarity }) });
      const belief = opinion(thread, reader, "apply");
      const targetEntry = { ...lesson, repo: target.repo, owner: reader };
      measures.received++;
      measures.diffusionDays += day - lesson.day;
      const receipt = emit("received", targetEntry, { from: site.repo, latency: day - lesson.day }, [transit]);
      const credibility = belief.strength + (target.champion ? .08 : 0);
      if (draw(lesson.issue, reader, "read") > credibility || belief.strength < .5) return;
      measures.understood++;
      connect(ctx, reader, author, domain, "assist");
      const read = emit("understood", targetEntry, { credibility }, [receipt]);
      if (cross && draw(lesson.issue, reader, "adopt") > transfer / 100 * credibility) return;
      if (automated) automate(lesson, target, read);
      else schedule("adoption", () => install(peer ? { ...lesson, personal: true, owner: reader } : lesson, target, read));
    }, delay);
  }
  function publish(lesson, site, parent) {
    measures.documented++;
    const document = emit("postmortem", lesson, { scope, kind: lesson.kind, confidence: lesson.confidence }, [parent]);
    schedule("dissemination", () => {
      for (const target of sites) {
        const remote = target.repo !== site.repo;
        if (remote && (local || target.external !== site.external && policy !== "disclosure" ||
            policy === "champion" && (target.org !== site.org || !site.champion && !target.champion))) continue;
        if (remote && draw(lesson.issue, target.repo, "reach") > .9) continue;
        if (site.external === target.external) send(lesson, site, target, document);
        else schedule("sponsorship", () => {
          const grant = emit("sponsored", lesson, { to: target.repo, credits: 3 }, [document]);
          send(lesson, site, target, grant);
        }, 7, 3);
      }
    });
  }
  function observe(observation) {
    const { issue, cue, site, actor, evidence, day: at } = observation;
    const context = policy === "personal" || policy === "peer" ? actor : site.repo;
    const key = JSON.stringify([context, cue]);
    const last = recent.get(key);
    const entry = { issue, cue, owner: actor, repo: site.repo, origin: site.repo, team: site.team, day: at, scope };
    const id = emit("observed", entry, { previous: last?.issue, component: observation.component,
      source: observation.source }, evidence);
    recent.set(key, entry);
    measures.observed++;
    if (policy === "none" || policy !== "mandatory" && draw(issue, "notice") > (last ? .52 : .93)) return;
    schedule("recognition", () => {
      if (resident(actor).departed) return;
      measures.recognized++;
      if (last && !practices.some(p => !p.lost && p.cue === cue && p.repo === site.repo)) measures.rediscovered++;
      const recognition = emit("recognized", entry, {}, [id]);
      schedule("investigation", () => {
        const practice = observation.recommendation;
        const lesson = { ...entry, practice, confidence: observation.confidence, personal: policy === "personal",
          component: observation.component, broad: draw(issue, "generalize") < .55,
          kind: automated ? ["workflow", "review rule", "agent instruction"][Math.floor(draw(issue, "kind") * 3)] :
            policy === "policy" ? "policy" : policy === "personal" ? "experience" : "practice" };
        const investigation = emit("attributed", lesson, { component: lesson.component, broad: lesson.broad }, [recognition]);
        schedule("extraction", () => {
          measures.lessons++;
          measures.acquisitionDays += day - at;
          const extracted = emit("extracted", lesson, { latency: day - at }, [investigation]);
          if (lesson.personal) return install(lesson, site, extracted);
          if (policy === "peer") {
            if (resident(actor).departed) return;
            install({ ...lesson, personal: true }, site, extracted);
            schedule("dissemination", () => {
              if (resident(actor).departed) return;
              for (const target of sites) if (site.external === target.external && site.peers.includes(target.repo) &&
                draw(issue, target.repo, "reach") < .5) send(lesson, site, target, extracted);
            });
            return;
          }
          if (jobs.length > 25 && draw(issue, "fatigue") < .35) {
            measures.fatigued++;
            emit(policy === "mandatory" ? "postmortem" : "abandoned", lesson,
              { reason: "postmortem backlog", scope: "repository", incomplete: true }, [extracted]);
            return;
          }
          schedule("validation", () => {
            const result = replicate(issue, practice, independent);
            const reviewer = independent ? "independent" : actor;
            const validation = emit(result ? "validated" : "disputed", { ...lesson, owner: reviewer },
              { procedure: independent ? "independent replay" : "author replay" }, [extracted]);
            if (!result) { measures.disputed++; return; }
            measures.validated++;
            lesson.confidence = confidence(lesson.confidence, .45);
            schedule("documentation", () => publish(lesson, site, validation));
          }, independent ? 3 : 1, independent ? 3 : 1);
        });
      });
    });
  }
  function evaluate(application, evidence) {
    if (!application) return;
    const p = practices.find(p => p.adoptionId === application.id);
    if (!p || p.lost) return;
    schedule("evaluation", () => {
      if (p.lost) return;
      p.challenges++;
      const before = p.confidence;
      p.confidence = confidence(before, -.25);
      p.value = p.confidence;
      const review = emit("evaluated", p, { before, confidence: p.confidence, applications: p.applications,
        challenges: p.challenges }, [p.id, evidence]);
      if (p.challenges < 2) return;
      schedule("revision", () => {
        if (p.lost) return;
        measures.revisions++;
        const revised = alternatives(p.practice, draw(p.issue, day, "revise"));
        lose(p, "revised after reports");
        const site = sites.find(s => s.repo === p.repo);
        const lesson = { ...p, practice: revised, confidence: .6, broad: false, owner: p.personal ? p.owner : site.lead };
        const revision = emit("revised", lesson, {}, [review]);
        if (!p.control) install(lesson, site, revision);
        else if (replicate(p.issue, revised, independent)) automate(lesson, site, revision);
      });
    });
  }
  function select(site, actor, cue, componentName) {
    const options = practices.filter(p => !p.lost && p.repo === site.repo && p.cue === cue &&
      (!p.personal || p.owner === actor) && (p.kind !== "agent instruction" || actor === site.agent));
    const score = p => strength(p) * (p.component === componentName ? 1 : p.broad ? .8 : .3);
    const p = options.sort((a, b) => score(b) - score(a))[0];
    if (!p) return null;
    const c = ctx.org.components.get(p.path);
    const skill = resident(actor).skills.find(s => s.path === p.path);
    const recall = skill ? retained(ctx, skill) : 0;
    const retrieval = p.personal ? recall : p.control || p.kind === "policy" ? 1 : accessible(ctx, actor, c);
    const quality = score(p) * Math.min(1, .6 + .5 * retrieval + .25 * recall) / (1 + .08 * (options.length - 1));
    p.applications++;
    if (p.control) p.control.used = day;
    return { id: p.adoptionId, material: p.id, issue: p.issue, practice: p.practice, owner: p.owner, origin: p.origin, team: p.team, kind: p.kind,
      quality, age: day - p.day, version: p.version, rules: options.length,
      control: p.control?.key, dependency: p.control?.dependency, drift: !!p.control && p.version !== p.control.version };
  }
  return { start, work, observe, select, evaluate, timeline: () => timeline.slice(),
    measures: () => ({ ...measures, retained: measures.adopted - measures.lost,
      activeControls: controls.size, learningQueue: jobs.length }) };
}
