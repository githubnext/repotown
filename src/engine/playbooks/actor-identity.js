// Symbols are local to an actor map and are only allocated when an actor is stored.
const agentKeys = new WeakMap();

export function actorKey(ctx, id, origin = "resident", collision = false, create = false) {
  const existing = ctx.org?.actors.get(id);
  if (origin === "agent" && (collision || existing && existing.origin !== "agent" || ctx.roster?.().includes(id))) {
    const actors = ctx.org?.actors;
    if (!actors) return;
    let keys = agentKeys.get(actors);
    if (!keys && create) agentKeys.set(actors, keys = new Map());
    if (create && !keys.has(id)) keys.set(id, Symbol());
    return keys?.get(id);
  }
  return id;
}

export function actorFor(ctx, id, origin = "resident") {
  return ctx.org?.actors.get(actorKey(ctx, id, origin));
}
