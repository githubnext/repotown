import town from "./engine/modules/index.js";
import { governance } from "./engine/modules/portfolio-governance.js";
import { random } from "./engine/modules/util.js";
import { HOUR, secondsToUtc, simulationStart } from "./engine/modules/playbooks/calendar.js";

const params = new URLSearchParams(location.search);
const weekend = params.has("weekend");
async function scenario() {
  if (weekend) {
    const mode = params.get("weekend") || "continuous";
    return { input: town.weekendPortfolio(42, mode === "continuous" ? undefined : { mode }), steps: 0 };
  }
  if (params.has("enterprise")) return { input: town.enterprisePortfolio(42, !params.has("manual")), steps: 0 };
  if (!params.has("arm")) return { input: town.migrationPortfolio(), steps: 0 };
  const { resolveStudy } = await import("./studies.js");
  const { assign, population } = await import("./cracktro/studies/coordination-tax-model.js");
  const hash = decodeURIComponent(location.hash.slice(1));
  const study = await resolveStudy(hash.startsWith("{") ? JSON.parse(hash) : hash);
  const run = study.runs.find(r => r.arm === params.get("arm") && String(r.seed) === params.get("seed"));
  if (run && study.entry.id === "monday-morning") {
    const { scenario } = await import("./cracktro/studies/monday-morning-model.js");
    return { input: scenario(run.seed, run.config.policy, { weekendPortfolio: town.weekendPortfolio, random }), steps: run.steps, studyRun: true };
  }
  if (study.entry.id !== "coordination-tax" || !run) throw new Error("Unknown portfolio attempt");
  return { input: assign(population(run.seed, random, run.config.structure), run.config), steps: run.steps };
}

const { input: original, steps, studyRun } = await scenario();
const calendarView = weekend || studyRun;

const $ = id => document.getElementById(id);
const select = id => /** @type {HTMLSelectElement} */ ($(id));
const portal = select("portal"), organization = select("organization"), layer = select("layer"), team = select("team");
const filter = /** @type {HTMLInputElement} */ ($("filter"));
const local = /** @type {HTMLInputElement} */ ($("local"));
const dialog = /** @type {HTMLDialogElement} */ ($("editor"));
const form = /** @type {HTMLFormElement} */ ($("changes"));
const index = rows => new Map(rows.map(row => [row.id, row]));
const name = repo => repo.id.includes("/") ? repo.id : `${repo.org}/${repo.id}`;
const ids = rows => rows.map(row => row.id);
const options = (items, selected = "") => items.map(id => new Option(id, id, false, id === selected));
const list = items => items?.join(", ") || "None";
function el(tag, ...parts) {
  const node = document.createElement(tag);
  node.append(...parts);
  return node;
}
function button(text, action, style = "") {
  const node = document.createElement("button");
  node.type = "button";
  node.className = style;
  node.textContent = text;
  node.onclick = action;
  return node;
}
function bar(...parts) {
  const node = el("div", ...parts.filter(part => part !== "").map(part => typeof part === "string" ? el("span", part) : part));
  node.className = "bar";
  return node;
}

let simulation, state, config, repos, work, actors, access, map;
const viewers = new Map();
if (calendarView) {
  layer.add(new Option("Staffing calendar", "staffing"));
  $("weekend").hidden = true;
  $("weekend-controls").hidden = $("monday").hidden = false;
  if (studyRun) {
    select("schedule").parentElement.hidden = $("compare").hidden = true;
    Object.assign($("scenario"), { textContent: "Study results", href: `studies.html${location.hash}` });
  }
  select("schedule").value = params.get("weekend") || "continuous";
  $("compare").onclick = () => { location.search = new URLSearchParams({ weekend: select("schedule").value }).toString(); };
  $("monday").onclick = () => { simulation.run(65 - state.time); refresh(); };
  layer.value = "reviews";
} else if ("enterprise" in original && original.enterprise) {
  const manual = params.has("manual");
  Object.assign($("scenario"), { textContent: "Migration", href: "portfolio.html" });
  Object.assign($("treatment"), { hidden: false, textContent: manual ? "Restart with AI" : "Restart without AI",
    href: manual ? "?enterprise" : "?enterprise&manual" });
  layer.prepend(new Option("Neighborhoods", "houses"), new Option("Funding & decisions", "funding"));
  layer.value = "houses";
}
function read() {
  state = simulation.snapshot();
  config = state.config;
  repos = index(config.repositories);
  work = index(state.work);
  actors = index(config.actors);
  access = governance(config);
}
const jobs = repo => state.work.filter(w => w.repo === repo);
const needs = w => (w.needs ?? []).map(id => work.get(id));
const entered = w => w.phase !== "scheduled";
const done = w => w.phase === "done";
const avatar = id => town.avatars[config.actors.findIndex(row => row.id === id) % town.avatars.length];

