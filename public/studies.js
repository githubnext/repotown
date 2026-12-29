import entries from "./studies.json" with { type: "json" };
import { observeTrial, trials } from "./cracktro/studies/study.js";

export const studyId = /^[a-z][a-z0-9-]{0,47}$/;
export const catalog = new Map();
for (const entry of entries) {
  const { id, title, question, odd, metrics, assets } = entry;
  if (!studyId.test(id) || catalog.has(id) || !title.trim() || !question.trim() || !odd ||
      !metrics.length || new Set(metrics).size !== metrics.length ||
      !assets.every(file => /^[a-z0-9-]+\.(js|json|html)$/.test(file))) throw new Error(`Invalid or duplicate study: ${id}`);
  catalog.set(id, entry);
}

// Shared entries can select trials, never supply a worker URL or executable code.
export async function resolveStudy(input) {
  const spec = typeof input === "string" ? { id: input } : input;
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new Error("Expected a study entry.");
  const { id, template = id } = spec;
  const entry = catalog.get(template);
  if (!entry) throw new Error(`Unknown study: ${template}`);
  if (typeof id !== "string" || !studyId.test(id) || (catalog.has(id) && Object.keys(spec).length !== 1) ||
      Object.keys(spec).some(key => !["id", "template", "seeds", "steps", "arms"].includes(key))) {
    throw new Error("Use a new lowercase study ID and only template, seeds, steps and arms.");
  }
  const url = new URL(`./cracktro/studies/${template}.json`, import.meta.url);
  const { default: recipe } = await import(url.href, { with: { type: "json" } });
  const { seeds = recipe.seeds, steps = recipe.steps, arms = Object.keys(recipe.arms) } = spec;
  if (recipe.model !== `./${entry.archive ? "experiment" : template}.js`) throw new Error(`Unexpected model for ${template}`);
  if (!Array.isArray(seeds) || seeds.length > 64 || new Set(seeds).size !== seeds.length)
    throw new Error("Choose up to 64 distinct seeds.");
  if (steps > recipe.steps) throw new Error(`Maximum horizon: ${recipe.steps} steps.`);
  if (!Array.isArray(arms) || !arms.every(name => typeof name === "string" && Object.hasOwn(recipe.arms, name)) ||
      new Set(arms).size !== arms.length || arms.length * seeds.length > 128)
    throw new Error("Choose distinct template arms and at most 128 trials.");
  const selected = Object.fromEntries(arms.map(name => [name, recipe.arms[name]]));
  const design = { model: recipe.model, seeds, steps, arms: selected, batchSteps: recipe.batchSteps };
  const runs = trials(design, url);
  return { entry, spec, design, runs, url };
}

export function studyValue(entry, value, metric = "") {
  if (entry.id === "security-economy" && (metric === "selection" && value === -10 || value === -1 &&
      ["lossRatio", "combinedRatio", "volatility", "insurerHHI", "bookHHI", "supplierHHI", "tailDependence"].includes(metric))) return null;
  if (entry.id === "monoculture" && value === -1) return null;
  if (entry.id === "learning-dividend" && value === -1 &&
      ["firstDiagnosis", "subsequentDiagnosis", "survival", "reuseRate", "transferRate", "costPerLesson",
        "applicationsPerLesson", "duplicateRatio", "expertSaturation"].includes(metric)) return null;
  if (["centralization-dividend", "learning-dividend"].includes(entry.id) && value === -1 &&
      ["detection", "recovery", "saturation", "onboarding", "first", "sustained", "costPerRepo", "perOutcome", "perInstall",
        "adoptionHours", "upgradeLatency", "repairEffort"].includes(metric)) return null;
  if (entry.id === "digital-immune-system" && value === -1 && metric !== "lateGrowth") return null;
  if (entry.id === "automation-economics" && value === -1 &&
      ["breakEven", "perOutcome", "reliability", "perWorkflow", "frequency", "share", "sustainability"].includes(metric)) return null;
  if (entry.id === "invisible-enterprise" && value === -1 &&
      ["capture", "loglinear", "weightedAudit", "estimate", "particles", "riskProbability", "brier", "logScore",
        "absoluteError", "squaredError"].includes(metric)) return null;
  return value === -1 && ["adaptive-director", "adaptive-players", "community-resilience", "npc-cognition", "observability", "trusted-maintainer", "phishing-epidemic", "blind-investigator", "shared-build", "security-marketplace", "agent-arms-race", "security-governor"].includes(entry.id) ? null : value;
}

export function dashboard({ entry, design }, rows) {
  return Object.keys(design.arms).map(arm => {
    const samples = rows.filter(row => row.arm === arm);
    if (samples.length !== design.seeds.length || samples.some((row, i) =>
      row.seed !== design.seeds[i] || row.position.step !== design.steps)) throw new Error(`Incomplete trials for ${arm}`);
    if (entry.measurementVersion && samples.some(row => row.state.measurementVersion !== entry.measurementVersion))
      throw new Error(`Wrong measurement version for ${arm}`);
    const observations = entry.metrics.map(metric => {
      const values = samples.map(row => row.state[metric]);
      if (!values.every(Number.isFinite)) throw new Error(`Missing numeric observation: ${metric}`);
      return values.filter(n => studyValue(entry, n, metric) !== null);
    });
    const means = observations.map(values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : -1);
    return { arm, means, observations };
  });
}

export function studyLink(spec) {
  const url = new URL("./studies.html", import.meta.url);
  url.hash = catalog.has(spec.id) ? spec.id : encodeURIComponent(JSON.stringify(spec));
  return url.href;
}

