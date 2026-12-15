import { bound } from "../../src/engine/playbooks/inference.js";
import { digest } from "./data.mjs";
import { counts } from "./statistics.mjs";

export function datasetCard(study) {
  const raw = study.load("acquire"), { schema } = raw, report = study.load("validate"), split = study.last("split") && study.load("split");
  const scenarios = counts(raw.runs.map(r => r.family));
  const size = { runs: raw.runs.length, decisions: report.decisions, candidates: report.candidates, unresolved: report.unresolved };
  const sampling = raw.runs.map(({ id, seed, family, sampling }) => ({ id, seed, family, ...sampling }));
  const biases = ["Synthetic assigned playbooks; only eligible offers are represented.",
    "Settlement is observed only for the selected action. Pending work is censored, not successful.",
    ...(sampling.some(s => s.source !== "natural") ? ["Mined scenarios are restricted to training. Weights are training weights, not propensities."] : [])];
  const labels = "selected indexes offers. reference, when available, is the logging utility, not counterfactual reward. outcome records that claim's settlement.";
  const method = split ? `${split.method} by ${split.grouping.join(", ")}; test sealed before model selection` : "Not partitioned";
  const coverage = study.last("coverage") && study.load("coverage");
  const sources = counts(sampling.map(r => r.source));
  const missing = Object.fromEntries(Object.entries(report.features ?? {}).map(([name, stats]) => [name, stats.missing]));
  const missingText = Object.entries(missing).filter(([, n]) => n).map(([name, n]) => `${name}: ${n}`).join(", ");
  return { version: 1, type: "dataset", experiment: study.id, dataset: study.last("acquire").artifact,
    provenance: raw.provenance, scenarios, schema, labels, sampling, size, biases, method, valid: report.valid,
    split: study.last("split")?.artifact ?? null, coverage: study.last("coverage")?.artifact ?? null,
    sources, gaps: coverage?.gaps ?? [], missing, profile: report.profile,
    intended: study.design.behavior, unsupported: "Production developer evaluation, real-world causality or imputation of rejected outcomes.",
    markdown: `# Dataset ${study.id}\n\n${study.design.behavior}\n\n${size.runs} synthetic runs, ${size.decisions} decisions, ${size.candidates} offers; ${size.unresolved} unresolved.\n\n` +
      `Source: ${Object.keys(scenarios).join(", ")}. Logging: ${raw.provenance.collection}. Sampling: ${JSON.stringify(sources)}.\n\n` +
      `Schema v${schema.version}: ${schema.features.map(f => f.name).join(", ")}. Missing (training offers): ${missingText || "none"}.\n\n` +
      `${labels}\n\n${method}. ${coverage ? `${coverage.gaps.length} training coverage gaps below ${coverage.minimum} decisions.` : ""}\n\n` +
      biases.join(" ") + "\n\nNot for real-world inference." };
}

