import { securityEconomy } from "./engine/modules/ecosystem/security-economy.js";

const el = id => document.getElementById(id);
const terms = /** @type {HTMLFormElement} */ (el("terms"));
const quarter = /** @type {HTMLInputElement} */ (el("quarter"));
const claim = /** @type {HTMLSelectElement} */ (el("claim"));
const firm = /** @type {HTMLSelectElement} */ (el("firm"));
const seed = Number(new URLSearchParams(location.search).get("seed") ?? 23);
const fmt = n => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
let run, previous, policy;

function item(text) {
  const row = document.createElement("li");
  row.textContent = text;
  return row;
}
function inspect(reveal = false) {
  const c = run.claims.find(r => r.id === claim.value);
  el("root").textContent = "";
  el("payments").replaceChildren();
  for (const id of ["trace", "settle"]) el(id).toggleAttribute("disabled", !c);
  if (!c) {
    el("exposure").textContent = "No incidents reported yet.";
    return;
  }
  const peers = run.claims.filter(r => r.at === c.at && r.root === c.root && r.systemic);
  el("settle").toggleAttribute("disabled", c.status !== "pending" || c.due > 20);
  el("exposure").textContent = `${c.supplier} v${c.version} · ${c.loss} damage, including ${c.downstream} downstream. ` +
    `${c.carrier ?? "No carrier"} · ${c.reason} · ${c.amount} eligible, due Q${c.due} · ${c.status}.`;
  if (reveal) el("root").textContent = c.systemic ?
    `${[...new Set(peers.map(r => r.supplier))].join(" + ")} → ${c.root} → ${peers.length} affected operators: ${peers.map(r => r.firm).join(", ")}.` :
    `${c.supplier} uses ${c.root}, but this event was local. A shared library alone does not prove a common cause.`;
  el("payments").replaceChildren(...run.ledger.entries.filter(e => e.ref === c.id).map(e =>
    item(`Q${e.at} · ${e.from} → ${e.to ?? e.category} · ${e.amount}${e.to ? ` (${e.category})` : ""}`)));
}
function procurement() {
  const f = run.firms.find(row => row.id === firm.value);
  const bid = f.history.at(-1), contract = f.signed;
  if (!bid) {
    el("quotes").textContent = "No contract signed.";
    el("evidence").textContent = "";
    el("costs").replaceChildren();
    return;
  }
  const quotes = bid.quotes.map(q => `${q.carrier} ${q.premium} (risk ${fmt(q.risk)})`);
  const expired = quarter.valueAsNumber >= bid.at + 4;
  const status = expired ? "Exited · not renewed · last allocation " : f.exited ? "Exited · last allocation " : "";
  el("quotes").textContent = `${status}Q${bid.at} · ${bid.supplier} · ${quotes.join(" / ") || "No offers"}. ` +
    `Finance ceiling ${fmt(bid.willingness)} → ${bid.carrier ?? "self-insured"}.`;
  el("evidence").textContent = `Finance risk ${fmt(bid.risk)} · ${f.certificate?.mode ?? "no audit"} · ` +
    `${bid.certified ? "certified at signing" : "no credential at signing"} · ${f.plan.product} for product out of ${f.center.funding}.`;
  const cover = contract.policy;
  const coverage = !cover ? "No insurance in this period" : quarter.valueAsNumber >= cover.end ?
    `Coverage expired Q${cover.end} · ${cover.remaining} of ${cover.limit} unused` :
    `Deductible ${cover.deductible} · ${cover.remaining} of ${cover.limit} still available`;
  el("costs").replaceChildren(item(coverage), ...Object.entries(f.center.costs).map(([k, v]) => item(`${k} · ${v}`)));
}
function replay(config, at) {
  const model = securityEconomy(seed, config);
  for (let i = 0; i < at; i++) model.advance();
  return model;
}
function render(keep = "") {
  const at = quarter.valueAsNumber;
  run = replay(policy, at);
  const r = run.measures();
  el("clock").textContent = `Q${at} / 20`;
  el("next").toggleAttribute("disabled", at === 20);
  el("loss").textContent = `${fmt(r.loss)} credits lost`;
  el("paid").style.width = `${r.loss ? r.transferred * 100 / r.loss : 0}%`;
  el("transfer").textContent = `Insurers paid ${fmt(r.transferred)}`;
  el("retained").textContent = `Others retain ${fmt(r.retained)}`;
  el("flow").textContent = `Operators → carriers ${fmt(r.premiums)} premiums · carriers → operators ${fmt(r.pending)} pending · ` +
    `operators → customers ${fmt(r.compensation)} paid. Downstream still bears ${fmt(r.uncompensated)}.`;
  el("solvency").textContent = `${r.defaults} carrier default${r.defaults === 1 ? "" : "s"} · ${fmt(r.investment)} invested · ${fmt(r.delivered)} delivered · ` +
    `${fmt(r.profit)} operator profit · ${fmt(r.welfare)} ecosystem welfare.`;
  el("comparison").textContent = "";
  if (previous) {
    const b = replay(previous, at).measures();
    el("comparison").textContent = `Previous Q${at}: ${fmt(b.loss)} damage · ${fmt(b.transferred)} paid · ${fmt(b.welfare)} welfare.`;
  }
  const count = run.periods.at(-1).claims;
  el("cluster").textContent = `${count} incident${count === 1 ? "" : "s"} this quarter`;
  claim.replaceChildren(...run.claims.toReversed().map(c => new Option(`Q${c.at} · ${c.firm} · ${c.loss} damage`, c.id)));
  const open = run.claims.find(c => c.at === at && c.amount);
  if (keep || open) claim.value = keep || open.id;
  const selected = firm.value;
  firm.replaceChildren(...run.firms.map(f => new Option(f.id, f.id)));
  if (selected) firm.value = selected;
  inspect();
  procurement();
}
function apply() {
  const inputs = Object.fromEntries([...new FormData(terms)].map(([key, value]) =>
    [key, /^\d+$/.test(String(value)) ? Number(value) : value]));
  previous = policy;
  policy = { ...inputs, shock: 9 };
  render();
}
function showError(error) {
  el("error").textContent = error.message;
}
el("seed").textContent = `Synthetic market · seed ${seed} · same demand on every replay.`;
terms.onsubmit = e => {
  e.preventDefault();
  el("error").textContent = "";
  try { apply(); } catch (error) { showError(error); }
};
quarter.oninput = () => render();
el("next").onclick = () => { quarter.stepUp(); render(); };
el("shock").onclick = () => { quarter.value = "9"; render(); };
el("trace").onclick = () => inspect(true);
el("settle").onclick = () => {
  quarter.value = run.claims.find(c => c.id === claim.value).due;
  render(claim.value);
  inspect(true);
};
claim.onchange = () => inspect();
firm.onchange = procurement;
try { apply(); } catch (error) { showError(error); }