// The viewers project snapshots only. A portal visit changes the camera, never an assignment.
function projection(repo) {
  const items = jobs(repo.id), arrivals = items.filter(entered);
  const upstream = new Set(items.flatMap(needs).map(w => w.repo));
  upstream.delete(repo.id);
  const houses = state.enterprise?.houses.filter(h => h.open && h.repositories.includes(repo.id)) ?? [];
  const staff = state.enterprise?.profiles.filter(p => {
    const h = houses.find(h => h.id === p.home);
    return h?.residents.includes(p.id) && h.repositories[0] === repo.id;
  });
  return {
    name: name(repo), host: false,
    houses: houses.filter(h => h.type !== "Town Hall").map(h => ({
      id: `house:${h.id}`, type: h.type, neighborhood: h.neighborhood, active: !!h.incoming.length,
    })),
    issues: arrivals.map(w => ({
      id: w.id, title: `${w.id} · ${w.phase}`, state: done(w) ? "closed" : "open",
      assignee: avatar(w.actor), body: `Assigned to ${w.actor}. Effort remaining: ${w.remaining}. Prerequisites: ${list(w.needs)}.`,
    })),
    pulls: arrivals.filter(w => calendarView && w.queued != null || w.execution?.stage === "submitted" && town.enterprise.activities[w.activity].pull).map(w => ({
      id: `pr:${w.id}`, title: `${w.id} · ${w.execution?.method ?? w.actor}`, closes: w.id, author: w.execution?.method === "delegate" ? "copilot" : avatar(w.actor),
      state: done(w) ? "merged" : "open", checks: w.phase === "failed" ? "failure" : w.passedChecks ? "success" : "pending",
    })),
    runs: arrivals.filter(w => w.queued != null).map(w => ({
      id: `ci:${w.id}`, name: `CI · ${w.id}`, status: w.phase === "failed" ? "failure" :
        ["running", "queued"].includes(w.phase) ? w.phase : "success",
    })),
    people: staff ? staff.map(p => ({
      id: p.id, label: `${p.id} · ${p.title}`, avatar: avatar(p.id), script: "idle",
      ...(houses.find(h => h.id === p.home).type !== "Town Hall" && { home: `house:${p.home}` }),
    })) : state.actors.filter(a => a.repo === repo.id).map(a => ({
      id: a.id, label: a.id, avatar: avatar(a.id),
    })),
    dependencies: [...upstream].map(id => ({
      id: `needs:${id}`, name: id, upstream: name(repos.get(id)),
    })),
  };
}

function visit(id, entity = "") {
  const slot = config.repositories.findIndex(r => r.id === id);
  if (slot < 0) return;
  if (map.viewer.model.name !== name(repos.get(id))) map.viewer.guide(`island:${slot}`);
  else if (map.viewer.el.classList.contains("ccity-overview")) map.viewer.guide("map");
  if (entity && map.viewer.model.byId.has(entity)) map.viewer.guide(`entity:${entity}`);
  portal.value = id;
  render();
}
const link = id => button(id, () => visit(id), "link");
const workLink = w => button(w.id, () => visit(w.repo, w.id), "link");

