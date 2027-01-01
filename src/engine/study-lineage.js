// The continuation Study records its common week-four workshop parent in
// each receipt. This is a corruption check, not authenticated ancestry.
export function assertContinuationReplication(templateId, rows) {
  if (templateId !== "deterministic-continuation") return;
  const cells = new Set(), parentBySeed = new Map(), seedByParent = new Map();
  for (const row of rows) {
    const seed = String(row.seed), cell = JSON.stringify([seed, row.arm]);
    if (cells.has(cell)) throw new Error("Invalid replication: duplicate continuation seed/arm cell");
    cells.add(cell);
    let evidence;
    try {
      evidence = JSON.parse(row.state?.evidence);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw new Error("Unknown continuation replication lineage: missing or invalid evidence");
    }
    const parent = evidence?.parent;
    if (typeof parent !== "string" || !/^workshop\/1:[0-9a-f]{8}$/.test(parent))
      throw new Error("Unknown continuation replication lineage: missing or invalid parent");
    if (parentBySeed.has(seed) && parentBySeed.get(seed) !== parent)
      throw new Error("Invalid replication: unmatched continuation parents within seed");
    if (seedByParent.has(parent) && seedByParent.get(parent) !== seed)
      throw new Error("Invalid replication: common-prefix branches assigned to different seeds");
    parentBySeed.set(seed, parent);
    seedByParent.set(parent, seed);
  }
}

export function assertContinuationComparison(templateA, templateB, rowsA, rowsB) {
  if (templateA !== "deterministic-continuation" || templateB !== templateA) return;
  assertContinuationReplication(templateA, [
    ...rowsA.map(row => ({ ...row, arm: JSON.stringify(["A", row.arm]) })),
    ...rowsB.map(row => ({ ...row, arm: JSON.stringify(["B", row.arm]) })),
  ]);
}
