import { defineCardGame, InvalidCardAction } from "./game.js";
import { createSyntheticCardTown, CardTownRejected } from "./town.js";

function invariants(state) {
  const found = new Set(), problems = [];
  for (const [zone, cards] of Object.entries(state.zones)) for (const id of cards) {
    if (found.has(id) || !state.cards[id] || state.cards[id].zone !== zone) problems.push(`Invalid location for ${id}`);
    found.add(id);
  }
  if (found.size !== Object.keys(state.cards).length) problems.push("Card conservation failed");
  if (state.players.some(player => Object.values(player).some(value => typeof value !== "number" || !Number.isFinite(value) || value < 0)))
    problems.push("Invalid player resource");
  return problems;
}

/** Run actual production games with independent policies; signal cancellation is checked between actions. */
export async function runCardExperiments(definition, players, options = {}) {
  if (!Array.isArray(players) || players.length !== 2 ||
      players.some(player => typeof player?.name !== "string" || !player.name || player.name.length > 64 || !player.policy) ||
      players[0].name === players[1].name)
    throw new TypeError("Card experiments require two named policies.");
  const seeds = options.seeds;
  if (!Array.isArray(seeds) || !seeds.length || seeds.length > 1000 ||
      seeds.some(seed => typeof seed !== "string" && !Number.isSafeInteger(seed) ||
        typeof seed === "string" && (!seed.length || seed.length > 128)))
    throw new TypeError("Card experiments require 1 to 1000 seeds.");
  const maxActions = options.maxActions ?? 1000, maxTurns = options.maxTurns ?? 500;
  if (!Number.isSafeInteger(maxActions) || maxActions < 1 || maxActions > 10000 ||
      !Number.isSafeInteger(maxTurns) || maxTurns < 1 || maxTurns > 10000 ||
      options.swap !== undefined && typeof options.swap !== "boolean")
    throw new TypeError("Invalid card experiment budget.");
  const compiled = defineCardGame(definition), results = [];
  // Validate both policies before starting the first match.
  players.forEach(player => compiled.policy(player.policy, 0));
  let totalActions = 0;
  const signal = options.signal;
  matches: for (const seed of seeds) for (const swapped of options.swap ? [false, true] : [false]) {
    if (signal?.aborted) throw new DOMException("Card experiment cancelled.", "AbortError");
    if (totalActions >= 1000000) break matches;
    const seats = swapped ? [players[1], players[0]] : players;
    const town = options.environment ? createSyntheticCardTown(options.environment) : null;
    const game = compiled.create(seed, { town, maxTurns, maxActions: Math.min(maxActions, 1000000 - totalActions),
      replayIdentitySeed: JSON.stringify(["experiment", seed]) });
    const policies = seats.map(player => compiled.policy(player.policy, `${seed}:${player.name}`));
    const usage = {}, resources = {}, violations = [];
    const collectResources = entries => {
      for (const entry of entries) for (const { resource, amount } of entry.resourceSpends) {
        const total = (Object.hasOwn(resources, resource) ? resources[resource] : 0) + amount;
        if (!Number.isFinite(total)) throw new RangeError("Card experiment resource consumption overflow.");
        resources[resource] = total;
      }
    };
    const initial = game.inspect(), previousTotal = totalActions;
    collectResources(initial.history);
    totalActions += initial.history.length;
    if (Math.floor(previousTotal / 64) !== Math.floor(totalActions / 64)) await new Promise(resolve => setTimeout(resolve, 0));
    let status = initial.status, invalidActions = 0, invalidSeat = null, failure = null;
    while (status === "playing") {
      if (signal?.aborted) throw new DOMException("Card experiment cancelled.", "AbortError");
      const state = game.inspect();
      violations.push(...invariants(state));
      if (violations.length) { status = "invariant"; break; }
      if (state.history.length >= maxActions || state.turn > maxTurns || totalActions >= 1000000) { status = "limit"; break; }
      const choice = policies[state.active].decide(game, state.active);
      if (!choice.action) { status = "stalled"; break; }
      const move = choice.action;
      try {
        game.submit(state.active, { id: `step:${state.revision}`, revision: state.revision, ...move });
      } catch (error) {
        if (!(error instanceof InvalidCardAction) && !(error instanceof CardTownRejected)) throw error;
        invalidActions++;
        invalidSeat = state.active;
        failure = error.message;
        status = "invalid";
        break;
      }
      for (const id of move.cardId ? [move.cardId] : move.cardIds ?? []) {
        const card = state.cards[id];
        usage[card.definitionId] = (Object.hasOwn(usage, card.definitionId) ? usage[card.definitionId] : 0) + 1;
      }
      const after = game.inspect();
      collectResources(after.history.slice(state.history.length));
      status = after.status;
      const previousActions = totalActions;
      totalActions += after.history.length - state.history.length;
      if (Math.floor(previousActions / 64) !== Math.floor(totalActions / 64)) await new Promise(resolve => setTimeout(resolve, 0));
    }
    const final = game.inspect();
    violations.push(...invariants(final));
    results.push({ seed, swapped, players: seats.map(player => player.name), firstSeat: definition.turnOrder?.[0] ?? 0, status, outcome: final.outcome,
      turns: final.turn, actions: final.history.length, cardUsage: usage, resourcesConsumed: resources,
      finalResources: final.players, invalidActions, ...(failure && { failure, invalidSeat }), invariantViolations: violations, history: final.history });
    if (totalActions >= 1000000) break matches;
    if (results.length % 16 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  const requested = seeds.length * (options.swap ? 2 : 1);
  const summary = { games: results.length, requested, truncated: results.length < requested,
    firstPlayerWins: 0, secondPlayerWins: 0, draws: 0, limits: 0, stalled: 0, invalidActions: 0, invariantViolations: 0,
    totalTurns: 0, totalActions: 0,
    strategies: Object.fromEntries(players.map(player => [player.name, { games: 0, wins: 0, losses: 0, draws: 0, limits: 0, stalled: 0, invalidActions: 0 }])) };
  for (const result of results) {
    if (result.outcome === result.firstSeat) summary.firstPlayerWins++;
    else if (result.outcome === 1 - result.firstSeat) summary.secondPlayerWins++;
    else if (result.outcome === "draw" || result.status === "limit") summary.draws++;
    if (result.status === "limit") summary.limits++;
    if (result.status === "stalled") summary.stalled++;
    summary.invalidActions += result.invalidActions;
    summary.invariantViolations += result.invariantViolations.length;
    summary.totalTurns += result.turns;
    summary.totalActions += result.actions;
    for (let seat = 0; seat < 2; seat++) {
      const stats = summary.strategies[result.players[seat]];
      stats.games++;
      if (result.outcome === seat) stats.wins++;
      else if (result.outcome === 1 - seat) stats.losses++;
      else if (result.outcome === "draw" || result.status === "limit") stats.draws++;
      if (result.status === "limit") stats.limits++;
      if (result.status === "stalled") stats.stalled++;
      if (result.invalidSeat === seat) stats.invalidActions += result.invalidActions;
    }
  }
  summary.firstPlayerAdvantage = summary.firstPlayerWins - summary.secondPlayerWins;
  return { summary, results };
}