function start() {
  simulation = town.createPortfolio(original);
  simulation.run(steps);
  read();
  organization.replaceChildren(...options(ids(config.organizations)));
  portal.replaceChildren(...config.repositories.map(r => new Option(name(r), r.id)));
  const game = { game: "town", maxRepos: repos.size, playerActions: false,
    features: { minimap: false, editor: false, npcEditor: false, sessions: false, links: false, sound: false, clover: false } };
  const [home, ...neighbors] = config.repositories.map(repo => ({ data: projection(repo), game }));
  map = town.mount($("city"), {
    ...home, neighbors, id: "portfolio", islands: "map", readOnly: true, playbooks: false,
    navigationButtons: false, counters: [], sound: false, players: false, renderBudget: { minRepos: Math.min(3, repos.size) },
    onAssignment(actor, destination) {
      const repo = config.repositories.find(r => name(r) === destination);
      const task = jobs(repo.id).find(w => ["scheduled", "blocked", "ready"].includes(w.phase));
      if (!task || !access.canWrite(actor, repo.id)) {
        $("status").textContent = !task ? "No assignable work here." : `${actor} needs write access to ${destination}.`;
        return;
      }
      manage(config.organizations.find(o => o.id === repo.org), "work", { ...task, actor });
    },
    onReady(viewer) { viewers.set(viewer.model.name, viewer); },
    onIsland(viewer) {
      portal.value = config.repositories.find(repo => name(repo) === viewer.model.name).id;
      render();
    },
  });
  refreshTeams();
  render();
}
function refreshTeams() {
  const teams = config.teams.filter(t => t.org === organization.value);
  team.replaceChildren(new Option("All teams", ""), ...options(ids(teams), team.value));
}
function refresh(message = "") {
  read();
  // Update the current island last so its shared layout includes every neighbor's changes.
  for (const repo of config.repositories) {
    const viewer = viewers.get(name(repo));
    if (viewer !== map.viewer) viewer.update(projection(repo));
  }
  map.viewer.update(projection(repos.get(portal.value)));
  refreshTeams();
  $("status").textContent = message;
  render();
}

function activity() {
  const rows = state.events.filter(e => !local.checked || e.repo === portal.value).slice(-50).reverse();
  $("activity").replaceChildren(...rows.map(e => {
    const parts = [el("time", `T+${e.time}`), el("strong", e.type), e.actor ?? ""];
    if (e.from) parts.push(link(e.from), "→");
    if (e.repo) parts.push(link(e.repo));
    if (e.work) parts.push(workLink(work.get(e.work)));
    if (e.target) parts.push("→", e.target);
    if (e.id) parts.push(e.kind, e.id, JSON.stringify(e.patch));
    if (e.objective) parts.push(e.objective, `+${e.value} value`);
    if (e.recovery) parts.push(`${e.recovery} recovery`);
    if (e.proposal) parts.push(e.proposal);
    if (e.contract) parts.push(e.contract);
    if (e.method) parts.push(e.method);
    return el("li", bar(...parts));
  }));
  if (!rows.length) $("activity").append(el("li", "No activity yet. Step to advance the simulation."));
}

