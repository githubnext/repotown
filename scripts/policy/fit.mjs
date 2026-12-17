import RepoTown from "../../src/engine/index.js";
import { PM_ACTIONS, fields, isMeeting, ticket, whole, withTiming } from "../../src/engine/playbooks/manifest.js";
import { random } from "../../src/engine/util.js";
import { canonical, decisions, digest } from "./data.mjs";
import { collectionFor, historyTargets, simulatedRates } from "./history.mjs";
import { scenario, simulate } from "./simulator.mjs";
import { mean, variance } from "./statistics.mjs";
import { train } from "./train.mjs";

function axesFor(rules, neural) {
  const axes = [];
  const meetings = [];
  for (const rule of rules) {
    const { action: { id }, fit } = rule;
    if (isMeeting(id)) {
      meetings.push(rule);
    } else {
      const levels = neural ? fit.preferences :
        [...new Set(fit.priorityOffsets.map(n => Math.max(-100, Math.min(100, rule.priority + n))))];
      axes.push(Object.keys(fit.timings).flatMap(timing => levels.map(value =>
        ({ [id]: { timing, [neural ? "preference" : "priority"]: value } }))));
    }
  }
  // Calendar actions share a room. Count only feasible joint starts.
  if (meetings.length) {
    let calendar = [{}];
    for (const { action, fit } of meetings) {
      calendar = calendar.flatMap(plan => fit.starts.filter(start => meetings.every(({ action: other }) => {
        const at = plan[other.id]?.start;
        return at === undefined || start + action.meeting.minutes <= at || at + other.meeting.minutes <= start;
      })).map(start => ({ ...plan, [action.id]: { start } })));
    }
    if (!calendar.length) throw new Error("All candidate starts overlap another meeting");
    axes.push(calendar);
  }
  return axes;
}

const loss = errors => Object.values(errors).sort((a, b) => b - a);

function compareLoss(a, b) {
  for (let i = 0; i < a.loss.length; i++) if (a.loss[i] !== b.loss[i]) return a.loss[i] - b.loss[i];
  return 0;
}

// Enumerate small products exactly. For large products draw complete tuples,
// not independent winners, without expanding the Cartesian product in memory.
export function jointSearch(axes, budget, seed, evaluate, retained = []) {
  const size = axes.reduce((n, axis) => n * BigInt(axis.length), 1n);
  const exhaustive = size <= budget, rng = random(seed), seen = new Set(), trials = [];
  function score(settings) {
    const errors = evaluate(settings);
    trials.push({ settings, errors, loss: loss(errors) });
  }
  // Rebuild archived tuples from the current feasible grid. Never reuse their scores.
  const carried = new Set();
  if (retained.length && !exhaustive) {
    const choices = axes.map(axis => new Map(axis.map((option, i) => [canonical(option), i])));
    for (const settings of retained) {
      const indices = axes.map((axis, i) => {
        const part = Object.fromEntries(Object.keys(axis[0]).map(key => [key, settings[key]]));
        return choices[i].get(canonical(part));
      });
      const key = indices.join(",");
      if (indices.includes(undefined) || carried.has(key)) throw new Error("Invalid retained fit settings");
      carried.add(key);
      score(Object.assign({}, ...axes.map((axis, i) => axis[indices[i]])));
    }
  }
  while (seen.size < budget && seen.size < size) {
    let index = seen.size;
    const indices = axes.map(axis => {
      if (!exhaustive && seen.size) return ticket(axis.length, rng);
      const choice = index % axis.length;
      index = Math.floor(index / axis.length);
      return choice;
    });
    const key = indices.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    if (!carried.has(key)) score(Object.assign({}, ...axes.map((axis, i) => axis[indices[i]])));
  }
  trials.sort(compareLoss);
  // A strict dominator must precede its dominated point in minimax order.
  const frontier = [];
  for (const [index, { errors }] of trials.entries()) {
    const actions = Object.keys(errors);
    if (!frontier.some(i => actions.every(a => trials[i].errors[a] <= errors[a]) &&
        actions.some(a => trials[i].errors[a] < errors[a]))) frontier.push(index);
  }
  return { size: size.toString(), exhaustive: BigInt(trials.length) === size, trials, frontier };
}

