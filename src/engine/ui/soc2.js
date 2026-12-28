import { DAY } from "../economy.js";
import { checkTown } from "../soc2.js";
import { activityClock } from "./activity.js";

const interval = DAY / 4;

export function soc2Monitor(world, readEpisodes) {
  let report, episodes, repo;
  function due() {
    return !report || world.time < report.at || world.time - report.at >= interval - 1e-9 ||
      world.model.name !== repo || readEpisodes?.() !== episodes;
  }
  function scan() {
    const at = world.time;
    repo = world.model.name;
    episodes = readEpisodes?.();
    try {
      const { counts, findings, population } = checkTown(world.model, episodes);
      const count = (n, name) => `${n} ${name}${n === 1 ? "" : "s"}`;
      const summary = `${count(counts.violation, "policy exception")} · ${count(counts.gap, "evidence gap")} · ${counts.supported} supported`;
      report = { at, summary, findings, population, state: counts.violation ? "review" : counts.gap ? "unknown" : "clear" };
    } catch (error) {
      report = { at, state: "unknown", summary: `Check failed: ${error.message}`, findings: [], population: [] };
    }
    return report;
  }
  return { due, scan, get report() { return report; } };
}

function observation({ rule, evidence: row, path }) {
  switch (rule) {
    case "checks": return `Checks at merge unknown · snapshot: ${row.checks || "not recorded"}`;
    case "approval": return `Approval at merge unknown · snapshot: ${row.review === "changes" ? "changes requested" : row.review || "not recorded"}`;
    case "separation": return "Independent reviewer not established";
    case "privilege": return row.job === null ? "Job permissions not collected" : `${row.job} · ${row.permissions?.join(", ") ?? "permissions unknown"}`;
    case "reentry": return path[0].source === null ? "Declared dispatch loop" : "Observed return path";
    case "coverage": return row.ref === "no-observations" ? "No in-scope observations" : row.ref.replace("episodes:", "Episodes: ");
    default: return rule;
  }
}

export function scope({ population }) {
  const basis = population.length ? `${population.join(", ")} only` : "no in-scope evidence";
  return `RepoTown rule evaluations: ${basis}. Not an audit opinion.`;
}

// Public AICPA PDFs. Pages index the 75-page TSP 100 (2017 TSC, revised points of focus 2022).
const tsc = "https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf";
const criteria = { "CC2.1": 19, "CC5.1": 31, "CC6.3": 36, "CC8.1": 45 };
const sources = [
  ["SOC suite", "https://www.aicpa-cima.com/resources/landing/system-and-organization-controls-soc-suite-of-services"],
  ["2017 TSC (2022)", tsc],
  ["DC 200", "https://assets.ctfassets.net/rb9cdnjh59cm/1vCduR1U2OnhIvFFaDBjMv/836050054707e9afb65adeb30d2e95d8/92317096_dc_section_200_clean_version.pdf"],
];
const external = (h, href, title, label) =>
  h("a", { class: "soc2-source", href, target: "_blank", rel: "noopener noreferrer", title }, `${label} \u2197`);

function criterion(h, id) {
  return criteria[id] ? external(h, `${tsc}#page=${criteria[id]}`, `Read ${id} in the AICPA Trust Services Criteria`, id) : id;
}

export function soc2Sources(h) {
  return h("small", { class: "soc2-sources" }, "AICPA: ",
    sources.flatMap(([label, href], i) => [i ? " · " : "", external(h, href, `Open ${label} from the AICPA`, label)]));
}

export function soc2Findings(h, report, byId, link, compact = false) {
  const groups = [];
  for (const [outcome, heading] of [["violation", "RepoTown policy exceptions"], ["gap", "Evidence gaps"]]) {
    const items = report.findings.filter(f => f.outcome === outcome);
    if (!items.length) continue;
    const rows = (compact ? items.slice(0, 3) : items).map(f => {
      const { evidence, path } = f;
      const ids = path ? [path[0].from, ...path.map(e => e.to)] : [evidence.id ?? evidence.workflow].filter(Boolean);
      const targets = ids.flatMap((id, i) => {
        const item = byId.get(id);
        return [i ? " → " : "", item ? link(id, item.ref || item.label || id) : id];
      });
      return h("li", {}, targets, targets.length ? " · " : "", observation(f),
        f.relatedCriterion && [" (related: ", criterion(h, f.relatedCriterion), ")"],
        compact ? null : h("div", {}, f.action));
    });
    if (items.length > rows.length) rows.push(h("li", {}, `${items.length - rows.length} more`));
    const title = compact ? h("strong", { class: "clover-bold" }, heading) : h("h3", {}, heading);
    groups.push(h("section", compact ? {} : { class: "ccity-ext-group" }, title, h("ul", {}, rows)));
  }
  return groups;
}

export function soc2Panel(h, monitor, model, inspect, refresh) {
  const status = h("strong", { role: "status" }), checked = h("span"), findings = h("div", { class: "ccity-extension" });
  const note = h("small");
  const check = h("button", { type: "button", class: "ccity-session", onclick: refresh }, "Check now");
  const panel = h("section", { "aria-label": "SOC 2 checks" },
    h("div", { class: "soc2-status" }, h("div", {}, status, h("div", {}, checked, " · Every 6 town hours")), check),
    findings, note, soc2Sources(h));
  let previous;
  function render() {
    const { report } = monitor;
    if (report === previous) return;
    previous = report;
    checked.textContent = `Checked: ${activityClock(report.at * 86400 / DAY + 1e-6)}`;
    status.textContent = report.summary;
    note.textContent = scope(report);
    const active = panel.ownerDocument.activeElement;
    const focused = findings.contains(active) && (active.dataset.id ?? active.href);
    const index = focused && [...findings.querySelectorAll("button, a")].indexOf(active);
    findings.replaceChildren(...soc2Findings(h, report, model().byId, (id, label) =>
      h("button", { type: "button", class: "ccity-relation", "data-id": id, onclick: () => inspect(id) }, label)));
    if (focused) {
      const links = [...findings.querySelectorAll("button, a")];
      const matches = b => (b.dataset.id ?? b.href) === focused;
      const next = links[index] && matches(links[index]) ? links[index] : links.find(matches);
      (next ?? check).focus({ preventScroll: true });
    }
  }
  return { panel, render };
}
