import manifest from "./community.json" with { type: "json" };
import { DAY } from "../playbooks/settings.js";

export const COMMUNITY = `${manifest.id}:health`;
export const available = a => a.stage !== "departed" && a.stage !== "dormant" && a.origin !== "agent";
const percent = value => value == null ? "—" : `${Math.round(value * 100)}%`;
const day = at => `Day ${Math.floor(at / DAY) + 1}`;
const career = a => a.career.map(r => `${day(r.at)} · ${r.event}`).join(" → ");
const relationships = a => a.edges.map(e =>
  `${e.to} · familiarity ${percent(e.familiarity)}${e.mentorship ? ` · mentored ${percent(e.mentorship)}` : ""}`).join("; ");
const prs = count => `${count} ${count === 1 ? "PR" : "PRs"}`;
function label(path) {
  try { return JSON.parse(path).join(" / "); } catch { return path; }
}

// Only scalar resident readings go to SQL. The local inspector keeps directed edges and career events.
export function communityView(world, canEdit) {
  const board = world.playbooks;
  let frame, version, data;
  function sample() {
    if (frame === world.frame && version === board.version && data !== undefined) return data;
    frame = world.frame;
    version = board.version;
    const snapshot = board.organization();
    if (!snapshot) return data = null;
    const { actors, components } = snapshot;
    const people = new Map(actors.map(a => [a.id, a]));
    const skills = new Map(components.map(c => [c.path, []]));
    const residents = new Map(), social = [], mentorship = [];
    for (const a of actors) {
      if (available(a)) for (const s of a.skills) skills.get(s.path)?.push({ id: a.id, value: s.value });
      if (a.employed) residents.set(a.id, { contacts: new Set(), learners: [], mentors: [], ownedPaths: 0 });
    }
    for (const list of skills.values()) {
      list.sort((a, b) => b.value - a.value);
      const owners = list.filter(s => s.value >= .3);
      for (const { id } of owners) {
        const row = residents.get(id);
        if (!row) continue;
        row.ownedPaths++;
        if (owners.length === 1) row.sole = true;
      }
    }
    for (const [id, row] of residents) {
      const a = people.get(id);
      if (!available(a)) continue;
      for (const edge of a.edges) {
        const other = residents.get(edge.to);
        if (!other || !available(people.get(edge.to))) continue;
        if (edge.collaboration >= .1) {
          if (!row.contacts.has(edge.to)) social.push([id, edge.to]);
          row.contacts.add(edge.to);
          other.contacts.add(id);
        }
        if (edge.mentorship >= .1) {
          mentorship.push([id, edge.to]);
          row.learners.push(edge.to);
          other.mentors.push(id);
        }
      }
    }
    const rows = new Map();
    for (const [id, { contacts, mentors, learners, ownedPaths, sole }] of residents) {
      const a = people.get(id);
      rows.set(id, { careerStage: a.stage, ownedPaths, ownership: sole ? "sole" : "shared",
        expertise: available(a) ? Math.round(100 * Math.max(0, ...a.skills.map(s => s.value))) : null,
        contacts: [...contacts].join(", ") || null,
        mentoring: learners.length ? mentors.length ? "both" : "mentor" : mentors.length ? "learner" : null,
        partners: [...mentors.map(id => `from ${id}`), ...learners.map(id => `to ${id}`)].join(", ") });
    }
    return data = { ...snapshot, skills, people, rows, social, mentorship };
  }
  return { sample, canEdit, settings: board.settings.organization,
    intervene(action, id, options) {
      if (!canEdit()) throw new Error("Community work is read only.");
      board.intervene(action, id, options);
    },
    network: layer => layer === "social" || layer === "mentorship" ? sample()?.[layer] : null,
  };
}

export function careerDetails(a) {
  if (!a) return [];
  const evidence = a.evidence.filter(r => r.domain === "*");
  return [
    ["Contributor", `${a.roles.join(" · ")} · ${a.origin} · ${a.access} access${a.invited ? " · invited" : ""}`],
    ["Career history", career(a)],
    ["Participation", `Reports: ${a.reports} · ${prs(a.pulls)} · ${a.merges} merged · Returns: ${a.returns}`],
    ["Well-being", `Motivation ${percent(a.motivation)} · burnout ${percent(a.burnout)}`],
    ...(!available(a) ? [["Availability", a.stage === "departed" ? "Departed · check succession" : a.stage]] : []),
    ...(a.skills.length ? [["Knowledge", a.skills.map(s => `${label(s.path)} ${percent(s.value)}`).join("; ")]] : []),
    ...(a.edges.length ? [["Relationships", relationships(a)]] : []),
    ...(evidence.length ? [["Reputation", evidence.map(r => `${r.kind} ${percent(r.mean)} (${percent(r.confidence)} confidence)`).join("; ")]] : []),
  ];
}

