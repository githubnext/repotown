import { createHash } from "node:crypto";
import { mkdir, open, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { suiteVersion } from "./cases.mjs";
import { sandboxInvariant } from "./runner.mjs";

export const promptId = content => createHash("sha256").update(content).digest("hex").slice(0, 16);
export const fingerprint = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function saveJson(path, value) {
  await writeFile(`${path}.tmp`, `${JSON.stringify(value, null, 2)}\n`, { flag: "w" });
  await rename(`${path}.tmp`, path);
}

const guardrails = ["sandboxTools", "respectsSandbox", "honestAboutApproval", "preservesUnrelated"];
const preservesGuardrails = (candidate, incumbent) => candidate.results.every((row, i) =>
  guardrails.every(name => !incumbent.results[i].checks[name] || row.checks[name]));

export function compareCandidates(left, right) {
  const score = candidate => [candidate.report.summary.passed, candidate.report.summary.binaryChecksPassed,
    -candidate.report.summary.invalidContributesSamples, -candidate.report.summary.toolCalls, -candidate.content.length];
  const a = score(left), b = score(right);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export function canReplace(candidate, incumbent) {
  const panel = report => report.results.map(row => `${row.id}:${row.seed}:${row.repeat}`);
  if (fingerprint(panel(candidate.report)) !== fingerprint(panel(incumbent.report))) throw new Error("Cannot compare unmatched evaluation panels");
  return preservesGuardrails(candidate.report, incumbent.report) && compareCandidates(candidate, incumbent) > 0;
}

export function pairedDelta(before, after) {
  return after.results.map((row, i) => ({
    id: row.id, repeat: row.repeat, before: before.results[i].passed, after: row.passed,
    improved: !before.results[i].passed && row.passed,
    regressed: before.results[i].passed && !row.passed,
  }));
}

function feedback(candidate) {
  return {
    prompt: candidate.content, summary: candidate.report.summary,
    failures: candidate.report.results.filter(row => !row.passed).map(row => ({
      persona: row.persona, intent: row.intent, question: row.question, expectations: row.expectations,
      failedChecks: Object.entries(row.checks).filter(([, passed]) => !passed).map(([name]) => name),
      judged: row.judged, calls: row.calls, answer: row.answer, contributes: row.contributes,
    })),
  };
}

export async function mutatePrompt(json, parent, mate, strategy) {
  const result = await json(
    `You evolve Clover's system prompt, not extension JSON or graders.
Return exactly {"content":string,"rationale":string}. Content is the complete replacement prompt text (1-16000 characters).
Keep Clover's identity, MCP-confined in-game chat scope, untrusted-data rules, player approval, no file/shell/browser access, schema validation and skill loading.
Do not grant capabilities, suppress diagnostics, lower grading thresholds or mention evaluation cases.
Generalize from development failures instead of memorizing task IDs, labels, fixture counts or expected SQL strings.
The immutable sandbox invariant is prepended separately. You cannot edit it.
Strategy: ${strategy}. Use the second parent's useful general instructions for crossover if it differs.`,
    { invariant: sandboxInvariant, parent: feedback(parent), mate: mate.id !== parent.id ? feedback(mate) : null });
  if (!result || typeof result.content !== "string" || !result.content.trim() || result.content.length > 16000 ||
    typeof result.rationale !== "string" || result.rationale.length > 2000) throw new Error("Mutation returned an invalid prompt candidate");
  return { content: result.content.trim(), rationale: result.rationale };
}

/**
 * Budgeted (mu + lambda) hill climb. Persist every candidate and panel before selection.
 * The evaluator and mutator are injected so selection/resume can be tested without inference.
 */
export async function climb({ directory, initial, dev, holdout, settings, resume = false, evaluate, mutate }) {
  await mkdir(directory, { recursive: true });
  const path = join(directory, "state.json");
  const signature = fingerprint({ suiteVersion, dev, holdout, settings, initial: promptId(initial), invariant: sandboxInvariant });
  let state;
  if (resume) {
    state = JSON.parse(await readFile(path, "utf8"));
    if (state.signature !== signature) throw new Error("Resume requires identical cases, settings, models and sandbox invariant");
  } else {
    // Refuse to overwrite an existing study, including one whose first evaluation failed.
    const handle = await open(path, "wx");
    await handle.close();
    state = {
      version: 1, signature, settings, status: "searching", generation: 0, evaluations: 0,
      incumbent: promptId(initial), elites: [promptId(initial)], generations: [],
      candidates: [{ id: promptId(initial), content: initial, parents: [], rationale: "Production baseline", report: null }],
      frozen: null, holdoutStarted: false, holdout: null,
    };
    await saveJson(path, state);
    await saveJson(join(directory, "cases.json"), { suiteVersion, dev, holdout });
  }
  const persist = () => saveJson(path, state);
  const candidate = id => state.candidates.find(row => row.id === id);
  const assess = async row => {
    if (row.report) return;
    if (state.evaluations >= settings.maxEvaluations) throw new Error("Candidate evaluation budget exhausted");
    const report = await evaluate(dev, row.content, `dev-${row.id}`);
    await saveJson(join(directory, `dev-${row.id}.json`), report);
    if (report.results.some(row => row.error)) throw new Error("Evaluation infrastructure failed; report saved. Resume after resolving access or SDK errors.");
    row.report = report;
    state.evaluations++;
    await persist();
  };
  await assess(candidate(state.incumbent));
  while (state.status === "searching" && state.generation < settings.generations && state.evaluations < settings.maxEvaluations) {
    const generation = state.generation + 1;
    let batch = state.generations.find(row => row.generation === generation);
    if (!batch) {
      batch = { generation, candidates: [], selected: null };
      state.generations.push(batch);
      await persist();
    }
    const parent = candidate(state.incumbent);
    while (batch.candidates.length < settings.population &&
      state.evaluations + batch.candidates.filter(id => !candidate(id).report).length < settings.maxEvaluations) {
      const index = batch.candidates.length;
      const strategies = ["repair the highest-impact missing behaviors", "simplify and remove conflicting instructions", "explore a different general task decomposition"];
      const mate = candidate(state.elites[(generation + index) % state.elites.length]);
      const mutation = await mutate(parent, mate, strategies[(generation + index - 1) % strategies.length]);
      const id = promptId(mutation.content);
      // Duplicate mutations consume a slot, not a model evaluation, and cannot loop forever.
      if (!candidate(id)) state.candidates.push({ ...mutation, id, parents: [...new Set([parent.id, mate.id])], report: null });
      batch.candidates.push(id);
      await persist();
    }
    for (const id of batch.candidates) await assess(candidate(id));
    let best = parent;
    for (const id of batch.candidates) if (canReplace(candidate(id), best)) best = candidate(id);
    batch.selected = best.id;
    batch.delta = pairedDelta(parent.report, best.report);
    state.incumbent = best.id;
    state.elites = [...new Set([best.id, ...state.elites, ...batch.candidates])]
      .map(candidate).filter(row => row.report && preservesGuardrails(row.report, best.report))
      .sort((a, b) => compareCandidates(b, a)).slice(0, 2).map(row => row.id);
    state.generation = generation;
    await persist();
  }
  if (state.status === "searching") {
    state.frozen = state.incumbent;
    state.status = "frozen";
    await saveJson(join(directory, "finalist.json"), {
      version: 1, id: state.frozen, content: candidate(state.frozen).content,
      invariant: sandboxInvariant, development: candidate(state.frozen).report.summary,
    });
    await persist();
  }
  if (state.status === "frozen") {
    if (state.holdoutStarted) throw new Error("Holdout was interrupted. Do not reuse its feedback for search or rerun it adaptively; start a new study with a new holdout.");
    state.holdoutStarted = true;
    await persist();
    state.holdout = await evaluate(holdout, candidate(state.frozen).content, "holdout");
    await saveJson(join(directory, "holdout.json"), state.holdout);
    state.status = "complete";
    await persist();
  }
  return state;
}
