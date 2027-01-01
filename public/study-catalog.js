import { elements } from "./engine/modules/dom.js";
import { gradeStrategies } from "./engine/modules/gameplay-graders.js";
import { meanBarData } from "./engine/modules/ui/dashboard-data.js";
import { meanBars } from "./engine/modules/ui/boxplot.js";
import { browserStudyDiagnostics, formatStudyDiagnostics } from "./engine/modules/study-diagnostics.js";
import { batch, derived, effect, onCleanup, render, state } from "./engine/modules/ui/reactive.js";
import { responsibilityText } from "./organization.js";
import { automationResults, inspectAutomation } from "./cracktro/studies/automation-results.js";
import {
  catalog, consumeStudiesToken, dashboard, gameplayFamilies, isSnapshotExplore, lastRun, loadStudyRun,
  lastRunMeasurementMetadata, registerStudy, resolveStudiesApi, resolveStudy, runStudy, savedStudies, savedStudiesKey, shareLink,
  studyHistoricalDoc, studyLink, studyValue,
} from "./studies.js";
import { metricDefinition, validateMetricDependencyGraph } from "./study-metrics.js";

const h = elements(document);
const main = document.querySelector("main");
const status = document.querySelector('[role="status"]');
const page = new AbortController();
const { signal } = page;
window.addEventListener("pagehide", event => { if (!event.persisted) page.abort(); });

function download(label, file, data, build = h) {
  return build("button", { onclick() {
    const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    h("a", { href, download: file }).click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } }, label);
}

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 3 });
const label = name => name[0].toUpperCase() + name.slice(1).replace(/[A-Z]/g, c => ` ${c.toLowerCase()}`);
const quantity = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"}`;
const metricLabel = (entry, name) => entry.metricDefinitions?.[name]?.label ?? label(name);

function factorValue(config, factor) {
  if (!Number.isInteger(factor.bit) || typeof config?.mask !== "number") return null;
  return (config.mask & (1 << factor.bit)) === 0 ? factor.low : factor.high;
}

function factorTable(entry) {
  const factors = entry.factorial?.factors ?? [];
  if (factors.length === 0) return null;
  return h("table", { "aria-label": "Factorial assumptions" },
    h("thead", {}, h("tr", {}, ["Factor", "Low", "High"].map(title => h("th", { scope: "col" }, title)))),
    h("tbody", {}, factors.map(factor => h("tr", {},
      h("th", { scope: "row" }, factor.name ?? factor.id),
      h("td", {}, String(factor.low)),
      h("td", {}, String(factor.high))))));
}

function modelLimitations(entry, recorded = false) {
  const limitations = (entry.limitations ?? []).filter(item =>
    !Array.isArray(item.measurements) || item.measurements.length === 0);
  if (limitations.length === 0) return null;
  return h("section", {},
    h("h3", {}, `${recorded ? "Recorded" : "Current catalog"} study-level limitations`),
    h("ul", {}, limitations.map(item => h("li", {},
      h("strong", {}, `${item.classification ?? "Unclassified"}: ${item.quantity ?? "Unspecified quantity"}. `),
      item.basis ?? "Basis not declared.",
      item.source ? h("p", {}, `Declared source: ${item.source}`) : null,
      h("br"),
      h("small", {}, limitationApplicability(item))))));
}

function limitationApplicability(item) {
  const applicability = item.applicability ?? {};
  const scope = [
    applicability.population && `population: ${applicability.population}`,
    applicability.operatingRegime && `operating regime: ${applicability.operatingRegime}`,
    Object.hasOwn(applicability, "forecastHorizonDays") &&
      `forecast horizon: ${applicability.forecastHorizonDays == null ? "not specified" : `${applicability.forecastHorizonDays} days`}`,
    applicability.intendedUse && `intended use: ${applicability.intendedUse}`,
  ].filter(Boolean);
  return scope.length ? `Applies to ${scope.join("; ")}.` : "Applicability not declared.";
}

