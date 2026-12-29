import { elements } from "../../engine/modules/dom.js";
import { traceProvenance } from "../../engine/modules/provenance.js";
import { runTrial } from "../../studies.js";

const h = elements(document);
const format = new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format;
const select = (name, options) => h("select", { "aria-label": name },
  options.map(value => h("option", { value }, String(value))));
const label = input => h("label", {}, `${input.getAttribute("aria-label")} `, input);
const card = (title, rows) => h("article", {}, h("h3", {}, title), rows.map(([name, value]) =>
  h("div", { class: "measure" }, name, h("b", {}, format(value)))));
const plans = {
  "Balanced": [3, 3, 2, 2], "More assessment": [6, 2, 1, 1],
  "More repair": [2, 2, 4, 2], "More validation": [2, 4, 2, 2],
};

function episodes({ repos, events, episodes, bounds }) {
  const repository = select("Repository", repos.map(r => r.name));
  const trail = h("div");
  repository.value = events.find(e => e.type === "verified recovery")?.repo ?? repos[0].name;
  function show() {
    const r = repos.find(row => row.name === repository.value);
    const ids = new Set(episodes.flat().filter(edge => events[edge.target - 1].repo === r.name).map(e => e.target));
    const cases = events.filter(e => ids.has(e.id) && (e.type === "finding" || e.type === "assessment"));
    trail.replaceChildren(h("p", {}, `${r.authorized ? "Authorized" : "Not authorized"} · ${r.visible ? "Telemetry enrolled" : "No telemetry"} · ${r.evidence.length} fresh domain/source pairs`));
    if (!cases.length) {
      trail.append(h("p", {}, "No assessment delivered here. Missing evidence is not a clean result."));
      return;
    }
    const item = select("Assessment or finding", cases.map(e => `Week ${e.at + 1} · ${e.subject} · ${e.domain ?? e.actor}`));
    const list = h("ol");
    const closed = events.find(e => e.repo === r.name && e.type === "verified recovery");
    item.selectedIndex = Math.max(0, cases.findIndex(e => e.subject === closed?.subject));
    item.onchange = () => {
      const selected = cases[item.selectedIndex];
      const path = [...traceProvenance(events, selected.id), ...traceProvenance(events, selected.id, "forward").slice(1)];
      list.replaceChildren(...path.map(e => h("li", {}, `Week ${e.at + 1} · `,
        h("strong", {}, e.type), " ", [e.subject, e.domain, e.source, e.actor, e.campaign,
          e.sampled != null ? `sampled week ${e.sampled + 1}, ${e.reports} readings` : null].filter(Boolean).join(" · "))));
    };
    item.onchange();
    trail.append(label(item), list);
  }
  repository.onchange = show;
  show();
  return h("article", {}, h("div", { class: "heading" }, h("h2", {}, "Episodes"), label(repository)),
    h("p", { class: "hint" }, `Evidence alone allows ${format(bounds.lower)}–${bounds.upper} affected repositories. Assumption bounds, not a confidence interval.`), trail);
}

export async function securityOperations(trial, download, replay = false) {
  const plan = select("Staffing", Object.keys(plans)), consent = select("Authorize (%)", [100, 70, 0]);
  const source = select("Evidence", ["Separate families", "Shared family"]);
  const policy = select("Allocation", ["equal", "demand", "review", "independent"]);
  const inputs = [plan, consent, source, policy];
  const status = h("p", { role: "status" }), output = h("div");
  const play = h("button", { class: "primary", onclick: () => compare(false) }, "Run challenge");
  async function compare(attempt) {
    const [agents, validators, engineers, verifiers] = plans[plan.value];
    const config = attempt ? trial.config : { agents, validators, engineers, verifiers,
      authorization: Number(consent.value), sources: source.value === "Shared family" ? 1 : agents, policy: policy.value };
    for (const input of [...inputs, play]) input.disabled = true;
    output.replaceChildren();
    status.textContent = "Replaying the same enterprise with annual and selected coverage…";
    try {
      const result = await runTrial({ ...trial, config: { ...config, trace: true } });
      const reference = await runTrial({ ...trial, config: attempt ? { ...config, interval: 52 } : { interval: 52 } });
      const m = result.state, base = reference.state, { security, campaigns } = JSON.parse(m.evidence);
      const won = m.customerExposure < base.customerExposure && m.securityDebt < base.securityDebt &&
        m.product >= .9 * base.product && m.credits <= base.available && m.competitorRuns > 0;
      status.textContent = `${attempt ? trial.arm : won ? "Challenge met" : "Challenge not met"} · ${format(m.customerExposure)} vs ${format(base.customerExposure)} annual customer-weeks exposed · ${m.securityDebt} vs ${base.securityDebt} open conditions`;
      output.append(h("div", { class: "grid" },
        card("Evidence", [["Authorized repositories", m.authorized], ["Assessments", m.assessments],
          ["Fresh coverage (%)", 100 * m.effectiveCoverage], ["Independent (%)", 100 * m.independentCoverage],
          ["Uncovered cells", m.coverageGaps], ["Duplicate reports", m.duplicatesReported]]),
        card("Recovery", [["Findings", m.findings], ["Awaiting validation", m.validationBacklog],
          ["In repair", m.repairBacklog], ["Awaiting retest", m.retestBacklog], ["Verified", m.verified],
          ["Undiscovered at cutoff", m.undiscovered]]),
        card("Shared capacity", [["AI Credits used", m.credits], ["Deferred or rejected", m.blocked],
          ["Peak runner queue", m.runnerQueue], ["Product hours displaced", base.product - m.product],
          ["Damage", m.damage], ["Transferred", m.transferred]])),
      h("details", {}, h("summary", {}, "Campaign spending and competing work"),
        campaigns.map(c => h("p", {}, `${c.id} · ${c.runs} runs · ${c.credits} credits · ${c.failures} failures`))),
      episodes(security), download("Download replay", "security-campaigns.json", { result, reference }));
    } catch (error) { status.textContent = error.message; }
    finally { for (const input of [...inputs, play]) input.disabled = false; }
  }
  if (replay) await compare(true);
  const text = h("p", { class: "hint" });
  plan.onchange = () => {
    text.textContent = `Weekly capacity: ${plans[plan.value].join(" / ")} · agents / validation / repair / retest`;
  };
  plan.onchange();
  for (const input of inputs) input.addEventListener("change", () => {
    output.replaceChildren();
    status.textContent = "";
  });
  return h("section", {}, h("div", { class: "heading" }, h("h2", {}, "Security operations"),
    h("a", { href: "studies.html#campaign-portfolio" }, "Campaign Portfolio"),
    h("a", { href: "portfolio.html?enterprise" }, "Enterprise")),
  h("p", {}, `Seed ${trial.seed} · ${trial.steps} fiscal months · synthetic only. No real-world recommendation.`),
  !replay ? [h("p", {}, "Beat annual assessment on exposure and debt. Keep 90% of product hours while other campaigns run. You have 180 AI Credits a week and ten capacity slots."),
    h("div", { class: "actions" }, inputs.map(label), play), text] : null, status, output);
}
