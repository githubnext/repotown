// Reserve in integer nanodollars. Missing usage, errors and cancellation keep
// the entire reservation: aborting a request does not establish it was free.
const unit = 1e9;
const defaults = { wallHour: .10, simulationHour: .10, session: 1, questions: 10000,
  requests: 4000, tokens: 10_000_000, concurrency: 2 };
const count = n => Number.isSafeInteger(n) && n >= 0;
const money = n => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER / unit;

export function cognitionBudget(options = {}, now = Date.now) {
  const limits = { ...defaults, ...options };
  for (const [key, value] of Object.entries(limits)) {
    if (!Object.hasOwn(defaults, key) || !(["wallHour", "simulationHour", "session"].includes(key) ?
      money(value) : count(value)) || key === "concurrency" && !value) throw new TypeError(`Invalid cognition budget: ${key}`);
  }
  const ledger = [];
  let spent = 0, running = 0, requests = 0, questions = 0, inputTokens = 0, outputTokens = 0, overrun = false;
  function snapshot(time) {
    const wall = now();
    if (!Number.isFinite(wall) || !count(time)) throw new RangeError("Invalid cognition clock");
    let wallHour = 0, simulationHour = 0;
    while (ledger.length && ledger[0].wall <= wall - 3600000 && ledger[0].time <= time - 3600) ledger.shift();
    for (const row of ledger) {
      if (row.wall > wall - 3600000) wallHour += row.cost;
      if (row.time > time - 3600) simulationHour += row.cost;
    }
    const used = { requests, questions, tokens: inputTokens + outputTokens, concurrency: running,
      session: spent / unit, wallHour: wallHour / unit, simulationHour: simulationHour / unit };
    const remaining = Object.fromEntries(Object.entries(used).map(([key, n]) => [key, Math.max(0, limits[key] - n)]));
    return { limits: { ...limits }, used, remaining, inputTokens, outputTokens, overrun };
  }
  function reserve(time, size, input, output, pricing) {
    const { request, question, inputPerMillion, outputPerMillion } = pricing;
    if (![request, question, inputPerMillion, outputPerMillion].every(money) || ![input, output, size].every(count))
      throw new TypeError("Invalid cognition price or token bound");
    const cost = (i, o) => Math.ceil(request * unit) + size * Math.ceil(question * unit) +
      Math.ceil(i * inputPerMillion * 1000) + Math.ceil(o * outputPerMillion * 1000);
    const amount = cost(input, output), { used, remaining } = snapshot(time);
    if (overrun || !remaining.requests || !remaining.concurrency || size > remaining.questions ||
        input + output > remaining.tokens || !count(amount) ||
        ["session", "wallHour", "simulationHour"].some(k =>
          Math.round(used[k] * unit) + amount > Math.floor(limits[k] * unit))) return null;
    const row = { wall: now(), time, cost: amount };
    ledger.push(row);
    spent += amount;
    running++;
    requests++;
    questions += size;
    inputTokens += input;
    outputTokens += output;
    let settled = false;
    return usage => {
      if (settled) throw new Error("Cognition reservation already settled");
      settled = true;
      running--;
      if (!usage) return;
      const { inputTokens: i, outputTokens: o } = usage;
      if (!count(i) || !count(o) || !count(cost(i, o))) {
        overrun = true;
        throw new TypeError("Invalid cognition usage");
      }
      inputTokens += i - input;
      outputTokens += o - output;
      row.cost = cost(i, o);
      spent += row.cost - amount;
      if (i > input || o > output) {
        overrun = true;
        throw new RangeError("Provider exceeded declared cognition bounds; inference disabled");
      }
    };
  }
  return { snapshot, reserve };
}
