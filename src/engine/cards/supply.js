import { fail } from "../util.js";

// A host owns one supply and its zone arrays. Receipts describe delivery, not current location.
export function createCardSupply({ catalog, pools, zones, random }) {
  const receipts = new Map(), stock = new Map();
  function checkDefinition(id) {
    if (typeof id !== "string" || !id.trim() || !Object.hasOwn(catalog, id)) fail(`Unknown card definition: ${id}`);
  }
  for (const [name, entries] of Object.entries(pools)) {
    if (!Array.isArray(entries)) fail(`Invalid card pool: ${name}`);
    for (const id of entries) checkDefinition(id);
    stock.set(name, entries.slice());
  }
  function pool(name) {
    if (!stock.has(name)) fail(`Unknown card pool: ${name}`);
    return stock.get(name);
  }
  function deliver(kind, { id, zoneId, reason = "" }, source) {
    if (![id, zoneId, source].every(value => typeof value === "string" && value.trim()) || typeof reason !== "string")
      fail("Invalid card delivery");
    const previous = receipts.get(id);
    if (previous) {
      if (previous.kind !== kind || previous.zoneId !== zoneId || previous.source !== source || previous.reason !== reason)
        fail(`Conflicting card delivery: ${id}`);
      return previous;
    }
    const zone = zones.get(zoneId);
    if (!Array.isArray(zone)) fail(`Unknown card zone: ${zoneId}`);
    const entries = kind === "draw" ? pool(source) : null;
    let index, definitionId = source;
    if (entries) {
      if (entries.length) {
        const sample = random();
        if (!Number.isFinite(sample) || sample < 0 || sample >= 1) fail("Card random sample must be in [0, 1)");
        index = Math.floor(sample * entries.length);
        definitionId = entries[index];
      } else definitionId = null;
    } else checkDefinition(source);

    const card = definitionId && Object.freeze({ id: `card:${id}`, definitionId });
    const receipt = Object.freeze({ id, kind, source, zoneId, reason, card, empty: !card });
    if (card) {
      zone.push(card);
      if (entries) entries.splice(index, 1);
    }
    receipts.set(id, receipt);
    return receipt;
  }
  return {
    award: request => deliver("award", request, request.definitionId),
    draw: request => deliver("draw", request, request.poolId),
    remaining: poolId => pool(poolId).length,
  };
}
