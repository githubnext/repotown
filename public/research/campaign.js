import { freeze } from "../engine/modules/playbooks/manifest.js";
import { random } from "../engine/modules/util.js";
import { seedFor } from "../forecast/sampling.js";
import { campaignMeasurements } from "../optimization.js";
import { checkOutcome, designs, enterpriseGrader, panel, policies } from "./enterprise.js";
import { plan, protocol, screens } from "./design.js";

export async function syntheticGrader(evidence, seed, run) {
  const grade = await enterpriseGrader(run);
  const draw = random(seedFor("synthetic-world", seed))();
  let mass = 0;
  const world = evidence.body.prior.worlds.find(w => (mass += w.weight) >= draw);
  if (!world) throw Error("Invalid synthetic world weights");
  return ({ design, model }, cell) => grade({ design, world: cell.split === "refinement" ?
    evidence.body.prior.worlds[model].config : world.config }, cell);
}

function freezeBatch(next, cells, spec, choice, refinementCell) {
  const ids = choice ? [choice] : next.selected;
  const selected = ids.map((id, j) => {
    const row = next.rows.find(r => r.id === id);
    if (!row || row.rejection && row.rejection !== "lower priority or batch cost")
      throw Error(`Ineligible research experiment: ${id}`);
    const index = next.state.multiplicity + j;
    return { id, design: row.design, index, seed: cells[index].environmentSeed,
      reason: choice ? "player choice" : `${spec.strategy} / ${spec.priority}`, score: row.score,
      allocation: row.reasons, gain: row.gain };
  });
  let overhead = next.overhead, refinement = null;
  if (refinementCell) {
    const available = next.state.remaining.compute - overhead - selected.reduce((n, r) => n + r.design.cost, 0);
    const models = next.state.weights.length;
    const noisy = selected.find(r => r.design.cost * models <= available &&
      (r.score.informationSE >= r.score.information / 2 || r.allocation.includes("uncertain frontier membership")));
    if (noisy) {
      refinement = { id: noisy.id, cost: noisy.design.cost * models, ...refinementCell };
      overhead += refinement.cost;
    }
  }
  return freeze({ version: 1, policies, overhead, selected, refinement,
    alternatives: next.rows.filter(r => !ids.includes(r.id)).map(r => ({ id: r.id,
      reason: r.rejection ?? "player chose another experiment", gain: r.gain })), excluded: next.excluded });
}

// As in adaptive optimization, reconstruct the policy from the ordered cache
// rather than resuming a mutable posterior or trusting a saved recommendation.
export async function research(evidence, input, grade, options) {
  const spec = protocol(input), model = screens(evidence.body);
  const maxPairs = designs.length * spec.maxLooks;
  const maxTrials = maxPairs + spec.refinements * evidence.body.prior.worlds.length;
  if (evidence.body.kind !== "synthetic-development" || !options.source) throw Error("Missing research provenance");
  const identity = freeze({ version: 1, source: options.source, evidence: evidence.fingerprint, spec: { ...spec, maxTrials } });
  const development = panel("development", spec.seed, maxPairs);
  const refinement = panel("refinement", spec.seed, spec.refinements);
  const seeds = [...development, ...refinement, ...evidence.body.seeds].map(c => c.environmentSeed);
  if (new Set(seeds).size !== seeds.length) throw Error("Overlapping research seeds");
  const history = [];
  let pending = null;
  const resume = options.resume;
  let cache = resume?.cache ?? [];
  const save = () => options.checkpoint?.({ identity, cache, pending, history: [...history] });
  const { measure, trials } = campaignMeasurements(identity, { development, refinement }, grade, checkOutcome,
    { ...options, checkpoint: snapshot => { cache = snapshot.cache; return save(); } });
  for (;;) {
    options.signal?.throwIfAborted();
    const next = plan(evidence, spec, history, model);
    if (next.stop || history.length === options.until) {
      if (cache.length !== trials.length || resume?.history?.length > history.length) throw Error("Unexpected research observations");
      return { ...identity, kind: "research-campaign", status: "exploratory", ...next, history, surrogate: model.surrogate,
        queue: model.queue, fidelity: evidence.body.fidelity, confirmation: "not queried", gate: evidence.body.gate };
    }
    pending = freezeBatch(next, development, spec, options.choices?.[history.length],
      refinement[history.filter(b => b.refinement).length]);
    const expected = resume?.history?.[history.length]?.manifest ??
      (resume?.history?.length === history.length ? resume.pending : null);
    if (expected && JSON.stringify(expected) !== JSON.stringify(pending)) throw Error("Changed frozen research batch");
    if (!expected) await save();
    const completed = [];
    for (const { id, design, index, seed } of pending.selected) {
      const [result] = await measure("development", { design }, id, [index]);
      completed.push({ id, seed, result, finding: result.win ? "positive" : "negative or null" });
    }
    let block = null;
    if (pending.refinement) {
      const { id, replicate } = pending.refinement;
      const design = designs.find(d => d.id === id);
      const samples = [];
      for (const model of evidence.body.prior.worlds.keys()) {
        const [row] = await measure("refinement", { design, model }, id, [replicate]);
        samples.push(row);
      }
      block = { id, samples };
    }
    history.push({ manifest: pending, completed, overhead: pending.overhead, refinement: block });
    pending = null;
    if (!resume || history.length > resume.history.length) await save();
  }
}