function staffing(members, card) {
  const { now, people, coverage } = town.portfolioStaffing(state, members);
  if (!people.length) return;
  const table = el("table");
  table.className = "staffing";
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const pad = n => String(n).padStart(2, "0");
  const localTime = p => `${days[p.weekday]} ${pad(Math.floor(p.minute / 60))}:${pad(p.minute % 60)}`;
  const heading = el("tr", el("th", "Local now"));
  const periods = [];
  for (let i = 0; i < coverage.length;) {
    const utc = secondsToUtc(now + i * HOUR);
    const end = Math.min(i + 24 - Number(utc.slice(11, 13)), coverage.length);
    periods.push({ start: i, end, date: utc.slice(0, 10) });
    const day = days[(new Date(utc).getUTCDay() + 6) % 7];
    heading.append(el("th", day, el("br"), utc.slice(8, 10)));
    i = end;
  }
  table.append(el("caption", "Available hours by UTC date · next 168 hours"), el("thead", heading));
  const body = el("tbody");
  for (const p of people) {
    const row = el("tr", el("th", p.id, el("br"), el("small", localTime(p))));
    for (const { start, end, date } of periods) {
      const hours = p.hours.slice(start, end);
      const count = kind => hours.filter(h => h === kind).length;
      const n = count("available");
      const cell = el("td", String(n));
      cell.className = n ? "staffed" : "unstaffed";
      cell.title = `${p.id} · ${date} UTC · ${n} available, ${count("absent")} absent, ${count("rest")} recovery`;
      cell.setAttribute("aria-label", cell.title);
      row.append(cell);
    }
    body.append(row);
  }
  table.append(body);
  const scroll = el("div", table);
  scroll.className = "staffing-scroll";
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", "Weekly staffing calendar");
  const overlap = coverage.filter(n => n === people.length).length;
  const gap = coverage.filter(n => !n).length;
  const next = coverage.findIndex(n => n > 0);
  card(el("h3", `${coverage[0]} of ${people.length} available now`), [
    el("p", `${overlap} h all together · ${gap} h without cover`), scroll,
    el("p", "Includes current leave and recovery, before assignments or meetings. First and last dates may be partial."),
    ...(next > 0 ? [button(`Run to coverage (+${next} h)`, () => { simulation.run(next); refresh(); })] : []),
  ]);
  for (const p of people) {
    const next = p.hours.indexOf("available");
    const start = next < 0 ? null : secondsToUtc(now + next * HOUR);
    card(bar(el("h3", p.id), localTime(p), p.hours[0]), [
      el("p", start ? `Available ${start.slice(0, 10)} ${start.slice(11, 16)} UTC` : "No coverage in the next week"),
      el("p", `Since start: ${p.scheduled} h scheduled · ${p.available} h excluding absences`),
    ]);
  }
}

