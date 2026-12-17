import { counts, mean, variance } from "./statistics.mjs";
import { scenario, simulate } from "./simulator.mjs";
import { measures, observations, windowOf } from "./repository-history.mjs";

export function panel(history, start, end, roster, config) {
  const { inputs, observed, hours, coverage } = windowOf(history, start, end);
  const { actions } = history;
  const individual = !roster.pooled && roster.profiles.size > 0;
  const target = measures(observed, hours, actions, actor => roster.profiles.get(actor)?.persona ?? "unknown", individual, roster.labels);
  const unsupported = actions.filter(a => target.support[a].count < config.minimum || target.support[a].responses < config.minimum);
  if (unsupported.length || Object.values(target.cells).includes(null))
    throw new Error(`Insufficient complete openings or first responses for ${unsupported.join(", ") || "participation"} in ${new Date(start).toISOString()}`);
  return { inputs, hours, actions, individual, target, coverage, start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

// Input keys are local synthetic IDs. No observed response or closing time is
// in the arrival tape. The town clock starts at 09:00 on the first day.
function townFor(seed, i, panel, roster, arm, config) {
  const npcs = arm.slots.map((group, slot) => ({ id: `slot-${slot}`, playbooks: arm.bindings[group] }));
  const town = { npcs, developers: Object.fromEntries(npcs.map(n => [n.id, {}])) };
  const input = scenario(seed, "standard", npcs.length, i, { town, meetings: false });
  const { meta, data, game } = input;
  const byGroup = new Map(roster.labels.map(group => [group, []]));
  roster.slots.forEach((group, slot) => byGroup.get(group).push(roster.actors.get(slot)));
  const owners = new Map();
  arm.slots.forEach((group, slot) => {
    const actor = byGroup.get(group).shift();
    if (actor !== undefined) owners.set(actor, meta.people[slot]);
  });
  Object.assign(data, { issues: [], pulls: [], runs: config.ci ? data.runs : [] });
  game.simulation = { ...game.simulation, ...config.simulation };
  const batches = new Map();
  for (const e of panel.inputs) {
    const at = Math.ceil(e.at * 4) / 4;
    if (at >= panel.hours) continue;
    if (at > 0 && !batches.has(at)) batches.set(at, { at, issues: [], pulls: [] });
    const batch = at > 0 ? batches.get(at) : data;
    if (e.verb === "issue") batch.issues.push({ id: e.item });
    else batch.pulls.push({ id: e.item, state: e.draft ? "draft" : "open",
      work: { authorId: owners.get(e.actor) ?? "external" }, ...(e.issue && { closes: e.issue }),
      ...(e.priorReview && { review: e.priorReview }) });
  }
  input.settings.arrivals = [...batches.values()];
  return input;
}

export function runTown(phase, i, panel, roster, arm, config) {
  const seed = `${config.seedPrefix}-${phase}-${i}`;
  const input = townFor(seed, i, panel, roster, arm, config);
  const built = new Map(), blocked = [];
  const { run, events, violations } = simulate(input, {
    playbooks: arm.playbooks, horizons: [panel.hours],
    ...(arm.models && { townSelector: arm.models.town,
      npcSelectors: arm.slots.map(group => ({ model: arm.models.local[group] })) }),
    onPull: e => built.set(e.issue, e.id),
    observe(world, hour) {
      if (phase === "train" || hour % 24 !== 1) return;
      for (const id of input.meta.people) {
        const status = world.playbooks.status(id);
        if (status && !status.doing && !status.todo.length)
          blocked.push(status.rejected.some(r => r.reason === "No matching work") ? "noMatch" : "unavailable");
      }
    },
  });
  if (violations.length) throw new Error(`Invalid repository simulation on ${seed}: ${violations[0].reason}`);
  if (phase === "train") return { run };
  const rows = [...panel.inputs], links = new Map(panel.inputs.filter(e => e.issue).map(e => [e.item, e.issue]));
  const diagnostics = { ...counts(blocked), lost: 0, completed: 0, delayed: 0 };
  for (const d of run.decisions) {
    diagnostics.lost += new Set(d.offers.map(o => o.action)).size - 1;
    if (!d.outcome || d.time - d.offers[d.selected].opened >= 8 * 3600) diagnostics.delayed++;
  }
  for (const e of events) {
    const at = (e.time - run.start) / 3600;
    if (at >= panel.hours) continue;
    if (e.type === "playbook:merged") {
      rows.push({ at, verb: "merge", item: e.target });
      if (links.has(e.target)) rows.push({ at, verb: "close", item: links.get(e.target) });
    } else if (e.type === "playbook:completed") {
      diagnostics.completed++;
      const actor = run.people.indexOf(e.owner);
      if (e.action === "review") rows.push({ at, actor, verb: "review", item: e.target,
        state: e.result === "Approved" ? "APPROVED" : "CHANGES_REQUESTED" });
      if (e.action === "code") {
        const item = built.get(e.target);
        if (!item) throw new Error("Missing simulated pull for a coding completion");
        links.set(item, e.target);
        rows.push({ at, actor, verb: "pull", item, issue: e.target });
      }
    }
  }
  const observed = observations(rows.sort((a, b) => a.at - b.at), panel.hours);
  return { seed, diagnostics, ...measures(observed, panel.hours, panel.actions, slot => arm.slots[slot], panel.individual, roster.labels) };
}

export function scorePanel(target, samples, tolerances) {
  const gaps = {}, families = {}, simulated = {}, errors = {};
  let worst;
  for (const [id, value] of Object.entries(target.cells)) {
    const family = id.split(".")[0], values = samples.map(s => s.cells[id]);
    simulated[id] = values.includes(null) ? null : mean(values);
    gaps[id] = simulated[id] === null ? null : simulated[id] - value;
    const error = (gaps[id] === null ? 100 : Math.abs(gaps[id])) / tolerances[family];
    if (!Number.isFinite(error)) throw new Error("Invalid repository fit measurement");
    errors[id] = error;
    families[family] = Math.max(families[family] ?? 0, error);
    if (!worst || error > errors[worst]) worst = id;
  }
  const global = errors[worst], average = mean(Object.values(errors));
  return { simulated, gaps, families, worst, global, average, converged: global <= 1 && !Object.values(gaps).includes(null) };
}

export function pairedGaps(reference, samples) {
  return Object.fromEntries(Object.keys(reference[0].cells).map(id => {
    const changes = samples.map((s, i) => {
      const b = reference[i];
      if (b.seed !== s.seed) throw new Error("Unmatched repository seeds");
      return b.cells[id] === null || s.cells[id] === null ? null : s.cells[id] - b.cells[id];
    });
    return [id, changes.includes(null) ? null : { delta: mean(changes), mcse: Math.sqrt(variance(changes) / changes.length) }];
  }));
}
