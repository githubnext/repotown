import { globSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { engineFiles, engineRoot, PUBLIC_FILES } from "../src/engine-files.mjs";
import { checkMachine, readModel } from "../skills/repotown/scripts/statebyte.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SKILL = "skills/repotown";
const REFERENCES = `${SKILL}/references`;

// The server imports the source modules; static hosts only need the public tree.
export const RUNTIME_FILES = [...new Set([
  ...PUBLIC_FILES.map(file => `public/${file}`),
  "scripts/study.mjs", "scripts/study-worker.mjs", "scripts/optimize.mjs", "scripts/forecast.mjs",
  ...["enterprise", "enterprise-model", "enterprise-validation", "enterprise-recovery", "weekly-rollout", "policy-rollout", "review-rollout", "interventions", "inference", "discrepancies",
    "telemetry", "benchmark", "calibration", "forecast", "validation", "continuation", "continuation-metrics", "reconstruction",
    "reconstruction-study", "receipts", "recovery", "observations", "adequacy", "adequacy-panel", "adequacy-metrics",
    "predictive", "predictive-fit", "predictive-reference", "predictive-metrics", "predictive-baselines",
    "predictive-report", "campaign-evidence", "pilot", "pilot-analysis", "pilot-design", "pilot-forecast", "pilot-reference",
    "research", "research-benchmark", "research-evidence", "twin", "twin-cli", "twin-evidence", "twin-pilot", "twin-reference"].map(name => `scripts/empirical/${name}.mjs`),
  "scripts/empirical/twin-dashboard.html",
  "spec/empirical/predictive-protocol.json", "spec/empirical/predictive-calibration.md",
  "spec/empirical/intervention-protocol.json", "spec/empirical/pilot-example.json", "spec/empirical/twin-protocol.json",
  ...readdirSync(join(ROOT, "spec/empirical/forecast/v1"), { encoding: "utf8" })
    .filter(file => file.endsWith(".json")).map(file => `spec/empirical/forecast/v1/${file}`),
  ...readdirSync(join(ROOT, "spec/experiments"), { encoding: "utf8" })
    .filter(file => file.endsWith(".json")).map(file => `spec/experiments/${file}`),
  "scripts/replay-github.mjs", "spec/empirical/reconstructed-enterprise.md", "spec/empirical/reconstruction-github.json",
  "scripts/scan-town.mjs", "scripts/playbook-study.mjs", "scripts/extension-design.mjs", "scripts/extension-study.mjs",
  "scripts/extension-capacity-study.mjs", "scripts/extension-decomposition-study.mjs", "scripts/extension-recipe-study.mjs",
  "scripts/check-approvals.mjs", "scripts/policy/statistics.mjs",
  "spec/empirical/cohort.json", "spec/empirical/results.json", "spec/empirical/calibrated-enterprise.md",
  "spec/empirical/enterprise-calibration.md",
  "spec/empirical/testing-effectiveness.md", "spec/empirical/testing-evidence.json", "spec/empirical/studies.md",
  ...engineFiles.filter(file => file.endsWith(".json")).map(file => `src/engine/${file}`),
  ...readdirSync(join(ROOT, "src"), { recursive: true, encoding: "utf8" })
    .filter(file => /\.(mjs|js)$/.test(file)).map(file => `src/${file.replaceAll("\\", "/")}`),
  "src/server/clover.contributes.json",
  "src/server/hosted-login.html",
  ...readdirSync(join(ROOT, REFERENCES), { recursive: true, encoding: "utf8" })
    .filter(file => file.endsWith(".md")).map(file => `${REFERENCES}/${file.replaceAll("\\", "/")}`),
  `${SKILL}/SKILL.md`, `${SKILL}/LICENSE`,
  ...["fetch-runtime.mjs", "statebyte.mjs", "statebyte.schema.json"].map(name => `${SKILL}/scripts/${name}`),
  ...["aw", "dev", "playbook", "research"].map(name => `.repotown/skills/${name}/SKILL.md`),
  "package.json",
  "repotown",
  "LICENSE", "README.md", "spec/city.proto", "release-notes.md",
])].sort().map(file => [file, join(ROOT, file)]);

// Discover independently of the build and release filters so omissions cannot validate themselves.
export function checkRuntimeJSON(files = RUNTIME_FILES) {
  const packaged = new Map(files.map(([path, source]) => [path, source]));
  const root = fileURLToPath(engineRoot);
  for (const name of globSync("**/*.json", { cwd: root })) {
    const file = name.replaceAll("\\", "/");
    const source = readFileSync(join(root, file));
    try {
      if (file.endsWith(".sb.json")) checkMachine(readModel(source.toString()));
      else JSON.parse(source.toString());
    } catch (error) {
      throw new Error(`Invalid src/engine/${file}${error.pointer ?? ""}: ${error.message}`, { cause: error });
    }
    for (const path of [`src/engine/${file}`, `public/engine/modules/${file}`]) {
      const target = packaged.get(path);
      if (!target) throw new Error(`Runtime package is missing ${path}`);
      if (!source.equals(readFileSync(target))) throw new Error(`Runtime package has stale ${path}; run npm run build`);
    }
  }
}
