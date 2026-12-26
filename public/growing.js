import { DAY } from "./engine/modules/economy.js";
import { fields, whole } from "./engine/modules/playbooks/manifest.js";
import { registerChallenge, registerMetric } from "./challenge-registry.js";
import { challenges } from "./difficulty.js";
import { decide, directorConfig, initialPace, observeDirector, preference, unsafe } from "./gameplay-director.js";
import { createMastery } from "./mastery.js";
import { contributions, publish } from "./orchestrator.js";
import { observeOrganization, organizationText } from "./organization.js";

const attempts = new WeakMap();
const modes = ["off", "shadow", "advisory", "adaptive", "fixed"];
const candidate = id => challenges.find(c => c.id === id);
const percent = n => `${Math.round(n * 100)}%`;

function validate(config, level) {
  fields(config, ["arrivals", "replyDay", "mode", "pacing"], "growing");
  const { days } = level.challenge, { data, game } = level.config;
  whole(days, 6, 30, "days");
  whole(config.replyDay, 2, days - 2, "replyDay");
  directorConfig(config.pacing);
  if (!modes.includes(config.mode) || !Array.isArray(config.arrivals) || config.arrivals.length !== days ||
      config.arrivals[0] !== 0 || config.arrivals.some(n => !Number.isInteger(n) || n < 0 || n > 3) ||
      config.arrivals.reduce((a,b) => a + b, 0) < level.metric.target ||
      !data.issues?.some(i => i.id === "welcome") || !data.pulls?.some(p => p.id === "guide-fix" && p.closes === "welcome") ||
      !level.playerMerge || game.playerActions === false || game.economy === false || !game.simulation?.runnerSlots ||
      !data.people?.length || !["people","issues","pulls","npcEditor","agents","runs","economy"].every(k => game.features?.[k]))
    throw new Error("Expected a playable Growing Organization town, director mode and daily arrivals");
}

export function contractBatch(seed, day, c, { maintenance, replyRequired }) {
  const { complexity } = c.vector;
  return contributions(JSON.stringify(["contract", seed, day, c.id, c.version]), {
    arrivals: [c.workload], replyDay: replyRequired || c.reply ? 1 : 2,
  }).slice(1).map((row, index) => ({
    ...row, day, issue: `offer-${day}-${index}`, pull: `proposal-${day}-${index}`,
    ...(c.vector.debt && { domain: maintenance.domain, refactor: maintenance.regions }),
    title: `${c.title}: ${row.title}`, size: [row.size, 8, 25, 60][complexity],
  }));
}

function fulfilled(contract, org) {
  const v = candidate(contract.id).vector;
  return (v.autonomy < 2 || contract.audited) && contract.issues.every(issue => {
    const r = org.outcome(issue);
    return r.complete && (!v.autonomy || r.delegated) && (!v.trust && v.dependencies < 3 || r.reviewed) &&
      (v.automation !== 1 || r.labeled) && (Math.max(v.trust, v.governance, v.automation) < 2 || r.qualified) &&
      (Math.max(v.trust, v.autonomy, v.governance, v.automation) < 3 || r.automatic);
  });
}

function offerText(c, day, horizon, replyRequired) {
  const reply = replyRequired && !c.reply ? " Reply to each contributor." : "";
  return `${c.title} · ${c.workload} PR${c.workload > 1 ? "s" : ""} · load ${percent(c.load)} · +${c.reward} point${c.reward > 1 ? "s" : ""} by day ${Math.min(horizon, day + c.days)}\n` +
    `${c.objective}${reply} ${c.vector.scarcity ? `Keep ${5 * c.vector.scarcity} credits in reserve. ` : ""}${c.risk}\n` +
    `${c.solutions.join(" / ")}. ${c.recovery}`;
}

