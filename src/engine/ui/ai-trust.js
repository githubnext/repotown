import manifest from "./ai-trust.json" with { type: "json" };

export const AI_TRUST = `${manifest.id}:overview`;
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const number = value => value == null ? "—" : Number.isFinite(value) ? decimal.format(value) : String(value);
const rate = value => value == null ? "—" : percent.format(value);
const time = at => `${number(at)} board s`;
const usage = person => person.opportunities ? person.delegations / person.opportunities : null;
const bands = ["No opportunity", "0%", ">0, <50%", "≥50%"];
const band = value => value == null ? 0 : !value ? 1 : value < 0.5 ? 2 : 3;

const css = `
.ccity-dashboard.ccity-ai-trust{background:var(--_cc-bg);overflow-wrap:anywhere}
.ccity-dashboard.ccity-ai-trust:not([data-collapsed],[data-full-size]){width:min(400px,calc(100% - 20px))}
.ccity-ai-trust .ccity-dashboard-toggle{font:700 16px var(--display,var(--sans,system-ui));color:inherit;letter-spacing:normal;text-transform:none}
.ccity-trust-view[data-view=Developers]~.ccity-dashboard-grid,
.ccity-trust-view[data-view=Timeline]~.ccity-dashboard-grid [data-panel=economy],
.ccity-trust-view[data-view=Economy]~.ccity-dashboard-grid [data-kind=timeseries]{display:none}
.ccity-ai-trust .ccity-dashboard-table{max-height:none}
.ccity-ai-trust :is(td,th){white-space:normal;font-size:12px;padding:6px}
.ccity-ai-trust :is(td,th):nth-child(2){text-align:end}
.ccity-ai-trust tbody tr:last-child{font-weight:700}
.ccity-trust-view [hidden]{display:none}
.ccity-trust-view p{margin:4px 0 8px}
.ccity-trust-view h3{font:700 14px/1.5 var(--sans,system-ui)}
.ccity-trust-nav,.ccity-trust-filters{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px}
.ccity-trust-nav button{flex:1;padding:4px;border-radius:6px}
.ccity-trust-nav button[aria-pressed=true]{background:color-mix(in srgb,var(--_cc-accent) 12%,var(--_cc-bg));text-decoration:underline;text-underline-offset:3px}
.ccity-trust-view label{display:grid;gap:3px;font-weight:600;flex:1;min-width:0}
.ccity-trust-view select{width:100%;min-width:0;min-height:30px;border:1px solid var(--_cc-line);border-radius:6px;background:var(--_cc-bg);font:12px var(--sans,system-ui);color:inherit}
.ccity-trust-population{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,330px),1fr));gap:10px;align-items:start}
.ccity-trust-population>div{min-width:0}
.ccity-trust-view figure{margin:0;padding:8px 12px;border:1px solid var(--_cc-line);border-radius:8px}
.ccity-trust-axis,.ccity-trust-legend{display:flex;align-items:center;gap:4px 12px;justify-content:space-between;font:11px var(--mono,monospace)}
.ccity-trust-legend{flex-wrap:wrap;justify-content:center;font:12px var(--sans,system-ui)}
.ccity-trust-legend span{display:inline-flex;align-items:center;gap:6px}
.ccity-trust-plot{height:clamp(142px,23vh,260px);position:relative;border-left:1px solid var(--_cc-muted);border-bottom:1px solid var(--_cc-muted);margin:12px 4px}
.ccity-trust-plot:before,.ccity-trust-plot:after{content:"";position:absolute;inset:50% 0 0;border-top:1px dashed var(--_cc-line)}
.ccity-trust-plot:after{inset:0 0 0 50%;border:0;border-left:1px dashed var(--_cc-line)}
.ccity-trust-plot button{display:grid;place-items:center;position:absolute;translate:-50% 50%;z-index:1;min-width:24px;min-height:24px;padding:0;background:transparent;border:0;border-radius:50%}
.ccity-trust-plot button:is(:hover,:focus,[aria-pressed=true]){z-index:2;box-shadow:inset 0 0 0 2px var(--_cc-fg);background:var(--_cc-bg)}
.ccity-trust-view i{display:block;width:10px;height:10px;background:var(--_cc-muted);border:2px solid var(--_cc-muted);box-shadow:0 0 0 1px var(--_cc-bg)}
.ccity-trust-view i[data-band="0"]{background:var(--_cc-bg);border-radius:50%}
.ccity-trust-view i[data-band="2"]{background:var(--_cc-info);border-color:var(--_cc-info);border-radius:50%}
.ccity-trust-view i[data-band="3"]{background:var(--_cc-ok);border-color:var(--_cc-ok);rotate:45deg}
.ccity-trust-view dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:6px;margin:6px 0}
.ccity-trust-view dl div,.ccity-trust-view article{padding:6px 8px;border:1px solid var(--_cc-line);border-radius:6px}
.ccity-trust-view dd{margin:0;font:700 15px/1.5 var(--mono,monospace)}
.ccity-trust-view details{border-top:1px solid var(--_cc-line);padding:6px 0}
.ccity-trust-view summary{font-weight:700;cursor:pointer;padding:4px}
.ccity-trust-view article{margin-top:5px;line-height:1.6}
.ccity-trust-view article[data-chosen]{border-inline-start:4px solid var(--_cc-accent)}
@media(forced-colors:active){.ccity-dashboard.ccity-ai-trust{background:Canvas}.ccity-trust-view i{background:CanvasText!important;border-color:CanvasText!important;forced-color-adjust:none}.ccity-trust-view i[data-band="0"]{background:Canvas!important}.ccity-trust-plot button[aria-pressed=true]{outline:2px solid Highlight}}
`;

