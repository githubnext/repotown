const reports = {
  evidence: { title: "Policy qualification", panels: {
    progress: "Qualification history", baselines: "Baseline agreement", intervals: "Paired differences and confidence limits",
    frontier: "Pareto frontier", stress: "Stress cases", equivalence: "CPU and WebGPU equivalence", performance: "Inference costs",
    shadow: "Shadow preferences", drift: "Monitoring: Jensen-Shannon divergence",
  } },
  dataset: { title: "Policy data", panels: {
    quality: "Data quality", distribution: "Feature distribution by bin", coverage: "Marginal and joint coverage", distributions: "Feature median and quartiles",
    gaps: "Coverage gaps", groups: "Actions by group", histograms: "Feature histograms", correlations: "Pearson and rank correlations",
  } },
  learning: { title: "Policy learning", panels: {
    trend: "Training and validation loss", loss: "Loss by epoch", optimization: "Generalization gap and gradient range",
    capacity: "Sample efficiency by model size", curves: "Learning and capacity curves",
    search: "Hyperparameter comparisons", ablation: "Feature group effects", importance: "Permutation importance and sensitivity",
  } },
};

const charts = {
  trend: { panel: "loss", unit: "epoch", series: "detail" },
  capacity: { panel: "capacity", unit: "%", series: "label" },
  distribution: { panel: "histograms", unit: "bin", series: "label" },
};

function dashboard(id, { title, panels }) {
  const items = [], definitions = {};
  for (const [key, name] of Object.entries(panels)) {
    const range = ["intervals", "distributions", "optimization"].includes(key);
    const fields = ["label", "value", ...range ? ["low", "high"] : [], "detail"];
    const columns = fields.map(name => ({ name, label: name === "label" ? "Measure" : name[0].toUpperCase() + name.slice(1) }));
    const chart = charts[key];
    const query = chart ? `SELECT step, value, ${chart.series} FROM policy WHERE panel = '${chart.panel}'${key === "distribution" ? " AND label = :feature" : ""}` :
      `SELECT ${fields.join(", ")} FROM policy WHERE panel = '${key}'`;
    const plugin = chart ? { kind: "TimeSeriesChart", spec: { timeField: "step", xUnit: chart.unit, seriesField: chart.series, decimals: 4 } } :
      { kind: "Table", spec: { columns, decimals: 6 } };
    definitions[key] = { kind: "Panel", spec: { display: { name }, plugin,
      queries: [{ kind: "TableQuery", spec: { plugin: { kind: "RepoTownSQLQuery", spec: { id: key, query } } } }] } };
    items.push({ x: 0, y: items.length * 5, width: 12, height: 5, content: { $ref: `#/spec/panels/${key}` } });
  }
  return { id, point: "dashboards", view: { apiVersion: "repotown.dev/v1alpha1", kind: "Dashboard", metadata: { name: id },
    spec: { display: { name: title, description: "Imported synthetic study. No data means no evidence, not a pass." },
      ...(id === "dataset" && { variables: [{ kind: "TextVariable", spec: { name: "feature", value: "ageHours" } }] }),
      panels: definitions, layouts: [{ kind: "Grid", spec: { items } }] } } };
}

export function policyDashboards() {
  return { version: 1, id: "policy.lab", contributes: Object.entries(reports).map(([id, report]) => dashboard(id, report)) };
}

const hash = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const rowKeys = ["label", "detail", "panel", "value", "low", "high", "step"];
const metadata = ["version", "experiment", "state", "model", "artifacts", "rows"];
export function validatePolicyReport(report, maxRows) {
  const artifacts = report?.artifacts;
  if (report?.version !== 1 || Object.keys(report).some(k => !metadata.includes(k)) || !hash(report.experiment) ||
      typeof report.state !== "string" || !report.state || report.model !== null && !hash(report.model) ||
      !artifacts || !Array.isArray(artifacts.history) || artifacts.history.some(e => !hash(e?.artifact) || !Number.isInteger(e.sequence)) ||
      Object.keys(artifacts).some(key => !["model", "dataset", "qualification", "history"].includes(key)) ||
      !Array.isArray(report.rows) || report.rows.length > maxRows ||
      report.rows.some(row => !row || Object.keys(row).some(key => !rowKeys.includes(key)) ||
        ["label", "detail", "panel"].some(key => typeof row[key] !== "string") ||
        ["value", "low", "high", "step"].some(key => row[key] !== null && !Number.isFinite(row[key]))))
    throw new TypeError("Invalid policy report");
  for (const type of ["model", "dataset"]) {
    const card = artifacts[type];
    if (card !== undefined && (card?.version !== 1 || card.type !== type || card.experiment !== report.experiment ||
        typeof card.markdown !== "string" || "weights" in card || "runs" in card ||
        (type === "model" ? !hash(card.revision) || report.model && card.revision !== report.model : !hash(card.dataset))))
      throw new TypeError(`Invalid policy ${type} card`);
  }
  const gate = artifacts.qualification;
  if (gate !== undefined && (gate?.version !== 1 || gate.model !== report.model || typeof gate.passed !== "boolean"))
    throw new TypeError("Invalid policy qualification");
}