const css = `
.ccity-dashboard.ccity-community{background:var(--_cc-bg);overflow-wrap:anywhere}
.ccity-dashboard.ccity-community:not([data-collapsed],[data-full-size]){width:min(398px,calc(100% - 20px))}
.ccity-community .ccity-dashboard-toggle{font:700 16px var(--display,var(--sans,system-ui));color:inherit;letter-spacing:normal;text-transform:none}
.ccity-community .ccity-dashboard-grid{grid-template-columns:1fr}
.ccity-community-view [hidden]{display:none}
.ccity-community-view :is(p,h3){margin:4px 0 7px}
.ccity-community-view dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:0 0 6px}
.ccity-community-view dl div,.ccity-community-view article{padding:6px 8px;border:1px solid var(--_cc-line);border-radius:6px}
.ccity-community-view dd{margin:0;font:700 15px/1.5 var(--mono,monospace)}
.ccity-community-view article{margin-bottom:8px}
.ccity-community-view [data-warning]{border-inline-start:3px solid var(--_cc-warn);padding-inline-start:7px}
.ccity-community-view .ccity-dashboard-filters label{color:inherit;letter-spacing:normal;text-transform:none;font:600 12px var(--sans,system-ui)}
.ccity-community-view select{min-width:0;min-height:30px}
.ccity-community-view button{width:100%;padding:6px;border-radius:6px;font-weight:600}
.ccity-community-view .ccity-heat{display:flex;flex-wrap:wrap;gap:4px}
.ccity-community-view .ccity-heat span{padding:4px 6px;border:1px solid var(--_cc-line);border-radius:4px;background:color-mix(in srgb,var(--_cc-ok) var(--heat),var(--_cc-bg))}
.ccity-community-view .ccity-heat b{display:block;width:var(--skill);height:3px;margin-top:3px;background:var(--_cc-ok)}
`;

const activities = {
  document: "Write documentation", example: "Add an example", decision: "Record a decision",
  investigate: "Investigate", read: "Onboard with docs", "ai-onboard": "Onboard with AI", mentor: "Mentor",
  reengage: "Re-engage", invite: "Invite as successor", promote: "Promote to maintainer", resign: "Step down",
};

export const productWork = {
  onboarding: "Invest in onboarding", documentation: "Improve documentation",
  support: "Reduce support workload", infrastructure: "Expand infrastructure",
};

export function projectProgress(j) {
  const work = productWork[j.action] ?? activities[j.action];
  return `${work} · ${j.owner}${j.recipient ? ` → ${j.recipient}` : ""}${j.path ? ` · ${label(j.path)}` : ""} · ${Math.ceil(j.left / 60)} min left`;
}

export function selectChoices(h, control, entries) {
  if (control.length === entries.length && entries.every(([value, text], i) =>
    control.options[i].value === value && control.options[i].textContent === text)) return;
  const current = control.value;
  control.replaceChildren(...entries.map(([value, text]) => h("option", { value, selected: current === value }, text)));
}