export function startGrowing(world, config, mastery = createMastery(), study = undefined) {
  if (world.live || world.replay || !world.canManageTeam || world.model.host || !modes.includes(config.mode))
    throw new Error("Expected a synthetic director attempt");
  const seed = world.game.seed, horizon = config.arrivals.length, frames = Math.round(DAY / world.game.step);
  const tape = contributions(seed, config), pacing = directorConfig(config.pacing);
  const hints = new Set(), decisions = [], contracts = [], events = [];
  const organization = observeOrganization(world, tape, { mastery, replyDay: config.replyDay,
    assisted: (role, row) => ["label", "intake"].includes(role) && hints.has(row.issue) });
  let day = 1, ended = false, mode = config.mode, pace = initialPace(), choice = preference("balanced");
  let offer, pending, skip = 0, retried = 0, audited = 0;
  const event = (kind, detail) => events.push({ tick: world.frame, kind, ...detail });
  const active = () => contracts.find(c => c.status === "active");
  const observations = () => observeDirector(world, organization.snapshot(), mastery.snapshot().estimates);
  function sample(retry = false) {
    if (mode === "off" || mode === "fixed") return;
    const previous = contracts.at(-1);
    const current = observations();
    const input = { ...current, day, seed, horizon, mode, tick: world.frame, preference: choice, pace,
      replyRequired: day + 1 >= config.replyDay,
      objectives: { tested: current.qualified, handsOff: current.automated, audited }, retry, postponed: day <= skip,
      lastOutcome: previous?.closed === day - 1 ? previous.status : null, contracts,
      history: decisions.filter(d => d.selected).map(d => ({ day: d.input.day, id: d.selected, outcome: d.receipt?.status ?? d.outcome })) };
    const settings = study && !retry ? study.choose(day, current, input.lastOutcome) : null;
    const decision = decide(input, settings ? directorConfig(settings) : pacing);
    decisions.push(decision);
    pace = decision.pace;
    if (mode === "adaptive" && decision.selected) offer = decision;
  }
  function respond(decision, status, detail = {}) {
    decision.receipt = { status, tick: world.frame, ...detail };
    event(status, { id: decision.selected, ...detail });
  }
  function close() {
    organization.closeDay();
    const contract = active();
    if (contract) {
      const won = fulfilled(contract, organization) && world.economy().wallet >= 5 * candidate(contract.id).vector.scarcity;
      if (won || day >= contract.due || day === horizon) {
        contract.status = won ? "won" : "missed";
        contract.closed = day;
        event(contract.status, { id: contract.id, issues: contract.issues });
      }
    }
    if (offer) respond(offer, "expired");
    offer = null;
  }
  sample();
  const stop = world.onStep(() => {
    if (world.frame % frames || day >= horizon) return;
    close();
    organization.nextDay();
    day++;
    const arrivals = tape.filter(row => row.day === day);
    if (arrivals.length) publish(world, arrivals);
    if (pending) {
      const c = candidate(pending.selected), input = { ...observations(), replyRequired: day >= config.replyDay };
      const reason = unsafe(input, c, pacing);
      if (reason) respond(pending, "withheld", { reason, input });
      else {
        const rows = contractBatch(seed, day, c, input);
        publish(world, rows);
        organization.add(rows);
        const issues = rows.map(row => row.issue);
        contracts.push({ id: c.id, day, due: Math.min(horizon, day + c.days - 1), issues,
          reply: rows[0].reply, status: "active", audited: false });
        respond(pending, "published", { issues, input, rows });
      }
      pending = null;
    }
    sample();
  });
  function metrics() {
    const s = organization.counts(), wins = contracts.filter(c => c.status === "won");
    return { ...s, audited, won: wins.length, points: wins.reduce((n, c) => n + candidate(c.id).reward, s.qualified) };
  }
  function contractCommand(arg) {
    const current = active();
    if (current) {
      const c = candidate(current.id);
      return `${current.issues.join(", ")} · due day ${current.due}. ${c.objective} ${current.reply ? "Replies required. " : ""}${c.recovery}`;
    }
    if (pending) return `${candidate(pending.selected).title} accepted for day ${day + 1}, subject to capacity.`;
    if (mode !== "adaptive") return "Offers require /director adaptive in The Growing Organization.";
    if (arg === "request") {
      if (retried === day || day <= skip) return "Wait for the next offer window.";
      if (offer) respond(offer, "replaced");
      offer = null;
      retried = day;
      sample(true);
    }
    if (!offer) {
      const withheld = events.findLast(e => e.kind === "withheld" && e.tick === (day - 1) * frames);
      const reason = withheld ? `${candidate(withheld.id).title} withheld: ${withheld.reason}.` : "No offer today.";
      return `${reason} ${observations().suggestion} See /director explain.`;
    }
    const c = candidate(offer.selected);
    if (["accept","decline","postpone"].includes(arg)) {
      respond(offer, arg);
      if (arg === "accept") pending = offer;
      if (arg === "postpone") skip = day + 1;
      offer = null;
      return pending ? `Accepted ${c.title}. Check back on day ${day + 1}.` :
        arg === "postpone" ? "Offers paused through tomorrow." : "Declined. No extra work added.";
    }
    return `${offerText(c, day, horizon, offer.input.replyRequired)}\n/contracts accept · /contracts decline · /contracts postpone · /contracts request`;
  }
  function status() {
    const last = decisions.at(-1);
    if (!last || mode === "off" || mode === "fixed") return `Director ${mode}. Fixed arrivals only.`;
    const { estimates, input, selected, focus } = last;
    const demonstrated = Object.entries(input.skills).filter(([, s]) => s.independent).map(([id]) => id);
    return [`${mode} · ${pace.phase} · pressure ${percent(estimates.pressure)} · target ${percent(pace.target)}`,
      `Independent: ${demonstrated.join(", ") || "not yet observed"}. Bottleneck: ${input.bottleneck}.`,
      mode === "shadow" ? "Logging only. /director history" : day === 1 ?
        "Label the guide issue documentation, approve its PR and merge. Then assign review and repair, add PR tests and automate labels and replies." :
        active() || pending ? contractCommand("") : offer || mode === "advisory" && selected ?
          `${candidate(selected).handoff} ${offer ? "See /contracts." : candidate(selected).objective}` :
          `${input.suggestion} Next: ${candidate(focus).title}.`,
      "/director explain · /difficulty · /mastery dashboard"].join("\n");
  }
  function mentor(input) {
    const [cmd, arg, value, focus] = input.split(" ");
    if (input === "director history") return decisions.map(d => {
      const contract = d.receipt?.status === "published" ? contracts.find(c => c.day === d.input.day + 1 && c.id === d.selected) : null;
      const outcome = contract?.status ?? d.receipt?.reason ?? d.receipt?.status ?? d.outcome;
      return `Day ${d.input.day} · ${d.pace.phase} · ${percent(d.pace.target)} · ${d.selected ?? "quiet"}: ${outcome}`;
    }).join("\n") || "No decisions.";
    if (input === "director explain") {
      const last = decisions.at(-1);
      if (!last) return "No decisions.";
      const { input: sample, estimates } = last;
      return [`${sample.obligations} obligations · ${sample.available}/${sample.roster} free · ${sample.qualified} tested · ${sample.automated} hands-off`,
        `Readiness ${percent(estimates.readiness)}. ${candidate(last.focus).handoff}`,
        ...last.candidates.map(c => {
          const reason = c.rejection ?? `selected · fit ${percent(c.terms.alignment)} · learning ${percent(c.terms.learning)} · impact ${percent(c.terms.impact)}`;
          return `${c.id}: ${reason}${c.score != null ? ` (${c.score.toFixed(2)})` : ""}`;
        })].join("\n");
    }
    if (input === "organization") return organizationText(organization.snapshot());
    if (!input || input === "director") return status();
    if (ended) return "The attempt is over.";
    if (cmd === "contracts") return contractCommand(arg);
    if (cmd === "director" && modes.includes(arg)) {
      if (mode === "fixed") return "Fixed benchmark locked for this attempt.";
      if (mode === arg) return status();
      if (arg === "fixed" && (contracts.length || pending)) return "Restart for the fixed benchmark.";
      if (offer || pending) respond(offer ?? pending, "cancelled");
      offer = pending = null;
      mode = arg;
      event("mode", { mode });
      return `Director ${mode}. Changes apply to future offers only.`;
    }
    if (cmd === "difficulty") {
      if (arg) {
        choice = preference(arg, arg === "custom" ? Number(value) : 0, arg === "custom" ? focus : value);
        event("preference", choice);
      }
      return `${choice.name} · ${percent(choice.target)} ${choice.focus}. /difficulty relaxed|balanced|challenging|expert|custom 0–100 [skill]`;
    }
    if (input === "audit") {
      if (active()) active().audited = true;
      const report = organization.audit();
      if (Object.values(organization.snapshot().roles).some(r => r.audited)) audited = 1;
      event("audit", {});
      return report;
    }
    if (input === "runner") {
      if (!world.playbooks.snapshot()) return "Assign a resident first.";
      if (world.playbooks.settings.runnerSlots >= 4) return "All four slots are available.";
      world.playbooks.addRunner();
      return `CI now has ${world.playbooks.settings.runnerSlots} runner slots.`;
    }
    if (input === "hint") {
      const gap = organization.snapshot().intakeGap;
      if (gap?.endsWith("needs a label")) {
        const id = gap.split(":")[0];
        hints.add(id);
        event("hint", { id });
        return `Label ${id} ${id === "welcome" ? "documentation" : "enhancement"}.`;
      }
      return observations().suggestion;
    }
    return "Use /director [off|shadow|advisory|adaptive|fixed|history|explain|export], /contracts or /mastery [hint|organization|dashboard|runner|audit].";
  }
  function snapshot() {
    const report = organization.snapshot();
    return { ...mastery.snapshot(), organization: report,
      director: structuredClone({ version: 1, measurement: { ...organization.counts(), roles: report.roles },
        seed, mode, preference: choice, pace, decisions, contracts, events, day,
        offer: offer?.selected ?? null, pending: pending?.selected ?? null }) };
  }
  return { organization, mentor, metrics, snapshot, workload: JSON.stringify(tape),
    action() {
      const c = metrics();
      return { label: "The Growing Organization", progress: `${c.qualified} tested · ${c.automated} hands-off`,
        hint: day === 1 ? "Label the guide documentation, approve its PR and merge. Ask Clover /director." :
          offer ? `${candidate(offer.selected).title} · /contracts` : "Ask Clover /director for the next responsibility.",
        directions: status(), text: "Deliver tested changes, automate intake and audit independent service." };
    },
    end() { if (!ended) { ended = true; close(); stop(); organization.end(); } },
    report: () => ({ explanations: [...contracts.map(c => `${candidate(c.id).title}: ${c.status}`), organizationText(organization.snapshot())] }),
  };
}

registerChallenge("growing", ({ world, level, mastery }) => {
  const round = startGrowing(world, level.challenge.config, mastery);
  attempts.set(world, round);
  return round;
}, validate);
for (const key of ["points", "qualified", "automated", "audited", "won", "remaining"])
  registerMetric(`growth-${key}`, world => () => attempts.get(world).metrics()[key]);
