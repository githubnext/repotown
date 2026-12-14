import assert from "node:assert/strict";

export function checkApprovals(world) {
  const votes = new Map();
  world.on("pull:reviewed", ({ id, by, verdict }) => {
    if (verdict !== "approved") return;
    if (!votes.has(id)) votes.set(id, new Set());
    votes.get(id).add(by);
  });
  world.on("pull:repaired", ({ id }) => votes.delete(id));
  world.on("pull:merged", ({ id }) => {
    assert.ok(votes.get(id)?.size >= world.game.simulation.requiredReviewers, `${id} merged without required reviews`);
    votes.delete(id);
  });
}
