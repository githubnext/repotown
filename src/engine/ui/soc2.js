import { DAY } from "../economy.js";
import { checkTown } from "../soc2.js";
import { ghec } from "../soc2-evidence.js";
import { activityClock } from "./activity.js";
import { createTimeline } from "./timeline.js";

const interval = DAY / 4;
const historyLimit = 200;
const count = (n, name, plural = `${name}s`) => `${n} ${n === 1 ? name : plural}`;
const clock = at => activityClock(at * 86400 / DAY + 1e-6);

function townEvent({ event, at, branch, ref }) {
  const { type, by, H, gate, verdict, head } = event;
  const actor = by || "Unknown actor";
  let text;
  if (type === "pull:reviewed") {
    text = `${actor} ${verdict === "approved" ? "approved" : "requested changes on"} ${ref}${H?.[1] ? ` at ${H[1]}` : ""}`;
  } else if (type === "pull:merged") {
    text = `${actor} merged ${ref}${gate?.head ? ` at ${gate.head}` : ""} · Aggregate checks: ${gate?.checks || "unknown"}`;
  } else if (type === "git:commit-push" && event.branch === branch) {
    text = `${actor} pushed ${head} to ${branch}`;
  } else return null;
  return { text, time: clock(at) };
}

export function soc2Monitor(world, readEpisodes, policy, reviews) {
  let report, episodes, repo;
  const activity = { items: [], limited: false };
  function observe(event) {
    if (world.model.name !== repo || !event.type.startsWith("pull:") && event.type !== "git:commit-push" &&
        !(event.type.startsWith("entity:") && event.kind === "pull")) return;
    const { type, id, by, H, verdict, gate, branch, head, kind, changed } = event;
    const previous = { state: event.previous?.state };
    const people = type === "pull:merged" ? world.model.people.map(({ id }) => ({ id })) : undefined;
    activity.items.push({ at: world.time, branch: world.model.branch.label, ref: world.model.byId.get(id)?.ref || id, people,
      event: { type, id, by, H, verdict, gate, branch, head, kind, changed, previous } });
    if (activity.items.length > historyLimit) {
      activity.items.shift();
      activity.limited = true;
    }
  }
  function due() {
    return !report || world.time < report.at || world.time - report.at >= interval - 1e-9 ||
      world.model.name !== repo || readEpisodes?.() !== episodes;
  }
  function scan() {
    const at = world.time;
    if (repo !== world.model.name || at < report?.at) {
      activity.items.length = 0;
      activity.limited = false;
    }
    repo = world.model.name;
    episodes = readEpisodes?.();
    try {
      const { counts, findings, population, coverage, provider } = checkTown(world.model, episodes, { policy, reviews, activity });
      const summary = `${count(counts.violation, "policy exception")} · ${count(counts.gap, "evidence gap")} · ${counts.supported} supported`;
      const timeline = activity.items.map(townEvent).filter(Boolean);
      report = { at, summary, findings, population, coverage, provider, timeline,
        state: counts.violation ? "review" : counts.gap ? "unknown" : "clear" };
    } catch (error) {
      report = { at, state: "unknown", summary: `Check failed: ${error.message}`, findings: [], population: [] };
    }
    return report;
  }
  return { due, observe, scan, get report() { return report; } };
}

function observation({ rule, outcome, evidence: row, path }) {
  switch (rule) {
    case "checks": return row.atMerge === false ? `Checks at merge unknown · snapshot: ${row.checks || "not recorded"}` :
      `Checks at promotion: ${row.checks || "not recorded"}`;
    case "namedCheck": return `${row.id ? "" : `Push ${row.head} · `}${row.required.workflow} / ${row.required.job} · ${
      outcome === "violation" ? "failed at promotion" : "execution not established"}`;
    case "approval": return row.atMerge ? (outcome === "violation" ? "Approval missing or stale at merge" : "Approval for this revision not established") :
      `Approval at merge unknown · snapshot: ${row.review === "changes" ? "changes requested" : row.review || "not recorded"}`;
    case "separation": return outcome === "violation" ? "Author approved their own change" : "Independent reviewer not established";
    case "access": return `Push ${row.head} · authorization unknown`;
    case "signature": return `Push ${row.head} · signature unknown`;
    case "gate": return `Push ${row.head} · approval unknown`;
    case "record": return `Push ${row.head} · delivery link unknown`;
    case "privilege": return row.job === null ? "Job permissions not collected" : `${row.job} · ${row.permissions?.join(", ") ?? "permissions unknown"}`;
    case "reentry": return path[0].source === null ? "Declared dispatch loop" : "Observed return path";
    case "providerPeriod": return `No listed SOC 2 report for ${row.uncovered.map(r => r.from === r.through ? r.from : `${r.from} to ${r.through}`).join(", ")}`;
    case "providerReview": return `${row.from} to ${row.through} · ${!row.review || row.review.reviewedOn > row.asOf ?
      "no review recorded by the decision date" : outcome === "violation" ? "review rejected reliance" : "review incomplete"}`;
    case "coverage": return row.expected ? `Expected ${row.expected.kind} ${row.expected.repo} / ${row.expected.id} not observed` :
      row.ref === "monitor:bounded-history" ? `Earlier activity fell outside the monitor's ${historyLimit}-event history` :
      row.ref === "no-observations" ? "No in-scope observations" : row.ref.replace("episodes:", "Episodes: ");
    default: return rule;
  }
}