function render() {
  const org = config.organizations.find(o => o.id === organization.value);
  const group = config.teams.find(t => t.id === team.value);
  const residents = state.enterprise?.houses.filter(h => h.org === org.id).flatMap(h => h.residents) ?? [];
  const members = group ? access.members(group.id) : [...new Set([...org.members, ...residents])];
  const relevant = repo => repo.org === org.id && (!group || repo.owners?.includes(group.id) ||
    group.grants?.[repo.id] || jobs(repo.id).some(w => members.includes(w.actor)));
  const query = filter.value.trim().toLowerCase(), cards = [], labels = new Map();
  const metrics = town.portfolioMetrics(state);
  const byRepo = index(metrics.repositories);
  function card(heading, body, repo = null) {
    const node = el("article", heading, ...body);
    if (repo === portal.value) node.setAttribute("aria-current", "location");
    if (node.textContent.toLowerCase().includes(query)) cards.push(node);
  }
  $("time").textContent = `Slot ${state.time}`;
  if (calendarView) {
    const utc = secondsToUtc(simulationStart(config) + state.time * HOUR);
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(utc).getUTCDay()];
    $("time").textContent = `${day} ${utc.slice(0, 10)} ${utc.slice(11, 16)} UTC`;
    $("monday").hidden = state.time >= 65;
    const count = phase => state.work.filter(w => w.phase === phase).length;
    const rest = state.actors.reduce((sum, a) => sum + (a.compensatoryDue ?? 0), 0);
    const requests = state.work.filter(w => w.activity === "discover" && entered(w) && !w.execution).length;
    $("backlog").textContent = `${count("review")} in review · ${count("queued")} queued for CI · ${count("failed")} failed · ` +
      `${requests} unanswered customer requests · ${rest} h recovery due · ${state.pools[0].spent} credits spent`;
  }
  $("totals").textContent = `${state.delivered.length}/${config.objectives.length} objectives · ${simulation.report().value} value`;
  $("heading").textContent = `${org.id} / ${layer.selectedOptions[0].text}`;
  const edit = (kind, row, label) => button(label, () => manage(org, kind, row));
  $("create").onclick = () => manage(org, "team", null);
  const incident = new Set(state.work.filter(w => w.incident && entered(w) && !done(w)).map(w => w.id));
  for (const id of incident) for (const w of state.work) if (w.needs?.includes(id)) incident.add(w.id);
  for (const repo of config.repositories.filter(relevant)) {
    const rows = jobs(repo.id).filter(w => !calendarView || entered(w)), open = rows.filter(w => !done(w)), pending = rows.filter(w => w.phase === "review");
    const waiting = rows.flatMap(needs).filter(w => !done(w));
    const here = state.actors.filter(a => a.repo === repo.id);
    const teams = config.teams.filter(t => t.grants?.[repo.id]);
    const measures = byRepo.get(repo.id);
    const workflows = config.workflows.filter(f => f.org === org.id && (!f.repositories || f.repositories.includes(repo.id)));
    const affected = rows.filter(w => incident.has(w.id));
    labels.set(repo.id, {
      houses: `${state.enterprise?.houses.filter(h => h.open && h.repositories.includes(repo.id)).length} houses`,
      funding: `${open.length} pending`,
      work: `${open.length} unfinished`, dependencies: `${waiting.length} unmet`, reviews: `${pending.length} in review`,
      people: `${here.length} here`, teams: `${teams.length} grants`,
      staffing: `${pending.length} in review`,
      resources: `${rows.filter(w => w.phase === "queued").length} queued`,
      knowledge: `${measures.experts} contributors`,
      communication: `${measures.handoffs} handoffs`,
      automation: `${workflows.length} workflows`,
      incidents: `${affected.length} affected`,
      objectives: `${config.objectives.filter(o => needs(o).some(w => w.repo === repo.id)).length} objectives`,
    }[layer.value]);
    if (layer.value === "knowledge") card(el("h3", link(repo.id)), [
      el("p", measures.concentration == null ? "No practice yet" :
        `Largest share: ${Math.round(measures.concentration * 100)}% · ${measures.experts} active contributors`),
      ...state.actors.flatMap(a => a.local.filter(r => r.id === repo.id).map(r => bar(a.id, `${r.spent} slots`))),
    ], repo.id);
    if (layer.value === "communication") card(el("h3", link(repo.id)), [
      el("p", `${measures.handoffs} handoffs · ${measures.review} review wait slots`),
      ...state.events.filter(e => e.repo === repo.id && ["notify", "handoff", "transfer", "publish", "read"].includes(e.type))
        .map(e => bar(e.type, e.previous ?? e.work, "→", e.target ?? e.actor, e.channel ?? "")),
    ], repo.id);
    if (layer.value === "automation") card(el("h3", link(repo.id)), [
      el("p", `${measures.credits.toFixed(2)} AI credits`),
      ...workflows.map(f => bar(f.id, f.actor, f.suspended ? "Suspended" : `Available from slot ${f.at ?? 0}`)),
    ], repo.id);
    if (layer.value === "incidents") card(el("h3", link(repo.id)), [
      el("p", `${affected.length} items on an open incident path`), ...affected.map(workLink),
    ], repo.id);
    if (!["work", "dependencies", "reviews"].includes(layer.value)) continue;
    const title = bar(el("h3", link(repo.id)), edit("repository", repo, "Settings"));
    const details = [];
    if (layer.value === "reviews") {
      details.push(el("p", `Code owners: ${list(repo.owners)} · ${repo.approvals ?? 0} repository approvals`));
    }
    const entries = el("ul");
    for (const w of rows) {
      if (calendarView && layer.value === "reviews" && w.queued == null) continue;
      const line = bar(workLink(w), el("small", w.phase));
      const item = el("li", line);
      if (layer.value === "work") {
        line.append(el("span", w.actor), el("span", `${w.remaining}/${w.effort} effort left`));
        if (["scheduled", "blocked", "ready"].includes(w.phase) && !w.execution) line.append(edit("work", w, "Assign"));
        if (w.activity) item.append(bar(w.house, w.activity, w.execution?.method ?? "Awaiting choice", w.execution?.stage ?? ""));
        if (w.blocked || w.waiting || w.queue || w.reviewWait) {
          item.append(el("p", `Wait in slots: dependencies ${w.blocked} · staffing ${w.waiting} · CI ${w.queue} · review ${w.reviewWait}`));
        }
      } else if (layer.value === "dependencies") {
        if (!w.needs?.length) continue;
        for (const n of needs(w)) item.append(bar("Needs", link(n.repo), "/", workLink(n), n.phase));
      } else {
        line.append(`${w.approvals.length}/${access.required(w)} approvals`);
        item.append(el("p", `Reviewers: ${list(w.reviewers)} · Approved: ${list(w.approvals)}`));
      }
      entries.append(item);
    }
    if (entries.childElementCount) card(title, [...details, entries], repo.id);
  }
  if (layer.value === "staffing") {
    staffing(members, card);
  } else if (layer.value === "houses") {
    const { profiles, houses } = state.enterprise;
    for (const h of houses.filter(h => h.open && h.org === org.id && (!group || h.residents.some(id => members.includes(id))))) {
      const location = h.type === "Town Hall" ? "branch" : `house:${h.id}`;
      card(bar(el("h3", h.type), button("Locate", () => visit(h.repositories[0], location))), [
        el("p", `${h.neighborhood} · ${h.id} · Lead: ${h.lead ?? "Vacant"}`),
        bar(`${h.residents.length}/${h.capacity} staff`, `${h.completed} complete`, `${h.incoming.length} pending`),
        ...profiles.filter(p => h.residents.includes(p.id)).map(p =>
          bar(el("strong", p.id), p.title, p.onboarding ? `Onboarding: ${p.onboarding}` : "", p.spent ? `${p.spent} AIC` : "")),
        bar("Serves", ...h.repositories.map(link)),
        ...(h.incoming.length ? [bar("Work", ...h.incoming.map(id => workLink(work.get(id))))] : []),
        ...(h.commitments.length ? [bar("Contracts", list(h.commitments))] : []),
      ]);
    }
  } else if (layer.value === "funding") {
    const { centers, decisions, contracts } = state.enterprise;
    for (const c of centers.filter(c => c.org === org.id)) {
      card(el("h3", `${c.unit} / ${c.id}`), [
        el("p", `Period ${c.periods.length + 1} · ${c.funding} authorized · ${c.committed} committed · ${c.actual} spent · ${c.remaining} left`),
        bar(`${c.available} trained`, `${c.staff}/${c.headcount} staffed`, `${c.revenue} recurring revenue received`),
        ...Object.entries(c.costs).map(([name, cost]) => bar(name, String(cost))),
        ...contracts.filter(r => r.center === c.id).map(r => bar(r.customer, r.active ? "Active" : "Lost", `Delivery due T+${r.due}`)),
      ]);
    }
    for (const r of config.enterprise.proposals.filter(r => state.enterprise.houses.some(h => h.id === r.house && h.org === org.id))) {
      const d = decisions.find(d => d.id === r.id);
      const choose = () => {
        try {
          simulation.command({ by: r.by, org: org.id, kind: "enterprise", id: r.id });
          refresh(`Requested ${r.id}. Step to review.`);
        } catch (error) { $("status").textContent = error.message; }
      };
      card(bar(el("h3", r.id), d?.status ?? "Awaiting report"), [
        bar(r.kind, r.house, r.to ? `→ ${r.to}` : "", r.by, d?.reason ?? ""),
        ...(d?.discussion ? [bar("Votes", ...d.discussion.ballots.map(b => `${b.author}: ${b.choice}`))] : []),
        ...(!d ? [button(`Request as ${r.by}`, choose)] : []),
      ]);
    }
  } else if (layer.value === "teams") {
    for (const t of config.teams.filter(t => t.org === org.id && (!group || t === group))) {
      const grants = Object.entries(t.grants ?? {}).map(([id, role]) => bar(link(id), role));
      card(bar(el("h3", t.id), edit("team", t, "Edit team")), [
        el("p", `Parent: ${t.parent ?? "None"} · Members: ${list(access.members(t.id))}`), ...grants,
      ]);
    }
  } else if (layer.value === "people") {
    for (const a of state.actors.filter(a => members.includes(a.id))) {
      const person = actors.get(a.id);
      const location = a.repo ? button(a.repo, () => visit(a.repo, a.id), "link") : "No repository yet";
      const profile = state.enterprise?.profiles.find(p => p.id === a.id);
      card(bar(el("h3", a.id), org.members.includes(a.id) ? edit("actor", person, "Staffing") : "Outside collaborator"), [
        ...(profile ? [bar(profile.title, profile.home), el("p", `Reports to: ${list(profile.reportsTo)} · Also serves: ${list(profile.affiliations)}`),
          bar(`${profile.coordination} coordination slots`, `${profile.verification} verification slots`, `${profile.spent}/${profile.budget} AIC`)] : []),
        bar(location, person.strategy ?? "priority", list(person.skills)),
        ...(a.afterHours ? [el("p", `${a.afterHours} h after hours · ${a.compensatoryDue ?? 0} h recovery due · ${a.compensatoryTaken ?? 0} h taken`)] : []),
        el("p", `${a.spent} slots · ${a.switches} switches · ${a.lost} lost to recovery · ${Math.round(100 * a.motivation)}% motivation`),
        ...a.local.map(row => bar(link(row.id), `${row.spent} slots · ${row.reviews} reviews`)),
      ], a.repo);
    }
  } else if (layer.value === "resources") {
    const pool = state.pools.find(p => p.id === org.id);
    card(bar(el("h3", org.id), edit("organization", org, "Manage capacity")), [
      el("p", `${pool.busy}/${org.runners ?? 1} runners busy · ${pool.wait} queue slots · ${pool.spent}/${org.credits ?? 0} credits spent`),
      ...config.repositories.filter(relevant).map(repo => {
        const queue = jobs(repo.id).filter(w => ["running", "queued"].includes(w.phase));
        return bar(link(repo.id), queue.map(w => `${w.id} ${w.phase}`).join(", ") || "Idle");
      }),
    ]);
  } else if (layer.value === "objectives") {
    for (const o of config.objectives.filter(o => needs(o).some(w => relevant(repos.get(w.repo))))) {
      card(bar(el("h3", o.id), `${o.value} value · ${state.delivered.includes(o.id) ? "Delivered" : "Pending"}`),
        needs(o).map(w => bar(link(w.repo), "/", workLink(w), w.phase)));
    }
  }
  for (const label of document.querySelectorAll("#city [data-island]")) {
    const id = config.repositories[Number(label.getAttribute("data-island"))].id;
    label.setAttribute("data-layer", labels.get(id) ?? "Outside filter");
  }
  $("results").replaceChildren(...(cards.length ? cards : [el("p", "No matches for this layer and filter.")]));
  activity();
}

