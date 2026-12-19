const NAME = /^[a-z][a-zA-Z0-9_]{0,31}$/;
const object = value => value && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const scalar = value => typeof value === "boolean" || typeof value === "string" && value.length <= 512 ||
  typeof value === "number" && Number.isFinite(value);

/** A deterministic, isolated town for local play and experiments. */
export function createSyntheticCardTown(spec) {
  if (!object(spec) || !object(spec.values) || !object(spec.commands) ||
      Object.keys(spec).some(key => !["values", "commands"].includes(key))) throw new TypeError("Invalid synthetic card town.");
  let values = structuredClone(spec.values), revision = 0;
  for (const [name, value] of Object.entries(values))
    if (!NAME.test(name) || !scalar(value)) throw new TypeError(`Invalid synthetic town value ${name}.`);
  const commands = structuredClone(spec.commands);
  for (const [name, changes] of Object.entries(commands)) {
    if (!NAME.test(name) || !object(changes)) throw new TypeError(`Invalid synthetic town command ${name}.`);
    for (const [key, amount] of Object.entries(changes))
      if (!Object.hasOwn(values, key) || typeof values[key] !== "number" || typeof amount !== "number" || !Number.isFinite(amount))
        throw new TypeError(`Invalid synthetic town change ${key}.`);
  }
  function read() { return { revision, values: structuredClone(values) }; }
  function commit(expected, requested) {
    if (expected !== revision) throw new Error("Town changed; retry the action.");
    if (!Array.isArray(requested) || requested.length > 16) throw new TypeError("Invalid town commands.");
    const next = structuredClone(values);
    for (const name of requested) {
      if (typeof name !== "string" || !Object.hasOwn(commands, name)) throw new Error("Town command is not authorized.");
      for (const [key, amount] of Object.entries(commands[name])) {
        next[key] += amount;
        if (!Number.isFinite(next[key])) throw new RangeError("Synthetic town value must be finite.");
      }
    }
    values = next;
    revision++;
  }
  function update(changes) {
    if (!object(changes)) throw new TypeError("Invalid synthetic town update.");
    const next = structuredClone(values);
    for (const [name, value] of Object.entries(changes)) {
      if (!Object.hasOwn(values, name) || typeof value !== typeof values[name] || !scalar(value))
        throw new TypeError(`Invalid synthetic town value ${name}.`);
      next[name] = value;
    }
    values = next;
    revision++;
  }
  return { read, commit, update };
}

/**
 * Host-configured city adapter. Only explicitly mapped event names may be emitted.
 * readValues is trusted host code, not an extension-supplied script.
 */
export function createCityCardTown(server, { readValues, events, clientId }) {
  if (typeof readValues !== "function" || !object(events) || typeof clientId !== "string" || !clientId || clientId.length > 64)
    throw new TypeError("Invalid city card-town adapter.");
  const allowed = structuredClone(events);
  for (const [name, event] of Object.entries(allowed))
    if (!NAME.test(name) || typeof event !== "string" || !event || event.length > 60) throw new TypeError("Invalid city card-town event.");
  let seq = 0;
  function read() {
    const revision = `${server.revision}:${server.world.frame}`;
    return { revision, values: readValues(server.model, server.world) };
  }
  function commit(expected, requested) {
    if (read().revision !== expected) throw new Error("Town changed; retry the action.");
    if (!Array.isArray(requested) || requested.length > 16 ||
        requested.some(name => typeof name !== "string" || !Object.hasOwn(allowed, name)))
      throw new Error("Town command is not authorized.");
    const ops = requested.map(name => ({ op: "emit", type: allowed[name], detail: { cardCommand: name } }));
    server.transact({ clientId, seq: ++seq, ops });
  }
  return { read, commit };
}
