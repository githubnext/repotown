import recipe from "./cracktro/studies/monoculture.json" with { type: "json" };
import { monocultureConfig } from "./engine/modules/ecosystem/monoculture.js";
import { concentration, coverage, overlap, portfolioAt, roles } from "./engine/modules/technology.js";
import { groupEpisodes } from "./engine/modules/related.js";
import { createInvestigation } from "./engine/modules/investigation.js";

const el = id => document.getElementById(id);
const form = /** @type {HTMLFormElement} */ (el("policy"));
const week = /** @type {HTMLInputElement} */ (el("week"));
const layer = /** @type {HTMLSelectElement} */ (el("layer"));
const claim = /** @type {HTMLSelectElement} */ (el("claim"));
const commit = /** @type {HTMLButtonElement} */ (el("commit"));
const params = new URLSearchParams(location.search), seed = Number(params.get("seed") ?? 7);
const weeks = Number(params.get("days") ?? recipe.steps);
const main = document.querySelector("main");
const fmt = n => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
let current, baseline, reference, selected, worker, desk;

function node(tag, text) {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}

function overlay(sites, hit) {
  const key = layer.value, effective = key === "effective";
  const value = (site, role) => key === "org" ? site.org : site.assignments[role][key];
  const counts = new Map();
  let top;
  if (effective) {
    el("focus").textContent = "Review, test and security show distinct coverage together; outer roles show overlap with review.";
  } else {
    for (const site of sites) for (const role of roles.slice(1, 4)) {
      const id = value(site, role);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    top = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a))[0];
    el("focus").textContent = `${top} supplies ${counts.get(top)} of ${sites.length * 3} checks · Concentration ${fmt(concentration([...counts.values()]).hhi)} (1 = one source)`;
  }
  el("map").replaceChildren(...sites.map(site => {
    const row = document.createElement("tr"), name = document.createElement("th");
    const button = node("button", `${hit.includes(site.repo) ? "! " : ""}${site.repo}`);
    button.onclick = () => {
      selected = site.repo;
      render();
      el("map").querySelector("tr[aria-current]").querySelector("button").focus();
    };
    if (site.repo === selected) row.setAttribute("aria-current", "true");
    name.append(button);
    row.append(name);
    const a = site.assignments;
    for (const role of roles) {
      if (effective && ["test", "security"].includes(role)) continue;
      const label = !effective ? value(site, role) : role === "review" ?
        `${fmt(coverage([a.review, a.test, a.security]))} of 3` : `${fmt(100 * overlap(a[role], a.review))}%`;
      const cell = node("td", label);
      if (effective && role === "review") cell.setAttribute("colspan", "3");
      if (!effective && value(site, role) === top) cell.className = "shared";
      row.append(cell);
    }
    return row;
  }));
}

function investigate(at) {
  const { events } = current;
  const checks = events.filter(e => e.at === at && e.type === "verification").map(e => {
    const { dataset, version, knowledge, pool } = events[e.materials[0] - 1].dependencies;
    return { id: e.id, at, repo: e.repo, org: e.org, source: "checks", subject: e.subject, role: e.role,
      dataset, version, knowledge, pool, judgment: e.judgment };
  });
  const local = checks.filter(c => c.repo === selected);
  const { episodes } = groupEpisodes(local.length, local.map(c => ({ episode: c.subject,
    source: c.dataset, target: c.id, from: c.dataset, to: `${c.role} · ${c.version} · ${c.pool} · ${c.judgment}`, trait: "evidence" })));
  el("repo").textContent = selected;
  el("receipt").textContent = local.length ? `Week ${at} · ${local.length} automatic judgments. Follow each input to its check.` :
    "No automated verification receipts here this week.";
  el("links").replaceChildren(...episodes.flat().map(edge => node("li", `${edge.from} → ${edge.to}`)));
  el("memory").textContent = local.length ? `Knowledge at review: ${local[0].knowledge}` : "";
  commit.disabled = !checks.length;
  el("finding").textContent = "";
  desk = createInvestigation({ events: checks, policy: {}, seed, start: at, attention: checks.length,
    receipt: c => ({ type: c.role, subject: c.subject, origin: c.dataset, inputs: [c.dataset], outputs: [] }),
    grade({ evidence }) {
      const counts = new Map();
      for (const e of evidence) counts.set(e.origin, (counts.get(e.origin) ?? 0) + 1);
      return { largest: Math.max(...counts.values()), total: evidence.length };
    } }).desk;
  for (let i = 0; i < checks.length; i += 48) desk.act({ action: "query", source: "checks" });
  const history = events.filter(e => e.at <= at && e.repo === selected &&
    ["adopted", "upgraded", "migrated", "lost", "observed", "recovery"].includes(e.type))
    .map(e => ({ week: e.at, text: `${e.type} · ${e.practice ?? e.subject} ${e.result ?? ""}` }));
  for (const d of current.decisions) if (d.day <= at && d.key === selected)
    history.push({ week: d.day, text: `${d.outcome} · ${d.reason}${d.due ? ` · due week ${d.due}` : ""}` });
  el("history").replaceChildren(...history.sort((a, b) => b.week - a.week).map(e => node("li", `Week ${e.week} · ${e.text}`)));
  if (!history.length) el("history").append(node("li", "No orders or lesson receipts yet for this repository."));
}

