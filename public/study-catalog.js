import { elements } from "./engine/modules/dom.js";
import { gradeStrategies } from "./engine/modules/gameplay-graders.js";
import { meanBarData } from "./engine/modules/ui/dashboard-data.js";
import { meanBars } from "./engine/modules/ui/boxplot.js";
import { responsibilityText } from "./organization.js";
import { automationResults, inspectAutomation } from "./cracktro/studies/automation-results.js";
import {
  catalog, consumeStudiesToken, dashboard, gameplayFamilies, isSnapshotExplore, lastRun, loadStudyRun,
  registerStudy, resolveStudy, runStudy, savedStudies, shareLink, studyHistoricalDoc, studyLink, studyValue,
} from "./studies.js";

const h = elements(document);
const main = document.querySelector("main");
const status = document.querySelector('[role="status"]');

function download(label, file, data) {
  return h("button", { onclick() {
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

function modelLimitations(entry) {
  const limitations = entry.limitations ?? [];
  if (limitations.length === 0) return null;
  return h("section", {},
    h("h3", {}, "Model limitations"),
    h("ul", {}, limitations.map(item => h("li", {},
      h("strong", {}, `${item.classification}: ${item.quantity}. `),
      item.basis,
      h("br"),
      h("small", {}, `Applies to ${item.applicability.population}; ${item.applicability.operatingRegime}; ${item.applicability.intendedUse}.`)))));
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

function results(study, rows, summary = dashboard(study, rows)) {
  const { design, spec, entry } = study;
  const { metrics } = entry;
  const plots = metrics.map((_, i) => meanBarData(summary.map(({ arm, observations }) =>
    ({ label: arm, values: observations[i] }))));
  const cards = metrics.map((metric, i) => h("article", {}, h("h3", {}, metricLabel(entry, metric)), meanBars(h, plots[i])));
  const body = h("tbody");
  const count = h("small", { "aria-live": "polite" });
  const filter = (name, items) => h("select", { "aria-label": `Filter by ${name}`, onchange: update },
    h("option", { value: "" }, `All ${name}s`), items.map(item => h("option", { value: item }, String(item))));
  const armFilter = filter("arm", Object.keys(design.arms));
  const seedFilter = filter("seed", design.seeds);
  function update() {
    const selected = rows.filter(({ arm, seed }) => (!armFilter.value || arm === armFilter.value) &&
      (!seedFilter.value || String(seed) === seedFilter.value));
    selected.sort((a, b) => a.seed - b.seed);
    count.textContent = `${selected.length} of ${rows.length}`;
    body.replaceChildren(...selected.map(({ arm, seed, state }) => {
      const url = new URL(studyLink(spec));
      url.search = new URLSearchParams({ cityTime: "", arm, seed: String(seed) }).toString();
      const town = study.entry.exploreMode === "aggregate"
        ? h("span", { title: "Aggregate model outputs have no faithful interactive town replay." }, "Aggregate only")
        : h("a", { class: "explore", href: url.href, target: "_blank", rel: "noopener",
          "aria-label": `Explore ${arm}, seed ${seed} in RepoTown (new tab)` }, "Explore ↗");
      return h("tr", {}, h("td", {}, arm), h("td", {}, seed),
        h("td", {}, town, ...(study.entry.id === "organizational-leverage" ? [organizationHistory(state)] : [])),
        metrics.map(metric => {
          const value = studyValue(study.entry, state[metric], metric);
          return value == null ? h("td", { title: "Not observed" }, "—") :
            h("td", { title: study.entry.metricDefinitions?.[metric]?.description ?? String(value) }, number.format(value));
        }));
    }));
  }
  update();
  return h("section", {},
    h("div", { class: "heading" }, h("h2", {}, "Results"),
      download("Download results", `${spec.id}-results.json`, { study: spec, design, rows })),
    h("p", { class: "hint" }, studyHistoricalDoc(study.entry) ? `Means across ${quantity(design.seeds.length, "seed")} per arm.` :
      `Means across ${quantity(design.seeds.length, "matched seed")}.`,
      plots.some(plot => plot.bars.some(bar => bar.whisker)) ? " Whiskers show 95% bootstrap confidence intervals." : ""),
    ...(study.entry.interpretation ? [h("p", {}, study.entry.interpretation)] : []),
    modelLimitations(entry),
    entry.id === "going-viral" ? h("details", {}, h("summary", {}, "Strategy viability and quality gates"),
      h("p", {}, "Viability requires reaching the objective on at least half the seeds. Gate passes also require every configured check. Neither measures enjoyment."),
      h("pre", {}, JSON.stringify(gradeStrategies(rows, Object.keys(design.arms), design.seeds), null, 2))) : null,
    study.entry.id === "cost-of-automation" ? automationResults(study, rows) : null,
    h("div", { class: "grid" }, cards),
    h("div", { class: "heading" }, h("h2", {}, "Attempts"), h("div", { class: "actions" }, count, armFilter, seedFilter)),
    h("p", { class: "hint" }, entry.exploreMode === "aggregate"
      ? "Aggregate outputs have no faithful interactive town replay; inspect the measurements below."
      : "Explore opens the selected attempt in a separate RepoTown tab at the final step."),
    h("div", { class: "scroll" }, h("table", { "aria-label": "Individual attempts" },
      h("thead", {}, h("tr", {}, ["Arm", "Seed", "Town", ...metrics.map(metric => metricLabel(study.entry, metric))].map(title => h("th", { scope: "col" }, title)))), body)));
}

async function render() {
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
    for (const spec of [...Array.from([...catalog.keys(), ...gameplayFamilies.keys()], id => ({ id })), ...saved]) {
      const entry = gameplayFamilies.get(spec.id) ?? catalog.get(spec.template ?? spec.id);
      grid.append(h("article", {}, h("code", {}, spec.id), h("h2", {}, h("a", { href: studyLink(spec) }, entry.title)),
        h("p", {}, entry.question), h("small", {}, entry.metrics.map(label).join(" · "))));
    }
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
  const output = h("div");
  const progress = h("progress", { hidden: true, max: runs.length, "aria-label": "Completed attempts" });
  /** @type {AbortController | null} */
  let controller = null;
  const cancelBtn = h("button", { hidden: true, onclick() {
    controller?.abort(new DOMException("Cancelled by user.", "AbortError"));
  } }, "Cancel");
  const browserRunnable = study.browserRunnable !== false;
  const run = h("button", { class: "primary", disabled: !browserRunnable, title: browserRunnable ? "" : "Host study exceeds the 64-seed / 128-trial browser worker cap; run or resume via repotown CLI or MCP.", async onclick() {
    run.disabled = true;
    cancelBtn.hidden = false;
    controller = new AbortController();
    try {
      status.textContent = "Starting study…";
      progress.hidden = false;
      progress.value = 0;
      const result = await runStudy(study, (done, total) => {
        progress.value = done;
        status.textContent = `${done} of ${total} attempts complete…`;
      }, { signal: controller.signal });
      output.replaceChildren(results(study, result.rows, result.summary));
      run.textContent = "Run again";
      status.textContent = "Run complete. Saved in this browser.";
    } catch (error) {
      status.textContent = error?.name === "AbortError" ? "Study cancelled." : error.message;
    } finally {
      controller = null;
      cancelBtn.hidden = true;
      run.disabled = !browserRunnable;
      progress.hidden = true;
    }
  } }, browserRunnable ? "Run study" : "Host-scale run (CLI / MCP)");
  let canShareLink = false;
  try {
    shareLink(spec);
    canShareLink = true;
  } catch { canShareLink = false; }
  actions.append(run, cancelBtn, ...(canShareLink ? [h("button", { async onclick() {
    try {
      await navigator.clipboard.writeText(shareLink(spec));
      status.textContent = "Study link copied. Results stay in this browser.";
    } catch { status.textContent = `Copy this link: ${shareLink(spec)}`; }
  } }, "Copy study link")] : []), download("Download entry", `${spec.id}.json`, spec));
  if (entry.id === "calibrated-enterprise") actions.append(h("a", { href: "#calibration" }, "Inspect calibration evidence"));
  if (entry.id === "reconstructed-enterprise") actions.append(h("a", { href: "#calibration-reconstruction" }, "Inspect rolling forecasts"));
  if (!catalog.has(spec.id) && !gameplayFamilies.has(spec.id) && !saved.some(item => JSON.stringify(item) === JSON.stringify(spec))) {
    const save = h("button", { async onclick() {
      try {
        await registerStudy(spec);
        save.remove();
        status.textContent = "Added to your studies.";
      } catch (error) { status.textContent = error.message; }
    } }, "Register study");
    actions.append(save);
  }
  const replay = entry.id === "dummy" ? "./cracktro/studies/dummy.html" : `https://githubnext.github.io/repotown/cracktro/#com-${entry.id}`;
  if (entry.id === "going-viral") {
    const scenarios = new Map();
    for (const { config, arm, seed } of runs) {
      const { policy, ...options } = config;
      const { definition, gameVersion, ...settings } = options;
      const key = JSON.stringify({ definition, gameVersion, settings, seed: runs[0].seed });
      if (seed === runs[0].seed && !scenarios.has(key)) scenarios.set(key, arm.split("/")[0]);
    }
    for (const [trace, name] of scenarios) actions.append(h("a", { href: `./going-viral.html#${encodeURIComponent(trace)}` },
      spec.family ? `Play ${name}` : name === runs[0].arm ? "Play these settings" : `Play ${name}`));
    actions.append(h("a", { href: "#optimize" }, "Optimize variants"));
  }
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
      actions, status, progress),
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
  const persistedRows = persisted?.rows?.length === runs.length ? persisted.rows : null;
  const rows = persistedRows ?? lastRun(study);
  if (rows) {
    output.append(results(study, rows));
    run.textContent = "Run again";
  } else if (entry.factorial?.factors?.length) {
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

window.addEventListener("hashchange", () => location.reload());
render().catch(error => { status.textContent = error.message; });
