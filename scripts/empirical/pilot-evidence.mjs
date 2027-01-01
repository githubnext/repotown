import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import phase4 from "../../public/calibration-predictive.json" with { type: "json" };
import protocol from "../../spec/empirical/intervention-protocol.json" with { type: "json" };
import { digest } from "./enterprise-validation.mjs";

// This is a presentation of a sealed forecast, not a new calibration or gate.
export function pilotEvidence(archive) {
  const { body, fingerprint } = archive;
  if (!body || digest(body) !== fingerprint || body.protocol !== protocol.protocol)
    throw Error("Changed pilot seal");
  const { s, populations, assessments, calibration } = body;
  const sourceKnown = calibration === phase4.fingerprint;
  const source = { fingerprint: calibration, available: sourceKnown,
    evidence: sourceKnown ? phase4.evidence : null,
    limitations: sourceKnown ? phase4.limitations : null };
  const outcomes = Object.fromEntries([s.primary, ...s.secondary].map(target => {
    const strata = populations.map(population => {
      const { stratum, archetype, scope, coverage, regime } = population;
      const matches = assessments.filter(c => c.target === target && c.stratum === stratum &&
        c.h === s.period * s.post && c.mode === "generated" && c.category === "forecast" &&
        c.archetype === archetype && c.scope === scope && c.coverage === coverage && c.regime === regime);
      return { stratum, assessments: matches };
    });
    const rows = strata.flatMap(row => row.assessments);
    const missing = !strata.length || strata.some(row => !row.assessments.length);
    const statuses = new Set(rows.map(row => row.status));
    const allSupported = !missing && rows.every(row => row.status === "Supported");
    const allUnsupported = !missing && rows.every(row => ["Unsupported", "Out of distribution"].includes(row.status));
    const state = !sourceKnown || s.model !== "portfolio" || missing ? "inconclusive" :
      allSupported ? "conditionally supported" : allUnsupported ? "unsupported" : "inconclusive";
    return [target, { state, strata, sourceLimitations: source.limitations,
      ...(statuses.size > 1 && { disagreement: true }) }];
  }));
  return { version: 1, kind: "pilot-forecast-evidence", fingerprint, source,
    claimScope: s.evidence === "simulated" ? "synthetic" : "unestablished",
    outcomes, rankingInputs: [...new Set([s.primary, ...s.safety.map(rule => rule.metric)])],
    limitations: ["Forecast applicability is not independent intervention validation",
      ...(s.model !== "portfolio" ? ["Native scenario is not a calibrated enterprise forecast"] : [])] };
}

export function pilotEvidenceCLI(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { out: { type: "string" } } });
  if (positionals.length !== 1 || !values.out) throw Error("Expected pilot evidence FROZEN_FILE --out NEW_FILE");
  const archive = JSON.parse(readFileSync(positionals[0], "utf8"));
  writeFileSync(values.out, JSON.stringify(pilotEvidence(archive)) + "\n", { flag: "wx", mode: 0o600 });
}
