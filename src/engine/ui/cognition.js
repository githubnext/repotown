import manifest from "./cognition.json" with { type: "json" };

export const COGNITION = `${manifest.id}:overview`;
const usd = n => `$${n.toFixed(5)}`;
const rate = (n, total) => total ? `${(100 * n / total).toFixed(1)}%` : "—";

export function cognitionPanel(h, { cognition, inspect }) {
  const body = h("div", { class: "ccity-dashboard-grid", "aria-label": "NPC decision activity" });
  const people = h("div", { role: "group", "aria-label": "Inspect a resident" });
  const el = h("div", { class: "ccity-cognition" }, people, body);
  let actors;
  const card = (title, ...lines) => h("section", { class: "ccity-dashboard-card" },
    h("h3", {}, title), lines.map(line => h("p", {}, line)));
  function refresh() {
    const m = cognition.metrics(), { used, limits, remaining } = m.budget;
    const cost = key => `${usd(used[key])} of ${usd(limits[key])} · ${usd(remaining[key])} left`;
    const count = key => `${used[key]} / ${limits[key]}`;
    const requests = m.recent.slice(-4).reverse().map(row =>
      `${row.event} · ${row.actorId ?? "Public"} → ${row.entityId} · ${row.decisionId}: ${row.answer ?? row.status}` +
      ` · ${row.model ?? row.provider}${row.fallback ? ` (${row.fallback})` : ""}`);
    const claims = m.consumers.slice(-4).reverse().map(row =>
      `${row.actorId} · ${row.policy} · ${row.decisionId} → ${row.entityId}` +
      (row.previous ? ` instead of ${row.previousAction} ${row.previous}` : row.changed ? " instead of idle" : ""));
    const ids = [...new Set(m.consumers.map(row => row.actorId))].sort();
    if (actors !== JSON.stringify(ids)) {
      actors = JSON.stringify(ids);
      people.replaceChildren(...ids.map(id => h("button", { type: "button", onclick: () => inspect(id) }, `Inspect ${id}`)));
    }
    body.replaceChildren(
      card(`Inference · ${m.model ?? m.provider}`,
        `Questions ${count("questions")} · Batches ${count("requests")} · In flight ${count("concurrency")}`,
        `Tokens ${count("tokens")} · ${m.budget.inputTokens} in / ${m.budget.outputTokens} out`,
        `${m.hits} cache hits · ${m.deduplicated} deduplicated · ${m.pending} pending`,
        `${used.requests ? Math.round(m.latencyMs / used.requests) : 0} ms mean · ${m.stale} stale · ${m.failures} errors`,
        `${m.downgrades} downgrades · ${m.fallbacks} fallbacks (${rate(m.fallbacks, m.resolved)})`),
      card(`Estimated cost · ${rate(used.session, limits.session)} of session`,
        `Session ${cost("session")}`, `Wall hour ${cost("wallHour")}`, `Simulation hour ${cost("simulationHour")}`,
        ...(m.budget.overrun ? ["Provider exceeded declared usage. Inference stopped."] : [])),
      card(`Changed choices: ${m.changes} · ${m.consumed} assessments used`,
        ...(claims.length ? claims : ["No assisted claims yet."])),
      card("Recent requests", ...(requests.length ? requests : ["Waiting for work."])),
    );
  }
  refresh();
  return { el, refresh };
}