function render() {
  const at = week.valueAsNumber, index = at - 1;
  const sites = portfolioAt(current.events, at);
  selected ??= sites[0].repo;
  el("clock").textContent = `Week ${at} / ${weeks}`;
  overlay(sites, current.path[index].affected);
  investigate(at);
  const plans = [current, baseline];
  const rows = plans.map(plan => ({ ...plan.path[index], ...plan.rows[index], weekly: plan.path[index].loss }));
  const labels = { efficiency: "Changes / 100 operating credits", spent: "Total credits", delivered: "Delivered",
    backlog: "Waiting", effective: "Effective checks / 3", weekly: "Loss this week", loss: "Total loss",
    peakLoss: "Worst week", shortfall: "Tail loss", open: "Unresolved" };
  el("stats").replaceChildren(...Object.entries(labels).map(([key, label]) => {
    const tr = document.createElement("tr");
    tr.append(node("th", label), ...rows.map(r => node("td", r[key] < 0 ? "—" : fmt(r[key]))));
    return tr;
  }));
  const high = Math.max(1, ...plans.flatMap(p => p.path.slice(0, at).map(w => w.loss)));
  el("strip").setAttribute("aria-label", `Weekly loss through week ${at}. Current ${rows[0].weekly}, reference ${rows[1].weekly}.`);
  el("strip").replaceChildren(...current.path.slice(0, at).map((w, i) => {
    const mark = document.createElement("i");
    mark.style.setProperty("--now", `${100 * w.loss / high}%`);
    mark.style.setProperty("--base", `${100 * baseline.path[i].loss / high}%`);
    mark.title = `Week ${w.week}: ${w.loss} / ${baseline.path[i].loss}`;
    if (i === index) mark.setAttribute("aria-current", "true");
    return mark;
  }));
}

function failed(message) {
  el("status").textContent = "";
  el("error").textContent = message;
  worker?.terminate();
}

function replay(input) {
  worker?.terminate();
  main.hidden = true;
  el("status").textContent = "Replaying the synthetic enterprise…";
  worker = new Worker("./monoculture-worker.js", { type: "module" });
  worker.onerror = e => failed(e.message);
  worker.onmessage = ({ data }) => {
    if (data.error) return failed(data.error);
    ({ current, baseline } = data);
    el("status").textContent = "";
    main.hidden = false;
    render();
    worker.terminate();
  };
  worker.postMessage({ seed, weeks, input, reference });
}

commit.onclick = () => {
  desk.commit();
  const { largest, total } = desk.reveal();
  const right = (claim.value === "Yes") === (largest * 2 > total);
  el("finding").textContent = `${right ? "Correct." : "Not this time."} One dataset supplied ${largest} of ${total} judgments. Shared input is a lead, not proof of the cause.`;
  commit.disabled = true;
};
week.oninput = layer.onchange = render;
el("peak").onclick = () => {
  const worst = baseline.path.reduce((a, b) => a.loss >= b.loss ? a : b);
  week.valueAsNumber = worst.week;
  selected = worst.affected[0];
  render();
};
el("end").onclick = () => { week.valueAsNumber = weeks; render(); };
form.onsubmit = e => {
  e.preventDefault();
  const plan = { ...reference };
  for (const [key, value] of new FormData(form)) plan[key] = typeof plan[key] === "number" ? Number(value) : value;
  replay(plan);
};

try {
  reference = monocultureConfig(params.has("policy") ? JSON.parse(params.get("policy")) : recipe.arms[recipe.reference]);
  for (const select of form.querySelectorAll("select")) select.value = String(reference[select.name]);
  week.max = String(weeks);
  week.valueAsNumber = weeks;
  el("budget").textContent = `Synthetic seed ${seed} · ${reference.size * reference.budget} credits each week. Unspent credits expire.`;
  el("legend").textContent = `Bars: your plan. Line: original ${reference.stacks}-stack plan with ${reference.evidence ? "separate sources" : "shared evidence"}.`;
  replay(reference);
} catch (error) { failed(error.message); }