export function communityPanel(h, host) {
  const { settings } = host;
  const summary = h("div"), warning = h("p", { "data-warning": "" }), knowledge = h("div"), profile = h("div");
  const message = h("p", { role: "status" }), progress = h("div");
  const select = name => h("select", { "aria-label": name, onchange() { message.textContent = ""; refresh(); } });
  const person = select("Contributor"), component = select("Component"), action = select("Intervention"), learner = select("Learner");
  const field = control => h("label", {}, control.getAttribute("aria-label"), control);
  const partner = field(learner);
  const filters = (...children) => h("div", { class: "ccity-dashboard-filters" }, ...children);
  const start = h("button", { type: "button", onclick() {
    const choice = action.value;
    try {
      host.intervene(choice, person.value, { path: component.value, recipient: choice === "mentor" ? learner.value : null });
      message.textContent = `${day(host.sample().now)} · ${activities[choice]} · ${person.value}${choice === "mentor" ? ` → ${learner.value}` : ""}`;
      refresh();
    } catch (error) { message.textContent = error.message; }
  } });
  const controls = h("div", {}, filters(field(action), partner), start, message);
  const el = h("section", { class: "ccity-community-view", "aria-label": "Community health" },
    h("style", {}, css), summary, warning,
    h("article", {}, filters(field(component)), knowledge),
    h("article", {}, filters(field(person)), profile, controls, progress));
  const choices = (control, entries) => selectChoices(h, control, entries);
  function refresh() {
    const data = host.sample();
    if (!data) { summary.textContent = "Waiting for the community board."; controls.hidden = true; return; }
    const { actors, components, people, skills, projects, invested, metrics } = data;
    const humans = actors.filter(a => a.origin !== "agent");
    const leaving = humans.filter(a => a.stage === "departed");
    const stats = [
      ["Active", metrics.active], ["Retention", percent(metrics.retention)], ["Departed", leaving.length],
      ["Coverage", percent(metrics.coverage)], ["Documented", percent(metrics.documentation)], ["Invested", `${Math.floor(invested / 60)} min`],
    ];
    summary.replaceChildren(h("dl", {}, stats.map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value ?? "—")))));
    const risks = [];
    if (leaving.length) risks.push(`Departed: ${leaving.slice(-3).map(a => a.id).join(", ")}.`);
    const atRisk = humans.filter(a => available(a) && (a.burnout >= .7 || data.now - a.last >= (settings.dormantDays - 1) * DAY && data.now > a.last));
    if (settings.lifecycle && atRisk.length) risks.push(`High burnout or nearing dormancy: ${atRisk.slice(0, 3).map(a => a.id).join(", ")}.`);
    if (settings.lifecycle && !metrics.maintainers)
      risks.push("No active maintainer. Invite a contributor with two PRs and a merge, then promote them.");
    const critical = new Map(metrics.criticalDependencies.map(row => [row.path, row.owner]));
    if (critical.size) risks.push(`${critical.size} ${critical.size === 1 ? "component needs" : "components need"} a backup.`);
    warning.hidden = !risks.length;
    warning.textContent = risks.join(" ");
    choices(component, components.map(c => [c.path, `${label(c.path)}${critical.has(c.path) ? ` · sole owner: ${critical.get(c.path)}` : ""}`]));
    const current = components.find(c => c.path === component.value);
    const list = skills.get(component.value) ?? [];
    const owners = list.filter(s => s.value >= .3);
    knowledge.replaceChildren(...(current ? [
      h("div", { class: "ccity-heat", "aria-label": "Retained component knowledge" }, list.slice(0, 12).map(s =>
        h("span", { "--heat": `${Math.round(s.value * 24)}%`, "--skill": percent(s.value) }, `${s.id} ${percent(s.value)}`, h("b", { "aria-hidden": "true" })))),
      h("p", {}, owners.length ? `${owners.length === 1 ? "Sole owner · mentor a backup" : "Shared ownership"}: ${owners.map(s => s.id).join(", ")}` :
        "No owner yet. Ownership starts at 30% retained skill."),
      h("p", {}, current.sources.length ? `Knowledge freshness · ${current.sources.map(s =>
        `${s.kind} ${percent(s.freshness)} by ${s.author}`).join("; ")}` : "No documentation or other knowledge sources yet."),
    ] : [h("p", {}, "Waiting for an issue or pull request with a component.")]));
    choices(person, humans.map(a => [a.id, `${a.id} · ${a.stage}`]));
    const a = people.get(person.value);
    profile.replaceChildren(...(a ? [h("p", {}, career(a)),
      h("p", {}, `${prs(a.pulls)} · ${a.merges} merged · ${percent(a.motivation)} motivation · ${percent(a.burnout)} burnout`),
      ...(a.edges.length ? [h("p", {}, relationships(a))] : [])] : []));
    progress.replaceChildren(...projects.map(j => h("p", {}, projectProgress(j))));
    controls.hidden = !host.canEdit() || !a;
    if (controls.hidden) return;
    const busy = id => projects.some(j => j.owner === id || j.recipient === id);
    const options = [];
    if (a.employed && current && available(a)) {
      if (settings.memory) options.push("document", "example", "decision");
      if (settings.knowledge) {
        options.push("investigate", "mentor");
        if (settings.memory) options.push("read", "ai-onboard");
      }
    }
    if (settings.lifecycle) {
      if (a.stage === "dormant") options.push("reengage");
      else if (available(a)) {
        if (a.maintainer) options.push("resign");
        else if (a.invited) options.push("promote");
        else if (a.pulls >= 2 && a.merges) options.push("invite");
      }
    }
    choices(action, options.map(id => [id, activities[id]]));
    const choice = action.value;
    partner.hidden = choice !== "mentor";
    if (!partner.hidden) choices(learner, humans.filter(b => b !== a && available(b)).map(b => [b.id, b.id]));
    const role = ["invite", "promote", "resign", "reengage"].includes(choice);
    const minutes = ["document", "example", "decision"].includes(choice) ? settings.documentMinutes :
      choice === "ai-onboard" ? Math.ceil(settings.mentorMinutes / 2) : settings.mentorMinutes;
    const occupied = !role && (busy(a.id) || !partner.hidden && (!learner.value || busy(learner.value)));
    start.disabled = !choice || occupied;
    start.textContent = !choice ? "No intervention available" : occupied ? "Participant unavailable" :
      `${activities[choice]}${role ? "" : ` · ${minutes} min`}`;
  }
  refresh();
  return { el, refresh };
}
