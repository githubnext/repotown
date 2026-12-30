const agentKey = id => `\0agent:${id}`;

export function actorKey(ctx, id, origin = "resident", collision = false) {
  const existing = ctx.org?.actors.get(id);
  if (origin === "agent" && (collision || existing && existing.origin !== "agent" || ctx.roster?.().includes(id)))
    return agentKey(id);
  return id;
}

export function actorFor(ctx, id, origin = "resident") {
  return ctx.org?.actors.get(actorKey(ctx, id, origin));
}