export function scope({ population, coverage }) {
  const basis = population.length ? `${population.join(", ")} only` : "no in-scope evidence";
  const detail = coverage ? `${count(coverage.evaluations, "evaluation")} · ${count(coverage.distinctChanges, "distinct change")} · ${coverage.observedChanges} observed at promotion. ` : "";
  const skipped = coverage?.excluded;
  const excluded = skipped ? [
    skipped.unmergedPulls && count(skipped.unmergedPulls, "unmerged PR"),
    skipped.nonDefaultPushes && count(skipped.nonDefaultPushes, "non-default branch push", "non-default branch pushes"),
    skipped.unclassifiedPushes && count(skipped.unclassifiedPushes, "unclassified push", "unclassified pushes"),
  ].filter(Boolean) : [];
  return `${detail}${excluded.length ? `Excluded ${excluded.join(", ")}. ` : ""}RepoTown rule evaluations: ${basis}. Not an audit opinion.`;
}

// Public AICPA PDFs. Pages index the 75-page TSP 100 (2017 TSC, revised points of focus 2022).
const tsc = "https://assets.ctfassets.net/rb9cdnjh59cm/5jT1narHNQNzt4JGlkd1gr/248661d08e42531329d147782a6f8854/Trust-services-criteria.pdf";
const criteria = { "CC2.1": 19, "CC5.1": 31, "CC6.3": 36, "CC8.1": 45, "CC9.2": 48 };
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
    sources.flatMap(([label, href], i) => [i ? " · " : "", external(h, href, `Open ${label} from the AICPA`, label)]),
    " · Provider: ", external(h, ghec.source, "GitHub Enterprise Cloud SOC 2 report listings", "GitHub Trust Center"));
}

function timeline(h, label, entries) {
  if (!entries.length) return null;
  const history = createTimeline(h);
  history.el.hidden = false;
  history.el.setAttribute("aria-label", label);
  history.render(entries);
  return history.el;
}

export function soc2Findings(h, report, byId, link, compact = false) {
  const groups = [];
  const provider = report.provider;
  if (provider) {
    const reviewed = provider.reports.filter(r => r.outcome === "supported").length;
    const decisions = provider.reports.filter(r => r.review && r.review.reviewedOn <= provider.asOf)
      .map(r => ({ time: r.review.reviewedOn, text: `${r.review.by} · ${r.from} to ${r.through} · ${
        r.outcome === "supported" ? "Reliance accepted" : r.outcome === "violation" ? "Reliance rejected" : "Review incomplete"}` }))
      .sort((a, b) => a.time.localeCompare(b.time));
    groups.push(h("section", compact ? {} : { class: "ccity-ext-group" },
      h("strong", {}, "GitHub Enterprise Cloud · SOC 2 Type 2"),
      h("div", {}, `${provider.from} to ${provider.through} · ${reviewed} of ${provider.reports.length} listed reports with accepted local reviews as of ${provider.asOf}. `,
        external(h, ghec.bridges, "GitHub Enterprise Cloud SOC 2 bridge letter listings", "Bridge letters"),
        " do not extend the opinion."),
      compact ? null : timeline(h, "Provider review timeline", decisions)));
  }
  for (const [outcome, heading] of [["violation", "RepoTown policy exceptions"], ["gap", "Evidence gaps"]]) {
    const items = report.findings.filter(f => f.outcome === outcome);
    if (!items.length) continue;
    const rows = (compact ? items.slice(0, 3) : items).map(f => {
      const { evidence, path } = f;
      const ids = path ? [path[0].from, ...path.map(e => e.to)] :
        [evidence.id ?? evidence.workflow, evidence.required?.workflow].filter(Boolean);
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
  if (!compact && report.timeline?.length) {
    const events = report.timeline;
    groups.push(h("section", { class: "ccity-ext-group" },
      h("h3", {}, `Town evidence timeline · ${events.length > 6 ? "latest 6 of " : ""}${count(events.length, "event")}`),
      timeline(h, "Town evidence timeline", events.slice(-6))));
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
    checked.textContent = `Checked: ${clock(report.at)}`;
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
