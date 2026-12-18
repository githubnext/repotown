import assert from "node:assert/strict";

export function checkApprovals(world) {
  const votes = new Map();
  function head({ id, H, humanGoal }) {
    assert(Array.isArray(H) && H.length === 2 && H.every(part => typeof part === "string"), `${id} missing review head`);
    assert(Number.isSafeInteger(humanGoal) && humanGoal >= 0, `${id} missing review goal`);
    return JSON.stringify(H);
  }
  world.on("pull:reviewed", event => {
    const { by, verdict } = event, key = head(event);
    if (verdict !== "approved") return;
    if (!votes.has(key)) votes.set(key, new Set());
    votes.get(key).add(by);
  });
  world.on("pull:merged", event => {
    const key = head(event);
    assert.ok((votes.get(key)?.size ?? 0) >= event.humanGoal, `${event.id} merged without required reviews`);
    votes.delete(key);
  });
}