export function shareLink(spec) {
  return `https://githubnext.github.io/repotown/studies.html${new URL(studyLink(spec)).hash}`;
}

const storageKey = "repotown.studies.v1";
export function savedStudies() {
  return JSON.parse(localStorage.getItem(storageKey) ?? "[]");
}

export async function registerStudy(spec) {
  const study = await resolveStudy(spec);
  const saved = savedStudies();
  if (catalog.has(study.spec.id) || saved.some(item => item.id === study.spec.id)) throw new Error(`Study already registered: ${study.spec.id}`);
  localStorage.setItem(storageKey, JSON.stringify([...saved, spec]));
  return study;
}

export async function simulator() {
  return (await import("./cracktro/sim.js")).default;
}

export async function runTrial({ arm, seed, model, config, steps, batchSteps = steps, trajectory = false }) {
  const runtime = await simulator();
  const sim = runtime.create({ model, config, seed });
  try {
    await sim.ready;
    const { state, position, states } = await observeTrial(sim, steps, batchSteps, trajectory);
    return { arm, seed, config, state, position, ...(trajectory && { states }) };
  } catch (error) {
    throw new Error(`${arm} (seed ${seed}): ${error.message}`, { cause: error });
  } finally { await sim.close(); }
}

export async function runStudy(study, progress = (_done, _total) => {}) {
  const rows = [];
  for (const trial of study.runs) {
    rows.push(await runTrial(trial));
    progress(rows.length, study.runs.length);
  }
  const summary = dashboard(study, rows);
  localStorage.setItem(resultKey(study), JSON.stringify(rows));
  return { summary, rows };
}

function resultKey({ spec, design, entry }) {
  const version = entry.measurementVersion ? `.v${entry.measurementVersion}` : "";
  return `repotown.study.results.${spec.id}${version}.${JSON.stringify(design)}`;
}

export function lastRun(study) {
  return JSON.parse(localStorage.getItem(resultKey(study)) ?? "null");
}

export async function showStudy(viewer, study) {
  const trials = lastRun(study);
  if (!trials) throw new Error(`No results yet. Try /studies run ${study.spec.id}`);
  const { spec, entry: { metrics }, design } = study;
  const summary = dashboard(study, trials);
  const rows = metrics.flatMap((metric, i) => {
    const peak = Math.max(0, ...summary.filter(item => item.observations[i].length).map(item => item.means[i]));
    return [
      ...summary.map(({ arm, means, observations }) => ({ kind: "mean", arm, metric, value: observations[i].length ? means[i] : null, peak })),
      ...trials.map(({ arm, seed, state }) => ({ kind: "trial", arm, seed, metric, value: studyValue(study.entry, state[metric], metric) })),
    ];
  });
  await viewer.ui.showStudy({ id: spec.id, metrics, steps: design.steps,
    seeds: design.seeds.length, rows: rows.map((row, index) => ({ id: String(index), ...row })) });
}

export async function studyCommand(text, progress) {
  const [, action = "list", id, template, seeds, steps, ...extra] = text.split(/\s+/);
  if (action === "forecast" && !id)
    return { text: "Compare synthetic projections on matched scenarios. Nothing is applied to your town.",
      href: new URL("./studies.html?cityTime#forecast", import.meta.url).href, label: "Forecast study outcomes" };
  if (action === "list" && !id) {
    const lines = [...catalog.values()].map(entry => `${entry.id}: ${entry.title}`);
    for (const saved of savedStudies()) lines.push(`${saved.id}: ${saved.template} (local)`);
    return { text: [...lines, "/studies create my-review review-gates 7,19", "/studies run my-review"].join("\n"),
      href: new URL("./studies.html", import.meta.url).href, label: "Browse studies" };
  }
  let study;
  if (action === "create" && id && template && !extra.length) {
    if (seeds && !/^\d+(,\d+)*$/.test(seeds)) throw new Error("Use comma-separated seeds, e.g. 7,19.");
    study = await registerStudy({ id, template, ...(seeds && { seeds: seeds.split(",").map(Number) }),
      ...(steps && { steps: Number(steps) }) });
  } else if (action === "register" && id) {
    study = await registerStudy(JSON.parse(text.replace(/^\/studies\s+register\s+/, "")));
  } else if (["run", "show", "share", "dashboard"].includes(action) && id && !template) {
    study = await resolveStudy(savedStudies().find(item => item.id === id) ?? id);
  } else {
    throw new Error("Usage: /studies list | forecast | create ID TEMPLATE [7,19] [STEPS] | register JSON | show/run/dashboard/share ID");
  }
  const { spec, entry, design, runs } = study;
  let reply = `${spec.id} · ${runs.length} trials · ${design.steps} steps\n${entry.question}`;
  if (action === "run") {
    const { summary } = await runStudy(study, progress);
    reply = `${spec.id} · ${runs.length} trials complete. Means by arm:\n` + summary.map(({ arm, means }) =>
      `${arm}: ${entry.metrics.map((name, i) => `${name} ${+means[i].toFixed(3)}`).join(", ")}`).join("\n");
  } else if (action === "share") reply = shareLink(spec);
  else if (action === "create" || action === "register") reply += `\nRegistered locally. Try /studies run ${spec.id}`;
  return { text: reply, href: studyLink(spec), label: "Study details and downloads",
    ...(["run", "dashboard"].includes(action) && { study }) };
}