export function aiTrustPanel({ h, sample }) {
  const team = h("select"), developer = h("select"), decision = h("select"), when = h("select");
  const control = (name, input) => h("label", {}, name, input);
  const marker = index => h("i", { "data-band": index, "aria-hidden": "true" });
  const plot = h("div", { class: "ccity-trust-plot", role: "group",
    "aria-label": "Developers by distrust (horizontal) and trust (vertical). Use left and right arrows to select." });
  const summary = h("div"), beliefs = h("div"), events = h("div"), offers = h("div");
  const choice = control("Decision", decision);
  const details = (title, content) => h("details", { open: true }, h("summary", {}, title), content);
  const population = h("div", { class: "ccity-trust-population" },
    h("div", {}, h("div", { class: "ccity-trust-filters" }, control("Team", team), control("Developer", developer)),
      h("figure", {}, h("div", { class: "ccity-trust-axis" }, "100% trust ↑"), plot,
        h("div", { class: "ccity-trust-axis" }, h("span", {}, "0%"), h("span", {}, "Distrust → 100%")),
        h("figcaption", {}, h("p", {}, "Observed use · delegated share over 90 days"),
          h("div", { class: "ccity-trust-legend" }, bands.map((label, i) => h("span", {}, marker(i), label)))))),
    h("div", {}, summary, details("Why this choice?", [choice, offers]), details("Task beliefs", beliefs), details("Recent evidence", events)));
  const readings = h("div");
  const timeline = h("div", {}, control("Town sample", when), readings,
    h("p", {}, "Active users delegated at least once in the last 90 days. Missing rates appear as gaps."));
  const economy = h("p", {}, "Town totals from a pedagogical model. Coins are simulated, not a forecast of real savings.");
  const nav = h("div", { class: "ccity-trust-nav", role: "group", "aria-label": "AI trust views" });
  const empty = h("p", {}, "Waiting for an active AI trust board.");
  const el = h("section", { class: "ccity-trust-view", "data-view": "Developers", "aria-label": "AI trust" },
    h("style", {}, css), nav, empty, population, timeline, economy);
  const views = { Developers: population, Timeline: timeline, Economy: economy };
  for (const name of Object.keys(views)) {
    const button = h("button", { type: "button", "aria-pressed": String(name === el.dataset.view) }, name);
    button.onclick = () => {
      el.dataset.view = name;
      for (const item of nav.children) item.setAttribute("aria-pressed", String(item === button));
      refresh();
    };
    nav.append(button);
  }
  function options(select, items) {
    const previous = select.value;
    if (items.length === select.length && items.every(([value, title], i) =>
      select.options[i].value === value && select.options[i].textContent === title)) return;
    select.replaceChildren(...items.map(([value, title]) => h("option", { value }, title)));
    if (items.some(([value]) => value === previous)) select.value = previous;
  }
  const stats = items => h("dl", {}, items.map(([label, value]) => h("div", {}, h("dt", {}, label), h("dd", {}, value))));
  const line = (...items) => h("div", {}, items.filter(Boolean).join(" · "));
  function choices(person) {
    const recent = person.decisions.toReversed();
    choice.hidden = !recent.length;
    if (!recent.length) { offers.textContent = "No decisions yet."; return; }
    options(decision, recent.map(({ at, task, target }, i) => [i ? JSON.stringify([at, target]) : "", `${i ? "" : "Latest · "}${time(at)} · ${target} · ${task}`]));
    const { action, mandatory, eligible, selected: pick, offers: candidates } = recent[decision.selectedIndex];
    // A rule can offer several delegation routes for the same task.
    const selectedIndex = candidates.findIndex(o => o.action === action && (!pick || o.rule === pick.rule && o.reviews === pick.reviews));
    const reason = mandatory ? "Delegation required by policy" : eligible === false ? "No eligible delegation" :
      action === "postpone" ? "No offer taken" : "Scored alternatives";
    offers.replaceChildren(h("p", {}, h("strong", {}, `Selected: ${action}`), ` · ${reason}`),
      ...candidates.map((offer, index) => {
        const chosen = index === selectedIndex;
        const parts = Object.entries(offer.parts).filter(([, value]) => value !== 0).map(([key, value]) => `${key}: ${number(value)}`);
        return h("article", chosen ? { "data-chosen": "" } : {}, h("strong", {}, `${chosen ? "Selected · " : ""}${offer.action} · ${offer.rule}`),
          line(`Score ${number(offer.score)}`, `${number(offer.expectedMinutes)} min expected`, `${number(offer.pay)} coins`,
            offer.reviews != null && `Reviews: ${offer.reviews}`, offer.reviewRoute && `Route: ${offer.reviewRoute}`), line(...parts));
      }));
  }
  function inspect(person) {
    const { id, opportunities, delegations, verified } = person;
    summary.replaceChildren(h("h3", {}, [id, person.team].filter(Boolean).join(" · ")),
      stats([["Trust", rate(person.trust)], ["Distrust", rate(person.distrust)]]),
      h("p", {}, opportunities ? `Delegated ${delegations} of ${opportunities} (${rate(usage(person))}) · Verified ${verified}` : "No delegation opportunity in the last 90 days."),
      ...(opportunities && person.stage ? [line(person.stage, `${person.voluntary} voluntary`, `${person.mandatory} mandatory`)] : []));
    choices(person);
    beliefs.replaceChildren(...person.beliefs.map(b => h("article", {}, h("strong", {}, `${b.agent} · ${b.task}`),
      line(`Trust ${rate(b.trust)}`, `Distrust ${rate(b.distrust)}`, `Observations: ${b.count}`),
      line(`Reliability ${rate(b.reliability)}`, `Usefulness ${rate(b.usefulness)}`, `Verify ${number(b.verificationMinutes)} min`))));
    if (!person.beliefs.length) beliefs.textContent = "No task-specific evidence yet.";
    events.replaceChildren(...person.events.slice(-8).reverse().map(e => h("article", {},
      h("strong", {}, `${e.outcome} · ${e.direct ? "Direct" : e.source ? `Reported by ${e.source}` : "Reported"}`),
      line(time(e.at), e.agent, e.task, e.work, `Revision ${number(e.revision)}`),
      line(`Trust ${rate(e.trust)}`, `Distrust ${rate(e.distrust)}`))));
    if (!person.events.length) events.textContent = "No observations yet.";
  }
  const points = new Map();
  let selected = null;
  plot.onkeydown = event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = developer.selectedIndex + (event.key === "ArrowLeft" ? -1 : 1);
    developer.selectedIndex = (next + developer.length) % developer.length;
    refresh();
    points.get(developer.value)?.focus();
  };
  function scatter(residents) {
    const teams = [...new Set(residents.map(p => p.team).filter(Boolean))].sort();
    options(team, [["", "All teams"], ...teams.map(name => [name, name])]);
    team.disabled = !teams.length;
    const visible = residents.filter(p => !team.value || team.value === p.team);
    options(developer, visible.map(p => [p.id, p.id]));
    if (selected !== developer.value) decision.value = "";
    selected = developer.value;
    const ids = new Set(visible.map(p => p.id));
    for (const [id, point] of points) if (!ids.has(id)) { point.remove(); points.delete(id); }
    for (const person of visible) {
      const { id, trust, distrust } = person, share = usage(person);
      let point = points.get(id);
      if (!point) {
        point = h("button", { type: "button", "data-resident": id }, marker(band(share)));
        point.onclick = () => { developer.value = id; refresh(); };
        points.set(id, point);
        plot.append(point);
      }
      point.title = `${id} · Distrust ${rate(distrust)} · Trust ${rate(trust)} · ${share == null ? bands[0] : `Delegated ${rate(share)}`}`;
      point.setAttribute("aria-label", point.title);
      point.setAttribute("aria-pressed", String(id === selected));
      point.tabIndex = id === selected ? 0 : -1;
      point.firstElementChild.dataset.band = band(share);
      point.style.left = `${distrust * 100}%`;
      point.style.bottom = `${trust * 100}%`;
      if (id === selected) inspect(person);
    }
  }
  function showTimeline(rows) {
    if (!rows.length) { when.disabled = true; when.replaceChildren(); readings.textContent = "No samples yet."; return; }
    when.disabled = false;
    const recent = rows.slice(-250).reverse();
    options(when, recent.map(({ time: at }, i) => [i ? String(at) : "", `${i ? "" : "Latest · "}${time(at)}`]));
    const row = recent[when.selectedIndex];
    readings.replaceChildren(stats([["Active users", row.active], ["Delegation", rate(row.delegationRate)], ["Verification", rate(row.verificationRate)],
      ["Average trust", rate(row.trust)], ["Average distrust", rate(row.distrust)], ["Observed failures", row.failures],
      ["Escaped defects", row.escaped], ["Review backlog", row.backlog]]));
  }
  function refresh() {
    const state = sample(), view = el.dataset.view;
    empty.hidden = !!state && (view !== "Developers" || !!state.residents.length);
    for (const [name, content] of Object.entries(views)) content.hidden = !empty.hidden || name !== view;
    if (!population.hidden) scatter(state.residents);
    if (!timeline.hidden) showTimeline(state.timeline);
  }
  for (const control of [team, developer, decision, when]) control.onchange = refresh;
  refresh();
  return { el, refresh };
}
