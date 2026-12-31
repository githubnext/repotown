// Names on the right are the material IDs used by technology.js and the
// agent-testing BOM. Never use a sampled fault or a policy flag as provenance.
const dimensions = Object.entries({
  actorId: ["actorId", "agentId"],
  sessionId: ["sessionId"],
  organizationId: ["organizationId", "orgId", "organization", "org"],
  modelFamily: ["modelFamily", "family"],
  modelId: ["modelId", "model"],
  modelVersion: ["modelVersion", "version"],
  specificationId: ["specificationId", "specId", "instructions"],
  sharedContextGroupId: ["sharedContextGroupId", "contextGroupId", "contextId", "context"],
  oracleId: ["oracleId", "oracle", "rubric"],
  examplesId: ["examplesId", "exampleSetId", "examples", "dataset"],
  toolchainId: ["toolchainId", "toolchain", "library"],
  interpretationId: ["interpretationId", "humanInterpretationId", "interpretation"],
  assumptionId: ["assumptionId"],
  knowledgeId: ["knowledgeId", "knowledge"],
  engineId: ["engineId", "engine"],
  duplicateOf: ["duplicateOf"],
  weakOracle: ["weakOracle"],
});

// A runner label is not the identity of the verifier who wrote its oracle.
const anonymousActors = new Set(["CI", "ci", "agent", "production", "unknown"]);

/** @returns {Record<string, string> | undefined} */
export function observationProvenance(observation) {
  const source = observation.provenance ?? observation;
  const bom = source.agentBom ?? observation.agentBom;
  let known;
  for (const [dimension, names] of dimensions) {
    for (const name of names) {
      const value = source[name] ?? bom?.[name];
      if (typeof value !== "string" || !value.trim() || value === "unknown") continue;
      if (dimension === "actorId" && anonymousActors.has(value)) continue;
      (known ??= {})[dimension] = value;
      break;
    }
  }
  return known;
}

export function implementationProvenance(defect) {
  return observationProvenance({
    provenance: defect.implementationProvenance ?? {
      actorId: defect.identity?.introducingActorId ?? defect.introducingActorId ?? defect.authorId,
      sharedContextGroupId: defect.sharedContextGroupId,
    },
    agentBom: defect.authorBom,
  });
}

export function assetProvenance(asset) {
  // Cohort execution uses a representative BOM, not a complete source history.
  const provenance = asset.cohortSize > 1 ? undefined : observationProvenance(asset);
  return asset.oracleQuality < 0.5
    ? { ...provenance, weakOracle: asset.strategy.evaluation }
    : provenance;
}

function detectorKey(row) {
  return JSON.stringify([row.channel, row.strategy, row.assetId ?? null, row.assetId == null ? row.actorId : null]);
}

function legacyDetectorKey(row) {
  return `${row.channel ?? "automated"}:${row.strategy ?? "unknown"}:${row.assetId ?? row.actorId ?? "unknown"}`;
}

function detector(row, provenance) {
  return {
    detectorKey: detectorKey(row),
    evidenceId: row.evidenceId,
    actorId: row.actorId,
    assetId: row.assetId,
    channel: row.channel,
    strategy: row.strategy,
    provenance,
  };
}

const detectorIndexes = new WeakMap();

// Keep the first actual confirmation for each detector even after its evidence
// row is evicted. A rerun is neither a new detector nor a new source.
export function recordConfirmation(defect, row, observation) {
  const key = detectorKey(row);
  let index = detectorIndexes.get(defect.confirmedDetectorKeys);
  if (!index) {
    if (!defect.confirmedDetectors || !defect.confirmedDetectorKeys) {
      defect.confirmedDetectors = confirmingDetectors(defect, row);
      defect.confirmedDetectorKeys = defect.confirmedDetectors.map(r => r.detectorKey);
    }
    index = new Set(defect.confirmedDetectorKeys);
    detectorIndexes.set(defect.confirmedDetectorKeys, index);
  }
  if (index.has(key) || index.has(legacyDetectorKey(row))) return;
  index.add(key);
  defect.confirmedDetectorKeys.push(key);
  const provenance = observationProvenance(row) ?? observationProvenance(observation);
  defect.confirmedDetectors.push(detector(row, provenance));
}

function confirmingDetectors(defect, newest = null) {
  if (defect.confirmedDetectors) return defect.confirmedDetectors;
  const keys = defect.confirmedDetectorKeys ?? [];
  // A v1 snapshot can retain a detector key but no evidence or source metadata.
  // Preserve that detector as unknown rather than inventing an independent one.
  const byKey = new Map();
  for (const row of defect.evidence ?? []) {
    if (row === newest || row.confirmedAt == null) continue;
    const key = keys.length ? legacyDetectorKey(row) : detectorKey(row);
    if (!byKey.has(key)) byKey.set(key, detector(row, observationProvenance(row)));
  }
  return keys.length ? keys.map(key => byKey.get(key) ?? { detectorKey: key }) : [...byKey.values()];
}

