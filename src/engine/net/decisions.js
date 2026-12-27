/** @typedef {import("@github/copilot-sdk").DecisionsAskRequest} Request */
/** @typedef {Extract<import("@github/copilot-sdk").DecisionQuestion, {kind: "choice"}>} Choice */
/** @typedef {import("@github/copilot-sdk").DecisionModelInfo} Model */
/** @typedef {Pick<Model, "id" | "isDefault"> & {limits: Omit<Model["limits"], "minLevels" | "maxLevels">}} ChoiceModel */
/** @typedef {{name: string, kind: "choice", value: string, tied: boolean} | {name: string, kind: "refused"}} Answer */
/** @typedef {{status: "answered" | "unknown" | "tied" | "refused", answer: string | null, model?: string}} ChoiceResult */
/**
 * @typedef {{
 *   listModels: (request: object, options?: {signal?: AbortSignal}) => Promise<ChoiceModel[]>,
 *   ask: (request: Request, options?: {signal?: AbortSignal}) =>
 *     Promise<{answers: (Answer | import("@github/copilot-sdk").DecisionAnswer)[], model?: string}>,
 *   fallbackTimeoutMs?: number
 * }} Decisions
 */

const encoder = new TextEncoder();
const bytes = value => encoder.encode(JSON.stringify(value)).length;

// Only locally authored messages can be exposed in a city event.
export class DecisionInputError extends Error {}

export function readChoices(questions, response) {
  const pending = new Map(questions.map(q => [q.name, q.options]));
  const answers = new Map();
  if (!Array.isArray(response?.answers) || response.answers.length !== questions.length)
    throw new Error("Copilot Decisions returned an incomplete batch");
  for (const answer of response.answers) {
    const options = pending.get(answer?.name);
    if (!options || (answer.kind !== "refused" && (answer.kind !== "choice" ||
      typeof answer.tied !== "boolean" || !options.some(option => option.value === answer.value))))
      throw new Error("Copilot Decisions returned an invalid answer");
    pending.delete(answer.name);
    /** @type {ChoiceResult} */
    const result = answer.kind === "refused" ? { status: "refused", answer: null } :
      answer.tied ? { status: "tied", answer: null } : answer.value === "UNKNOWN" ?
        { status: "unknown", answer: null } : { status: "answered", answer: answer.value };
    answers.set(answer.name, result);
  }
  return answers;
}

/**
 * Keep each group's questions together. A watched city takes only the first batch.
 * @param {Decisions} decisions
 * @param {{record: Record<string, string | number | string[]>, questions: Choice[]}[]} groups
 * @param {{purpose: string, timeoutMs: number, signal?: AbortSignal, singleBatch?: boolean}} options
 */
export async function askChoiceResults(decisions, groups, { purpose, timeoutMs, signal, singleBatch }) {
  /** @type {Map<string, ChoiceResult>} */
  const answers = new Map();
  if (!groups.length) return answers;
  const models = await decisions.listModels({}, { signal });
  if (!models.length) throw new DecisionInputError("Copilot Decisions is disabled or this account has no decision models");
  const compatible = models.filter(({ limits }) => groups.every(group =>
    group.questions.length <= limits.maxQuestions && group.questions.every(({ options }) =>
      options.length >= limits.minOptions && options.length <= limits.maxOptions)));
  const model = compatible.find(m => m.isDefault) ?? compatible[0];
  if (!model) throw new DecisionInputError("No Copilot decision model supports the required question and option counts");
  const { limits } = model;

  for (let start = 0; start < groups.length;) {
    let count = 0, total = 0;
    while (start + count < groups.length) {
      total += groups[start + count].questions.length;
      if (total > Math.min(400, limits.maxQuestions)) break;
      count++;
    }
    /** @type {Request} */
    let request;
    while (count) {
      const batch = groups.slice(start, start + count);
      const questions = batch.flatMap(group => group.questions);
      const records = [...new Set(batch.map(group => group.record))];
      // The records contain an array of labels. Use text for shallow JSON limits.
      request = { model: model.id, questions, purpose, timeoutMs, context: limits.maxJsonDepth >= 4 ?
        { kind: "json", value: records } : { kind: "text", text: JSON.stringify(records) } };
      // UTF-8 bytes conservatively bound tokens without loading a tokenizer.
      if (bytes(request) <= limits.maxRequestBytes &&
        (!limits.contextPlusQuestionTokens ||
          bytes(request.context) + Math.max(...questions.map(bytes)) <= limits.contextPlusQuestionTokens)) break;
      count = Math.floor(count / 2);
    }
    if (!count) throw new DecisionInputError("One record exceeds the Copilot decision model's request limits");
    signal?.throwIfAborted();
    const response = await decisions.ask(request, { signal });
    const actualModel = response.model ?? model.id;
    if (typeof actualModel !== "string" || !actualModel.length || actualModel.length > 256)
      throw new Error("Copilot Decisions returned an invalid model identity");
    for (const [name, value] of readChoices(request.questions, response)) answers.set(name, { ...value, model: actualModel });
    if (singleBatch) break;
    start += count;
  }
  return answers;
}

/**
 * @param {Decisions} decisions
 * @param {{record: Record<string, string | number | string[]>, questions: Choice[]}[]} groups
 * @param {{purpose: string, timeoutMs: number, signal?: AbortSignal, singleBatch?: boolean}} options
 */
export async function askChoices(decisions, groups, options) {
  const results = await askChoiceResults(decisions, groups, options);
  return new Map([...results].map(([name, result]) => [name, result.answer ?? "UNKNOWN"]));
}
