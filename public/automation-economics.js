import { automationEconomics } from "./engine/modules/automation-economics.js";
import { whole } from "./engine/modules/playbooks/manifest.js";
import recipe from "./cracktro/studies/automation-economics.json" with { type: "json" };

const $ = id => document.getElementById(id);
const selected = /** @type {HTMLSelectElement} */ ($("asset"));
const params = new URLSearchParams(location.search);
const seed = Number(params.get("seed") ?? 7);
const labels = { manual: "Keep manual", monitor: "Monitor", actions: "GitHub Actions", agentic: "Agentic workflow",
  shared: "Adopt shared workflow", script: "Script", tool: "Local tool", bot: "Bot", action: "Custom action",
  maintain: "Maintain", refactor: "Refactor", delegate: "Delegate repair", disable: "Disable",
  consolidate: "Consolidate release jobs", retire: "Retire" };
const dollars = n => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
function node(tag, text, style = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = style;
  return el;
}
let model, baseline, player;
function act(fn) {
  try {
    $("error").textContent = "";
    fn();
  } catch (error) {
    $("error").textContent = error.message;
  }
}
function ledger(assets) {
  const a = assets.find(row => row.id === selected.value);
  $("owner").textContent = a ? `${a.owner} · expertise ${a.expertise}% · tests ${a.coverage}% · ` +
    `${a.documentation ? "documented" : "needs docs"} · ${a.maintenanceHours} h upkeep` : "No workflow proposed yet.";
  $("pins").textContent = a ? Object.entries(a.dependencies).map(([k, v]) => `${k}@${v}`).join(", ") : "";
  $("bill").textContent = a ? `${dollars(a.cost)} total · ` + Object.entries(a.costs)
    .map(([k, v]) => `${k} ${dollars(v)}`).join(" · ") : "";
  $("bom").textContent = a ? JSON.stringify(a.history.toReversed(), null, 2) : "";
}
function duty(t, assets, finished) {
  const a = assets.find(row => row.id === t.asset);
  const card = node("article", ""), bar = node("div", "", "bar");
  bar.append(node("h3", t.title), node("small", a ? `${a.kind} · ${a.stage}` : "Manual"));
  card.append(bar, node("p", `${t.requests} ${t.requests === 1 ? "request" : "requests"} · ${t.hours} h each before review · ${a?.owner ?? t.owner}`));
  if (a) {
    card.append(node("p", `${a.accepted}/${a.runs} accepted · ${a.grossHours - a.humanHours} h net · ` +
      `${a.debt / 60} h debt · ${a.backlog.map(b =>
        `${b.security ? "Security: " : ""}${b.cause}${b.deprecation ? " deprecated" : ""}`).join(", ") || "No backlog"}`));
  }
  if (finished || !player) return card;
  const options = model.choices(t.id);
  if (options.length === 1) {
    card.append(node("small", "Change in progress · awaiting review and deployment"));
    return card;
  }
  const controls = node("div", "", "bar"), select = document.createElement("select");
  select.setAttribute("aria-label", `Plan for ${t.title}`);
  for (const action of options) select.add(new Option(labels[action], action));
  const apply = document.createElement("button");
  apply.textContent = "Apply";
  apply.setAttribute("aria-label", `Apply plan for ${t.title}`);
  apply.onclick = () => act(() => {
    model.decide(t.id, select.value);
    render(`${t.title}: ${labels[select.value]}.`);
    const asset = model.snapshot().tasks.find(row => row.id === t.id).asset;
    if (asset) { selected.value = asset; ledger(model.snapshot().assets); }
    $("week").focus();
  });
  controls.append(select, apply);
  card.append(controls);
  return card;
}
function render(message = "") {
  const { tasks, assets, curve, calendar } = model.snapshot();
  const m = model.measures(), base = baseline.measures(), done = m.week === recipe.steps;
  $("clock").textContent = `Week ${m.week} / ${recipe.steps} · seed ${seed}`;
  $("status").textContent = message;
  for (const id of ["week", "month", "finish"]) $(id).toggleAttribute("disabled", done || !player);
  $("tasks").replaceChildren(...tasks.map(t => duty(t, assets, done)));
  const outcome = m.value > base.value ? "Ahead" : m.value < base.value ? "Behind" : "Tied";
  $("challenge").textContent = `${done ? "Final" : outcome} · ${m.value} points vs ${base.value} manual · ` +
    `${m.product} changes shipped · ${m.outstanding} duties open`;
  $("budget").textContent = `${m.net} h net`;
  const strip = node("span", "", "strip"), max = Math.max(1, m.gross, m.hours);
  for (const row of curve) {
    const mark = node("i", "");
    mark.style.setProperty("--value", `${row.gross * 100 / max}%`);
    mark.style.setProperty("--reference", `${row.hours * 100 / max}%`);
    mark.title = `Week ${row.week}: ${row.gross} h saved, ${row.hours} h spent`;
    strip.append(mark);
  }
  const track = node("div", "");
  track.append("Saved / spent", strip, node("small", `${m.gross} / ${m.hours} h`));
  $("tracks").replaceChildren(track);
  $("hours").textContent = `${m.maintenance} h upkeep · ${m.displaced} h while product work waited · ${m.debt} h open debt`;
  $("cost").textContent = `${dollars(m.cost)} ownership cost · ${dollars(m.savings)} net savings · ` +
    (m.breakEven < 0 ? "Not yet paid back" : `First paid back in week ${m.breakEven}`);
  $("quality").textContent = `${m.accepted} duties automated · ${m.failures} failed runs · ${m.rejected} rejected proposals`;
  const events = calendar.flatMap(row => row.events.map(e => ({ week: row.week, text: `${e.name} ${e.version ?? ""}` })));
  for (const a of assets) for (const e of a.history) {
    if (["push", "failed", "rejected", "backlog"].includes(e.action))
      events.push({ week: e.week, text: `${a.id}: ${e.action} ${e.cause ?? e.path ?? ""}` });
  }
  $("events").textContent = events.length ? "Latest first" : "No changes yet.";
  $("trace").replaceChildren(...events.sort((a, b) => b.week - a.week).slice(0, 20)
    .map(e => node("li", `Week ${e.week} · ${e.text}`)));
  const id = selected.value;
  selected.replaceChildren(...assets.map(a => new Option(`${a.repo} / ${a.id}`, a.id)));
  if (assets.some(a => a.id === id)) selected.value = id;
  ledger(assets);
}
function advance(n) {
  for (let i = 0; i < n && model.measures().week < recipe.steps; i++) {
    model.advance();
    baseline.advance();
  }
  render(player ? "" : "Study replay · restart to make your own decisions.");
}
function start(policy, weeks) {
  player = policy.policy === "player";
  model = automationEconomics(seed, policy);
  baseline = automationEconomics(seed, { ...policy, policy: "manual" });
  advance(weeks);
}
selected.onchange = () => ledger(model.snapshot().assets);
$("reset").onclick = () => act(() => start({ policy: "player" }, 2));
for (const [id, count] of Object.entries({ week: 1, month: 4, finish: recipe.steps }))
  $(id).onclick = () => act(() => advance(count));
act(() => start(params.has("policy") ? JSON.parse(params.get("policy")) : { policy: "player" },
  whole(Number(params.get("days") ?? 2), 0, recipe.steps, "weeks")));