export function modelCard(study, checkpoint, status = "Trained", selected = false) {
  const { model, config, seed } = checkpoint, design = study.design, revision = digest(model);
  const evidence = op => selected && study.last(op) && study.load(op);
  const simulation = evidence("simulate"), numerical = evidence("benchmark"), stress = evidence("stress-test");
  const test = evidence("evaluate"), tuning = evidence("tune"), qualification = evidence("qualify");
  const failed = [...new Set([...tuning?.failures ?? [], ...test?.failures ?? [], ...simulation?.failures ?? [],
    ...stress?.violations?.map(v => v.family) ?? [], ...qualification?.failures ?? [],
    ...selected ? study.entries.filter(e => e.model === revision && study.load(e.operation).passed === false)
      .map(e => study.load(e.operation).failure ?? study.load(e.operation).error ?? e.operation) : []])];
  const qualified = ["Qualified", "Shadow", "Active"].includes(status) && selected;
  const supported = numerical?.passed ? ["cpu-f64", "webgpu-f32 with cpu-f64 fallback (tested adapter only)"] : ["cpu-f64 (research)"];
  const authorities = selected ? study.entries.filter(e => e.operation === "activate" && e.state === "Active").length : 0;
  const costs = selected ? study.entries.filter(e => e.timing).map(e => ({ phase: e.phase, timing: e.timing })) : [];
  const limitations = ["Simulator evidence only, not a productivity assessment.", "Residual preferences are not probabilities.",
    ...(numerical && numerical.softwareAdapter !== false ? ["No hardware WebGPU qualification."] : []),
    ...(!qualified ? ["Not authorized for deployment."] : []), ...checkpoint.alerts];
  const selectedFor = !selected ? "Development checkpoint only." : tuning.campaign ?
    `SPSA with Adam on development towns (${tuning.winner.fitness.met}/${design.primary.length} goals met against utility).` : tuning.evolution ?
    `Selected by simulated goal attainment against utility on development towns (${tuning.winner.fitness.met}/${design.primary.length} goals met).` :
    `Best seeded validation ${design.training.objective} among eligible configurations.`;
  const authority = qualified ? design.authority[authorities] ?? 0 : 0;
  const summary = simulation?.comparisons?.filter(r => r.required).map(r =>
    `- ${r.baselinePolicy}, ${r.metric}: ${r.delta ?? "missing"} (${r.n} seeds, CI ${r.interval?.join(" to ") ?? "unavailable"}; ` +
      `${r.kind === "primary" ? `minimum ${r.minimum}, Holm p ${r.adjustedP ?? "unavailable"}` : `margin ${r.margin}`}; ${r.pass ? "pass" : "fail"})`).join("\n");
  const training = study.last("acquire").artifact, overhead = evidence("shadow")?.bytes ?? null;
  const method = config.optimizer === "sarah" ? "SARAH recursive gradient descent" : "mini-batch SGD";
  return { version: 1, type: "model", experiment: study.id, revision, status, qualified, purpose: design.behavior, population: design.cohort,
    schema: model.schema, hidden: model.hidden, parameters: model.weights.length, method: `${method}, ReLU, bounded tanh residual`,
    config, seed, transform: digest(model.transform), checkpoint: digest(checkpoint), training, provenance: study.load("acquire").provenance,
    split: study.last("split").artifact, validationLoss: checkpoint.bestLoss, bestEpoch: checkpoint.bestEpoch,
    methodology: "Grouped development runs, frozen selection, independent test, paired simulation seed blocks and separate stress suite.",
    baselines: design.baselines, statisticalResults: simulation?.comparisons ?? [], limitations, failures: failed, supported,
    adapter: numerical?.adapter ?? null, softwareAdapter: numerical?.softwareAdapter ?? null,
    costs, overhead, maximum: bound(model), recommendedAuthority: authority, selectedFor,
    hypothesis: design.hypothesis, thresholds: design.thresholds, primary: design.primary, guardrails: design.guardrails,
    validationScore: tuning?.winner?.score ?? null, testScore: test?.score ?? null,
    independentTest: selected ? study.last("evaluate")?.artifact ?? null : null,
    markdown: `# Policy ${revision}\n\n**${status}** - ${design.behavior}\n\n${selectedFor} ${model.hidden.length ? `ReLU ${model.hidden.join(" x ")}` : "Linear"}, ` +
      `${model.weights.length} parameters, schema v${model.schema}. ${method} (${config.loss}), seed ${seed}, best epoch ${checkpoint.bestEpoch}.\n\n` +
      (model.preferences ? `NPC preferences: ${JSON.stringify(model.preferences)}.\n\n` : "") +
      `Population: ${JSON.stringify(design.cohort)}. Data: ${training}. Validation ${design.training.objective}: ${tuning?.winner?.score ?? "not selected"}; ` +
      `independent score: ${test?.score ?? "not measured"}.\n\n` +
      `Grouped comparison with ${design.baselines.join(", ")}. ${failed.length ? `Failed: ${failed.join(", ")}.` : ""}\n\n` +
      (summary ? `Candidate minus baseline:\n\n${summary}\n\n` : "") +
      `Shadow footprint: ${overhead == null ? "not measured" : `${overhead} estimated bytes`}. ` +
      `Backends: ${supported.join(", ")}. Approved authority: ${100 * authority}% of a bounded ${bound(model)}-point residual.\n\n${limitations.join(" ")}` };
}