const requiredSources = [
  "organizationId", "specificationId", "sharedContextGroupId", "oracleId", "examplesId", "toolchainId",
];

function sourceHistory() {
  const values = new Map();
  const missing = new Set();
  function add(provenance) {
    for (const [key, value] of Object.entries(provenance)) {
      if (!values.has(key)) values.set(key, new Set());
      values.get(key).add(value);
    }
    for (const key of missingDimensions(provenance)) missing.add(key);
  }
  function compare(provenance) {
    const sharedDimensions = Object.keys(provenance).filter(key => values.get(key)?.has(provenance[key]));
    const unknownDimensions = [...new Set([...missing, ...missingDimensions(provenance)])];
    return assessment(sharedDimensions, unknownDimensions);
  }
  return { add, compare };
}

function missingDimensions(provenance) {
  const missing = requiredSources.filter(key => !provenance[key]);
  if (!provenance.actorId && !provenance.sessionId) missing.push("actorId");
  if (provenance.modelFamily || provenance.modelVersion || provenance.modelId) {
    if (!provenance.modelFamily) missing.push("modelFamily");
    if (!provenance.modelVersion) missing.push("modelVersion");
  } else if (!provenance.interpretationId) missing.push("interpretationId");
  return missing;
}

function assessment(sharedDimensions, unknownDimensions) {
  return {
    classification: sharedDimensions.length ? "correlated" : unknownDimensions.length ? "unknown" : "independent",
    sharedDimensions,
    unknownDimensions,
  };
}

// Compare with all earlier detectors, not just the discoverer. Three assets
// derived from two oracles cannot establish three separate verification paths.
// Structural separation of recorded sources is not statistical independence.
export function detectorAssessments(defect) {
  const implementation = sourceHistory();
  implementation.add(implementationProvenance(defect) ?? {});
  const prior = sourceHistory();
  return confirmingDetectors(defect).map((record, index) => {
    const provenance = observationProvenance(record) ?? {};
    if (record.actorId && !anonymousActors.has(record.actorId)) provenance.actorId ??= record.actorId;
    const implementationComparison = implementation.compare(provenance);
    const lineage = record.assetId ? { ...provenance, duplicateOf: provenance.duplicateOf ?? record.assetId } : provenance;
    const detectorComparison = index ? prior.compare(lineage) : null;
    prior.add(lineage);
    const combined = detectorComparison ? assessment(
      [...new Set([...implementationComparison.sharedDimensions, ...detectorComparison.sharedDimensions])],
      [...new Set([...implementationComparison.unknownDimensions, ...detectorComparison.unknownDimensions])],
    ) : implementationComparison;
    return { ...record, provenance, ...combined, implementationComparison, detectorComparison };
  });
}

function confirmationTotals(archived) {
  // v1 retained only the excess detector count. Do not retroactively assign
  // those confirmations a provenance classification that was never observed.
  const historical = archived?.distinctConfirmations == null ? archived?.independentConfirmations ?? 0 : 0;
  return {
    totalConfirmations: archived?.totalConfirmations ?? historical,
    distinctConfirmations: archived?.distinctConfirmations ?? historical,
    independentConfirmations: (archived?.independentConfirmations ?? 0) - historical,
    correlatedConfirmations: archived?.correlatedConfirmations ?? 0,
    unknownIndependence: (archived?.unknownIndependence ?? 0) + historical,
    additionalDetectors: archived?.additionalDetectors ?? historical,
  };
}

function countConfirmations(counts, defect) {
  const detectors = detectorAssessments(defect);
  counts.totalConfirmations += (defect.evidence ?? []).filter(row => row.confirmedAt != null).length +
    (defect.archivedConfirmedEvidenceCount ?? 0);
  counts.distinctConfirmations += detectors.length;
  counts.additionalDetectors += Math.max(0, detectors.length - 1);
  for (const { classification } of detectors) {
    if (classification === "independent") counts.independentConfirmations++;
    else if (classification === "correlated") counts.correlatedConfirmations++;
    else counts.unknownIndependence++;
  }
}

export function archiveConfirmations(archivedTotals, defect) {
  const counts = confirmationTotals(archivedTotals);
  countConfirmations(counts, defect);
  Object.assign(archivedTotals, counts);
}

/**
 * @returns {{independentConfirmations: number, totalConfirmations?: number, distinctConfirmations?: number,
 *   correlatedConfirmations?: number, unknownIndependence?: number}}
 */
export function confirmationMetrics(defects, archivedTotals, measurementVersion) {
  const counts = confirmationTotals(archivedTotals);
  for (const defect of defects) countConfirmations(counts, defect);
  const { additionalDetectors, ...current } = counts;
  return measurementVersion === 1 ? { independentConfirmations: additionalDetectors } : current;
}