function measurementLimitations(entry, snapshot = null) {
  const metrics = snapshot?.metrics ?? entry.metrics;
  const limitations = snapshot?.limitations ?? entry.limitations ?? [];
  const metricsSet = new Set(metrics);
  const metricLabels = snapshot
    ? { ...entry, metricDefinitions: snapshot.metricDefinitions }
    : entry;
  const applicable = metrics.flatMap(metric => {
    const definition = snapshot
      ? snapshot.metricDefinitions[metric]
      : metricDefinition(entry, metric);
    return (definition.limitations ?? []).map(limitation => ({ metric, definition, limitation }));
  });
  const unmatched = limitations.flatMap(limitation =>
    (Array.isArray(limitation.measurements) ? limitation.measurements : [])
      .filter(metric => !metricsSet.has(metric))
      .map(metric => ({ metric, limitation })));
  if (applicable.length === 0 && unmatched.length === 0) return null;
  return h("section", {},
    h("h3", {}, `${snapshot ? "Recorded" : "Current catalog"} measurement limitations`),
    h("ul", {}, [
      ...applicable.map(({ metric, definition, limitation }) => h("li", {},
        h("strong", {}, `${metricLabel(metricLabels, metric)} - ${limitation.classification ?? "Unclassified"}: ${limitation.quantity ?? "Unspecified quantity"}.`),
        h("p", {}, `Basis: ${limitation.basis ?? "Not declared."}`),
        h("p", {}, `Metric source mechanism: ${definition.sourceMechanism}; declared epistemic status: ${definition.epistemicStatus}.`),
        limitation.source ? h("p", {}, `Declared source: ${limitation.source}`) : null,
        limitation.propagatedFrom?.length
          ? h("p", {}, `Also applies through explicitly declared metric dependencies from ${limitation.propagatedFrom.join(", ")}.`)
          : null,
        h("small", {}, limitationApplicability(limitation)))),
      ...unmatched.map(({ metric, limitation }) => h("li", {},
        h("strong", {}, `Declared for metric not included in this result: ${metric}. `),
        `${limitation.classification ?? "Unclassified"}: ${limitation.quantity ?? "Unspecified quantity"}. `,
        limitation.basis ?? "Basis not declared.",
        limitation.source ? h("p", {}, `Declared source: ${limitation.source}`) : null,
        h("br"),
        h("small", {}, limitationApplicability(limitation)))),
    ]));
}

function metricNotes(entry) {
  const definitions = entry.metricDefinitions ?? {};
  const notes = Object.entries(definitions);
  if (notes.length === 0) return null;
  return h("section", {},
    h("h3", {}, "Measurement semantics"),
    h("ul", {}, notes.map(([id, definition]) => h("li", {},
      h("strong", {}, `${definition.label ?? label(id)}: `),
      definition.description))));
}

function organizationHistory(state) {
  const days = JSON.parse(state.history);
  const roles = Object.entries(JSON.parse(state.roles));
  return h("details", {}, h("summary", {}, `Bottleneck: ${state.bottleneck}`),
    h("p", {}, "Completed / tested · operations · AI Credits spent"),
    ...days.map(d => h("div", {}, `Day ${d.day}: ${d.completed} / ${d.qualified} · ${d.interventions} · ${d.spent}`)),
    ...roles.map(([id, r]) => h("div", {}, responsibilityText(id, r),
      h("div", {}, `${r.setup} setup · ${r.maintenance} maintenance · ${r.credits} AI Credits · ${r.residentSeconds} resident seconds`))));
}

function isMeasurementMetadataSnapshot(snapshot) {
  return snapshot && typeof snapshot === "object" &&
    snapshot.source && typeof snapshot.source.studyId === "string" &&
    typeof snapshot.source.templateId === "string" &&
    typeof snapshot.capturedAt === "string" &&
    Number.isInteger(snapshot.measurementVersion) &&
    Number.isInteger(snapshot.metricDependencyGraphVersion) &&
    Array.isArray(snapshot.metrics) && snapshot.metrics.every(metric => typeof metric === "string") &&
    Array.isArray(snapshot.limitations) &&
    snapshot.metricDefinitions && typeof snapshot.metricDefinitions === "object" &&
    !Array.isArray(snapshot.metricDefinitions) &&
    snapshot.metrics.every(metric => snapshot.metricDefinitions[metric] &&
      Array.isArray(snapshot.metricDefinitions[metric].limitations ?? []));
}

