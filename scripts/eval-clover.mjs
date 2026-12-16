import { appendFile, mkdir, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { parseArgs } from "node:util";
import { generateCases, suiteVersion } from "./clover-eval/cases.mjs";
import { climb, fingerprint, mutatePrompt, promptId, saveJson } from "./clover-eval/evolve.mjs";
import { baselinePrompt, evaluatePanel, isolatedJson, openEval } from "./clover-eval/runner.mjs";
import { checkScenarioFile, predefinedScenarios, scenarioCase } from "./clover-eval/scenarios.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean" }, resume: { type: "boolean" },
    suite: { type: "string", default: "all" }, split: { type: "string", default: "dev" },
    seed: { type: "string", default: "1" }, repeats: { type: "string", default: "1" },
    generations: { type: "string", default: "3" }, population: { type: "string", default: "2" },
    "max-evaluations": { type: "string", default: "7" }, count: { type: "string", default: "4" },
    model: { type: "string" }, "judge-model": { type: "string" }, "mutation-model": { type: "string" },
    case: { type: "string", multiple: true }, scenarios: { type: "string", multiple: true },
    prompt: { type: "string" }, output: { type: "string" },
  },
});
const command = positionals[0] ?? "cases";
if (values.help) {
  console.log(`Clover binary eval and evolutionary prompt hill climb

node scripts/eval-clover.mjs cases [--suite all|points|scenarios] [--split dev|holdout]
node scripts/eval-clover.mjs eval --output DIR [--case pr-review-logjam] [--prompt finalist.json]
node scripts/eval-clover.mjs climb --output DIR [--generations 3 --population 2 --max-evaluations 7] [--resume]
node scripts/eval-clover.mjs generate --output scenarios.json [--count 4 --split dev]

Shared options: --seed N --repeats N --model ID --judge-model ID --mutation-model ID
--scenarios FILE is repeatable and adds validated agent/user-authored scenario files.
--case SUBSTRING is repeatable; matching ignores the split prefix.
Live commands use Copilot inference and credits; cases needs no authentication.
Each case uses a fresh MCP-confined Clover session, independent summary and binary judge.
Climb freezes one finalist before holdout; never feeds holdout results into search.
Reports contain synthetic questions, model answers and tool trajectories, not credentials.`);
} else {
  if (!["cases", "eval", "climb", "generate"].includes(command) || positionals.length > 1) throw new Error("Unknown command; use --help");
  if (!["all", "points", "scenarios"].includes(values.suite) || !["dev", "holdout"].includes(values.split)) throw new Error("Invalid suite or split");
  const integer = (name, min, max) => {
    const raw = values[name];
    if (!/^\d+$/.test(raw)) throw new Error(`--${name} must be an integer`);
    const n = Number(raw);
    if (!Number.isSafeInteger(n) || n < min || n > max) throw new Error(`--${name} must be ${min}-${max}`);
    return n;
  };
  const seed = integer("seed", 0, 1000000000), repeats = integer("repeats", 1, 10);
  const extras = [];
  for (const path of values.scenarios ?? []) {
    const text = await readFile(resolve(path), "utf8");
    if (Buffer.byteLength(text) > 1024 * 1024) throw new Error("Scenario file exceeds 1 MiB");
    extras.push(checkScenarioFile(JSON.parse(text)));
  }
  const panel = split => {
    const options = { seed, split };
    const cases = [
      ...(values.suite !== "scenarios" ? generateCases(options) : []),
      ...(values.suite !== "points" ? predefinedScenarios.map(scenario => scenarioCase(scenario, options)) : []),
      ...extras.filter(file => file.split === split).flatMap(file => file.scenarios.map(scenario => scenarioCase(scenario, options))),
    ].filter(row => !values.case?.length || values.case.some(match => row.id.slice(split.length + 1).includes(match)));
    if (!cases.length) throw new Error(`No ${split} cases match the requested panel`);
    if (new Set(cases.map(row => row.id)).size !== cases.length) throw new Error("Duplicate case IDs; rename generated scenarios");
    return cases;
  };
  if (command === "cases") {
    console.log(JSON.stringify({ suiteVersion, cases: panel(values.split) }, null, 2));
  } else {
    if (!values.output) throw new Error("--output is required; reports and checkpoints must be persistent");
    const context = await openEval({ model: values.model, judgeModel: values["judge-model"] });
    try {
      const json = (instruction, data) => isolatedJson(context.client, values["mutation-model"] ?? context.model, instruction, data);
      if (command === "generate") {
        const count = integer("count", 1, 64);
        const generated = await json(
          `Generate ${count} diverse RepoTown game-extension evaluation scenarios as persona/intent/expectations triples.
Return {"version":1,"split":"${values.split}","scenarios":[{"id":"unique-kebab-id","persona":"...","intent":"...","question":"natural player request","expectations":{"description":"concrete binary observable requirements","points":["supported.point"],"proposal":true}}]}.
Use only supported contribution points from the supplied list. Include ambiguous player language and composite goals, not schema trivia.
Expect actual live bindings, correct subsets, historical metrics where requested, preserved existing reminders and player approval.
For refusals, use proposal:false and points:[].
No executable graders, scripts, file access or grading thresholds. Do not copy the example verbatim.
Fixtures are synthetic issues (open/closed), PRs (open/draft/merged; review pending/approved/changes), runs (failure/success).
There is an existing unrelated HUD reminder which must remain unchanged.
Example intent: visualizing a PR review logjam needs an existing-Map layer, a sampled count metric and a historical TownSignal dashboard.`,
          { seed, points: generateCases().flatMap(row => row.expectations.points) });
        checkScenarioFile(generated);
        if (generated.split !== values.split || generated.scenarios.length !== count) throw new Error("Generated scenario count or split did not match");
        await saveJson(resolve(values.output), generated);
        console.log(JSON.stringify({ generated: count, split: values.split, output: resolve(values.output) }));
      } else {
        const directory = resolve(values.output);
        await mkdir(directory, { recursive: true });
        const evaluate = async (cases, content, name) => {
          const trajectory = join(directory, `${name}.jsonl`);
          return evaluatePanel(context, cases, content, repeats, async row => {
            await appendFile(trajectory, `${JSON.stringify(row)}\n`);
            console.error(JSON.stringify({ case: row.id, repeat: row.repeat, passed: row.passed, metrics: row.metrics, error: row.error }));
          });
        };
        let initial = baselinePrompt();
        if (values.prompt) {
          const prompt = JSON.parse(await readFile(resolve(values.prompt), "utf8"));
          if (typeof prompt.content !== "string" || !prompt.content.trim() || prompt.content.length > 16000) throw new Error("Prompt file needs content of 1-16000 characters");
          initial = prompt.content;
        }
        if (command === "eval") {
          const cases = panel(values.split);
          const report = await evaluate(cases, initial, `eval-${values.split}-${promptId(initial)}`);
          await saveJson(join(directory, "report.json"), { suiteVersion, prompt: { id: promptId(initial), content: initial },
            panelFingerprint: fingerprint(cases), ...report });
          console.log(JSON.stringify(report.summary));
          if (report.summary.passed !== report.summary.cases) process.exitCode = 1;
        } else {
          const settings = {
            generations: integer("generations", 0, 100), population: integer("population", 1, 16),
            maxEvaluations: integer("max-evaluations", 1, 1000), repeats,
            model: context.model, judgeModel: context.judgeModel, mutationModel: values["mutation-model"] ?? context.model,
            skillFingerprint: fingerprint([...context.skills]),
          };
          const state = await climb({
            directory, initial, dev: panel("dev"), holdout: panel("holdout"), settings, resume: values.resume,
            evaluate, mutate: (parent, mate, strategy) => mutatePrompt(json, parent, mate, strategy),
          });
          console.log(JSON.stringify({ status: state.status, evaluations: state.evaluations, finalist: state.frozen, holdout: state.holdout.summary }));
          if (state.holdout.results.some(row => row.error) || state.holdout.summary.passed !== state.holdout.summary.cases) process.exitCode = 1;
        }
      }
    } finally { await context.close(); }
  }
}
