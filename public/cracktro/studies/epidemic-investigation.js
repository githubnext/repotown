import { elements } from "../../engine/modules/dom.js";
import { epidemicPair } from "../../engine/modules/ecosystem/phishing-epidemic.js";
import { traceProvenance } from "../../engine/modules/provenance.js";

const headings = ["Ground truth", "Individual awareness", "Collective awareness", "Response"];
const clock = at => `D${1 + Math.floor(at / 1440)} ${String(Math.floor(at / 60) % 24).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
function lane(e) {
  if (["interaction", "customer-exposure"].includes(e.type)) return 0;
  if (["report", "sufficient", "triage", "recognized", "team-lesson"].includes(e.type)) return 2;
  if (["verify-request", "inspection", "warning", "contain", "correction", "feedback"].includes(e.type)) return 3;
  return 1;
}

export function district(rows, config) {
  const reviewed = new Set(rows.filter(e => e.type === "triage").flatMap(e => e.parents));
  const reports = rows.filter(e => e.type === "report");
  const items = reports.filter(e => !reviewed.has(e.id)).map(e => ({ id: String(e.id), title: `${e.actor} · ${clock(e.at)}` }));
  const people = new Map(), teams = new Map();
  function include(id, repo, champion) {
    if (people.has(id)) return;
    const home = `house:${repo}`;
    teams.set(home, { id: home, name: repo, type: "Engineering House", neighborhood: "Engineering" });
    const reporting = reports.some(r => r.actor === id);
    const role = champion ? "Champion" : reporting ? "Reporter" : "Employee";
    people.set(id, { id, label: `${role} · ${id}`, avatar: champion ? "pip" : reporting ? "mona" : "patch",
      home, script: "idle" });
  }
  for (const e of rows) {
    if (["encounter", "received", "corrected"].includes(e.type)) include(e.actor, e.repo, e.champion);
    if (e.type === "testimony") include(e.recipient, e.recipientRepo, e.recipientChampion);
  }
  for (let i = 1; i <= (config.responders ?? 1); i++) {
    const id = `responder-${i}`;
    people.set(id, { id, label: `Responder ${i}`, avatar: "ducky", home: "house:desk", script: "idle" });
  }
  const has = type => rows.some(e => e.type === type);
  return { name: "port/anchor", host: false, people: [...people.values()],
    issues: [{ id: "contacts", title: "Interaction witnesses" }],
    queues: [{ id: "reports", name: "Report inbox", items }],
    houses: [
      ...teams.values(),
      { id: "house:desk", type: "Security Office", name: "Investigation desk", neighborhood: "Governance", active: has("verify-request") && !has("inspection") },
      { id: "house:warning", type: "Reliability Center", name: "Warning station", neighborhood: "Governance", active: has("warning") && !has("correction") },
    ],
    advisories: [{ id: "hold", title: "Scoped containment", state: has("contain") ? "published" : "draft" }] };
}

export async function investigate(RepoTown, container, trial) {
  const pair = epidemicPair(trial.seed, trial.config);
  for (let i = 0; i < trial.steps; i++) pair.advance();
  const h = elements(container.ownerDocument);
  document.body.classList.remove("town");
  const city = h("div", { class: "district" }), details = h("article", { "aria-live": "polite" });
  const body = h("tbody"), summary = h("p"), time = h("output");
  const twin = h("select", { "aria-label": "Enterprise", onchange: () => load(subject.value) },
    h("option", { value: "mixed" }, "Mixed traffic"), h("option", { value: "benign" }, "Benign twin"));
  const subject = h("select", { "aria-label": "Case", onchange: () => reset() });
  const slider = h("input", { type: "range", step: 15, "aria-label": "Evidence cutoff", oninput: render });
  const reveal = h("input", { type: "checkbox", onchange: render });
  const all = h("input", { type: "checkbox", onchange: render });
  const residents = h("select", { "aria-label": "Find resident or tile", onchange() {
    viewer.select(residents.value || null);
  } });
  const scroll = h("div", { class: "scroll" }, h("table", { class: "evidence", "aria-label": "Synchronized timelines" },
    h("thead", {}, h("tr", {}, ["Time", ...headings].map(name => h("th", { scope: "col" }, name)))), body));
  container.append(h("h1", {}, "Who knew in time?"),
    h("p", {}, "Follow a report from the inbox to containment. Select a tile or resident to inspect their part in this case."),
    h("div", { class: "actions" }, twin, subject, residents, slider, time, h("label", {}, reveal, " Reveal truth"),
      h("label", {}, all, " All events")),
    h("div", { class: "investigation" }, city, details), summary, scroll);
  let snapshot, events, visible, viewer, selected;
  function load(previous) {
    snapshot = pair.investigation(twin.value);
    subject.replaceChildren(...snapshot.cases.map(c => h("option", { value: c.subject }, c.subject)));
    subject.value = previous || snapshot.events.find(e => e.type === "recognized")?.subject || snapshot.cases[0].subject;
    reset(previous ? slider.value : undefined);
  }
  function reset(cutoff, target) {
    viewer?.select(null);
    selected = target;
    events = snapshot.events.filter(e => e.subject === subject.value);
    slider.min = events[0].at;
    slider.max = Math.min(snapshot.cutoff, Math.max(events.at(-1).at + 780, Number(cutoff ?? 0)));
    slider.value = cutoff ?? slider.max;
    render();
  }
  const label = e => [e.type, e.actor, e.channel, e.finding, e.recipient && `→ ${e.recipient}`,
    e.type === "testimony" && (e.concern ? "sent concern" : "sent reassurance"), e.champion && "champion",
    e.type === "questioned" && (e.independent ? "independent" : "peer signal"),
    e.type === "report" && (e.independent ? "first-hand" : "hearsay"), e.duplicate && "same origin"].filter(Boolean).join(" · ");
  function link(e) {
    return h("button", { "aria-pressed": String(e === selected), onclick() {
      if (e.subject !== subject.value) {
        subject.value = e.subject;
        reset(slider.value, e);
      } else {
        viewer.select(null);
        inspect(e);
      }
    } }, label(e), e.id ? ` · #${e.id}` : "");
  }
  function inspect(e) {
    selected = e;
    timeline();
    if (!e) {
      details.replaceChildren(h("h2", {}, "No evidence yet"), h("p", {}, "Advance the cutoff to follow this case."));
      return;
    }
    const rows = snapshot.events.filter(r => r.at <= Number(slider.value));
    const causes = rows.filter(r => e.parents.includes(r.id) || e.correlated?.includes(r.id));
    const effects = e.id ? traceProvenance(rows, e.id, "forward").filter(r => r.parents.includes(e.id)) : [];
    if (e.stoppedBy && e.end <= Number(slider.value)) effects.push(rows[e.stoppedBy - 1]);
    const facts = ["repo", "confidence", "vigilance", "fatigue", "trust", "load", "conflicting", "users"]
      .filter(k => e[k] != null).map(k => `${k}: ${typeof e[k] === "number" ? +e[k].toFixed(2) : e[k]}`);
    if (e.type === "encounter") facts.push(`Suspicious cue: ${e.cue ? "yes" : "no"}`);
    if (e.type === "testimony") {
      const interpretation = e.strength > .5 ? "concern" : e.strength < .5 ? "reassurance" : "uncertain";
      facts.push(`Interpreted as ${interpretation} (concern strength: ${e.strength.toFixed(3)})`);
    }
    if (e.end) facts.push(e.end <= Number(slider.value) ? `ended ${clock(e.end)}` : "ongoing at cutoff");
    details.replaceChildren(h("small", {}, `${clock(e.at)} · ${e.subject}`), h("h2", {}, label(e)),
      h("p", {}, facts.join(" · ")), h("h3", {}, "Causes & shared origins"), ...causes.map(link),
      !causes.length ? "No earlier evidence" : "", h("h3", {}, "Next consequences"), ...effects.map(link),
      ...visible.filter(r => r.type === "customer-exposure" && r.parents.includes(e.id)).map(link));
    details.scrollTop = 0;
  }
  function timeline() {
    const moments = new Map();
    for (const e of visible) {
      if (!all.checked && e !== selected && lane(e) === 1 && !["acted", "testimony", "questioned"].includes(e.type)) continue;
      if (!all.checked && e.type === "interaction" && moments.size && e !== selected) continue;
      if (!moments.has(e.at)) moments.set(e.at, headings.map(() => []));
      moments.get(e.at)[lane(e)].push(link(e));
    }
    body.replaceChildren(...Array.from(moments, ([at, cells]) => h("tr", {}, h("td", {}, clock(at)), cells.map(c => h("td", {}, c)))));
  }
  function render() {
    const at = Number(slider.value);
    time.textContent = clock(at);
    const rows = events.filter(e => e.at <= at);
    const truth = snapshot.cases.find(c => c.subject === subject.value).incident;
    visible = rows.concat(reveal.checked ? snapshot.impacts.filter(e => e.subject === subject.value && e.at <= at) : [])
      .sort((a, b) => a.at - b.at);
    const data = district(rows, trial.config);
    const places = [...data.queues, ...data.houses, ...data.issues, ...data.advisories, ...data.people];
    const entityId = residents.value;
    residents.replaceChildren(h("option", { value: "" }, "Find resident or tile"),
      ...places.map(e => h("option", { value: e.id }, e.label ?? e.name ?? e.title)));
    if (!viewer) {
      window.town = RepoTown.mount(city, { id: "town", data, game: { game: "town", seed: trial.seed },
        readOnly: true, playbooks: false, players: false, minimap: false, navigationButtons: false, islands: false,
        inset: { top: 48, bottom: 48 }, onSelect(entity) {
          residents.value = entity?.id ?? "";
          if (!entity) return;
          const types = { contacts: ["encounter"], reports: ["report"], "house:desk": ["triage", "inspection"],
            "house:warning": ["warning", "correction"], hold: ["contain"] };
          inspect(visible.findLast(e => types[entity.id]?.includes(e.type) || e.actor === entity.id ||
            e.recipient === entity.id || `house:${e.repo}` === entity.id || `house:${e.recipientRepo}` === entity.id));
        } });
      viewer = window.town.viewer;
    } else viewer.update(data);
    if (viewer.timeTravel) RepoTown.advanceTime("town", { game: 3 });
    viewer.setLighting("day");
    viewer.fitEntities(["contacts", "reports", "hold", ...data.houses.map(e => e.id)]);
    const people = type => new Set(rows.filter(e => e.type === type).map(e => e.actor)).size;
    summary.textContent = [reveal.checked ? truth ? "Incident" : "Benign" : "Truth hidden",
      `${rows.filter(e => e.type === "report").length} reports`, `${people("received")} warned`, `${people("understood")} understood`,
      `${people("acted")} acted`, rows.some(e => e.type === "contain") ? "Contained" : "Not contained"].join(" · ");
    if (places.some(e => e.id === entityId)) viewer.select(entityId);
    else if (visible.includes(selected)) inspect(selected);
    else inspect(rows.find(e => e.type === "recognized") ?? rows.find(e => e.type === "report") ?? rows[0]);
  }
  load();
  await window.town.viewer.ui.ready;
}