function recordedMeasurementMetadata(snapshot) {
  const { status: graphStatus, coverage } = validateMetricDependencyGraph(snapshot);
  const declarationsKnown = snapshot.limitationDeclarationsKnown === true ||
    (snapshot.limitationDeclarationsKnown === undefined && snapshot.limitations.length > 0);
  return h("section", {},
    h("h3", {}, "Run-recorded measurement metadata"),
    h("p", {}, `Catalog entry ${snapshot.source.studyId} (template ${snapshot.source.templateId}), captured ${snapshot.capturedAt}. Study measurement version ${snapshot.measurementVersion}; metric dependency graph version ${snapshot.metricDependencyGraphVersion}.`),
    h("p", {}, "This snapshot was saved with the browser-local run. Browser storage can be edited; it is not an authenticated provenance record."),
    h("p", { class: "hint" }, `The recorded metric dependency graph is ${graphStatus} (${coverage}).`,
      graphStatus !== "complete" ? " Downstream limitations may be missing." : ""),
    !declarationsKnown ? h("p", { class: "hint" }, "Recorded limitation declarations are unknown.") : null,
    h("p", { class: "hint" }, "The current title, design, plots and Inputs and assumptions use the currently loaded catalog. The limitation disclosures here use the run-recorded snapshot."));
}

function unavailableMeasurementMetadata() {
  return h("section", {},
    h("h3", {}, "Historical measurement provenance unavailable"),
    h("p", {}, "This browser-local run predates recorded measurement metadata, or its snapshot is incomplete. Its historical metric versions, dependency graph and limitation declarations cannot be recovered."),
    h("p", {}, "The limitation details below come from the current catalog only; they are not evidence of what applied when the run was made."));
}

