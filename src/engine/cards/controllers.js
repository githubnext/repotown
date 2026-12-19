import { fail } from "../util.js";

// A controller sees a disposable projection and legal intents, never the
// match, deck RNG or town adapter. A future search policy can use this seam.
export function chooseMove({ view, policy, evaluate, sample }) {
  if (!view.legal.length) fail("No legal card action");
  if (view.legal[0].auto) return { candidates: [], selected: view.legal[0] };
  const candidates = view.legal.map(move => {
    const index = policy.priority?.indexOf(move.action) ?? -1;
    const score = policy.kind === "random" ? 1 : policy.kind === "priority" ?
      (index < 0 ? 0 : policy.priority.length - index) : evaluate(move);
    if (!Number.isFinite(score) || Math.abs(score) > 1e9) fail("Invalid policy score");
    return { move, score };
  });
  const eligible = candidates.filter(c => policy.threshold === undefined || c.score >= policy.threshold);
  const pool = eligible.length ? eligible : candidates;
  let best = pool.reduce((a, b) => b.score > a.score ? b : a);
  if (policy.kind === "weighted" || policy.kind === "random") {
    let n = sample * pool.reduce((v, c) => v + Math.max(0, c.score), 0);
    for (const c of pool) if ((n -= Math.max(0, c.score)) < 0) { best = c; break; }
  }
  return { candidates, selected: best.move };
}

export function commandFor({ seat, revision }, { action, card, target }, id) {
  return { seat, revision, action, card, target, id };
}
