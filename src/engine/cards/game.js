import { randomStream } from "../util.js";
import { compileRule } from "./rulebyte.js";

const ID = /^[a-z][a-zA-Z0-9._-]{0,63}$/;
const VARIABLE = /^[a-z][a-zA-Z0-9_]{0,31}$/;
const own = (value, key) => Object.hasOwn(value, key);
const copy = value => structuredClone(value);
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
export class InvalidCardAction extends Error {}

function invalid(message) {
  throw new TypeError(`Card game: ${message}`);
}

function id(value, where) {
  if (typeof value !== "string" || !ID.test(value)) invalid(`invalid ${where}`);
  return value;
}

function record(value, where) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype)
    invalid(`${where} must be an object`);
  return value;
}

function array(value, where, max) {
  if (!Array.isArray(value) || value.length < 1 || value.length > max) invalid(`invalid ${where}`);
  return value;
}

function fields(value, allowed, where) {
  for (const name of Object.keys(value)) if (!allowed.includes(name)) invalid(`unknown ${where} field ${name}`);
}

/**
 * Compile a data-only card game definition. This internal API does not expose a network endpoint.
 * The host must authenticate the seat before calling submit or project.
 */
export function defineCardGame(input) {
  const definition = copy(record(input, "definition"));
  fields(definition, ["properties", "stateProperties", "gameProperties", "resources", "initialResources", "cards", "zones", "phases", "turnOrder", "actions", "victory", "maxActions", "town", "aggregates"], "definition");
  const properties = record(definition.properties ?? {}, "properties");
  const stateProperties = record(definition.stateProperties ?? {}, "state properties");
  const gameProperties = record(definition.gameProperties ?? {}, "game properties");
  const resources = record(definition.resources ?? {}, "resources");
  if (Object.keys(properties).length > 32 || Object.keys(stateProperties).length > 32 ||
      Object.keys(gameProperties).length > 32 || Object.keys(resources).length > 32)
    invalid("too many properties or resources");
  for (const [name, type] of Object.entries(properties)) {
    id(name, "property");
    if (!VARIABLE.test(name)) invalid(`invalid property ${name}`);
    if (["meta_owner", "meta_controller"].includes(name)) invalid(`reserved property ${name}`);
    if (!["number", "boolean", "string"].includes(type)) invalid(`invalid type for ${name}`);
  }
  for (const [name, value] of Object.entries(resources)) {
    id(name, "resource");
    if (!VARIABLE.test(name)) invalid(`invalid resource ${name}`);
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) invalid(`invalid resource ${name}`);
  }
  const initialResources = definition.initialResources ?? [{}, {}];
  if (!Array.isArray(initialResources) || initialResources.length !== 2) invalid("invalid initial resources");
  for (const player of initialResources) {
    record(player, "initial player resources");
    for (const [name, value] of Object.entries(player))
      if (!own(resources, name) || typeof value !== "number" || !Number.isFinite(value) || value < 0)
        invalid(`invalid initial resource ${name}`);
  }
  for (const [name, spec] of Object.entries(stateProperties)) {
    if (!VARIABLE.test(name)) invalid(`invalid state property ${name}`);
    if (own(properties, `state_${name}`)) invalid(`state property ${name} conflicts with a card property`);
    record(spec, "state property");
    fields(spec, ["type", "initial"], "state property");
    if (!["number", "boolean", "string"].includes(spec.type) || typeof spec.initial !== spec.type ||
        spec.type === "number" && !Number.isFinite(spec.initial) ||
        spec.type === "string" && spec.initial.length > 512) invalid(`invalid state property ${name}`);
  }
  for (const [name, spec] of Object.entries(gameProperties)) {
    if (!VARIABLE.test(name)) invalid(`invalid game property ${name}`);
    record(spec, "game property");
    fields(spec, ["type", "initial"], "game property");
    if (!["number", "boolean", "string"].includes(spec.type) || typeof spec.initial !== spec.type ||
        spec.type === "number" && !Number.isFinite(spec.initial) ||
        spec.type === "string" && spec.initial.length > 512) invalid(`invalid game property ${name}`);
  }
  const cards = record(definition.cards, "cards");
  if (!Object.keys(cards).length || Object.keys(cards).length > 256) invalid("invalid cards");
  for (const [name, card] of Object.entries(cards)) {
    id(name, "card");
    record(card, `card ${name}`);
    fields(card, ["title", "subtitle", "body", "icon", "tile", "fields", "type", "tags", "properties"], "card");
    if (typeof card.title !== "string" || !card.title.trim()) invalid(`invalid title for ${name}`);
    if (card.type !== undefined && (typeof card.type !== "string" || !card.type.trim() || card.type.length > 64))
      invalid(`invalid type for ${name}`);
    if (card.tags !== undefined && (!Array.isArray(card.tags) || card.tags.length > 16 ||
        card.tags.some(tag => typeof tag !== "string" || !tag.trim() || tag.length > 64) || new Set(card.tags).size !== card.tags.length))
      invalid(`invalid tags for ${name}`);
    const values = record(card.properties ?? {}, `properties for ${name}`);
    if (Object.keys(values).length !== Object.keys(properties).length) invalid(`invalid properties for ${name}`);
    for (const [key, type] of Object.entries(properties)) {
      if (!own(values, key) || typeof values[key] !== type || type === "number" && !Number.isFinite(values[key]) ||
          type === "string" && values[key].length > 512)
        invalid(`invalid ${key} for ${name}`);
    }
  }
  const zones = array(definition.zones, "zones", 32), zoneMap = new Map();
  let count = 0;
  for (const zone of zones) {
    record(zone, "zone");
    fields(zone, ["id", "scope", "visibility", "cards", "shuffle"], "zone");
    id(zone.id, "zone");
    if (zoneMap.has(zone.id) || !["player", "shared"].includes(zone.scope) ||
        !["public", "owner", "hidden"].includes(zone.visibility) || zone.scope === "shared" && zone.visibility === "owner")
      invalid(`invalid zone ${zone.id}`);
    if (!Array.isArray(zone.cards) || zone.cards.some(card => typeof card !== "string" || !own(cards, card)))
      invalid(`invalid initial cards in ${zone.id}`);
    if (zone.shuffle !== undefined && typeof zone.shuffle !== "boolean") invalid(`invalid shuffle in ${zone.id}`);
    count += zone.cards.length * (zone.scope === "player" ? 2 : 1);
    zoneMap.set(zone.id, zone);
  }
  if (count > 1024) invalid("too many cards");
  const phases = array(definition.phases, "phases", 16);
  for (const phase of phases) id(phase, "phase");
  if (new Set(phases).size !== phases.length) invalid("duplicate phase");
  const turnOrder = definition.turnOrder ?? [0, 1];
  if (!Array.isArray(turnOrder) || !turnOrder.length || turnOrder.length > 16 ||
      turnOrder.some(seat => seat !== 0 && seat !== 1) || !turnOrder.includes(0) || !turnOrder.includes(1))
    invalid("invalid turn order");
  const commonInputs = { event_turn: "number", event_phase: "number", event_player: "number", event_opponent: "number" };
  for (const [name, spec] of Object.entries(gameProperties)) commonInputs[`event_game_${name}`] = spec.type;
  for (const key of Object.keys(resources)) {
    commonInputs[`event_resource_${key}`] = "number";
    commonInputs[`event_opponent_${key}`] = "number";
  }
  const zoneInputs = [];
  for (const zone of zones) {
    if (!VARIABLE.test(zone.id)) continue;
    for (const relative of zone.scope === "shared" ? ["shared"] : ["player", "opponent"]) {
      const prefix = `event_zone_${relative}_${zone.id}`;
      const add = (name, property = null) => {
        if (own(commonInputs, name)) invalid(`ambiguous zone input ${name}`);
        commonInputs[name] = "number";
        zoneInputs.push({ name, zone: zone.id, relative, property });
      };
      add(`${prefix}_count`);
      const visible = zone.visibility === "public" || zone.visibility === "owner" && relative === "player";
      if (visible) for (const [name, type] of Object.entries(properties))
        if (type === "number") add(`${prefix}_sum_${name}`, name);
    }
  }
  const town = definition.town ?? null;
  if (town) {
    record(town, "town");
    fields(town, ["inputs", "commands"], "town");
    record(town.inputs, "town inputs");
    if (Object.keys(town.inputs).length > 32 || !Array.isArray(town.commands) || town.commands.length > 32 ||
        new Set(town.commands).size !== town.commands.length) invalid("invalid town interface");
    for (const [name, type] of Object.entries(town.inputs)) {
      if (!VARIABLE.test(name) || !["number", "boolean", "string"].includes(type)) invalid(`invalid town input ${name}`);
      commonInputs[`event_town_${name}`] = type;
    }
    for (const command of town.commands) id(command, "town command");
  }
  const actions = array(definition.actions, "actions", 64), actionMap = new Map();
  const zoneFor = (name, seat) => {
    const zone = zoneMap.get(name);
    if (!zone || !["player", "opponent", "shared"].includes(seat) ||
        (zone.scope === "shared") !== (seat === "shared")) invalid(`invalid zone reference ${name}`);
    return zone;
  };
  if (!Array.isArray(definition.aggregates ?? []) || (definition.aggregates ?? []).length > 16)
    invalid("invalid aggregates");
  const aggregateInputs = { ...commonInputs };
  for (const [name, type] of Object.entries(properties)) aggregateInputs[`event_card_${name}`] = type;
  for (const [name, spec] of Object.entries(stateProperties)) aggregateInputs[`event_card_state_${name}`] = spec.type;
  for (const name of ["owner", "controller"]) aggregateInputs[`event_card_meta_${name}`] = "number";
  const aggregateNames = new Set();
  const aggregates = (definition.aggregates ?? []).map(aggregate => {
    record(aggregate, "aggregate");
    fields(aggregate, ["id", "zone", "seat", "where", "value"], "aggregate");
    if (typeof aggregate.id !== "string" || !VARIABLE.test(aggregate.id) || aggregateNames.has(aggregate.id))
      invalid("invalid aggregate ID");
    aggregateNames.add(aggregate.id);
    const zone = zoneFor(aggregate.zone, aggregate.seat);
    if (zone.visibility === "hidden" || zone.visibility === "owner" && aggregate.seat !== "player")
      invalid(`aggregate in ${zone.id} is not visible`);
    if (typeof aggregate.where !== "string" ||
        aggregate.value !== undefined && typeof aggregate.value !== "string") invalid("invalid aggregate rules");
    return { ...aggregate, when: compileRule(aggregate.where, aggregateInputs, "boolean", `aggregate:${aggregate.id}`),
      evaluate: aggregate.value === undefined ? null : compileRule(aggregate.value, aggregateInputs, "number", `aggregate:${aggregate.id}`) };
  });
  for (const aggregate of aggregates) commonInputs[`event_aggregate_${aggregate.id}`] = "number";
  for (const action of actions) {
    record(action, "action");
    fields(action, ["id", "phases", "select", "target", "when", "effects", "limitPerTurn", "automatic"], "action");
    id(action.id, "action");
    if (actionMap.has(action.id)) invalid(`duplicate action ${action.id}`);
    if (!Array.isArray(action.phases) || !action.phases.length || action.phases.some(phase => !phases.includes(phase)))
      invalid(`invalid phases for ${action.id}`);
    if (action.limitPerTurn !== undefined && !integer(action.limitPerTurn, 1, 100))
      invalid(`invalid turn limit for ${action.id}`);
    if (action.automatic !== undefined && typeof action.automatic !== "boolean" || action.automatic && (action.select || action.target))
      invalid(`invalid automatic action ${action.id}`);
    const inputs = { ...commonInputs };
    if (action.select) {
      record(action.select, "selection");
      fields(action.select, ["zone", "seat", "count"], "selection");
      const zone = zoneFor(action.select.zone, action.select.seat);
      if (zone.visibility === "hidden" || zone.visibility === "owner" && action.select.seat !== "player")
        invalid(`selection in ${zone.id} is not visible`);
      const count = action.select.count ?? 1;
      if (!integer(count, 1, 4)) invalid("selection count must be between 1 and 4");
      for (let i = 0; i < count; i++) for (const [name, type] of Object.entries(properties))
        inputs[`event_card${i ? i + 1 : ""}_${name}`] = type;
      for (let i = 0; i < count; i++) for (const [name, spec] of Object.entries(stateProperties))
        inputs[`event_card${i ? i + 1 : ""}_state_${name}`] = spec.type;
      for (let i = 0; i < count; i++) {
        inputs[`event_card${i ? i + 1 : ""}_meta_owner`] = "number";
        inputs[`event_card${i ? i + 1 : ""}_meta_controller`] = "number";
      }
    }
    if (action.target) {
      record(action.target, "target");
      if (action.target.kind === "player") {
        fields(action.target, ["kind", "seat"], "target");
        if (!["player", "opponent", "any"].includes(action.target.seat)) invalid("invalid target player");
        inputs["event_target_player"] = "number";
        for (const name of Object.keys(resources)) inputs[`event_target_resource_${name}`] = "number";
      } else {
        fields(action.target, ["zone", "seat"], "target");
        const zone = zoneFor(action.target.zone, action.target.seat);
        if (zone.visibility === "hidden" || zone.visibility === "owner" && action.target.seat !== "player")
          invalid(`target in ${zone.id} is not visible`);
        for (const [name, type] of Object.entries(properties)) inputs[`event_target_${name}`] = type;
        for (const [name, spec] of Object.entries(stateProperties)) inputs[`event_target_state_${name}`] = spec.type;
        for (const name of ["owner", "controller"]) inputs[`event_target_meta_${name}`] = "number";
      }
    }
    if (typeof action.when !== "string") invalid(`missing predicate for ${action.id}`);
    const when = compileRule(action.when, inputs, "boolean", action.id);
    const effects = array(action.effects, `effects for ${action.id}`, 16).map(effect => {
      record(effect, "effect");
      if (effect.type === "move") {
        fields(effect, ["type", "from", "fromSeat", "to", "toSeat", "card", "index"], "move");
        zoneFor(effect.from, effect.fromSeat);
        zoneFor(effect.to, effect.toSeat);
        if (!["selected", "target", "top"].includes(effect.card)) invalid("invalid move");
        if (effect.card === "selected" && (!action.select || effect.from !== action.select.zone || effect.fromSeat !== action.select.seat))
          invalid("selected move must use the selection zone");
        if (effect.card === "target" && (!action.target || action.target.kind === "player" ||
            effect.from !== action.target.zone || effect.fromSeat !== action.target.seat))
          invalid("target move must use the target zone");
        if (effect.index !== undefined && (effect.card !== "selected" || !integer(effect.index, 0, (action.select?.count ?? 1) - 1)))
          invalid("invalid selected card index");
        return { ...effect };
      }
      if (effect.type === "resource") {
        fields(effect, ["type", "resource", "seat", "value"], "resource effect");
        if (!own(resources, effect.resource) ||
            !["player", "opponent"].includes(effect.seat) && !(effect.seat === "target" && action.target?.kind === "player") ||
            typeof effect.value !== "string")
          invalid("invalid resource effect");
        return { ...effect, evaluate: compileRule(effect.value, inputs, "number", action.id) };
      }
      if (effect.type === "cardState") {
        fields(effect, ["type", "property", "index", "card", "value"], "card state effect");
        if (!own(stateProperties, effect.property) || typeof effect.value !== "string" ||
            (effect.card === "target" ? !action.target || action.target.kind === "player" || effect.index !== undefined :
              effect.card !== undefined && effect.card !== "selected" || !action.select ||
              !integer(effect.index ?? 0, 0, (action.select?.count ?? 1) - 1))) invalid("invalid card state effect");
        return { ...effect, evaluate: compileRule(effect.value, inputs, stateProperties[effect.property].type, action.id) };
      }
      if (effect.type === "gameState") {
        fields(effect, ["type", "property", "value"], "game state effect");
        if (!own(gameProperties, effect.property) || typeof effect.value !== "string") invalid("invalid game state effect");
        return { ...effect, evaluate: compileRule(effect.value, inputs, gameProperties[effect.property].type, action.id) };
      }
      if (effect.type === "cardControl") {
        fields(effect, ["type", "index", "card", "owner", "controller"], "card control effect");
        if ((effect.card === "target" ? !action.target || action.target.kind === "player" || effect.index !== undefined :
          effect.card !== undefined && effect.card !== "selected" || !action.select ||
          !integer(effect.index ?? 0, 0, (action.select?.count ?? 1) - 1)) ||
          effect.owner === undefined && effect.controller === undefined ||
          effect.owner !== undefined && !["player", "opponent", "none"].includes(effect.owner) ||
          effect.controller !== undefined && !["player", "opponent", "none"].includes(effect.controller))
          invalid("invalid card control effect");
        return { ...effect };
      }
      if (effect.type === "advance") {
        fields(effect, ["type"], "advance");
        return { type: "advance" };
      }
      if (effect.type === "town") {
        fields(effect, ["type", "command"], "town effect");
        if (!town?.commands.includes(effect.command)) invalid("unknown town command");
        return { ...effect };
      }
      invalid(`unknown effect ${effect.type}`);
    });
    actionMap.set(action.id, { ...action, inputs, when, effects });
  }
  if (!Array.isArray(definition.victory ?? [])) invalid("victory must be an array");
  const victory = (definition.victory ?? []).map(rule => {
    record(rule, "victory");
    fields(rule, ["when", "winner"], "victory");
    if (!["player", "opponent", "draw"].includes(rule.winner) || typeof rule.when !== "string") invalid("invalid victory");
    return { winner: rule.winner, when: compileRule(rule.when, commonInputs, "boolean", "victory") };
  });
  if (victory.length > 16) invalid("too many victory conditions");
  const maxActions = definition.maxActions ?? 10000;
  if (!integer(maxActions, 1, 10000)) invalid("invalid action limit");

  const key = (name, seat) => `${name}:${seat === "shared" ? "shared" : seat}`;
  const seatNumber = (seat, active) => seat === "shared" ? "shared" : seat === "player" ? active : 1 - active;
  const zoneKey = (name, seat, active) => key(name, seatNumber(seat, active));
  function addZoneInputs(result, player, zoneContents, definitionFor) {
    for (const input of zoneInputs) {
      const contents = zoneContents[zoneKey(input.zone, input.relative, player)];
      const value = input.property === null ? contents.length :
        contents.reduce((sum, card) => sum + definitionFor(card).properties[input.property], 0);
      if (!Number.isFinite(value)) throw new RangeError(`Card-game zone aggregate ${input.name} is not finite.`);
      result[input.name] = value;
    }
  }
  function addAggregates(result, player, zoneContents, cardFor, budget) {
    for (const aggregate of aggregates) {
      let total = 0;
      for (const item of zoneContents[zoneKey(aggregate.zone, aggregate.seat, player)]) {
        if (--budget.remaining < 0) throw new RangeError("Card-game aggregate evaluation budget exceeded.");
        const card = cardFor(item), facts = { ...result };
        for (const name of Object.keys(properties)) facts[`event_card_${name}`] = card.definition.properties[name];
        for (const name of Object.keys(stateProperties)) facts[`event_card_state_${name}`] = card.state[name];
        facts.event_card_meta_owner = card.owner ?? -1;
        facts.event_card_meta_controller = card.controller ?? -1;
        if (aggregate.when(facts)) total += aggregate.evaluate ? aggregate.evaluate(facts) : 1;
        if (!Number.isFinite(total)) throw new RangeError(`Card-game aggregate ${aggregate.id} is not finite.`);
      }
      result[`event_aggregate_${aggregate.id}`] = total;
    }
  }

  function create(seed, options = {}) {
    if (seed !== undefined && !(Number.isSafeInteger(seed) || typeof seed === "string" && seed.length > 0 && seed.length <= 128))
      invalid("invalid game seed");
    if (options.maxActions !== undefined && !integer(options.maxActions, 1, 10000)) invalid("invalid execution action limit");
    if (options.maxTurns !== undefined && !integer(options.maxTurns, 1, 10000)) invalid("invalid execution turn limit");
    const actionLimit = Math.min(maxActions, options.maxActions ?? maxActions);
    const turnLimit = options.maxTurns ?? null;
    const identitySeed = options.replayIdentitySeed;
    if (identitySeed !== undefined && !(Number.isSafeInteger(identitySeed) ||
        typeof identitySeed === "string" && identitySeed.length <= 256))
      invalid("invalid replay identity seed");
    const identityRng = identitySeed === undefined ? null : randomStream(identitySeed);
    const identifiers = new Set();
    function nextCardId() {
      const suffix = identityRng ? Array.from({ length: 4 }, () =>
        Math.floor(identityRng.next() * 0x100000000).toString(16).padStart(8, "0")).join("") : crypto.randomUUID();
      const id = `card:${suffix}`;
      if (identifiers.has(id)) throw new Error("Duplicate card-game instance identifier.");
      identifiers.add(id);
      return id;
    }
    const adapter = options.town ?? null;
    if (town && (!adapter || typeof adapter.read !== "function" || typeof adapter.commit !== "function"))
      invalid("town adapter required");
    function readTown() {
      if (!town) return null;
      const observed = adapter.read();
      if (!observed || !["string", "number"].includes(typeof observed.revision) ||
          typeof observed.revision === "number" && !Number.isSafeInteger(observed.revision) ||
          !observed.values || typeof observed.values !== "object") throw new TypeError("Invalid card-game town observation.");
      const values = {};
      for (const [name, type] of Object.entries(town.inputs)) {
        const value = observed.values[name];
        if (!own(observed.values, name) || typeof value !== type || type === "number" && !Number.isFinite(value) ||
            type === "string" && value.length > 512)
          throw new TypeError(`Invalid town input ${name}.`);
        values[name] = value;
      }
      return { revision: observed.revision, values };
    }
    const rng = seed === undefined ? null : randomStream(seed);
    function shuffleIndex(length) {
      if (rng) return Math.floor(rng.next() * length);
      const sample = new Uint32Array(1), limit = Math.floor(0x100000000 / length) * length;
      do { crypto.getRandomValues(sample); } while (sample[0] >= limit);
      return sample[0] % length;
    }
    const state = {
      revision: 0, rng: rng?.state() ?? null, turn: 1, phase: 0, active: turnOrder[0], status: "playing", outcome: null,
      players: initialResources.map(player => ({ ...resources, ...player })),
      gameState: Object.fromEntries(Object.entries(gameProperties).map(([name, spec]) => [name, spec.initial])),
      zones: {}, cards: {}, history: [], actionCounts: {},
    };
    for (const zone of zones) {
      for (const seat of zone.scope === "shared" ? ["shared"] : [0, 1]) {
        const zoneKey = key(zone.id, seat), contents = [];
        for (const definitionId of zone.cards) {
          const cardId = nextCardId();
          state.cards[cardId] = { id: cardId, definitionId, owner: seat === "shared" ? null : seat,
            controller: seat === "shared" ? null : seat, zone: zoneKey,
            state: Object.fromEntries(Object.entries(stateProperties).map(([name, spec]) => [name, spec.initial])) };
          contents.push(cardId);
        }
        if (zone.shuffle) for (let i = contents.length - 1; i > 0; i--) {
          const j = shuffleIndex(i + 1);
          [contents[i], contents[j]] = [contents[j], contents[i]];
        }
        state.zones[zoneKey] = contents;
      }
    }
    state.rng = rng?.state() ?? null;
    let current = state;
    const receipts = new Map();
    if (options.checkpoint !== undefined) {
      const saved = record(copy(options.checkpoint), "checkpoint");
      fields(saved, ["version", "definition", "actionLimit", "turnLimit", "state", "receipts"], "checkpoint");
      if (saved.version !== 1 || JSON.stringify(saved.definition) !== JSON.stringify(definition) ||
          saved.actionLimit !== actionLimit || saved.turnLimit !== turnLimit)
        invalid("checkpoint does not match the game definition or action limit");
      const restored = record(saved.state, "checkpoint state");
      fields(restored, ["revision", "rng", "turn", "phase", "active", "status", "outcome", "players", "gameState", "zones", "cards", "history", "actionCounts"], "checkpoint state");
      if (!integer(restored.revision, 0, actionLimit) || !integer(restored.turn, 1, Number.MAX_SAFE_INTEGER) ||
          turnLimit !== null && restored.turn > turnLimit ||
          !integer(restored.phase, 0, phases.length - 1) || ![0, 1].includes(restored.active) ||
          restored.active !== turnOrder[(restored.turn - 1) % turnOrder.length] ||
          !(restored.rng === null || integer(restored.rng, 0, 0xffffffff)) ||
          !["playing", "finished", "limit"].includes(restored.status) ||
          restored.status === "playing" && restored.outcome !== null ||
          restored.status === "finished" && ![0, 1, "draw"].includes(restored.outcome) ||
          restored.status === "limit" && restored.outcome !== "draw")
        invalid("invalid checkpoint state");
      if (!Array.isArray(restored.players) || restored.players.length !== 2) invalid("invalid checkpoint players");
      for (const player of restored.players) {
        record(player, "checkpoint player");
        if (Object.keys(player).length !== Object.keys(resources).length ||
            Object.keys(resources).some(name => !own(player, name) || typeof player[name] !== "number" ||
              !Number.isFinite(player[name]) || player[name] < 0)) invalid("invalid checkpoint resources");
      }
      record(restored.gameState, "checkpoint game state");
      if (Object.keys(restored.gameState).length !== Object.keys(gameProperties).length ||
          Object.entries(gameProperties).some(([name, spec]) => !own(restored.gameState, name) ||
            typeof restored.gameState[name] !== spec.type || spec.type === "number" && !Number.isFinite(restored.gameState[name]) ||
            spec.type === "string" && restored.gameState[name].length > 512))
        invalid("invalid checkpoint game state");
      record(restored.zones, "checkpoint zones");
      record(restored.cards, "checkpoint cards");
      if (Object.keys(restored.zones).length !== Object.keys(state.zones).length ||
          Object.keys(state.zones).some(name => !own(restored.zones, name) || !Array.isArray(restored.zones[name])) ||
          Object.keys(restored.cards).length !== Object.keys(state.cards).length) invalid("invalid checkpoint zones");
      const counts = entries => {
        const totals = new Map();
        for (const card of Object.values(entries)) {
          const label = card.definitionId;
          totals.set(label, (totals.get(label) ?? 0) + 1);
        }
        return [...totals].sort(([a], [b]) => a.localeCompare(b));
      };
      const seen = new Set();
      for (const [zone, ids] of Object.entries(restored.zones)) for (const cardId of ids) {
        if (typeof cardId !== "string" || !cardId || cardId.length > 128 ||
            seen.has(cardId) || !own(restored.cards, cardId)) invalid("invalid checkpoint card location");
        seen.add(cardId);
        const card = record(restored.cards[cardId], "checkpoint card");
        fields(card, ["id", "definitionId", "owner", "controller", "zone", "state"], "checkpoint card");
        if (card.id !== cardId || card.zone !== zone || !own(cards, card.definitionId) ||
            ![0, 1, null].includes(card.owner) || ![0, 1, null].includes(card.controller)) invalid("invalid checkpoint card");
        record(card.state, "checkpoint card state");
        if (Object.keys(card.state).length !== Object.keys(stateProperties).length ||
            Object.entries(stateProperties).some(([name, spec]) => !own(card.state, name) || typeof card.state[name] !== spec.type ||
              spec.type === "number" && !Number.isFinite(card.state[name]) ||
              spec.type === "string" && card.state[name].length > 512)) invalid("invalid checkpoint card state");
      }
      if (seen.size !== Object.keys(restored.cards).length || JSON.stringify(counts(restored.cards)) !== JSON.stringify(counts(state.cards)))
        invalid("checkpoint violates card conservation");
      record(restored.actionCounts, "checkpoint action counts");
      for (const [name, value] of Object.entries(restored.actionCounts)) {
        const action = actionMap.get(name);
        if (!action || action.limitPerTurn === undefined || !integer(value, 1, action.limitPerTurn))
          invalid("invalid checkpoint action count");
      }
      if (!Array.isArray(restored.history) || restored.history.length > actionLimit || !Array.isArray(saved.receipts))
        invalid("invalid checkpoint history");
      if (restored.status === "playing" && restored.history.length >= actionLimit) invalid("invalid checkpoint action limit");
      let revision = 0;
      for (const entry of restored.history) {
        record(entry, "checkpoint history entry");
        const action = actionMap.get(entry.action), automatic = entry.automatic === true;
        if (!action || !!action.automatic !== automatic || ![0, 1].includes(entry.player) ||
            entry.revision !== (automatic ? revision - 1 : revision) ||
            !Array.isArray(entry.resourceSpends) || entry.resourceSpends.some(spend =>
              !spend || !own(resources, spend.resource) || typeof spend.amount !== "number" ||
              !Number.isFinite(spend.amount) || spend.amount <= 0))
          invalid("invalid checkpoint history entry");
        if (!automatic) {
          validateCommand(entry.player, { id: entry.id, revision: entry.revision, action: entry.action,
            ...(entry.cardId !== undefined && { cardId: entry.cardId }), ...(entry.cardIds !== undefined && { cardIds: entry.cardIds }),
            ...(entry.targetId !== undefined && { targetId: entry.targetId }) });
          revision++;
        }
      }
      const commands = restored.history.filter(entry => !entry.automatic);
      if (commands.length !== restored.revision || saved.receipts.length !== commands.length)
        invalid("invalid checkpoint revision");
      for (const [index, entry] of commands.entries()) {
        if (!entry || entry.revision !== index || ![0, 1].includes(entry.player) || typeof entry.id !== "string" ||
            !actionMap.has(entry.action) || receipts.has(entry.id)) invalid("invalid checkpoint command");
        const [id, receipt] = saved.receipts[index] ?? [];
        const signature = JSON.stringify([entry.player, entry.revision, entry.action, entry.cardId ?? null, entry.cardIds ?? null, entry.targetId ?? null]);
        if (id !== entry.id || receipt?.fingerprint !== signature || receipt?.result?.revision !== index + 1)
          invalid("invalid checkpoint receipt");
        receipts.set(id, receipt);
      }
      current = restored;
    }
    function context(snapshot, player, selected = [], observed = null, budget = { remaining: 100000 }, target = null, targetPlayer = null) {
      const result = { event_turn: snapshot.turn, event_phase: snapshot.phase, event_player: player, event_opponent: 1 - player };
      for (const name of Object.keys(gameProperties)) result[`event_game_${name}`] = snapshot.gameState[name];
      for (const name of Object.keys(resources)) {
        result[`event_resource_${name}`] = snapshot.players[player][name];
        result[`event_opponent_${name}`] = snapshot.players[1 - player][name];
      }
      addZoneInputs(result, player, snapshot.zones, cardId => cards[snapshot.cards[cardId].definitionId]);
      if (observed) for (const name of Object.keys(town.inputs)) result[`event_town_${name}`] = observed.values[name];
      addAggregates(result, player, snapshot.zones, id => {
        const card = snapshot.cards[id];
        return { definition: cards[card.definitionId], state: card.state, owner: card.owner, controller: card.controller };
      }, budget);
      selected.forEach((card, i) => {
        for (const name of Object.keys(properties))
          result[`event_card${i ? i + 1 : ""}_${name}`] = cards[card.definitionId].properties[name];
        for (const name of Object.keys(stateProperties))
          result[`event_card${i ? i + 1 : ""}_state_${name}`] = card.state[name];
        result[`event_card${i ? i + 1 : ""}_meta_owner`] = card.owner ?? -1;
        result[`event_card${i ? i + 1 : ""}_meta_controller`] = card.controller ?? -1;
      });
      if (target) {
        for (const name of Object.keys(properties)) result[`event_target_${name}`] = cards[target.definitionId].properties[name];
        for (const name of Object.keys(stateProperties)) result[`event_target_state_${name}`] = target.state[name];
        result.event_target_meta_owner = target.owner ?? -1;
        result.event_target_meta_controller = target.controller ?? -1;
      }
      if (targetPlayer !== null) {
        result.event_target_player = targetPlayer;
        for (const name of Object.keys(resources)) result[`event_target_resource_${name}`] = snapshot.players[targetPlayer][name];
      }
      return result;
    }
    function apply(snapshot, player, action, cardId, cardIds, observed, budget, spent = null, targetId = undefined) {
      if (snapshot.status !== "playing") throw new InvalidCardAction("Game is finished.");
      if (player !== snapshot.active) throw new InvalidCardAction("Not your turn.");
      if (!action.phases.includes(phases[snapshot.phase])) throw new InvalidCardAction("Action is unavailable in this phase.");
      const actionCount = own(snapshot.actionCounts, action.id) ? snapshot.actionCounts[action.id] : 0;
      if (action.limitPerTurn !== undefined && actionCount >= action.limitPerTurn)
        throw new InvalidCardAction("Action turn limit reached.");
      let selected = [];
      if (action.select) {
        const list = snapshot.zones[zoneKey(action.select.zone, action.select.seat, player)];
        const count = action.select.count ?? 1;
        const ids = count === 1 ? cardIds === undefined && typeof cardId === "string" ? [cardId] : null :
          cardId === undefined && Array.isArray(cardIds) && cardIds.length === count ? cardIds : null;
        if (!ids || ids.some(id => typeof id !== "string" || !list.includes(id)) || new Set(ids).size !== count)
          throw new InvalidCardAction("Select the required available cards.");
        selected = ids.map(id => snapshot.cards[id]);
      } else if (cardId !== undefined || cardIds !== undefined) throw new InvalidCardAction("This action does not select a card.");
      let target = null, targetPlayer = null;
      if (action.target?.kind === "player") {
        if (!["seat:0", "seat:1"].includes(targetId)) throw new InvalidCardAction("Select an available target player.");
        targetPlayer = Number(targetId.slice(5));
        if (action.target.seat !== "any" && targetPlayer !== seatNumber(action.target.seat, player))
          throw new InvalidCardAction("Select an available target player.");
      } else if (action.target) {
        const available = snapshot.zones[zoneKey(action.target.zone, action.target.seat, player)];
        if (typeof targetId !== "string" || !available.includes(targetId) || selected.some(card => card.id === targetId))
          throw new InvalidCardAction("Select an available target card.");
        target = snapshot.cards[targetId];
      } else if (targetId !== undefined) throw new InvalidCardAction("This action does not target a card.");
      const facts = context(snapshot, player, selected, observed, budget, target, targetPlayer), townCommands = [];
      if (!action.when(facts)) throw new InvalidCardAction("Action predicate is false.");
      if (action.limitPerTurn !== undefined) snapshot.actionCounts[action.id] = actionCount + 1;
      for (const effect of action.effects) {
        if (effect.type === "move") {
          const fromKey = zoneKey(effect.from, effect.fromSeat, player), toKey = zoneKey(effect.to, effect.toSeat, player);
          const from = snapshot.zones[fromKey], to = snapshot.zones[toKey];
          const index = effect.card === "selected" ? from.indexOf(selected[effect.index ?? 0].id) :
            effect.card === "target" ? from.indexOf(target.id) : from.length - 1;
          if (index < 0) throw new InvalidCardAction("No card is available to move.");
          const [moved] = from.splice(index, 1);
          to.push(moved);
          snapshot.cards[moved].zone = toKey;
        } else if (effect.type === "resource") {
          const seat = effect.seat === "target" ? targetPlayer : seatNumber(effect.seat, player), change = effect.evaluate(facts);
          const value = snapshot.players[seat][effect.resource] + change;
          if (!Number.isFinite(value) || value < 0) throw new InvalidCardAction("Resource effect is invalid.");
          snapshot.players[seat][effect.resource] = value;
          if (spent && change < 0) spent.push({ resource: effect.resource, amount: -change });
        } else if (effect.type === "cardState") {
          (effect.card === "target" ? target : selected[effect.index ?? 0]).state[effect.property] = effect.evaluate(facts);
        } else if (effect.type === "gameState") {
          snapshot.gameState[effect.property] = effect.evaluate(facts);
        } else if (effect.type === "cardControl") {
          const card = effect.card === "target" ? target : selected[effect.index ?? 0];
          for (const field of ["owner", "controller"]) if (effect[field] !== undefined)
            card[field] = effect[field] === "none" ? null : seatNumber(effect[field], player);
        } else if (effect.type === "town") {
          townCommands.push(effect.command);
        } else {
          snapshot.phase++;
          if (snapshot.phase === phases.length) {
            if (turnLimit !== null && snapshot.turn >= turnLimit) {
              snapshot.phase = phases.length - 1;
              snapshot.status = "limit";
              snapshot.outcome = "draw";
            } else {
              snapshot.phase = 0;
              snapshot.turn++;
              snapshot.active = turnOrder[(snapshot.turn - 1) % turnOrder.length];
              snapshot.actionCounts = {};
            }
          }
        }
      }
      for (const rule of victory) if (rule.when(context(snapshot, player, [], observed, budget))) {
        snapshot.status = "finished";
        snapshot.outcome = rule.winner === "draw" ? "draw" : seatNumber(rule.winner, player);
        break;
      }
      return townCommands;
    }
    function project(player) {
      if (player !== null && player !== 0 && player !== 1) throw new TypeError("Invalid card-game viewer.");
      const visible = {};
      for (const zone of zones) for (const seat of zone.scope === "shared" ? ["shared"] : [0, 1]) {
        const zoneKey = key(zone.id, seat), show = zone.visibility === "public" || zone.visibility === "owner" && seat === player;
        visible[zoneKey] = current.zones[zoneKey].map(cardId => show ?
          { ...copy(current.cards[cardId]), definition: copy(cards[current.cards[cardId].definitionId]) } : { hidden: true });
      }
      return { revision: current.revision, viewer: player, turn: current.turn, phase: phases[current.phase], active: current.active,
        status: current.status, outcome: current.outcome, players: copy(current.players), gameState: copy(current.gameState), zones: visible,
        ...(town && { town: readTown() }) };
    }
    function legal(player) {
      if (player !== 0 && player !== 1) throw new TypeError("Invalid card-game player.");
      if (current.status !== "playing" || player !== current.active) return [];
      const choices = [];
      const observed = readTown();
      const budget = { remaining: 100000 };
      let examined = 0;
      function* selections(list, count, chosen = []) {
        if (!count) { yield chosen; return; }
        for (const id of list) if (!chosen.includes(id)) yield* selections(list, count - 1, [...chosen, id]);
      }
      for (const action of actionMap.values()) {
        if (action.automatic || !action.phases.includes(phases[current.phase])) continue;
        const count = action.select?.count ?? 1;
        const candidates = action.select ? selections(current.zones[zoneKey(action.select.zone, action.select.seat, player)], count) : [[]];
        const targets = action.target?.kind === "player" ?
          (action.target.seat === "any" ? ["seat:0", "seat:1"] : [`seat:${seatNumber(action.target.seat, player)}`]) :
          action.target ? current.zones[zoneKey(action.target.zone, action.target.seat, player)] : [undefined];
        if (!targets.length) continue;
        for (const ids of candidates) {
          const cardId = ids.length === 1 ? ids[0] : undefined, cardIds = ids.length > 1 ? ids : undefined;
          for (const targetId of targets) {
            if (++examined > 4096) throw new RangeError("Card-game legal action budget exceeded.");
            try {
              preview(player, action, cardId, cardIds, observed, budget, targetId);
            }
            catch (error) {
              if (!(error instanceof InvalidCardAction)) throw error;
              continue;
            }
            choices.push({ action: action.id, ...(cardId === undefined ? {} : { cardId }),
              ...(cardIds === undefined ? {} : { cardIds }), ...(targetId === undefined ? {} : { targetId }) });
          }
        }
      }
      return choices;
    }
    function preview(player, action, cardId, cardIds, observed, budget, targetId = undefined) {
      const probe = copy({ ...current, history: [] });
      const commands = apply(probe, player, action, cardId, cardIds, observed, budget, null, targetId);
      probe.revision++;
      probe.history = Array(current.history.length + 1);
      if (probe.status === "playing" && probe.history.length >= actionLimit) {
        probe.status = "limit";
        probe.outcome = "draw";
      }
      commands.push(...runAutomatic(probe, observed, budget));
      if (commands.length > 16) throw new InvalidCardAction("Town command limit exceeded.");
      return commands;
    }
    function validateCommand(player, command) {
      if (player !== 0 && player !== 1) throw new TypeError("Invalid card-game player.");
      record(command, "command");
      if (typeof command.id !== "string" || !command.id || command.id.length > 128 ||
          !integer(command.revision, 0, Number.MAX_SAFE_INTEGER) || typeof command.action !== "string" || command.action.length > 64 ||
          command.cardId !== undefined && (typeof command.cardId !== "string" || command.cardId.length > 128) ||
          command.targetId !== undefined && (typeof command.targetId !== "string" || command.targetId.length > 128) ||
          command.cardIds !== undefined && (!Array.isArray(command.cardIds) || command.cardIds.length > 4 ||
            command.cardIds.some(id => typeof id !== "string" || id.length > 128)) ||
          Object.keys(command).some(name => !["id", "revision", "action", "cardId", "cardIds", "targetId"].includes(name)))
        throw new TypeError("Invalid card-game command.");
    }
    const fingerprint = (player, command) => JSON.stringify([player, command.revision, command.action,
      command.cardId ?? null, command.cardIds ?? null, command.targetId ?? null]);
    function explain(player, command) {
      validateCommand(player, command);
      if (receipts.has(command.id)) return receipts.get(command.id).fingerprint === fingerprint(player, command) ?
        { valid: true, duplicate: true, requiresTownCommit: false } : { valid: false, reason: "Conflicting command ID." };
      if (command.revision !== current.revision) return { valid: false, reason: "Stale card-game revision." };
      const action = actionMap.get(command.action);
      if (!action) return { valid: false, reason: "Unknown card-game action." };
      if (action.automatic) return { valid: false, reason: "Automatic actions cannot be submitted." };
      try {
        const commands = preview(player, action, command.cardId, command.cardIds, readTown(), { remaining: 100000 }, command.targetId);
        return { valid: true, requiresTownCommit: commands.length > 0 };
      } catch (error) {
        if (!(error instanceof InvalidCardAction)) throw error;
        return { valid: false, reason: error.message };
      }
    }
    function submit(player, command) {
      validateCommand(player, command);
      const signature = fingerprint(player, command);
      if (receipts.has(command.id)) {
        const receipt = receipts.get(command.id);
        if (receipt.fingerprint !== signature) throw new Error("Conflicting command ID.");
        return copy(receipt.result);
      }
      if (command.revision !== current.revision) throw new Error("Stale card-game revision.");
      const action = actionMap.get(command.action);
      if (!action) throw new Error("Unknown card-game action.");
      if (action.automatic) throw new InvalidCardAction("Automatic actions cannot be submitted.");
      const next = copy({ ...current, history: [] });
      const observed = readTown();
      const budget = { remaining: 100000 };
      const spent = [];
      const townCommands = apply(next, player, action, command.cardId, command.cardIds, observed, budget, spent, command.targetId);
      next.revision++;
      next.history = [...current.history, { player, ...copy(command), resourceSpends: spent, ...(observed && { town: copy(observed) }) }];
      if (next.status === "playing" && next.history.length >= actionLimit) {
        next.status = "limit";
        next.outcome = "draw";
      }
      townCommands.push(...runAutomatic(next, observed, budget));
      if (townCommands.length > 16) throw new InvalidCardAction("Town command limit exceeded.");
      const result = { revision: next.revision };
      if (townCommands.length) adapter.commit(observed.revision, townCommands);
      receipts.set(command.id, { fingerprint: signature, result });
      current = next;
      return copy(result);
    }
    function history(player) {
      if (player !== null && player !== 0 && player !== 1) throw new TypeError("Invalid card-game viewer.");
      return current.history.map(entry => ({
        revision: entry.revision + 1, player: entry.player, action: entry.action,
        ...(entry.automatic && { automatic: true }),
        ...(player === entry.player && entry.cardId !== undefined && { cardId: entry.cardId }),
        ...(player === entry.player && entry.cardIds !== undefined && { cardIds: copy(entry.cardIds) }),
        ...(entry.targetId !== undefined && (player === entry.player || entry.targetId.startsWith("seat:")) && { targetId: entry.targetId }),
        ...(entry.town && { town: copy(entry.town) }),
      }));
    }
    function runAutomatic(snapshot, observed, budget) {
      const commands = [];
      for (let steps = 0; steps < 128 && snapshot.status === "playing"; steps++) {
        let next = null;
        for (const action of actionMap.values()) {
          if (!action.automatic || !action.phases.includes(phases[snapshot.phase])) continue;
          const used = own(snapshot.actionCounts, action.id) ? snapshot.actionCounts[action.id] : 0;
          if (action.limitPerTurn !== undefined && used >= action.limitPerTurn) continue;
          if (action.when(context(snapshot, snapshot.active, [], observed, budget))) { next = action; break; }
        }
        if (!next) return commands;
        const player = snapshot.active;
        const spent = [];
        commands.push(...apply(snapshot, player, next, undefined, undefined, observed, budget, spent));
        snapshot.history.push({ player, revision: snapshot.revision - 1, action: next.id, automatic: true, resourceSpends: spent,
          ...(observed && { town: copy(observed) }) });
        if (snapshot.status === "playing" && snapshot.history.length >= actionLimit) {
          snapshot.status = "limit";
          snapshot.outcome = "draw";
        }
      }
      if (snapshot.status === "playing") throw new RangeError("Card-game automatic action chain budget exceeded.");
      return commands;
    }
    if (options.checkpoint === undefined && [...actionMap.values()].some(action => action.automatic)) {
      const observed = readTown(), commands = runAutomatic(current, observed, { remaining: 100000 });
      if (commands.length) adapter.commit(observed.revision, commands);
    }
    return { project, legal, explain, submit, history, inspect: () => copy(current),
      checkpoint: () => copy({ version: 1, definition, actionLimit, turnLimit, state: current, receipts: [...receipts] }) };
  }
  function policy(options, seed) {
    options = copy(record(options, "policy"));
    fields(options, ["kind", "rules", "priority"], "policy");
    if (!["random", "priority", "greedy", "weighted", "multi"].includes(options.kind)) invalid("invalid policy kind");
    const rules = record(options.rules ?? {}, "policy rules"), priority = record(options.priority ?? {}, "policy priority");
    for (const [name, value] of Object.entries(priority)) {
      if (!actionMap.has(name) || typeof value !== "number" || !Number.isFinite(value)) invalid(`invalid policy priority ${name}`);
    }
    const criteria = new Map();
    for (const [name, entries] of Object.entries(rules)) {
      const action = actionMap.get(name);
      if (!action) invalid(`unknown policy action ${name}`);
      if (!Array.isArray(entries) || entries.length > 16) invalid(`invalid policy criteria ${name}`);
      criteria.set(name, entries.map(entry => {
        record(entry, "policy criterion");
        fields(entry, ["rule", "weight"], "policy criterion");
        if (typeof entry.rule !== "string" || typeof entry.weight !== "number" || !Number.isFinite(entry.weight))
          invalid("invalid policy criterion");
        return { weight: entry.weight, run: compileRule(entry.rule, action.inputs, "number", `policy:${name}`) };
      }));
    }
    let rng = randomStream(seed);
    function decide(game, player) {
      const view = game.project(player), legal = game.legal(player);
      const common = { event_turn: view.turn, event_phase: phases.indexOf(view.phase), event_player: player, event_opponent: 1 - player };
      for (const name of Object.keys(gameProperties)) common[`event_game_${name}`] = view.gameState[name];
      for (const name of Object.keys(resources)) {
        common[`event_resource_${name}`] = view.players[player][name];
        common[`event_opponent_${name}`] = view.players[1 - player][name];
      }
      addZoneInputs(common, player, view.zones, card => card.definition);
      if (town) for (const name of Object.keys(town.inputs)) common[`event_town_${name}`] = view.town.values[name];
      addAggregates(common, player, view.zones, card => card, { remaining: 100000 });
      const candidates = legal.map(move => {
        const facts = { ...common };
        const selected = move.cardId ? [move.cardId] : move.cardIds ?? [];
        selected.forEach((id, i) => {
          const card = Object.values(view.zones).flat().find(item => item.id === id);
          if (!card?.definition) throw new Error("Policy cannot inspect its selected card.");
          for (const name of Object.keys(properties)) facts[`event_card${i ? i + 1 : ""}_${name}`] = card.definition.properties[name];
          for (const name of Object.keys(stateProperties)) facts[`event_card${i ? i + 1 : ""}_state_${name}`] = card.state[name];
          facts[`event_card${i ? i + 1 : ""}_meta_owner`] = card.owner ?? -1;
          facts[`event_card${i ? i + 1 : ""}_meta_controller`] = card.controller ?? -1;
        });
        if (move.targetId !== undefined) {
          if (actionMap.get(move.action).target.kind === "player") {
            const target = Number(move.targetId.slice(5));
            facts["event_target_player"] = target;
            for (const name of Object.keys(resources)) facts[`event_target_resource_${name}`] = view.players[target][name];
          } else {
            const target = Object.values(view.zones).flat().find(item => item.id === move.targetId);
            if (!target?.definition) throw new Error("Policy cannot inspect its target card.");
            for (const name of Object.keys(properties)) facts[`event_target_${name}`] = target.definition.properties[name];
            for (const name of Object.keys(stateProperties)) facts[`event_target_state_${name}`] = target.state[name];
            for (const name of ["owner", "controller"]) facts[`event_target_meta_${name}`] = target[name] ?? -1;
          }
        }
        const scores = (criteria.get(move.action) ?? []).map(criterion => criterion.run(facts) * criterion.weight);
        const score = scores.reduce((sum, value) => sum + value, 0);
        if (!Number.isFinite(score)) throw new RangeError("Card-game policy score must be finite.");
        return { ...move, score, priority: own(priority, move.action) ? priority[move.action] : 0, scores };
      });
      if (!candidates.length) return { action: null, candidates };
      let chosen = 0;
      if (options.kind === "random") chosen = Math.floor(rng.next() * candidates.length);
      else if (options.kind === "weighted") {
        const weights = candidates.map(candidate => Math.max(0, candidate.score));
        const total = weights.reduce((sum, value) => sum + value, 0);
        if (!Number.isFinite(total)) throw new RangeError("Card-game policy weights must be finite.");
        if (!total) chosen = Math.floor(rng.next() * candidates.length);
        else {
          let sample = rng.next() * total;
          chosen = weights.length - 1;
          for (let i = 0; i < weights.length; i++) {
            sample -= weights[i];
            if (sample < 0) { chosen = i; break; }
          }
        }
      } else {
        const field = options.kind === "priority" ? "priority" : "score";
        for (let i = 1; i < candidates.length; i++) if (candidates[i][field] > candidates[chosen][field]) chosen = i;
      }
      const { action, cardId, cardIds, targetId } = candidates[chosen];
      return { action: { action, ...(cardId === undefined ? {} : { cardId }), ...(cardIds === undefined ? {} : { cardIds }),
        ...(targetId === undefined ? {} : { targetId }) }, candidates };
    }
    return {
      decide,
      state: () => rng.state(),
      restore(state) {
        if (!integer(state, 0, 0xffffffff)) throw new TypeError("Invalid card-game policy random state.");
        rng = randomStream(state);
      },
    };
  }
  return { create, policy };
}