function results(study, {
  rows,
  summary = dashboard(study, rows),
  measurementMetadataSnapshot = null,
  measurementMetadataUnavailable = false,
}, signal) {
  const { design, spec, entry } = study;
  const hasRecordedMetadata = isMeasurementMetadataSnapshot(measurementMetadataSnapshot);
  const { metrics } = entry;
  const plots = metrics.map((_, i) => meanBarData(summary.map(({ arm, observations }) =>
    ({ label: arm, values: observations[i] }))));
  const cards = metrics.map((metric, i) => h("article", {}, h("h3", {}, metricLabel(entry, metric)), meanBars(h, plots[i])));
  const body = h("tbody");
  const count = h("small", { "aria-live": "polite" });
  const armFilter = state(""), seedFilter = state("");
  const filter = (name, items, selection) => h("select", {
    "aria-label": `Filter by ${name}`, onchange: event => selection.set(event.target.value) },
    h("option", { value: "" }, `All ${name}s`), items.map(item => h("option", { value: item }, String(item))));
  const ordered = [...rows].sort((a, b) => a.seed - b.seed);
  const selected = derived(() => {
    const arm = armFilter.get(), seed = seedFilter.get();
    return ordered.filter(row => (!arm || row.arm === arm) && (!seed || String(row.seed) === seed));
  }, { signal });
  render(count, () => `${selected.get().length} of ${rows.length}`, { signal });
  render(body, h => selected.get().map(({ arm, seed, state }) => {
    const url = new URL(studyLink(spec));
    url.search = new URLSearchParams({ cityTime: "", arm, seed: String(seed) }).toString();
    const town = entry.exploreMode === "aggregate"
      ? h("span", { title: "Aggregate model outputs have no faithful interactive town replay." }, "Aggregate only")
      : h("a", { class: "explore", href: url.href, target: "_blank", rel: "noopener",
        "aria-label": `Explore ${arm}, seed ${seed} in RepoTown (new tab)` }, "Explore ↗");
    return h("tr", { "data-key": JSON.stringify([arm, seed]) }, h("td", {}, arm), h("td", {}, seed),
      h("td", {}, town, entry.id === "organizational-leverage" ? organizationHistory(state) : null),
      metrics.map(metric => {
        const value = studyValue(entry, state[metric], metric);
        return value == null ? h("td", { title: "Not observed" }, "—") :
          h("td", { title: entry.metricDefinitions?.[metric]?.description ?? String(value) }, number.format(value));
      }));
  }), { signal });
  return h("section", {},
    h("div", { class: "heading" }, h("h2", {}, "Results"),
      download("Download results", `${spec.id}-results.json`, { study: spec, design, rows })),
    h("p", { class: "hint" }, studyHistoricalDoc(study.entry) ? `Means across ${quantity(design.seeds.length, "seed")} per arm.` :
      `Means across ${quantity(design.seeds.length, "matched seed")}.`,
      plots.some(plot => plot.bars.some(bar => bar.whisker)) ? " Whiskers show 95% bootstrap confidence intervals." : ""),
    ...(study.entry.interpretation ? [h("p", {}, study.entry.interpretation)] : []),
      hasRecordedMetadata ? recordedMeasurementMetadata(measurementMetadataSnapshot) :
        measurementMetadataUnavailable ? unavailableMeasurementMetadata() : null,
      modelLimitations(hasRecordedMetadata
        ? { ...entry, limitations: measurementMetadataSnapshot.limitations } : entry, hasRecordedMetadata),
      measurementLimitations(hasRecordedMetadata ? {
        ...entry,
        limitations: measurementMetadataSnapshot.limitations,
      } : entry, hasRecordedMetadata ? measurementMetadataSnapshot : null),
      hasRecordedMetadata ? h("p", { class: "hint" },
        "Current catalog context is distinct from the run snapshot; see Inputs and assumptions for current measurement definitions.") : null,
    entry.id === "going-viral" ? h("details", {}, h("summary", {}, "Strategy viability and quality gates"),
      h("p", {}, "Viability requires reaching the objective on at least half the seeds. Gate passes also require every configured check. Neither measures enjoyment."),
      h("pre", {}, JSON.stringify(gradeStrategies(rows, Object.keys(design.arms), design.seeds), null, 2))) : null,
    study.entry.id === "cost-of-automation" ? automationResults(study, rows) : null,
    h("div", { class: "grid" }, cards),
    h("div", { class: "heading" }, h("h2", {}, "Attempts"), h("div", { class: "actions" }, count,
      filter("arm", Object.keys(design.arms), armFilter), filter("seed", design.seeds, seedFilter))),
    h("p", { class: "hint" }, entry.exploreMode === "aggregate"
      ? "Aggregate outputs have no faithful interactive town replay; inspect the measurements below."
      : "Explore opens the selected attempt in a separate RepoTown tab at the final step."),
    h("div", { class: "scroll" }, h("table", { "aria-label": "Individual attempts" },
      h("thead", {}, h("tr", {}, ["Arm", "Seed", "Town", ...metrics.map(metric => metricLabel(study.entry, metric))].map(title => h("th", { scope: "col" }, title)))), body)));
}