export function fitPlaybooks(history, inputs, options = {}, previous = null) {
  fields(options, ["seedPrefix", "searchSeed", "budget", "developmentSeeds", "holdoutSeeds"], "fit");
  const { seedPrefix = "fit", searchSeed = seedPrefix, budget = 256, developmentSeeds = 8, holdoutSeeds = 24 } = options;
  if (typeof seedPrefix !== "string" || !seedPrefix.trim()) throw new Error("Expected a nonempty seedPrefix");
  if (typeof searchSeed !== "string" || !searchSeed.trim()) throw new Error("Expected a nonempty searchSeed");
  whole(budget, 1, 4096, "budget");
  whole(developmentSeeds, 2, 256, "developmentSeeds");
  whole(holdoutSeeds, 2, 256, "holdoutSeeds");
  const sources = inputs.map(book => RepoTown.definePlaybook(book));
  if (!sources.length || new Set(sources.map(b => b.id)).size !== sources.length)
    throw new Error("Expected one or more distinct playbooks");
  const rows = sources.flatMap(book => book.contributes.filter(c => c.rule).map(({ id, rule }) =>
    ({ key: `${book.id}/${id}`, rule, action: rule.action.id })));
  const actions = rows.map(r => r.action);
  if (new Set(actions).size !== actions.length) throw new Error("Fit needs distinct actions: preferences are per action");
  for (const source of sources) {
    const stock = RepoTown.playbooks.find(b => b.id === source.id);
    if (stock && !actions.includes(stock.contributes.find(c => c.rule).rule.action.id))
      throw new Error(`Playbook ID conflicts with stock action: ${source.id}`);
  }
  const objectives = Object.fromEntries(rows.map(({ key, action, rule }) => [action, {
    key, collection: collectionFor(action), horizons: rule.fit.horizons,
    opportunity: rule.fit.opportunity, targets: historyTargets(history, rule),
  }]));
  const panelId = digest({ sources, split: history.split, seedPrefix, developmentSeeds,
    targets: actions.map(action => objectives[action].targets.development) });
  if (previous && previous.design?.panelId !== panelId)
    throw new Error("Incompatible fit frontier: use the original books and development panel or a new frontier file");
  const rules = rows.map(r => r.rule), axes = axesFor(rules, false);
  const settings = { manager: actions.some(a => PM_ACTIONS.includes(a)), ...(actions.some(isMeeting) && { meetings: false }) };
  const panels = [...new Set(rules.map(r => r.fit.opportunity))].map(opportunity => {
    const members = rows.filter(r => r.rule.fit.opportunity === opportunity);
    const horizons = [...new Set(members.flatMap(r => r.rule.fit.horizons))].sort((a, b) => a - b);
    return { opportunity, members, horizons };
  });
  const baseline = { playbooks: sources };
  function candidate(choices, model = null) {
    const preferences = {};
    const playbooks = sources.map(source => {
      const book = structuredClone(source);
      for (const { rule } of book.contributes) if (rule) {
        const action = rule.action.id, choice = choices[action];
        if (isMeeting(action)) rule.action.meeting.start = choice.start;
        else {
          rule.model = withTiming(rule.model, rule.fit.timings[choice.timing]);
          if (model) preferences[action] = choice.preference;
          else rule.priority = choice.priority;
        }
      }
      return RepoTown.definePlaybook(book);
    });
    return { playbooks, ...(model && { policy: { ...model, preferences } }) };
  }
  function towns(phase, count, arm) {
    const runs = [], samples = Object.fromEntries(actions.map(a => [a, []]));
    for (const { opportunity, members, horizons } of panels) for (let i = 0; i < count; i++) {
      const seed = `${seedPrefix}-${phase}-${opportunity}-${i}`;
      const town = scenario(seed, "standard", 10, i, { ...settings, opportunity });
      const result = simulate(town, { ...arm, horizons });
      if (result.violations.length) throw new Error(`Invalid simulation on ${seed}: ${result.violations[0].reason}`);
      if (phase === "train") runs.push(result.run);
      else for (const { key, action, rule } of members)
        samples[action].push(simulatedRates(town, result, key, rule));
    }
    return { runs, samples };
  }
  function summarize(phase, samples, reference = null) {
    const rates = {}, errors = {}, paired = {};
    for (const action of actions) {
      const { horizons, targets } = objectives[action];
      const rows = samples[action];
      rates[action] = horizons.map((_, h) => mean(rows.map(row => row[h])));
      errors[action] = mean(rates[action].map((v, h) => Math.abs(v - targets[phase].rates[h])));
      if (reference) paired[action] = horizons.map((_, h) => {
        const changes = rows.map((row, i) => row[h] - reference[action][i][h]);
        return { delta: mean(changes), mcse: Math.sqrt(variance(changes) / changes.length) };
      });
    }
    return { rates, errors, loss: loss(errors), ...(reference && { paired }) };
  }
  function search(grid, name, model = null) {
    const prior = previous?.development[name];
    const retained = prior ? prior.frontier.map(i => prior.trials[i].settings) : [];
    return jointSearch(grid, budget, `${searchSeed}-${name}`, choices => {
      const { samples } = towns("development", developmentSeeds, candidate(choices, model));
      return summarize("development", samples).errors;
    }, retained);
  }
  const training = actions.some(a => !isMeeting(a)) ?
    train(decisions(towns("train", 3, baseline).runs), null, {}, seedPrefix) : null;
  const neural = training && search(axesFor(rules, true), "neural", training.model);
  const books = search(axes, "books");
  const fitted = candidate(books.trials[0].settings);
  const assisted = neural && candidate(neural.trials[0].settings, training.model);
  const reference = towns("holdout", holdoutSeeds, baseline).samples;
  const assess = arm => summarize("holdout", towns("holdout", holdoutSeeds, arm).samples, reference);
  // Union-bound all frozen arms and horizons, not individual PRs within towns.
  const cells = (assisted ? 3 : 2) * rules.reduce((n, rule) => n + rule.fit.horizons.length, 0);
  const simultaneous95Radius = Math.min(1, Math.sqrt(Math.log(2 * cells / .05) / (2 * holdoutSeeds)));
  return { version: 1, exploratory: true, split: history.split, asOf: history.asOf, objectives,
    design: { seedPrefix, searchSeed, panelId, budget, developmentSeeds, holdoutSeeds, settings, selection: "lexicographic-minimax" },
    development: { books, ...(neural && { neural }) }, playbooks: fitted.playbooks,
    ...(assisted && { policy: assisted.policy, neuralBooks: assisted.playbooks, alerts: training.alerts }),
    holdout: { simultaneous95Radius, baseline: summarize("holdout", reference), books: assess(fitted),
      ...(assisted && { neural: assess(assisted) }) } };
}