function manage(org, kind, row) {
  const fields = $("fields"), repositories = config.repositories.filter(r => r.org === org.id);
  fields.replaceChildren();
  $("error").textContent = "";
  $("edit-title").textContent = row ? `Manage ${kind} · ${row.id}` : "New team";
  function pick(title, values, value) {
    const input = document.createElement("select");
    input.append(...options(values, value));
    fields.append(el("label", title, input));
    return input;
  }
  function number(label, value) {
    const input = document.createElement("input");
    Object.assign(input, { type: "number", min: 0, value, required: true });
    fields.append(el("label", label, input));
    return input;
  }
  function checks(title, values, existing = []) {
    const group = el("fieldset", el("legend", title));
    const boxes = values.map(value => {
      const input = document.createElement("input");
      Object.assign(input, { type: "checkbox", value, checked: existing.includes(value) });
      group.append(el("label", input, value));
      return input;
    });
    fields.append(group);
    return () => boxes.filter(box => box.checked).map(box => box.value);
  }
  const owner = pick("Act as organization owner", org.owners, org.owners[0]);
  const transition = kind === "team" || kind === "actor" ? number("Transition time (slots)", 0) : null;
  let patch;
  const teamName = document.createElement("input");
  if (kind === "team") {
    if (!row) {
      Object.assign(teamName, { required: true, pattern: "[a-zA-Z0-9][a-zA-Z0-9._\\-]*", maxLength: 64 });
      fields.append(el("label", "Team name", teamName));
    }
    const parent = pick("Parent team", ["", ...ids(config.teams.filter(t => t.org === org.id && t !== row))], row?.parent);
    const members = checks("Direct members", org.members, row?.members);
    const roles = ["none", "read", "triage", "write", "maintain", "admin"];
    const grants = repositories.map(r => [r.id, pick(`${r.id} role`, roles, row?.grants?.[r.id])]);
    patch = () => ({ members: members(), parent: parent.value || null,
      grants: Object.fromEntries(grants.filter(([, control]) => control.value !== "none").map(([id, control]) => [id, control.value])) });
  } else if (kind === "organization") {
    const runners = number("Shared runners", row.runners ?? 1), credits = number("Credit budget", row.credits ?? 0);
    patch = () => ({ runners: runners.valueAsNumber, credits: credits.valueAsNumber });
  } else if (kind === "repository") {
    const approvals = number("Required approvals", row.approvals ?? 0);
    const owners = checks("Code owner teams", ids(config.teams.filter(t => t.org === org.id)), row.owners);
    fields.append(el("p", "Organization rules and code owners may require more approvals."));
    patch = () => ({ approvals: approvals.valueAsNumber, owners: owners() });
  } else if (kind === "actor") {
    const strategy = pick("Scheduling strategy", ["priority", "round-robin", "fixed", "deadline", "expertise",
      "dedicated", "rotation", "demand", "reputation"], row.strategy);
    const focus = number("Minimum focus (slots)", row.focus ?? 0);
    fields.append(el("p", "Fixed scheduling requires a positive allocation for each repository this person should work on."));
    const shares = repositories.map(r => [r.id, number(`${r.id} allocation`, row.allocation?.[r.id] ?? 0)]);
    patch = () => ({ strategy: strategy.value, focus: focus.valueAsNumber,
      allocation: Object.fromEntries(shares.map(([id, control]) => [id, control.valueAsNumber])) });
  } else {
    const actor = pick("Assignee", org.members, row.actor);
    const role = el("p");
    const describe = () => {
      const gate = row.activity && !town.enterprise.activities[row.activity].pull ? "read" : "write";
      role.textContent = `Effective role on ${row.repo}: ${access.role(actor.value, row.repo)}. Work requires ${gate} access.`;
    };
    actor.onchange = describe;
    describe();
    fields.append(role);
    const priority = number("Priority", row.priority ?? 0);
    const reviewers = checks("Requested reviewers", org.members, row.reviewers);
    patch = () => ({ actor: actor.value, candidates: [], team: null, onCall: null,
      priority: priority.valueAsNumber, reviewers: reviewers() });
  }
  form.onsubmit = event => {
    event.preventDefault();
    const id = row?.id ?? teamName.value;
    try {
      if (!row && config.teams.some(t => t.id === id)) throw new Error("A team with that name already exists.");
      simulation.command({ by: owner.value, org: org.id, kind, id, patch: patch(), transition: transition?.valueAsNumber ?? 0 });
    } catch (error) {
      $("error").textContent = error.message;
      return;
    }
    dialog.close();
    if (!row) {
      layer.value = "teams";
      team.value = filter.value = "";
    }
    refresh(`Saved ${kind} ${id} as ${owner.value} at slot ${state.time}.`);
  };
  dialog.showModal();
}

$("cancel").onclick = () => dialog.close();
$("step").onclick = () => { simulation.step(); refresh(); };
$("advance").onclick = () => { simulation.run(10); refresh(); };
$("reset").onclick = () => {
  simulation = town.createPortfolio(original);
  team.value = filter.value = "";
  refresh("Restarted with the original settings.");
};
$("overview").onclick = () => {
  if (!map.viewer.el.classList.contains("ccity-overview")) map.viewer.guide("map");
  else map.viewer.fit();
};
portal.onchange = () => visit(portal.value);
organization.onchange = () => { refreshTeams(); render(); };
local.onchange = activity;
layer.onchange = team.onchange = filter.oninput = render;
start();