async function mount() {
  consumeStudiesToken();
  const params = new URLSearchParams(location.search);
  const hash = decodeURIComponent(location.hash.slice(1));
  const requestedRunId = params.get("run") || (hash.startsWith("run:") ? hash.slice(4).trim() : null);
  if (!requestedRunId && hash === "research-laboratory") {
    const { laboratory } = await import("./research/dashboard.js");
    return laboratory(main, status, download);
  }
  if (!requestedRunId && ["calibration", "calibration-reviews", "calibration-reconstruction", "calibration-adequacy", "calibration-predictive", "policy-laboratory"].includes(hash)) {
    const { calibrationDashboard } = await import("./calibration-dashboard.js");
    return calibrationDashboard(main, status, download, hash);
  }
  if (!requestedRunId && hash === "forecast") {
    const { forecastDashboard } = await import("./forecast/dashboard.js");
    return forecastDashboard(main, status, download);
  }
  if (!requestedRunId && hash === "optimize") {
    const { optimizationDashboard } = await import("./optimization-dashboard.js");
    return optimizationDashboard(main, status, download);
  }
  const saved = savedStudies();
  if (!hash && !requestedRunId) {
    main.append(h("h1", {}, "RepoTown studies"), h("p", {}, "Compare policies on the same seeds. Runs stay in your browser and never change your town."),
      h("p", {}, "Create a study in Clover chat: ", h("code", {}, "/studies create my-review review-gates 7,19")),
      h("p", {}, h("a", { href: "?cityTime#forecast" }, "Forecast study outcomes"), " · Prediction bands, risk and matched sensitivities"),
      h("p", {}, h("a", { href: "#calibration" }, "Inspect enterprise calibration"), " · Compare plausible towns and withheld outcomes"),
      h("p", {}, h("a", { href: "#policy-laboratory" }, "The Policy Laboratory"), " · Predict, register and challenge an automation policy"),
      h("p", {}, h("a", { href: "#research-laboratory" }, "The Research Laboratory"), " · Spend a limited budget to distinguish competing explanations"),
      h("p", {}, h("a", { href: "#optimize" }, "Optimize gameplay policies"), " · Adaptive director, progressive deployments and software architecture"));
    const grid = h("div", { class: "grid catalog" });
    main.append(grid);
    const builtins = Array.from([...catalog.keys(), ...gameplayFamilies.keys()], id => ({ id }));
    const local = state(saved);
    window.addEventListener("storage", event => {
      if (event.storageArea === localStorage && (event.key === savedStudiesKey || event.key === null)) local.set(savedStudies());
    }, { signal });
    render(grid, h => [...builtins, ...local.get()].map(spec => {
      const entry = gameplayFamilies.get(spec.id) ?? catalog.get(spec.template ?? spec.id);
      return h("article", { "data-key": spec.id }, h("code", {}, spec.id), h("h2", {}, h("a", { href: studyLink(spec) }, entry.title)),
        h("p", {}, entry.question), h("small", {}, entry.metrics.map(label).join(" · ")));
    }), { signal });
    return;
  }
  let persisted = null;
  if (requestedRunId) {
    persisted = await loadStudyRun(requestedRunId);
  }
  const targetSpec = persisted
    ? (persisted.spec ?? persisted.run?.spec ?? persisted.run?.studyId ?? (hash && !hash.startsWith("run:") ? (hash.startsWith("{") ? JSON.parse(hash) : hash) : null))
    : (hash.startsWith("{") ? JSON.parse(hash) : hash);
  const study = await resolveStudy(targetSpec);
  const { spec, entry, design, runs } = study;
  const historicalDoc = studyHistoricalDoc(entry);
  document.title = `${entry.title} · RepoTown studies`;
  if (params.has("arm") || params.has("seed")) {
    const trial = runs.find(run => run.arm === params.get("arm") && String(run.seed) === params.get("seed"));
    if (!trial || !params.has("cityTime")) throw new Error("Invalid study attempt.");
    if (entry.exploreMode === "aggregate")
      throw new Error("This study has aggregate outputs and no faithful interactive town replay.");
    if (entry.id === "security-campaigns") {
      const { securityOperations } = await import("./cracktro/studies/security-operations.js");
      main.append(h("a", { href: studyLink(spec) }, "← Study results"), await securityOperations(trial, download, true));
      status.remove();
      return;
    }
    if (entry.id === "campaign-portfolio") {
      const { campaignLab } = await import("./cracktro/studies/campaign-lab.js");
      main.append(h("a", { href: studyLink(spec) }, "← Study results"), await campaignLab(trial, download, true));
      status.remove();
      return;
    }
    if (entry.id === "learning-dividend") {
      const { learningLab } = await import("./cracktro/studies/learning-lab.js");
      main.append(h("a", { href: studyLink(spec) }, "← Study results"), await learningLab(trial, download, true));
      status.remove();
      return;
    }
    if (entry.id === "centralization-dividend") {
      const { ownershipLab } = await import("./cracktro/studies/ownership-lab.js");
      main.append(h("a", { href: studyLink(spec) }, "← Study results"), await ownershipLab(trial, download, true));
      status.remove();
      return;
    }
    if (entry.id === "cost-of-automation") {
      status.textContent = "Replaying enterprise decisions…";
      main.append(h("a", { href: studyLink(spec) }, "← Study results"));
      await inspectAutomation(main, trial, download);
      status.remove();
      return;
    }
    if (["coordination-tax", "monday-morning"].includes(entry.id)) {
      location.replace(`./portfolio.html${location.search}${location.hash}`);
      return;
    }
    document.body.className = "town";
    document.querySelector("nav").replaceChildren(h("a", { href: studyLink(spec) }, "← Study results"),
      entry.title, h("strong", {}, trial.arm), `Seed ${trial.seed} · Step ${trial.steps}`,
      h("span", {}, entry.id === "shared-build" ? "Investigation · commit before reveal" :
        entry.id === "dummy" ? "Queue snapshot: closed issues represent reviewed items." :
        isSnapshotExplore(entry) ? "Worker snapshot at cutoff, not a city replay." : "Paused at cutoff"));
    status.textContent = "Loading attempt…";
    const { explore } = await import("./study-town.js");
    await explore(main, entry.id, trial);
    status.remove();
    return;
  }
  const actions = h("div", { class: "actions" });
  const diagnostics = h("section", { "aria-label": "Study diagnostics" });
  const output = h("div");
  const progress = h("progress", { hidden: true, max: runs.length, "aria-label": "Completed attempts" });
  const active = state(/** @type {AbortController | null} */ (null));
  const completed = state(0);
  const notice = state("");
  const persistedComplete = persisted?.rows?.length === runs.length;
  const rows = persistedComplete ? persisted.rows : persisted ? null : lastRun(study);
  const browserLocalRun = persisted?.source === "browser" || !persisted;
  const measurementMetadataSnapshot = persisted?.source === "browser"
    ? persisted.run?.measurementMetadataSnapshot ?? null
    : !persisted ? lastRunMeasurementMetadata(study) : null;
  const measurementMetadataUnavailable = Boolean(rows && browserLocalRun &&
    !isMeasurementMetadataSnapshot(measurementMetadataSnapshot));
  const result = state(rows ? {
    rows, summary: undefined, measurementMetadataSnapshot, measurementMetadataUnavailable,
  } : null);
  const initial = result.get();
  const diagnosis = state(null);
  async function inspectServerRun(runId) {
    const api = await resolveStudiesApi();
    if (!api) throw new Error("The local Studies API is unavailable.");
    const response = await fetch(api.endpoint, {
      method: "POST", mode: "same-origin", redirect: "error", cache: "no-store", signal,
      headers: { Authorization: `Bearer ${api.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "diagnose", runId }),
    });
    const report = await response.json();
    if (!response.ok) throw new Error(report.error ?? "Could not inspect this run.");
    return report;
  }
  async function inspect() {
    const snapshot = result.get();
    const saved = snapshot === initial ? persisted : null;
    try {
      const report = saved?.source === "server" ? await inspectServerRun(requestedRunId) : await browserStudyDiagnostics(study, {
        runId: saved?.run.runId, status: saved?.run.status ?? "completed",
        rows: snapshot?.rows ?? saved?.rows, measurementMetadataSnapshot: snapshot?.measurementMetadataSnapshot ??
          saved?.run.measurementMetadataSnapshot,
      });
      if (!signal.aborted && snapshot === result.get()) diagnosis.set(report);
    } catch (error) {
      notice.set(`Diagnostics unavailable: ${error.message}`);
    }
  }
  render(diagnostics, h => {
    const report = diagnosis.get();
    return report ? [
      h("div", { class: "heading" }, h("h2", {}, "Study diagnostics"),
        download("Download diagnostics", `${spec.id}-diagnostics.json`, report, h)),
      h("pre", {}, formatStudyDiagnostics(report)),
    ] : null;
  }, { signal });
  const browserRunnable = study.browserRunnable !== false;
  render(status, notice.get, { signal });
  effect(() => {
    progress.hidden = !active.get();
    progress.value = completed.get();
  }, { signal });
  async function start() {
    const controller = new AbortController();
    batch(() => {
      active.set(controller);
      completed.set(0);
      notice.set("Starting study…");
    });
    try {
      const next = await runStudy(study, (done, total) => {
        completed.set(done);
        notice.set(`${done} of ${total} attempts complete…`);
      }, { signal: AbortSignal.any([signal, controller.signal]) });
      diagnosis.set(null);
      result.set({ ...next, measurementMetadataUnavailable: false });
      notice.set("Run complete. Saved in this browser.");
    } catch (error) {
      notice.set(error?.name === "AbortError" ? "Study cancelled." : error.message);
    } finally {
      active.set(null);
    }
  }
  let link;
  try {
    link = shareLink(spec);
  } catch { link = null; }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      notice.set("Study link copied. Results stay in this browser.");
    } catch { notice.set(`Copy this link: ${link}`); }
  }
  const registered = state(catalog.has(spec.id) || gameplayFamilies.has(spec.id) ||
    saved.some(item => JSON.stringify(item) === JSON.stringify(spec)));
  async function register() {
    try {
      await registerStudy(spec);
      registered.set(true);
      notice.set("Added to your studies.");
    } catch (error) { notice.set(error.message); }
  }
  const links = [];
  if (entry.id === "calibrated-enterprise") links.push(["#calibration", "Inspect calibration evidence"]);
  if (entry.id === "reconstructed-enterprise") links.push(["#calibration-reconstruction", "Inspect rolling forecasts"]);
  const replay = entry.id === "dummy" ? "./cracktro/studies/dummy.html" : `https://githubnext.github.io/repotown/cracktro/#com-${entry.id}`;
  if (entry.id === "going-viral") {
    const scenarios = new Map();
    for (const { config, arm, seed } of runs) {
      const { policy, ...options } = config;
      const { definition, gameVersion, ...settings } = options;
      const key = JSON.stringify({ definition, gameVersion, settings, seed: runs[0].seed });
      if (seed === runs[0].seed && !scenarios.has(key)) scenarios.set(key, arm.split("/")[0]);
    }
    for (const [trace, name] of scenarios) links.push([`./going-viral.html#${encodeURIComponent(trace)}`,
      spec.family ? `Play ${name}` : name === runs[0].arm ? "Play these settings" : `Play ${name}`]);
    links.push(["#optimize", "Optimize variants"]);
  }
  render(actions, h => {
    const controller = active.get();
    return [
      h("button", { class: "primary", disabled: !!controller || !browserRunnable, onclick: start,
        title: browserRunnable ? "" : "Host study exceeds the 64-seed / 128-trial browser worker cap; run or resume via repotown CLI or MCP." },
      result.get() ? "Run again" : browserRunnable ? "Run study" : "Host-scale run (CLI / MCP)"),
      h("button", { hidden: !controller, onclick: () => controller?.abort(new DOMException("Cancelled by user.", "AbortError")) }, "Cancel"),
      result.get() || persisted ? h("button", { onclick: inspect }, "Inspect evidence") : null,
      link ? h("button", { onclick: copy }, "Copy study link") : null,
      download("Download entry", `${spec.id}.json`, spec, h),
      !registered.get() ? h("button", { onclick: register }, "Register study") : null,
      links.map(([href, text]) => h("a", { href }, text)),
    ];
  }, { signal });
  const exercise = entry.id === "security-campaigns" ?
    await (await import("./cracktro/studies/security-operations.js")).securityOperations(runs[0], download) :
    entry.id === "campaign-portfolio" ?
    await (await import("./cracktro/studies/campaign-lab.js")).campaignLab(runs.find(r => r.arm === "Independent") ?? runs[0], download) :
    entry.id === "learning-dividend" ?
    await (await import("./cracktro/studies/learning-lab.js")).learningLab(runs.find(r => r.arm === "Local enterprise") ?? runs[0], download) :
    entry.id === "centralization-dividend" ?
    await (await import("./cracktro/studies/ownership-lab.js")).ownershipLab(runs.find(r => r.arm === "CAO") ?? runs[0], download) :
    entry.id === "runner-provisioning" ?
    (await import("./cracktro/studies/surge-exercise.js")).surgeExercise(h, runs[0].seed) : entry.id === "actions-capacity" ?
    (await import("./cracktro/studies/commons-exercise.js")).runnerCommons(h, runs[0]) : entry.id === "enterprise-capacity" ?
    (await import("./cracktro/studies/enterprise-exercise.js")).enterpriseCommons(h, runs[0].seed) : null;
  main.append(h("small", {}, h("code", {}, spec.id)), h("h1", {}, entry.title), h("p", {}, entry.question),
    ...(persisted ? [h("p", { class: "hint" },
      `Loaded ${persisted.source === "server" ? "local server" : "saved"} run `,
      h("code", {}, requestedRunId),
      persisted.run?.status ? ` · ${persisted.run.status}` : "",
      ` · ${(persisted.rows ?? []).length} of ${runs.length} attempts.`)] : []),
    ...(historicalDoc ? [h("p", { class: "hint" }, "Current engine, not archived results. One step runs the full trial. Compare arms within the same workload only.")] : []),
    h("div", { class: "setup" }, h("p", {}, h("strong", {}, quantity(runs.length, "attempt")),
      ` · ${quantity(Object.keys(design.arms).length, "arm")} · ${quantity(design.seeds.length, "seed")} · ${quantity(design.steps, "step")}`),
      actions, status, progress), diagnostics,
    h("details", {}, h("summary", {}, "Inputs and assumptions"),
      h("p", {}, h("a", { href: `https://github.com/githubnext/repotown/blob/main/spec/empirical/${entry.odd}` }, "Study design (ODD)"),
        entry.exploreMode === "aggregate" ? null : " · ", entry.exploreMode === "aggregate" ? null :
          historicalDoc ? h("a", { href: `https://github.com/githubnext/repotown/tree/main/spec/${historicalDoc}` }, "Original study") :
          entry.id === "runner-provisioning" ? h("a", { href: "#actions-capacity" }, "The Runner Commons") :
          h("a", { href: replay }, "Original interactive example"),
        entry.id === "enterprise-capacity" ? h("span", {}, " · ", h("a", { href: "#runner-provisioning" }, "The Monday Morning Surge")) : null),
      factorTable(entry),
      metricNotes(entry),
      h("pre", {}, JSON.stringify(design, null, 2))), ...(exercise ? [exercise] : []), output);
  // Each completed run owns independent filters and any embedded interactive reports.
  effect(() => {
    const snapshot = result.get();
    if (!snapshot) return showArms(output, study, browserRunnable);
    const scope = new AbortController();
    onCleanup(() => scope.abort());
    output.replaceChildren(results(study, snapshot, scope.signal));
  }, { signal });
}

function showArms(output, { entry, design }, browserRunnable) {
  if (entry.factorial?.factors?.length) {
    const armConfigurations = h("details", {},
      h("summary", {}, `Inspect ${Object.keys(design.arms).length} arm configurations`),
      h("div", { class: "grid" }, Object.entries(design.arms).map(([arm, config]) =>
        h("article", {}, h("h3", {}, arm),
          ...entry.factorial.factors.map(factor =>
            h("div", { class: "measure" }, factor.name ?? factor.id,
              h("b", {}, String(factorValue(config, factor)))))))));
    output.append(
      h("div", { class: "heading" }, h("h2", {}, "Factorial arms")),
      h("p", { class: "hint" }, browserRunnable ? "Run here or through ./repotown studies or Clover/MCP; preserve every arm to estimate interactions." :
        "This host-scale full-factorial study runs through ./repotown studies or Clover/MCP; preserve every arm to estimate interactions."),
      factorTable(entry),
      armConfigurations,
      modelLimitations(entry));
  } else {
    output.append(h("div", { class: "heading" }, h("h2", {}, "Study arms")),
      h("div", { class: "grid" }, Object.entries(design.arms).map(([arm, config]) =>
        h("article", {}, h("h3", {}, arm), Object.entries(config).map(([key, value]) =>
          h("div", { class: "measure" }, label(key), h("b", {}, String(value))))))),
      h("p", { class: "hint" }, `Run locally to compare ${entry.metrics.map(metric => metricLabel(entry, metric)).join(", ")}. Results stay in this browser.`));
  }
}

window.addEventListener("hashchange", () => location.reload(), { signal });
mount().catch(error => { status.textContent = error.message; });
