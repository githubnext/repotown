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
      const { counts, findings } = checkTown(world.model, episodes);
      const count = (n, name) => `${n} ${name}${n === 1 ? "" : "s"}`;
      const summary = `${count(counts.violation, "potential violation")} · ${count(counts.gap, "evidence gap")} · ${counts.supported} supported`;
      report = { at, summary, findings, state: counts.violation ? "review" : counts.gap ? "unknown" : "clear" };
    } catch (error) {
      report = { at, state: "unknown", summary: `Check failed: ${error.message}`, findings: [] };
    }
    return report;
  }
  return { due, scan, get report() { return report; } };
}

function observation({ rule, evidence: row, path }) {
  switch (rule) {
    case "checks": return `Merged PR · checks: ${row.checks || "not recorded"}`;
    case "approval": return row.review === "approved" ? "Approved revision unknown" :
      `Merged PR · review: ${row.review === "changes" ? "changes requested" : row.review || "not recorded"}`;
    case "separation": return "Independent reviewer not established";
    case "privilege": return `${row.job} · ${row.permissions?.join(", ") ?? "permissions unknown"}`;
    case "reentry": return path[0].source === null ? "Declared dispatch loop" : "Observed return path";
    case "coverage": return row.ref === "no-observations" ? "No in-scope observations" : row.ref.replace("episodes:", "Episodes: ");
    default: return rule;
  }
}

export const scope = "Town snapshot and retained episodes only. Not an audit opinion.";

export function soc2Findings(h, report, byId, link, compact = false) {
  const groups = [];
  for (const [outcome, heading] of [["violation", "Potential violations"], ["gap", "Evidence gaps"]]) {
    const items = report.findings.filter(f => f.outcome === outcome);
    if (!items.length) continue;
    const rows = (compact ? items.slice(0, 3) : items).map(f => {
      const { evidence, path } = f;
      const ids = path ? [path[0].from, ...path.map(e => e.to)] : [evidence.id ?? evidence.workflow].filter(Boolean);
      const targets = ids.flatMap((id, i) => {
        const item = byId.get(id);
        return [i ? " → " : "", item ? link(id, item.ref || item.label || id) : id];
      });
      return h("li", {}, targets, targets.length ? " · " : "", observation(f), ` (${f.criterion})`,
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
  const panel = h("section", { "aria-label": "SOC 2 checks" }, status, h("p", {}, checked, " · Every 6 town hours"),
    findings, h("small", {}, scope), h("div", {}, h("button", { type: "button", class: "ccity-session", onclick: refresh }, "Check now")));
  let previous;
  function render() {
    const { report } = monitor;
    if (report === previous) return;
    previous = report;
    checked.textContent = `Checked: ${activityClock(report.at * 86400 / DAY + 1e-6)}`;
    status.textContent = report.summary;
    const focused = findings.contains(panel.ownerDocument.activeElement) && panel.ownerDocument.activeElement.dataset.id;
    findings.replaceChildren(...soc2Findings(h, report, model().byId, (id, label) =>
      h("button", { type: "button", class: "ccity-relation", "data-id": id, onclick: () => inspect(id) }, label)));
    if (focused) ([...findings.querySelectorAll("button")].find(b => b.dataset.id === focused) ?? panel.querySelector("button")).focus({ preventScroll: true });
  }
  return { panel, render };
}
