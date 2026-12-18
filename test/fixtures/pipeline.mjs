export function pipelineSample(serial = 1, seq = 1, id = "p1") {
  const at = 32400 + serial;
  const stock = { open: 1, agentDrafts: 0, agentUnreviewed: 0, humanSeats: 1, humanClaims: 0, ciQueued: 0,
    ciRunning: 0, requests: 0, entries: 0, building: 0, green: 0, batches: 0, deployBatches: null, deployRequests: null,
    emergency: null, available: 10, reserved: 0, paid: 0, expired: 0 };
  const evicted = Math.max(0, seq - 256), omitted = { items: 0, runs: 0, groups: 0, rows: Math.max(0, seq - 32) - evicted };
  const firstSeq = evicted + omitted.rows + 1;
  return {
    version: 1, serial, at, productionAt: null, stock, totals: { submissions: 1 },
    limits: { slots: 1, buildConcurrency: null, minMerge: null, maxMerge: null, k: null, fillDeadline: null },
    items: [{ repo: "octo/test", id, episode: 1, head: "h", opened: 32400, route: "human", humanGoal: 1, votes: 0,
      checks: "success", stage: "review", waits: ["review"], reason: "Needs review", owner: null, position: null }],
    runs: [], groups: [], firstSeq, lastSeq: seq, evicted, omitted, limited: omitted.rows > 0,
    rows: Array.from({ length: seq - firstSeq + 1 }, (_, i) => ({ seq: firstSeq + i, at, kind: "rule", target: id,
      gate: { reason: "Needs review" }, outcome: "blocked", before: { ...stock }, delta: {} })),
  };
}
